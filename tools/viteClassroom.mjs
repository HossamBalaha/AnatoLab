/**
 * viteClassroom.mjs — CLASS-RELAY-AUTO: the classroom server rides the
 * app's OWN origin.
 *
 * The reported pain: real multi-device rooms needed a relay URL pasted by
 * hand (`node tools/classroom-relay.mjs` + ws://IP:PORT typed into the
 * relay field) — "the users don't know a relay or ip or other stuff like
 * that". This plugin mounts the SAME zero-dependency relay (the shared
 * classroomRelayCore) on the Vite server itself:
 *
 *  - dev (`configureServer`) and preview (`configurePreviewServer`) both
 *    attach the relay's WebSocket endpoint to the app's own HTTP server at
 *    /classroom-relay — NO second port, NO URL, NO IP for anyone to know;
 *  - GET /classroom-relay/info answers the app's auto-detection fetch and
 *    carries the host's LAN addresses, so the presenter's Join link is
 *    built from an address other devices can actually reach;
 *  - because the classroom server ships WITH the site, the Classroom page
 *    auto-detects it and opens every room multi-device by default (see
 *    src/lib/classroomTransport.ts) — a static deploy without the plugin
 *    still runs same-browser rooms, exactly as before.
 */
import { createClassroomRelay, RELAY_PATH } from './classroomRelayCore.mjs'

/** Whether a request path belongs to the classroom server. */
function isRelayPath(pathname) {
  return pathname === RELAY_PATH || pathname.startsWith(`${RELAY_PATH}/`)
}

/** The request path, or null when the raw request URL cannot be parsed at
 *  all (a bare '//', a broken percent escape…): the WHATWG parser THROWS
 *  on those, which used to 500 the whole request instead of letting Vite's
 *  own stack handle it. */
function safePathname(raw) {
  try {
    return new URL(raw ?? '/', 'http://relay.local').pathname
  } catch {
    return null
  }
}

/** Attach the classroom server to one Vite http server. */
function attach(server, which) {
  const relay = createClassroomRelay({
    log: (line) => server.config.logger.info(`[classroom-${which}] ${line}`),
  })

  // the request chain: serve the discovery endpoint before Vite's own
  // middleware stack can 404/SPA-fallback it (returning true = handled;
  // false falls through untouched). The URL parse is GUARDED: a malformed
  // raw path (a bare '//', a bad percent escape…) used to throw and turn
  // the whole dev/preview origin into a 500 for that request — anything
  // unparseable simply falls through to Vite's own handling instead.
  server.middlewares.use((req, res, next) => {
    const pathname = safePathname(req.url)
    if (pathname == null || !isRelayPath(pathname)) return next()
    if (relay.handleRequest(req, res)) return
    res.writeHead(404).end('AnatoLab classroom server — connect a WebSocket client.\n')
  })

  // the upgrade path: only the classroom endpoint is claimed; Vite's own
  // HMR websocket upgrades keep flowing untouched
  server.httpServer?.on('upgrade', (req, socket, head) => {
    const pathname = safePathname(req.url)
    if (pathname == null || !isRelayPath(pathname)) return
    relay.handleUpgrade(req, socket, head)
  })

  server.config.logger.info(
    `[classroom-${which}] multi-device rooms on this origin: ws://<this-host>${RELAY_PATH}`,
  )
}

/** The Vite plugin — same behavior for `vite` and `vite preview`. */
export function classroomServer() {
  return {
    name: 'anatolab-classroom-server',
    configureServer(server) {
      attach(server, 'dev')
    },
    configurePreviewServer(server) {
      attach(server, 'preview')
    },
  }
}
