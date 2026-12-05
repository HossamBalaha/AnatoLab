/**
 * classroomRelayCore.mjs — CLASS-RELAY-AUTO: the reusable classroom relay.
 *
 * The classroom room engine extracted from tools/classroom-relay.mjs so the
 * SAME zero-dependency relay can ride ANY Node http server — the standalone
 * CLI relay AND the Vite dev/preview server (tools/viteClassroom.mjs),
 * which attaches it to the app's OWN origin at /classroom-relay. Rooms then
 * need no relay URLs, no IPs and no ports typed by anyone: every device
 * that can open the app can open the room, because the classroom server
 * ships with the site itself.
 *
 * The core owns:
 *  - the RFC 6455 handshake + frame codec (no `ws` dependency),
 *  - the room registry (room code -> Set<client>) and the per-room
 *    broadcast (each frame is re-stamped with the socket's OWN room, so a
 *    client can never address another room by rewriting the payload),
 *  - the /classroom-relay/info discovery endpoint (the app's transport
 *    auto-detects the server through it) carrying the host's LAN
 *    addresses, so the presenter's Join link carries an address other
 *    devices can actually reach.
 */

import { createHash } from 'node:crypto'
import { networkInterfaces } from 'node:os'

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

/** The path every integration mounts the relay under (the app's transport
 *  and the info endpoint share it). */
export const RELAY_PATH = '/classroom-relay'

/** Every LAN IPv4 the host answers on (the join link's candidate
 *  addresses) — internal/loopback/link-local interfaces excluded. */
export function lanAddresses() {
  const out = []
  for (const list of Object.values(networkInterfaces())) {
    for (const net of list ?? []) {
      if (net.family !== 'IPv4' || net.internal) continue
      out.push(net.address)
    }
  }
  return [...new Set(out)]
}

/** The discovery payload: the app fetches this to learn that THIS site
 *  carries the classroom server (and on which LAN addresses it answers). */
export function relayInfo() {
  return { ok: true, app: 'anatolab-classroom', path: RELAY_PATH, addresses: lanAddresses() }
}

/** Create a classroom relay bound to no server yet.
 *
 *  `handleUpgrade(req, socket, head)` — mount on http.Server's 'upgrade'
 *  (path-checked; non-relay upgrades are refused, not stolen).
 *  `handleRequest(req, res)` — mount in the http server's request chain:
 *  serves GET /classroom-relay/info (and /classroom-relay/health).
 *  Non-relay requests fall through (returns false) so hosts keep their own
 *  routing intact.
 */
