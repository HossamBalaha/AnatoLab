/**
 * classroomTransport.ts — the room transport layer (CLASS-WS-01).
 *
 * One room, two transports behind ONE interface:
 *
 *  - **local** (BroadcastChannel, the default): same-browser cross-tab rooms,
 *    zero network, zero setup. Honest scope — stated in the UI.
 *  - **remote** (WebSocket relay): REAL multi-device rooms over the network.
 *    The instructor runs `node tools/classroom-relay.mjs` (a zero-dependency
 *    relay) on any machine — classroom, lab LAN, or a VPS — and every device
 *    that can reach it joins the same room code. The relay URL is remembered
 *    under `al-classroom-relay` and offered in the join/host cards; when a
 *    relay is unreachable the transport falls back to the local channel so
 *    the room still works (with an honest toast).
 *
 * The transport OWNS the room code: every outgoing message is stamped by
 * `post()` itself from the constructor argument, never from React state —
 * the join bug where a follower's `hello` went out with the stale empty code
 * (dropped by the presenter's code filter, so the roster never updated and
 * the follower waited forever) is structurally impossible now.
 */

/** The role a tab plays in a room. */
export type RoomRole = 'presenter' | 'follower'

/** The phases a live session walks (the case engine's own moves). */
export type RoomPhase = 'lobby' | 'brief' | 'localize' | 'reveal' | 'trace' | 'diagnose' | 'done'

/** One message on the room's channel — shared by both transports. */
export interface RoomMessage {
  kind:
    | 'hello' // follower → room: seat joining (also the heartbeat)
    | 'welcome' // presenter → room: full state sync (phase, case, students, roster)
    | 'case' // presenter → room: the staged case
    | 'phase' // presenter → room: the shared clock advanced
    | 'pick' // follower → room: a diagnosis pick
    | 'ledger' // any → room: a graded ledger row for every tab
    | 'roster' // presenter → room: the imported class list changed
    | 'bye' // follower → room: a seat left
    | 'close' // presenter → room: the room is over
    | 'ping' // transport-level heartbeat (remote mode)
  code: string
  phase?: RoomPhase
  caseId?: string | null
  pick?: number
  seat?: string
  students?: string[]
  row?: unknown
  roster?: Array<{ id: string; name: string; email?: string }>
  role?: RoomRole
  at?: number
}

/** The one interface both transports share. */
export interface RoomTransport {
  /** 'local' (BroadcastChannel) or 'remote' (WebSocket relay). */
  readonly kind: 'local' | 'remote'
  /** true while the remote socket is open (always true for local). */
  readonly connected: boolean
  /** Post a message — the room code is stamped HERE, from the constructor. */
  post(msg: Omit<RoomMessage, 'code' | 'role'> & { role?: RoomRole }): void
  /** Set the incoming-message handler (replaces any previous one). */
  onMessage(handler: (m: RoomMessage) => void): void
  /** Teardown (idempotent). */
  close(): void
}

/** Read the remembered relay URL ('' = local mode). */
export function readRelayUrl(): string {
  try {
    return localStorage.getItem(RELAY_KEY) ?? ''
  } catch {
    return ''
  }
}

const RELAY_KEY = 'al-classroom-relay'

/** The classroom server's discovery payload (GET /classroom-relay/info) —
 *  the auto-detection contract shared with tools/classroomRelayCore.mjs. */
export interface ClassroomServerInfo {
  ok: boolean
  app: string
  path: string
  /** the host's LAN IPv4s — the Join link's candidate addresses */
  addresses: string[]
}

/** The RELAY_PATH contract shared with the server side. */
export const CLASSROOM_RELAY_PATH = '/classroom-relay'

/** The auto relay URL for the CURRENT origin: the site's own classroom
 *  server when one rides this origin (dev/preview/desktop), the standard
 *  ws/wss upgrade of the page's own scheme + host. Pure + testable. */
