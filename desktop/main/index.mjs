/**
 * AnatoLab desktop main process (Electron).
 *
 * Runs the built static site (dist/) through the plain-Node local origin
 * (desktop/server.mjs — static files + the zero-config classroom relay on
 * the app's own origin) on a free localhost port, then opens a native OS
 * window on it. No bundling tricks: the web app is exactly the production
 * build; multi-device classroom rooms work out of the box because the relay
 * rides the same server.
 *
 * THE FULL-SCREEN SPLASH: from app ready until the built page is ready to
 * show, a frameless full-screen window carries the rounded brand tile over
 * the clinical paper — the logo animates in (opacity 0→1 + a gentle scale
 * over ~280 ms, off under prefers-reduced-motion) and crossfades out over
 * 300 ms as the main window shows, so splash → app reads as one continuous
 * reveal, never a hard cut. A missing asset aborts the splash silently —
 * startup itself must never depend on it.
 *
 * Usage (from the repo root):
 *   npm run desktop:dev     # vite dev server + this window (hot reloads)
 *   npm run desktop:build   # package portable + installer builds (electron-builder)
 *
 * In dev mode ANATOLAB_DEV_URL points the window at the Vite dev server
 * instead of the static build (the dev server carries the classroom relay
 * itself through tools/viteClassroom.mjs).
 */
import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppServer } from '../server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = join(HERE, '..', '..', 'dist')
// the teal app icon — used for the window's own icon in dev (packaged builds
// embed it into the executable via electron-builder's win.icon/linux icon)
const APP_ICON = join(HERE, '..', '..', 'build', 'icons', '256x256.png')
const DEV_URL = process.env.ANATOLAB_DEV_URL

/* ── Elevated-launch (sudo / root) handling (Linux) ──────────────────────
 * Launching a desktop app with `sudo` is common on Ubuntu, but Chromium's
 * SUID sandbox refuses to start for root — without these switches the app
 * dies at startup ("Running as root without --no-sandbox is not
 * supported"). The hardened detection covers every elevated path: euid 0
 * (classic `sudo`), uid 0 (launchers that dropped the effective uid), and
 * SUDO_USER (sudo exports it for the elevated child, catching wrapper
 * chains). Any ONE signal is enough: a missed signal means the app dies at
 * startup; a false positive only costs the OS-level sandbox root cannot
 * use anyway. Switches must land BEFORE the app is ready so the first
 * BrowserWindow inherits them; ELECTRON_DISABLE_SANDBOX rides the env so
 * the zygote/gpu children inherit the same policy. The renderer keeps
 * nodeIntegration off + contextIsolation on either way. */
const elevationReasons = []
if (process.platform === 'linux' && typeof process.geteuid === 'function' && process.geteuid() === 0) {
  elevationReasons.push('euid 0')
}
if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) {
  elevationReasons.push('uid 0')
}
if (
  process.platform === 'linux' &&
  typeof process.env.SUDO_USER === 'string' &&
  process.env.SUDO_USER.length > 0
) {
  elevationReasons.push(`SUDO_USER=${process.env.SUDO_USER}`)
}
const isElevatedExecution = elevationReasons.length > 0
if (isElevatedExecution) {
  app.commandLine.appendSwitch('no-sandbox')
  app.commandLine.appendSwitch('disable-dev-shm-usage')
  process.env.ELECTRON_DISABLE_SANDBOX = '1'
}

/* ── The debug log ────────────────────────────────────────────────────────
 * A packaged Electron's stdout goes nowhere — the user-data log file is
 * where startup problems become visible. Timestamped, append-only, and
 * guarded so a read-only home never kills the app over a log line. */
const logFilePath = () => join(app.getPath('userData'), 'AnatoLabDebugLog.log')
function log(message) {
  try {
    appendFileSync(logFilePath(), `[${new Date().toISOString()}] ${message}\n`)
  } catch {
    /* a log write must never take the app down */
  }
}
for (const reason of elevationReasons) log(`Elevated launch detected (${reason}) — no-sandbox switches appended before app ready.`)

