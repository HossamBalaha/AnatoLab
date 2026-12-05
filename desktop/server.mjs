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
 */
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createClassroomRelay, lanAddresses } from '../tools/classroomRelayCore.mjs'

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

/**
 * Start the local origin.
 *
 * @param {object} opts
 * @param {string} opts.dist    the production build directory to serve
 * @param {number} [opts.port]  0 (default) picks a free port
 * @param {string|null} [opts.token] an optional shared token the relay requires
 * @param {(line: string) => void} [opts.log]
 * @returns {Promise<{ server: import('node:http').Server, port: number, relayInfo: object }>}
 *   resolves once the server is actually listening
 */
export function startAppServer({ dist, port = 0, token = null, log = () => {} } = {}) {
  if (!existsSync(dist)) {
    return Promise.reject(new Error(`the build directory does not exist: ${dist} — run "npm run build" first`))
  }
  const relay = createClassroomRelay({ token, log })

  const server = createServer((req, res) => {
    // the classroom relay first: its /classroom-relay/info discovery
    // endpoint must answer before the SPA fallback swallows it
    if (relay.handleRequest(req, res)) return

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
  })

  // the relay's WebSocket upgrade rides the same port as the site
  server.on('upgrade', (req, socket, head) => {
    if (!relay.handleUpgrade(req, socket, head)) socket.destroy()
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => {
      const address = server.address()
      const info = {
        port: typeof address === 'object' && address ? address.port : port,
        lan: lanAddresses(),
      }
      log(`serving ${dist} on http://127.0.0.1:${info.port}/`)
      resolve({ server, port: info.port, lan: info.lan })
    })
  })
}
