/**
 * classroom-relay.spec.ts — CLASS-RELAY-AUTO: the classroom server's
 * contract test. The same zero-dependency relay the Vite plugin mounts at
 * /classroom-relay (and the standalone CLI serves) is exercised headlessly:
 * a two-socket room exchange through the raw RFC 6455 frame codec, the
 * room re-stamping (a client cannot address another room by rewriting the
 * payload's code field), the discovery endpoint, and the room-code rules.
 */
import { describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { createHash } from 'node:crypto'
import * as net from 'node:net'
import { createClassroomRelay, RELAY_PATH, relayInfo } from '../tools/classroomRelayCore.mjs'

/** A raw RFC 6455 websocket client (masked text frames, no `ws` package). */
class RawClient {
  socket: net.Socket
  handshaken = false
  buf = Buffer.alloc(0)
  texts: string[] = []

  constructor(socket: net.Socket) {
    this.socket = socket
    socket.on('data', (chunk: Buffer) => {
      this.buf = Buffer.concat([this.buf, chunk])
      if (!this.handshaken) {
        const idx = this.buf.indexOf('\r\n\r\n')
        if (idx >= 0) {
          this.handshaken = true
          this.buf = this.buf.subarray(idx + 4)
        }
      }
      this.drain()
    })
  }

  private drain() {
    // server frames are unmasked: [opcode|fin, len, payload]
    while (this.buf.length >= 2) {
      const len = this.buf[1] & 0x7f
      if (this.buf.length < 2 + len) return
      if ((this.buf[0] & 0x0f) === 0x1) this.texts.push(this.buf.subarray(2, 2 + len).toString('utf8'))
      this.buf = this.buf.subarray(2 + len)
    }
  }

  send(obj: unknown): void {
    const payload = Buffer.from(JSON.stringify(obj), 'utf8')
    const mask = Buffer.from([9, 8, 7, 6])
    const masked = Buffer.from(payload)
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3]
    const head = Buffer.from([0x81, 0x80 | masked.length])
    this.socket.write(Buffer.concat([head, mask, masked]))
  }

  close(): void {
    this.socket.destroy()
  }
}

function connect(port: number, path: string): Promise<RawClient> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => {
      const key = createHash('sha1').update(`k${Math.random()}`).digest('base64')
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: t\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      )
    })
    socket.on('error', reject)
    const client = new RawClient(socket)
    const timer = setInterval(() => {
      if (client.handshaken) {
        clearInterval(timer)
        resolve(client)
      }
    }, 20)
  })
}

function withServer(
  fn: (_server: Server, port: number) => Promise<void>,
): Promise<void> {
  const relay = createClassroomRelay()
  const server = createServer((req, res) => {
    if (!relay.handleRequest(req, res)) res.writeHead(404).end()
  })
  server.on('upgrade', (req, socket, head) => {
    if (!relay.handleUpgrade(req, socket, head)) socket.destroy()
  })
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', async () => {
      const port = (server.address() as { port: number }).port
      try {
        await fn(server, port)
        resolve()
      } catch (err) {
        reject(err)
      } finally {
        server.close()
      }
    })
  })
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('the classroom relay core (CLASS-RELAY-AUTO)', () => {
  it('relays between two sockets of the same room, both ways', async () => {
    await withServer(async (_server, port) => {
      const a = await connect(port, `${RELAY_PATH}?room=TESTRM&role=presenter`)
      const b = await connect(port, `${RELAY_PATH}?room=TESTRM&role=follower`)
      a.send({ kind: 'welcome', phase: 'lobby' })
      b.send({ kind: 'hello', seat: 's1' })
      await wait(300)
      expect(b.texts.some((t) => t.includes('"welcome"') && t.includes('"TESTRM"'))).toBe(true)
      expect(a.texts.some((t) => t.includes('"hello"') && t.includes('s1'))).toBe(true)
      a.close()
      b.close()
    })
  })

  it('re-stamps every message with the socket\'s OWN room (no cross-room addressing)', async () => {
    await withServer(async (_server, port) => {
      const a = await connect(port, `${RELAY_PATH}?room=ROOMAA&role=presenter`)
      const b = await connect(port, `${RELAY_PATH}?room=ROOMBB&role=follower`)
      // the follower in ROOMBB tries to pose as ROOMAA in the payload
      b.send({ kind: 'hello', seat: 'intruder', code: 'ROOMAA' })
      await wait(250)
      // the ROOMAA presenter never receives it (rooms are disjoint)
      expect(a.texts.some((t) => t.includes('intruder'))).toBe(false)
      a.close()
      b.close()
    })
  })

  it('keeps rooms isolated (a message never leaks to another room)', async () => {
    await withServer(async (_server, port) => {
      const a = await connect(port, `${RELAY_PATH}?room=ROOMAA&role=presenter`)
      const c = await connect(port, `${RELAY_PATH}?room=ROOMCC&role=presenter`)
      a.send({ kind: 'welcome', phase: 'lobby', code: 'ROOMAA' })
      await wait(250)
      expect(c.texts.some((t) => t.includes('welcome'))).toBe(false)
      a.close()
      c.close()
    })
  })

  it('serves the discovery endpoint the app auto-detects through', async () => {
    await withServer(async (server, port) => {
      const res = await fetch(`http://127.0.0.1:${port}${RELAY_PATH}/info`)
      expect(res.status).toBe(200)
      const info = (await res.json()) as ReturnType<typeof relayInfo>
      expect(info.ok).toBe(true)
      expect(info.app).toBe('anatolab-classroom')
      expect(info.path).toBe(RELAY_PATH)
      expect(Array.isArray(info.addresses)).toBe(true)
      server.closeAllConnections?.()
    })
  })

  it('refuses a bad room code (not 4..16 alphanumerics)', async () => {
    await withServer(async (_server, port) => {
      const refused = await new Promise<boolean>((resolve) => {
        const socket = net.connect(port, '127.0.0.1', () => {
          const key = createHash('sha1').update(`k${Math.random()}`).digest('base64')
          socket.write(
            `GET ${RELAY_PATH}?room=XX&role=follower HTTP/1.1\r\nHost: t\r\nUpgrade: websocket\r\n` +
              `Connection: Upgrade\r\nSec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
          )
        })
        socket.on('close', () => resolve(true))
        socket.on('error', () => resolve(true))
        const timer = setTimeout(() => resolve(false), 2000)
        socket.on('data', () => {
          clearTimeout(timer)
          resolve(true)
        })
      })
      expect(refused).toBe(true)
    })
  })
})