export function autoRelayUrl(origin?: string): string {
  const base = origin ?? (typeof location !== 'undefined' ? location.origin : '')
  if (base.length === 0) return ''
  const scheme = base.startsWith('https://') ? 'wss://' : 'ws://'
  return scheme + base.replace(/^https?:\/\//i, '').replace(/\/+$/, '') + CLASSROOM_RELAY_PATH
}

/** The shareable join link for a room — an absolute app URL whose hash
 *  route carries the classroom with the code pre-filled
 *  (`https://host/#/classroom?join=CODE`, CLASS-RELAY-AUTO), so a follower
 *  opens it, picks their name and presses Join. Pure. */
export function buildJoinLink(origin: string, code: string, params?: Record<string, string>): string {
  const base = origin.replace(/\/+$/, '')
  const search = new URLSearchParams({ join: code.toUpperCase(), ...params })
  return `${base}/#/classroom?${search.toString()}`
}

/** The origin the join link should carry. A presenter browsing at
 *  localhost can only share localhost with themselves — when the classroom
 *  server reports the host's LAN addresses, the join link swaps the host
 *  for the first real LAN IPv4 (scheme + port kept), so the class on other
 *  devices can actually reach it. A non-localhost origin (the instructor's
 *  machine name, a LAN IP, a deployed site) is already shareable as-is.
 *  Pure. */
export function joinLinkOrigin(origin: string, hostname: string, lanAddresses: string[]): string {
  const local =
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('127.')
  if (!local) return origin
  const lan = lanAddresses.find((a) => !a.startsWith('169.254.') && !a.startsWith('127.'))
  if (lan == null) return origin
  try {
    const u = new URL(origin)
    u.hostname = lan
    return u.origin
  } catch {
    return origin
  }
}

/** CLASS-RELAY-AUTO: detect the site's own classroom server — the same
 *  origin the page came from. The dev server (`npm run dev`), the preview
 *  server and the desktop serve all mount the relay at /classroom-relay,
 *  so multi-device rooms need NO URL, NO IP and NO port from anyone. A
 *  short-timeout fetch of the discovery endpoint decides; the result is
 *  cached per origin for the session (a Check-again button can bust it). */
export async function detectClassroomServer(
  opts: { timeoutMs?: number; bust?: boolean } = {},
): Promise<ClassroomServerInfo | null> {
  if (typeof location === 'undefined') return null
  if (opts.bust !== true && detectCache.get(location.origin) != null) {
    return detectCache.get(location.origin) ?? null
  }
  const url = `${location.origin}${CLASSROOM_RELAY_PATH}/info`
  const probe = (async () => {
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 2500)
      try {
        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' })
        if (!res.ok) return null
        const info = (await res.json()) as ClassroomServerInfo
        if (info == null || info.ok !== true || info.app !== 'anatolab-classroom') return null
        return info
      } finally {
        clearTimeout(timer)
      }
    } catch {
      // a static deploy (GitHub Pages) or an offline origin: no classroom
      // server here — same-browser rooms, honestly stated
      return null
    }
  })()
  detectCache.set(location.origin, probe as Promise<ClassroomServerInfo | null>)
  return probe
}
const detectCache = new Map<string, Promise<ClassroomServerInfo | null>>()

/** Remember (or clear with '') the relay URL. */
export function saveRelayUrl(url: string): void {
  try {
    if (url.trim().length > 0) localStorage.setItem(RELAY_KEY, url.trim())
    else localStorage.removeItem(RELAY_KEY)
  } catch {
    /* private mode — the session still uses it */
  }
}

/** Normalize a relay URL to a ws:// or wss:// endpoint (append none, or a
 *  path is preserved as typed). http(s):// is upgraded to ws(s):// — the
 *  user may paste the server's http address. Returns '' when unusable. */
export function normalizeRelayUrl(url: string): string {
  const u = url.trim()
  if (u.length === 0) return ''
  const withScheme = /^wss?:\/\//i.test(u) ? u : u.replace(/^http(s)?:\/\//i, (_m, s) => (s ? 'wss://' : 'ws://'))
  return /^wss?:\/\//i.test(withScheme) ? withScheme : ''
}

/** Open the room's channel. With a non-empty `relayUrl` the WebSocket
 *  transport is used; otherwise the BroadcastChannel transport. The relay
 *  path rides a resilient wrapper: when the relay's FIRST connect fails it
 *  swaps the dead socket for a live BroadcastChannel in place, so every
 *  later `post()` really flows (the old code only fired the callback and
 *  left the page posting into a dead socket — the "fallback" was a lie). */