process.on('unhandledRejection', (reason) => {
  const text = reason instanceof Error ? `${reason.message}\n${reason.stack}` : String(reason)
  log(`Unhandled rejection: ${text}`)
})
process.on('uncaughtException', (error) => {
  log(`Uncaught exception: ${error.message}\n${error.stack}`)
})

/** The splash window instance (null when none is up). */
let splashWindow = null

/** The base URL of the running local origin — set once the app server is
 * up; every later window (the multi-monitor detach, a deep link landing)
 * loads a route on THIS origin, never a new server. */
let originUrl = null

/* ── Window state persistence ─────────────────────────────────────────────
 * The bounds + maximize state live in a JSON file under the user data dir,
 * sanity-checked on load (the window-state contract):
 *   - degenerate bounds (width/height <= 0, NaN) fall back to defaults;
 *   - the restored rect is clamped to a display's work area that actually
 *     exists (a monitor unplugged since the last run must not strand the
 *     window off-screen);
 *   - the FIRST launch maximizes (no state file yet);
 *   - saves are debounced (resize/move storms write once, 500 ms after the
 *     last change) and never for the frameless splash.
 * The file lives next to the debug log so support questions have one
 * place to look. */
const stateFilePath = () => join(app.getPath('userData'), 'anatolab-window-state.json')
const DEFAULT_WINDOW_WIDTH = 1360
const DEFAULT_WINDOW_HEIGHT = 900

function loadWindowState() {
  try {
    if (!existsSync(stateFilePath())) return null
    const raw = JSON.parse(readFileSync(stateFilePath(), 'utf8'))
    const width = Number(raw.width)
    const height = Number(raw.height)
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 320 || height < 240) return null
    const state = { width, height }
    if (Number.isFinite(raw.x) && Number.isFinite(raw.y)) {
      state.x = raw.x
      state.y = raw.y
    }
    if (typeof raw.maximized === 'boolean') state.maximized = raw.maximized
    return state
  } catch {
    return null
  }
}

/** Clamp a restored rect onto a display that exists: returns the rect when
 * at least 120x120 px of it would land on a connected display, else null
 * (the caller falls back to the default centered geometry). */
function rectIsVisible(x, y, width, height) {
  for (const display of screen.getAllDisplays()) {
    const work = display.workArea
    const overlapX = Math.min(x + width, work.x + work.width) - Math.max(x, work.x)
    const overlapY = Math.min(y + height, work.y + work.height) - Math.max(y, work.y)
    if (overlapX >= 120 && overlapY >= 120) return true
  }
  return false
}

/** Debounced state write — move/resize storms settle into one file write. */
let stateSaveTimer = null
function persistWindowState(win) {
  if (win.isDestroyed()) return
  if (stateSaveTimer !== null) clearTimeout(stateSaveTimer)
  stateSaveTimer = setTimeout(() => {
    stateSaveTimer = null
    try {
      const bounds = win.getNormalBounds ? win.getNormalBounds() : win.getBounds()
      writeFileSync(
        stateFilePath(),
        JSON.stringify({ ...bounds, maximized: win.isMaximized() }, null, 2) + '\n',
      )
    } catch {
      /* a read-only home must never take the app down over a state file */
  }
  }, 500)
}

function wireWindowStateTracking(win) {
  for (const event of ['resize', 'move', 'maximize', 'unmaximize']) {
    win.on(event, () => persistWindowState(win))
  }
  win.on('close', () => {
    if (stateSaveTimer !== null) {
      clearTimeout(stateSaveTimer)
      stateSaveTimer = null
    }
    try {
      const bounds = win.isDestroyed() ? null : win.getNormalBounds ? win.getNormalBounds() : win.getBounds()
      if (bounds != null) {
        writeFileSync(stateFilePath(), JSON.stringify({ ...bounds, maximized: win.isMaximized() }, null, 2) + '\n')
      }
    } catch {
      /* the final write is best-effort */
    }
  })
}

/** Resolve the splash image: the transparent brand tile from the generated
 * suite (splash-logo.png), falling back to the opaque 512 tile from the
 * packaged build or the repo's public/ in dev — whichever exists first. */