export function createClassroomRelay({ token = null, log = () => {}, acceptRoot = false } = {}) {
  // room code -> Set<socket>
  const rooms = new Map()

  const joinRoom = (client, room) => {
    if (!rooms.has(room)) rooms.set(room, new Set())
    rooms.get(room).add(client)
    log(`join ${room} as ${client.role} (${rooms.get(room).size} in room)`)
  }

  const handleUpgrade = (req, socket, head) => {
    const url = new URL(req.url ?? '/', 'http://relay.local')
    const ownPath = url.pathname === RELAY_PATH || (acceptRoot && url.pathname === '/')
    if (!ownPath) return false
    const room = (url.searchParams.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    const role = url.searchParams.get('role') === 'presenter' ? 'presenter' : 'follower'
    const provided = url.searchParams.get('token') ?? ''
    const refuse = (code, body) => {
      socket.write(`HTTP/1.1 ${code}\r\n\r\n${body}\r\n`)
      socket.destroy()
    }
    if (room.length < 4 || room.length > 16) {
      refuse('400 Bad Request', 'bad room code')
      return false
    }
    if (token != null && provided !== token) {
      refuse('401 Unauthorized', 'bad token')
      return false
    }
    // ————— the RFC 6455 handshake —————
    const key = req.headers['sec-websocket-key']
    if (!key || req.headers.upgrade?.toLowerCase() !== 'websocket') {
      refuse('400 Bad Request', 'not a websocket')
      return false
    }
    const accept = createHash('sha1').update(key + GUID).digest('base64')
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n` +
        '\r\n',
    )
    socket.setNoDelay(true)
    const client = new Client(socket, room, role, rooms, log)
    if (head && head.length > 0) client.feed(head)
    joinRoom(client, room)
    return true
  }

  /** The request-path handlers. Returns true when the request was served. */
  const handleRequest = (req, res) => {
    const url = new URL(req.url ?? '/', 'http://relay.local')
    if (url.pathname !== `${RELAY_PATH}/info` && url.pathname !== `${RELAY_PATH}/health`) return false
    let sockets = 0
    for (const set of rooms.values()) sockets += set.size
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        ...relayInfo(),
        rooms: rooms.size,
        sockets,
        uptime: process.uptime(),
      }),
    )
    return true
  }

  // the presence sweep: dead sockets without traffic are pruned every 45 s
  // (clients ping every 15 s, so three missed beats means gone)
  const sweep = setInterval(() => {
    for (const [room, set] of rooms) {
      for (const client of set) {
        if (client.closed) set.delete(client)
      }
      if (set.size === 0) rooms.delete(room)
    }
  }, 45000)
  if (typeof sweep.unref === 'function') sweep.unref()

  return { handleUpgrade, handleRequest, rooms }
}

// ————— frame codec + per-socket state —————
class Client {
  constructor(socket, room, role, rooms, log) {
    this.socket = socket
    this.room = room
    this.role = role
    this.rooms = rooms
    this.log = log
    this.buffer = Buffer.alloc(0)
    this.closed = false
    socket.on('data', (chunk) => this.feed(chunk))
    socket.on('error', () => this.drop())
    socket.on('close', () => this.drop())
  }

  feed(chunk) {
    this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk])
    // parse as many complete frames as the buffer holds
    while (!this.closed) {
      const frame = this.readFrame()
      if (frame == null) break
      this.handleFrame(frame)
    }
  }

  /** Read one complete frame, or null when the buffer holds less. */
  readFrame() {
    const b = this.buffer
    if (b.length < 2) return null
    const opcode = b[0] & 0x0f
    const masked = (b[1] & 0x80) !== 0
    let len = b[1] & 0x7f
    let offset = 2
    if (len === 126) {
      if (b.length < 4) return null
      len = b.readUInt16BE(2)
      offset = 4
    } else if (len === 127) {
      if (b.length < 10) return null
      const big = b.readBigUInt64BE(2)
      if (big > 4n * 1024n * 1024n) {
        this.drop()
        return null
      }
      len = Number(big)
      offset = 10
    }
    if (!masked) {
      // RFC 6455: client frames MUST be masked — refuse naked frames
      this.drop()
      return null
    }
    if (b.length < offset + 4 + len) return null
    const maskKey = b.subarray(offset, offset + 4)
    const payload = Buffer.from(b.subarray(offset + 4, offset + 4 + len))
    for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3]
    this.buffer = b.subarray(offset + 4 + len)
    return { opcode, payload }
  }

  handleFrame(frame) {
    if (frame.opcode === 0x8) {
      // close: echo the close frame and drop
      this.sendRaw(0x8, Buffer.alloc(0))
      this.drop()
      return
    }
    if (frame.opcode === 0x9) {
      // ping: answer with a pong carrying the same payload
      this.sendRaw(0xa, frame.payload)
      return
    }
    if (frame.opcode === 0xa) return // pong — nothing to do
    if (frame.opcode === 0x2) return // binary — not part of the protocol
    if (frame.opcode !== 0x1) return // only text frames carry messages
    // text: broadcast to the OTHER sockets in the same room
    const text = frame.payload.toString('utf8')
    let parsed = null
    try {
      parsed = JSON.parse(text)
    } catch {
      return
    }
    if (parsed == null || typeof parsed !== 'object') return
    // the relay only trusts its OWN room stamp — a client cannot address
    // another room by rewriting the payload's code field
    const stamped = JSON.stringify({ ...parsed, code: this.room })
    const set = this.rooms.get(this.room)
    if (set == null) return
    for (const peer of set) {
      if (peer !== this) peer.sendRaw(0x1, Buffer.from(stamped, 'utf8'))
    }
  }

  /** Send one unmasked server frame with the given opcode. */
  sendRaw(opcode, payload) {
    if (this.closed || this.socket.destroyed) return
    const len = payload.length
    let header
    if (len < 126) {
      header = Buffer.alloc(2)
      header[0] = 0x80 | opcode
      header[1] = len
    } else if (len < 65536) {
      header = Buffer.alloc(4)
      header[0] = 0x80 | opcode
      header[1] = 126
      header.writeUInt16BE(len, 2)
    } else {
      header = Buffer.alloc(10)
      header[0] = 0x80 | opcode
      header[1] = 127
      header.writeBigUInt64BE(BigInt(len), 2)
    }
    try {
      this.socket.write(Buffer.concat([header, payload]))
    } catch {
      this.drop()
    }
  }

  /** Remove this socket from its room and sweep empty rooms. */
  drop() {
    if (this.closed) return
    this.closed = true
    const set = this.rooms.get(this.room)
    if (set) {
      set.delete(this)
      if (set.size === 0) this.rooms.delete(this.room)
      else this.log(`left ${this.room} (${set.size} in room)`)
    }
    try {
      this.socket.destroy()
    } catch {
      /* already gone */
    }
  }
}