export function openRoomChannel(
  code: string,
  role: RoomRole,
  opts: { relayUrl?: string; onFallback?: (reason: string) => void } = {},
): RoomTransport {
  const relay = normalizeRelayUrl(opts.relayUrl ?? '')
  if (relay.length === 0) return new BroadcastTransport(code, role)
  return new RelayWithFallbackTransport(code, role, relay, opts.onFallback)
}

/** The resolved room relay: the manual URL when one is set (the advanced
 *  path — a standalone/VPS relay), the site's own classroom server when
 *  auto-detection finds one (CLASS-RELAY-AUTO — the default, zero-config
 *  multi-device path), or '' for the same-browser channel. */
export type RoomRelayChoice =
  | { mode: 'manual'; url: string }
  | { mode: 'auto'; url: string; info: ClassroomServerInfo }
  | { mode: 'local' }

/** Resolve the relay a NEW room should ride: manual wins (an explicit
 *  override), then the site's own classroom server, then local. */
export async function resolveRoomRelay(manualUrl: string): Promise<RoomRelayChoice> {
  const manual = normalizeRelayUrl(manualUrl)
  if (manual.length > 0) return { mode: 'manual', url: manual }
  const info = await detectClassroomServer()
  if (info != null) return { mode: 'auto', url: autoRelayUrl(), info }
  return { mode: 'local' }
}

/* —————————————— the resilient relay wrapper —————————————— */

/** The relay transport that ACTUALLY falls back: the first failed connect
 *  swaps the dead WebSocket for a live BroadcastChannel carrying the same
 *  code + role, so the room keeps working (same-browser scope) and every
 *  message posted after the swap flows through the replacement. */
class RelayWithFallbackTransport implements RoomTransport {
  private active: RoomTransport
  private handler: ((m: RoomMessage) => void) | null = null

  constructor(
    code: string,
    role: RoomRole,
    relay: string,
    onFallback?: (reason: string) => void,
  ) {
    this.active = new WebSocketTransport(code, role, relay, (reason) => {
      // RELAY-FALLBACK-FIX: replace the dead socket with the local channel
      // (the room keeps working at same-browser scope, honestly explained
      // through the callback; posts sent before the swap are recovered by
      // the protocol's own re-announce/beacon beats).
      this.active = new BroadcastTransport(code, role)
      this.active.onMessage((m) => this.handler?.(m))
      onFallback?.(reason)
    })
  }

  get kind(): 'local' | 'remote' {
    return this.active.kind
  }

  get connected(): boolean {
    return this.active.connected
  }

  post(msg: Omit<RoomMessage, 'code' | 'role'> & { role?: RoomRole }): void {
    this.active.post(msg)
  }

  onMessage(handler: (m: RoomMessage) => void): void {
    this.handler = handler
    this.active.onMessage(handler)
  }

  close(): void {
    this.active.close()
  }
}

/* ———————————————— the local transport ———————————————— */

/** BroadcastChannel rooms: same origin, same browser, cross-tab. */
class BroadcastTransport implements RoomTransport {
  readonly kind = 'local' as const
  private ch: BroadcastChannel | null
  private handler: ((m: RoomMessage) => void) | null = null

  constructor(
    private readonly code: string,
    private readonly role: RoomRole,
  ) {
    // BROADCAST-GUARD: a browser without BroadcastChannel (or a poisoned
    // constructor) must never crash the room's open handler.
    try {
      this.ch = new BroadcastChannel(`anatolab-classroom-${code}`)
    } catch {
      this.ch = null
    }
    const ch = this.ch
    if (ch != null) {
      ch.onmessage = (ev: MessageEvent<RoomMessage>) => {
        const m = ev.data
        if (m == null || typeof m.kind !== 'string') return
        if (m.code !== this.code) return
        this.handler?.(m)
      }
    }
  }

  get connected(): boolean {
    return this.ch != null
  }

  post(msg: Omit<RoomMessage, 'code' | 'role'> & { role?: RoomRole }): void {
    // the code is stamped HERE — never from caller state
    this.ch?.postMessage({ ...msg, code: this.code, role: this.role } as RoomMessage)
  }

  onMessage(handler: (m: RoomMessage) => void): void {
    this.handler = handler
  }

  close(): void {
    this.ch?.close()
    this.ch = null
  }
}

