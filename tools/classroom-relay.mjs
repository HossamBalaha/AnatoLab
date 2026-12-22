#!/usr/bin/env node
/**
 * classroom-relay.mjs — the AnatoLab classroom relay server (CLASS-WS-01).
 *
 * A ZERO-DEPENDENCY WebSocket relay for real multi-device classroom rooms:
 * every device joins `ws://<host>:<port>/classroom-relay?room=CODE&role=presenter|follower`
 * and each message a socket sends is broadcast to the OTHER sockets of the
 * same room. The relay never stores anything and never inspects payloads
 * beyond the room code — run it on a VPS and share the address with the
 * class (the advanced path; the app's own dev/preview server carries the
 * same engine automatically, see tools/viteClassroom.mjs).
 *
 * Usage:
 *   node tools/classroom-relay.mjs                 (port 8787, all interfaces)
 *   node tools/classroom-relay.mjs --port 9000     (custom port)
 *   node tools/classroom-relay.mjs --token s3cr3t  (require ?token=s3cr3t)
 *   node tools/classroom-relay.mjs --lti           (mount the LTI 1.3 tool at /lti)
 *   node tools/classroom-relay.mjs --lti --lti-config ./lti-platform.json
 *
 * In AnatoLab's Classroom tab, paste `ws://<this-host>:<port>` into the
 * relay field (Advanced) to move a room onto THIS standalone relay.
 *
 * Implementation: the engine lives in tools/classroomRelayCore.mjs (the
 * same core the Vite plugin mounts at /classroom-relay) — a hand-rolled
 * RFC 6455 server (handshake + frame codec + ping/pong + close) on Node's
 * http server 'upgrade' event, no `ws` dependency, Node >= 20. With --lti
 * the same server also carries tools/ltiTool.mjs (LTI-13) so a standalone
 * relay can be the school's LMS-facing origin too.
 */
import { createServer } from 'node:http'
import { createClassroomRelay, RELAY_PATH } from './classroomRelayCore.mjs'
import { CreateLtiTool, PLATFORM_CONFIG_NAME } from './ltiTool.mjs'

// ————— args —————
const args = process.argv.slice(2)
const flag = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : null
}
const PORT = Number(flag('port') || 8787)
const TOKEN = flag('token')

// LTI-13: --lti opts in (the ANATOLAB_LTI=1 env switch does the same);
// the registration defaults to ANATOLAB_LTI_CONFIG, else the shipped
// template beside the app's data (which answers 503 until filled in)
const LTI = args.includes('--lti') || process.env.ANATOLAB_LTI === '1'
const LTI_CONFIG = flag('lti-config') ?? process.env.ANATOLAB_LTI_CONFIG ?? `./public/data/${PLATFORM_CONFIG_NAME}`

const relay = createClassroomRelay({
  token: TOKEN,
  acceptRoot: true,
  log: (line) => console.log(`[relay] ${line}`),
})

const ltiTool = LTI
  ? CreateLtiTool({ configPath: LTI_CONFIG, log: (line) => console.log(`[lti] ${line}`) })
  : null

const server = createServer((req, res) => {
  // the discovery + health endpoints (the app's auto-detection and the
  // instructor's uptime check ride them)
  if (relay.handleRequest(req, res)) return
  if (req.url?.startsWith('/health')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, relay: true, path: RELAY_PATH, lti: ltiTool != null }))
    return
  }
  // LTI-13: the tool answers /lti/* before the plain 404 (fall-through
  // keeps the relay's own contract intact)
  if (ltiTool != null) {
    ltiTool
      .handleRequest(req, res)
      .then((handled) => {
        if (!handled) {
          res.writeHead(404).end('AnatoLab classroom relay — connect with a WebSocket client.\n')
        }
      })
      .catch((err) => {
        console.error(`[lti] request failed: ${err instanceof Error ? err.message : String(err)}`)
        res.writeHead(500).end('LTI request failed.\n')
      })
    return
  }
  res.writeHead(404).end('AnatoLab classroom relay — connect with a WebSocket client.\n')
})

server.on('upgrade', (req, socket, head) => {
  // the standalone relay serves ANY path (the historical CLI contract),
  // so every websocket upgrade is ours
  if (!relay.handleUpgrade(req, socket, head)) {
    socket.write('HTTP/1.1 400 Bad Request\r\n\r\nbad upgrade\r\n')
    socket.destroy()
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AnatoLab classroom relay listening on ws://0.0.0.0:${PORT}${RELAY_PATH}`)
  console.log(`  (also accepts the bare endpoint: ws://0.0.0.0:${PORT}/)`)
  console.log(`  join rooms with ?room=CODE&role=presenter|follower`)
  console.log(`  discovery: http://localhost:${PORT}${RELAY_PATH}/info`)
  if (TOKEN != null) console.log(`  token required: ?token=***`)
  if (ltiTool != null) {
    console.log(`  LTI 1.3 tool mounted at http://0.0.0.0:${PORT}/lti (registration: ${LTI_CONFIG})`)
    console.log(`  LTI keys served at http://0.0.0.0:${PORT}/lti/keys`)
  }
})