function resolveSplashImage() {
  const candidates = [
    join(DIST, 'splash-logo.png'),
    join(DIST, 'android-chrome-512x512.png'),
    join(HERE, '..', '..', 'public', 'splash-logo.png'),
    join(HERE, '..', '..', 'public', 'android-chrome-512x512.png'),
  ]
  for (const path of candidates) {
    if (existsSync(path)) return path
  }
  return null
}

/** The MIME type for a data-URI image embed. */
function imageMime(path) {
  const ext = extname(path).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.svg') return 'image/svg+xml'
  return 'image/png'
}

/** Create and show the FULL-SCREEN splash: the clinical paper (#f2f6fa),
 *  the rounded brand tile centered with the wordmark, animating in exactly
 *  the way the boot choreography expects (280 ms fade + scale, off under
 *  prefers-reduced-motion). Every step is guarded — a splash problem must
 *  never block the actual startup. */
function createSplashWindow() {
  try {
    const imagePath = resolveSplashImage()
    if (imagePath === null) {
      log('Splash skipped: no brand tile found.')
      return
    }
    const dataUri = `data:${imageMime(imagePath)};base64,${readFileSync(imagePath).toString('base64')}`
    // full screen on the primary display's work area: covers everything
    // the OS leaves visible (macOS menu bar, Windows taskbar stay on top)
    const { workArea } = screen.getPrimaryDisplay()
    const html = `<html><head><style>
      html,body{margin:0;padding:0;width:100%;height:100%;background:#f2f6fa;
        display:flex;align-items:center;justify-content:center;overflow:hidden;}
      .col{display:flex;flex-direction:column;align-items:center;gap:26px;
        opacity:0;transform:scale(0.94);animation:splashIn 280ms ease-out 40ms forwards;}
      img{width:144px;height:144px;object-fit:contain;-webkit-user-select:none;
        user-select:none;pointer-events:none;}
      .word{font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;
        font-size:1.55rem;font-weight:800;letter-spacing:0.01em;color:#0e8f86;}
      @keyframes splashIn{to{opacity:1;transform:scale(1);}}
      @media (prefers-reduced-motion:reduce){.col{animation:none;opacity:1;transform:none;}}
    </style></head><body><div class="col"><img src="${dataUri}" alt="AnatoLab">
    <div class="word">AnatoLab</div></div></body></html>`
    splashWindow = new BrowserWindow({
      x: workArea.x,
      y: workArea.y,
      width: workArea.width,
      height: workArea.height,
      frame: false,
      resizable: false,
      movable: false,
      fullscreenable: false,
      skipTaskbar: true,
      show: false,
      backgroundColor: '#f2f6fa',
    })
    splashWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    splashWindow.once('ready-to-show', () => {
      if (splashWindow === null) return
      splashWindow.show()
      log('Splash window displayed.')
    })
  } catch (error) {
    log(`Splash error: ${error.message}`)
  }
}

/** Fade the splash out over ~300 ms, then destroy it — called only AFTER
 *  the main window is already visible, so the crossfade reads as one
 *  continuous reveal into the app (never a flash of bare desktop). */
function closeSplashWindow() {
  if (splashWindow === null) return
  try {
    splashWindow.webContents
      .executeJavaScript('document.body.style.transition="opacity 300ms ease";document.body.style.opacity="0";', true)
      .catch(() => {
        /* an already-navigated window rejects — the close below still runs */
      })
  } catch (error) {
    log(`Splash fade error: ${error.message}`)
  }
  setTimeout(() => {
    if (splashWindow === null) return
    splashWindow.close()
    splashWindow = null
    log('Splash window closed.')
  }, 320)
}

/** Open external links (target="_blank", PDF handouts) in the user's real
 *  browser instead of popping bare windows inside the app. */
function wireExternalLinks(win) {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })
}

