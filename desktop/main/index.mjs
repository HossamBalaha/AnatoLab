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
import { app, BrowserWindow, dialog, screen, shell } from 'electron'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startAppServer } from '../server.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DIST = join(HERE, '..', '..', 'dist')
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

/** Resolve the splash image: the rounded brand tile, from the packaged
 *  build (dist/) or the repo's public/ in dev — whichever exists first. */
function resolveSplashImage() {
  const candidates = [
    join(DIST, 'android-chrome-512x512.png'),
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
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    title: 'AnatoLab — 3D Anatomy & Physiology Lab',
    backgroundColor: '#f2f6fa', // the clinical theme's paper — no white flash
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      // no node access, no preload — the app is a plain static site
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  wireExternalLinks(win)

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
    await win.loadURL(DEV_URL)
    return
  }

  const { port } = await startAppServer({
    dist: DIST,
    log: (line) => log(line),
  })
  await win.loadURL(`http://127.0.0.1:${port}/`)
}

// one window at a time — a second launch focuses the first
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows()
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })

  app.whenReady()
    .then(() => {
      log('Electron app is ready.')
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