/* ———————————————— the remote transport ———————————————— */

/** WebSocket relay rooms: real multi-device over the network. The relay
 *  (tools/classroom-relay.mjs) broadcasts every message to the other
 *  sockets joined to the same room code. Reconnects with backoff while the
 *  session is live; on a failed first connect it falls back to the local
 *  transport so the room still opens. */
class WebSocketTransport implements RoomTransport {
  readonly kind = 'remote' as const
  private ws: WebSocket | null = null
  private handler: ((m: RoomMessage) => void) | null = null
  private closedByUs = false
  private attempt = 0
  private alive = true
  private connectedNow = false
  private queue: RoomMessage[] = []
  private heartbeat: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly code: string,
    private readonly role: RoomRole,
    private readonly relay: string,
    private readonly onFallback?: (reason: string) => void,
  ) {
    void this.connect()
  }

  private connect(): void {
    if (!this.alive) return
    const base = this.relay + (this.relay.includes('?') ? '&' : '?')
    const url = `${base}room=${encodeURIComponent(this.code)}&role=${this.role}`
    let ws: WebSocket
    try {
      ws = new WebSocket(url)
    } catch {
      this.fail('websocket constructor threw')
      return
    }
    this.ws = ws
    ws.onopen = () => {
      this.attempt = 0
      this.connectedNow = true
      // flush anything posted before the socket opened
      for (const m of this.queue) this.rawSend(m)
      this.queue = []
      // the heartbeat keeps the relay's presence fresh and lets dead
      // sockets be swept server-side
      this.heartbeat ??= setInterval(() => {
        if (this.alive) this.rawSend({ kind: 'ping', code: this.code, role: this.role })
      }, 15000)
    }
    ws.onmessage = (ev: MessageEvent<string>) => {
      try {
        const m = JSON.parse(ev.data) as RoomMessage
        if (m == null || typeof m.kind !== 'string' || m.code !== this.code) return
        this.handler?.(m)
      } catch {
        /* a malformed frame never kills the room */
      }
    }
    ws.onclose = () => {
      this.connectedNow = false
      if (this.heartbeat) {
        clearInterval(this.heartbeat)
        this.heartbeat = null
      }
      if (!this.alive || this.closedByUs) return
      this.attempt += 1
      if (this.attempt === 1) {
        // the FIRST failed connect means the relay never answered — the
        // room falls back to the local transport (same-browser) instead of
        // dying, with an honest callback so the UI can explain it
        this.fail('relay unreachable')
        return
      }
      // a later drop (relay restart, Wi-Fi blink): reconnect with backoff
      const wait = Math.min(2000 * this.attempt, 15000)
      setTimeout(() => this.connect(), wait)
    }
    ws.onerror = () => {
      /* onclose follows — the reconnect/fallback logic lives there */
    }
  }

  private fail(reason: string): void {
    if (!this.alive) return
    this.alive = false
    this.connectedNow = false
    this.closedByUs = true
    try {
      this.ws?.close()
    } catch {
      /* already dead */
    }
    this.ws = null
    this.onFallback?.(reason)
  }

  get connected(): boolean {
    return this.connectedNow
  }

  post(msg: Omit<RoomMessage, 'code' | 'role'> & { role?: RoomRole }): void {
    if (!this.alive) return
    const full = { ...msg, code: this.code, role: this.role } as RoomMessage
    if (this.ws != null && this.ws.readyState === WebSocket.OPEN) this.rawSend(full)
    // the first attempts may race the handshake — queue, don't drop
    else if (this.ws != null && this.ws.readyState === WebSocket.CONNECTING) this.queue.push(full)
    // dead/absent socket with no reconnect pending: nothing left to do (a
    // failed FIRST connect handed the room to the fallback wrapper)
  }

  private rawSend(m: RoomMessage): void {
    try {
      this.ws?.send(JSON.stringify(m))
    } catch {
      /* best-effort — a dropped message is retried by the protocol */
    }
  }

  onMessage(handler: (m: RoomMessage) => void): void {
    this.handler = handler
  }

  close(): void {
    this.closedByUs = true
    this.alive = false
    if (this.heartbeat) clearInterval(this.heartbeat)
    try {
      this.ws?.close()
    } catch {
      /* already dead */
    }
    this.ws = null
  }
}