async function createWindow() {
  // restored geometry: sanity-checked bounds from the state file when the
  // rect still lands on a connected display, else the default size; the
  // FIRST launch (no state file) opens maximized (the persisted-window contract)
  const restored = loadWindowState()
  const geometry =
    restored != null && restored.x != null && restored.y != null && rectIsVisible(restored.x, restored.y, restored.width, restored.height)
      ? { width: restored.width, height: restored.height, x: restored.x, y: restored.y }
      : { width: DEFAULT_WINDOW_WIDTH, height: DEFAULT_WINDOW_HEIGHT }
  const win = new BrowserWindow({
    ...geometry,
    title: 'AnatoLab — 3D Anatomy & Physiology Lab',
    backgroundColor: '#f2f6fa', // the clinical theme's paper — no white flash
    autoHideMenuBar: true,
    show: false,
    icon: APP_ICON, // the teal tile — the dev window and Linux taskbars show it too
    webPreferences: {
      // no node access — only the scoped desktop bridge (preload) crosses
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(HERE, '..', 'preload.mjs'),
    },
  })
  wireExternalLinks(win)
  wireWindowStateTracking(win)
  if (restored == null) {
    // first launch: fill the primary display's work area
    win.maximize()
  } else if (restored.maximized) {
    win.maximize()
  }

  // keep the crossfade honest: the main window shows FIRST, then the splash
  // fades over it — the user never sees a frame of bare desktop between
  win.once('ready-to-show', () => {
    win.show()
    closeSplashWindow()
    // the elevated-session warning: a plain human explanation instead of
    // Chromium's cryptic refusal text (the app already runs — this only
    // tells the user what the sudo launch cost them)
    if (isElevatedExecution) {
      dialog
        .showMessageBox(win, {
          type: 'warning',
          buttons: ['Continue', 'Exit'],
          defaultId: 0,
          noLink: true,
          title: 'Running with elevated privileges',
          message: 'AnatoLab is running as root (sudo).',
          detail:
            'The Chromium sandbox is disabled for this elevated session (the only supported mode as root). ' +
            'For full sandboxing, close the app and run it as a regular user. Continue anyway?',
        })
        .then(({ response }) => {
          if (response !== 0) app.quit()
        })
        .catch((error) => log(`Elevation warning dialog error: ${error.message}`))
    }
    log('Main window displayed.')
  })

  if (DEV_URL) {
    originUrl = DEV_URL
    await win.loadURL(DEV_URL)
    return
  }

  const { port } = await startAppServer({
    dist: DIST,
    log: (line) => log(line),
  })
  originUrl = `http://127.0.0.1:${port}/`
  await win.loadURL(originUrl)
  // a cold deep-link launch (the protocol URL started the app): the route
  // loads once the origin is up, replacing the default landing page
  if (pendingDeepLinkRoute !== null) {
    const route = pendingDeepLinkRoute
    pendingDeepLinkRoute = null
    await win.loadURL(`${originUrl}#${route}`).catch((error) => log(`deep-link load error: ${error.message}`))
  }
}

/* ── Multi-monitor detach ──────────────────────────────────────────────────
 * "Open the atlas / the quiz desk on my second monitor": the renderer asks
 * for a route, the main process opens a normal OS window on the display the
 * caller's window is NOT on (the other monitor — or the same one when only
 * one exists), loading the SAME local origin (one server, one classroom
 * relay; BroadcastChannel keeps the windows' stores in sync because they
 * share the origin). The bridge is scoped: only anatolab:open-route IPC,
 * only routes that start with /, only from this app's renderer. */
function nextDisplayForCaller(win) {
  const displays = screen.getAllDisplays()
  if (displays.length < 2) return screen.getPrimaryDisplay()
  const callerDisplay = screen.getDisplayMatching(win.getBounds())
  const other = displays.find((d) => d.id !== callerDisplay.id)
  return other ?? callerDisplay
}

