/**
 * desktop/server.mjs — the desktop app's local origin.
 *
 * One plain-Node HTTP server that serves the production build (dist/) and
 * mounts the SAME zero-dependency classroom relay (tools/classroomRelayCore)
 * the dev/preview servers carry, so a desktop session gets the same
 * zero-config multi-device rooms: the presenter opens a room, shares the
 * join link / QR, and every device on the network that can open the app's
 * address joins through it.
 *
 * Used by BOTH desktop paths:
 *  - desktop/main/index.mjs (the Electron window) — the server is the
 *    window's origin;
 *  - desktop/serve.mjs (the local-server fallback) — the server is opened
 *    in the default browser instead.
 *
 * No dependencies, no second port: the relay rides the app's own origin at
 * /classroom-relay exactly like the Vite plugin does.
 *
 * LTI-13: the same origin can additionally mount the LTI 1.3 tool
 * (tools/ltiTool.mjs) at /lti — opt-in via opts.lti or ANATOLAB_LTI=1, the
 * platform registration read from ANATOLAB_LTI_CONFIG or the built-in
 * template at <dist>/data/lti-platform.json. Until the registration is
 * filled in the /lti endpoints answer 503 with a plain pointer.
 */
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createClassroomRelay, lanAddresses } from '../tools/classroomRelayCore.mjs'
import { CreateLtiTool, PLATFORM_CONFIG_NAME } from '../tools/ltiTool.mjs'

/** The extension → Content-Type map the build actually ships (plus the
 *  longtail a user could drop into public/). */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
}

/** The preferred localhost port for the desktop origin — the first
 * candidate the launcher tries. The port-walk contract: a busy port
 * auto-increments (+1) until a free one is found, and ANATOLAB_PORT pins
 * the choice for scripted / multi-instance use. */
const DEFAULT_PORT = Number.parseInt(process.env.ANATOLAB_PORT ?? '', 10) || 4317
/** How many +1 steps the launcher will try before giving up (a pinned run of
 * a few thousand occupied ports is a broken machine, not a busy one). */
const MAX_PORT_ATTEMPTS = 64

/**
 * Start the local origin.
 *
 * @param {object} opts
 * @param {string} opts.dist    the production build directory to serve
 * @param {number} [opts.port]  the first port to try (default 4317; a busy
 *   port auto-increments by one until a free one is found)
 * @param {string|null} [opts.token] an optional shared token the relay requires
 * @param {boolean} [opts.lti]  mount the LTI 1.3 tool at /lti (default: the
 *   ANATOLAB_LTI=1 env switch)
 * @param {string|null} [opts.ltiConfigPath] the LTI platform registration
 *   file (default: ANATOLAB_LTI_CONFIG, else <dist>/data/lti-platform.json —
 *   the shipped template, which answers 503 until filled in)
 * @param {(line: string) => void} [opts.log]
 * @returns {Promise<{ server: import('node:http').Server, port: number, lan: string[], lti: { enabled: boolean, recordScore: ((seat: string, pct: number) => unknown) | null, configPath: string } }>}
 *   resolves once the server is actually listening
 */
export function startAppServer({ dist, port = DEFAULT_PORT, token = null, lti = null, ltiConfigPath = null, log = () => {} } = {}) {
  if (!existsSync(dist)) {
    return Promise.reject(new Error(`the build directory does not exist: ${dist} — run "npm run build" first`))
  }
  const relay = createClassroomRelay({ token, log })

  // LTI-13: the tool mounts on the app's own origin, opt-in through the
  // argument (a future desktop flag) or the documented env switch; the
  // registration defaults to the template the build ships into dist/data
  const ltiEnabled = lti ?? process.env.ANATOLAB_LTI === '1'
  const resolvedLtiConfig = ltiConfigPath ?? process.env.ANATOLAB_LTI_CONFIG ?? join(dist, 'data', PLATFORM_CONFIG_NAME)
  const ltiTool = ltiEnabled
    ? CreateLtiTool({ configPath: resolvedLtiConfig, log: (line) => log(`lti: ${line}`) })
    : null
  if (ltiTool != null) log(`LTI 1.3 tool mounted at /lti (registration: ${resolvedLtiConfig})`)

  /** The static build server (dist/ + the SPA fallback), extracted so the
   *  async LTI mount can fall through to it when a request is not /lti. */
  const serveStatic = (req, res) => {
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://anatolab.local').pathname)
    } catch {
      res.writeHead(400).end('bad request')
      return
    }
    // hash-router friendly: a path with no file extension → index.html
    const isAsset = extname(pathname) !== ''
    // resolve inside dist/ only — never let a ../ escape the build
    const file = normalize(join(dist, isAsset ? pathname : '/index.html'))
    if (!file.startsWith(dist)) {
      res.writeHead(403).end('forbidden')
      return
    }
    if (!existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Not found')
      return
    }
    res.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      // GLB meshes are fetched per system and cached by the app itself —
      // no need to make the OS cache them too
      'cache-control': 'no-store',
    })
    createReadStream(file).pipe(res)
  }

  const server = createServer((req, res) => {
    // the classroom relay first: its /classroom-relay/info discovery
    // endpoint must answer before the SPA fallback swallows it
    if (relay.handleRequest(req, res)) return
    // the LTI tool next, before the static server — its async mount falls
    // through to the static handler for every non-/lti request
    if (ltiTool != null) {
      ltiTool
        .handleRequest(req, res)
        .then((handled) => {
          if (!handled) serveStatic(req, res)
        })
        .catch((err) => {
          log(`lti request failed: ${err instanceof Error ? err.message : String(err)}`)
          res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
          res.end('LTI request failed.')
        })
      return
    }
    serveStatic(req, res)
  })

  // the relay's WebSocket upgrade rides the same port as the site
  server.on('upgrade', (req, socket, head) => {
    if (!relay.handleUpgrade(req, socket, head)) socket.destroy()
  })

  return new Promise((resolve, reject) => {
    // the port walk: try the requested port, then +1 until one is free —
    // EADDRINUSE steps forward, anything else is a real error
    let attempt = 0
    let activeErrorHandler = null
    const armErrorForwarding = () => {
      if (activeErrorHandler !== null) server.removeListener('error', activeErrorHandler)
      activeErrorHandler = (err) => {
        if (err && err.code === 'EADDRINUSE' && attempt < MAX_PORT_ATTEMPTS) {
          attempt += 1
          const next = port + attempt
          log(`port ${port + attempt - 1} busy — trying ${next}`)
          armErrorForwarding()
          server.listen(next, '127.0.0.1')
          return
        }
        reject(err)
      }
      server.once('error', activeErrorHandler)
    }
    const onListening = () => {
      // once listening succeeds, later runtime errors are no longer port
      // walks — drop the forwarder so a healthy server never re-listens
      if (activeErrorHandler !== null) server.removeListener('error', activeErrorHandler)
      activeErrorHandler = null
      const address = server.address()
      const info = {
        port: typeof address === 'object' && address ? address.port : port,
        lan: lanAddresses(),
      }
      log(`serving ${dist} on http://127.0.0.1:${info.port}/`)
      resolve({
        server,
        port: info.port,
        lan: info.lan,
        // LTI-13: the relay-facing grade hook — the classroom relay calls
        // recordScore(seat, pct) when a seat's ledger row changes
        lti: {
          enabled: ltiTool != null,
          recordScore: ltiTool != null ? ltiTool.recordScore : null,
          configPath: resolvedLtiConfig,
        },
      })
    }
    server.once('listening', onListening)
    armErrorForwarding()
    server.listen(port, '127.0.0.1')
  })
}