function openDetachedWindow(route, senderWindow) {
  if (typeof route !== 'string' || !route.startsWith('/') || route.includes('..')) return false
  if (originUrl === null) return false
  const target = nextDisplayForCaller(senderWindow)
  const win = new BrowserWindow({
    width: Math.min(1280, target.workArea.width),
    height: Math.min(860, target.workArea.height),
    x: target.workArea.x + Math.floor((target.workArea.width - Math.min(1280, target.workArea.width)) / 2),
    y: target.workArea.y + Math.floor((target.workArea.height - Math.min(860, target.workArea.height)) / 2),
    title: `AnatoLab — ${route.replace(/^\//, '').split('/')[0]}`,
    backgroundColor: '#f2f6fa',
    autoHideMenuBar: true,
    icon: APP_ICON, // the detached window carries the same teal tile
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: join(HERE, '..', 'preload.mjs'),
    },
  })
  wireExternalLinks(win)
  win.loadURL(`${originUrl}#${route}`).catch((error) => log(`detached window load error: ${error.message}`))
  return true
}

/* ── The deep-link protocol (anatolab://) ───────────────────────────────────
 * anatolab://atlas/body, anatolab://quiz/... — an OS-level link opens (or
 * focuses) the app on that route. macOS delivers open-url while running;
 * Windows/Linux deliver the URL as a second-instance argv instead. */
const PROTOCOL = 'anatolab'

function routeFromDeepLink(url) {
  if (typeof url !== 'string' || !url.startsWith(`${PROTOCOL}://`)) return null
  const rest = url.slice(PROTOCOL.length + 3)
  const clean = rest.split('?')[0].replace(/^\/+/, '')
  return `/${clean}`.replace(/\/+$/, '') || '/'
}

/** A deep-link route that arrived before a window existed — consumed by
 * the first window the startup flow creates. */
let pendingDeepLinkRoute = null

function focusOrOpenRoute(route) {
  const [existing] = BrowserWindow.getAllWindows()
  if (existing != null && originUrl !== null) {
    if (existing.isMinimized()) existing.restore()
    existing.focus()
    existing.loadURL(`${originUrl}#${route}`).catch(() => {})
    return
  }
  // no window yet (a cold deep-link launch): the normal startup flow runs,
  // then the deferred route loads once the origin exists
  pendingDeepLinkRoute = route
}

app.whenReady().then(() => {
  if (process.defaultApp) {
    if (process.argv.length >= 2) app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [process.argv[1]])
  } else {
    app.setAsDefaultProtocolClient(PROTOCOL)
  }
  // the renderer bridge — one scoped IPC channel for the detach feature
  ipcMain.handle('anatolab:open-route', (event, route) => openDetachedWindow(route, BrowserWindow.fromWebContents(event.sender)))
})

app.on('open-url', (event, url) => {
  event.preventDefault()
  const route = routeFromDeepLink(url)
  if (route !== null) focusOrOpenRoute(route)
})

// one window at a time — a second launch focuses the first (a deep-link
// launch routes the existing window instead of spawning another)
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    // Windows/Linux deep links arrive here as an argv URL
    const deepUrl = [...argv].reverse().find((a) => a.startsWith(`${PROTOCOL}://`))
    if (deepUrl) {
      const route = routeFromDeepLink(deepUrl)
      if (route !== null) {
        focusOrOpenRoute(route)
        return
      }
    }
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady()
    .then(() => {
      log('Electron app is ready.')
      // a Windows/Linux cold deep-link launch carries the protocol URL in
      // this process's own argv — consume it before the first window loads
      const coldUrl = process.argv.find((a) => a.startsWith(`${PROTOCOL}://`))
      if (coldUrl) {
        const route = routeFromDeepLink(coldUrl)
        if (route !== null) pendingDeepLinkRoute = route
      }
      // the splash covers the whole startup: server boot, page load
      createSplashWindow()
      return createWindow()
    })
    .catch((err) => {
      log(`failed to start: ${err instanceof Error ? err.stack : String(err)}`)
      console.error('[anatolab] failed to start:', err)
      app.quit()
    })

  app.on('window-all-closed', () => {
    if (splashWindow !== null) {
      splashWindow.close()
      splashWindow = null
    }
    if (process.platform !== 'darwin') app.quit()
  })
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow().catch(() => {})
  })
}
