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

// CLASS-WEBRTC: the DTLS data-channel upgrade. The import is VALUE-typed on
// this side only — webrtcTurn.ts consumes this module's types through a
// type-only import, so no runtime cycle exists between the two modules.
import { WebRtcTransport, type TurnConfig } from '@/lib/webrtcTurn'

/** The role a tab plays in a room. 'ghost' is a presenter-privilege variant
 *  that observes invisibly: a ghost's hello carries a `ghost: true` flag, the
 *  presenter-side roster assembly skips its seat, and its laser/pin/race
 *  emissions are disabled in the UI (see ClassroomPage). */
export type RoomRole = 'presenter' | 'follower' | 'ghost'

/** The phases a live session walks (the case engine's own moves). */
export type RoomPhase = 'lobby' | 'brief' | 'localize' | 'reveal' | 'trace' | 'diagnose' | 'done'

/** One message on the room's channel — shared by both transports.
 *  The kinds added by the classroom tools (signal/laser/pin3d/pin3d-clear/
 *  race/breakout) are OPTIONAL in every handler: an older client ignores
 *  any kind it does not know (the relay broadcasts verbatim). */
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
    | 'signal' // WebRTC negotiation: SDP/ICE riding the room's own channel
    | 'laser' // presenter → room: the live 3D laser pointer's structure
    | 'pin3d' // any → room: a shared 3D pin dropped at a structure
    | 'pin3d-clear' // presenter → room: the shared pin board is cleared
    | 'race' // the relay race: presenter state snapshots + follower answers
    | 'breakout' // presenter → room: the breakout plan (assignments + open flag)
    | 'thread' // any → room: one discussion post or reply (session-lived)
    | 'thread-vote' // any → room: one seat toggles its vote on a thread post
    | 'thread-remove' // author or presenter → room: one post (and its replies) is removed
    | 'cmap-node' // any → room: one concept-map node created or moved
    | 'cmap-edge' // any → room: one concept-map edge created
    | 'cmap-clear' // presenter → room: the shared concept map is cleared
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
  /** WebRTC signaling payload (kind 'signal' only): SDP or ICE. */
  signalPayload?: unknown
  /** the lasered structure's sid (kind 'laser'). */
  laserSid?: string
  /** one shared 3D pin (kind 'pin3d'). */
  pin?: SharedPinPayload
  /** the relay race's authoritative snapshot (kind 'race'). */
  race?: RacePayload
  /** a follower's relay-race answer (kind 'race'). */
  raceAnswer?: { id: string; item: number; sid: string }
  /** the breakout plan broadcast (kind 'breakout'). */
  breakouts?: BreakoutPayload
  /** CLASS-GHOST: a ghost seat's hello carries this flag — the presenter-side
   *  roster assembly skips it (invisible observation). */
  ghost?: boolean
  /** one discussion post or reply (kind 'thread'). */
  thread?: ThreadPayload
  /** one seat's vote toggle on a thread post (kind 'thread-vote'). */
  threadVote?: { id: string; seat: string }
  /** one post removal by its author or the presenter (kind 'thread-remove'). */
  threadRemove?: { id: string; seat: string }
  /** the full discussion board a presenter's welcome carries (late joiners). */
  threads?: ThreadPayload[]
  /** one concept-map node created or moved (kind 'cmap-node'). */
  cmapNode?: CmapNodePayload
  /** one concept-map edge created (kind 'cmap-edge'). */
  cmapEdge?: CmapEdgePayload
  /** the full concept map a presenter's welcome carries (late joiners). */
  cmapState?: CmapPayload
  /** CLASS-ACTIVITY: a follower's honest local self-report riding every
   *  hello — this device's own aggregates, nothing more. */
  activity?: SeatActivity
}

/** One shared 3D pin (CLASS-PIN-3D). x/y/z carry the structure's WORLD
 *  position when the stage's SceneManager exposes worldPositionOfSid — the
 *  page fills them at drop time and projects each live pin onto the canvas
 *  through screenProjectionOfSid (see SharedPins' marker overlay). All-zero
 *  coordinates are the legacy shape (an older SceneManager or a projection
 *  miss): such a pin still renders as its focus row — the list remains the
 *  accessible interface either way. */
export interface SharedPinPayload {
  id: string
  sid: string
  x: number
  y: number
  z: number
  color: string
  seat?: string
  at: number
}

/** One discussion post or reply (CLASS-THREAD) — session-lived only: no
 *  server stores it; the PRESENTER rebroadcasts the current list in every
 *  welcome so late joiners see the board, and persists it locally (capped)
 *  for the session's own device. */
export interface ThreadPayload {
  id: string
  /** the structure the post anchors to (optional). */
  sid?: string
  /** the lab/case topic the post anchors to (optional). */
  labTopic?: string
  /** the author's seat name. */
  seat: string
  /** the author's display name (mirrors the seat on this wire). */
  name?: string
  text: string
  at: number
  /** the parent post's id — present on replies only. */
  parentId?: string
  /** the seats that voted this post up (one entry per seat). */
  votes?: string[]
}

/** One concept-map node as it rides the wire (CLASS-CMAP). The creator
 *  colors it with the SAME per-seat palette hash the pins use (pinColorOf),
 *  so a seat keeps one color across pins and map. */
export interface CmapNodePayload {
  id: string
  label: string
  /** the SVG canvas position (0..1 fractions of the board). */
  x: number
  y: number
  color: string
  seat?: string
}

/** One concept-map edge as it rides the wire. */
export interface CmapEdgePayload {
  id: string
  from: string
  to: string
  /** the relation label ('related' for the connect action). */
  kind: string
  seat?: string
}

/** The whole concept map (the welcome's full-state field). */
export interface CmapPayload {
  nodes: CmapNodePayload[]
  edges: CmapEdgePayload[]
}

/** A follower's honest local activity self-report (CLASS-ACTIVITY) — each
 *  follower computes these aggregates from ITS OWN local stores and rides
 *  them on every hello; the presenter's dashboard folds them per seat. */
export interface SeatActivity {
  labsCompleted: number
  casesSeen: number
  /** this device's quiz accuracy, 0..100. */
  quizzesPct: number
  /** the seat's display name (mirrors the seat on this wire). */
  name?: string
}

/** One relay-race team as it rides the wire. */
export interface RaceTeamPayload {
  name: string
  seats: string[]
  score: number
}

/** The relay race's presenter-authoritative snapshot. The TARGET sids
 *  never ride the wire (the answer would leak); only the current item's
 *  display prompt does. */
export interface RacePayload {
  id: string
  phase: 'lobby' | 'running' | 'done'
  teams: RaceTeamPayload[]
  currentItem: number
  turn: { team: number; seat: string } | null
  endsAt: number
  /** the current item's deadline (the turn timer). */
  itemEndsAt?: number
  /** the current item's display prompt (the structure's name). */
  prompt?: string
  /** the queue's length (the item counter the room renders). */
  itemCount?: number
  /** the per-item turn limit, for follower countdowns. */
  limitMs?: number
}

/** The breakout plan as it rides the wire. */
export interface BreakoutPayload {
  open: boolean
  plan: Array<{ room: string; seats: string[] }>
}

/** The one interface both transports share. */
export interface RoomTransport {
  /** 'local' (BroadcastChannel) or 'remote' (WebSocket relay). */
  readonly kind: 'local' | 'remote'
  /** true while the remote socket is open (always true for local). */
  readonly connected: boolean
  /** 'webrtc' while a WebRTC room's messages flow over DTLS data channels,
   *  'ws' while they ride the socket; undefined for plain transports. */
  readonly transport?: 'ws' | 'webrtc'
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
 *  opens it, picks their name and presses Join. CLASS-LINK: an optional
 *  {relayUrl, token} rides the link as encoded `relay` + `token` params —
 *  a guest from ANOTHER institution opens it and their client dials that
 *  relay (with the token the relay's SHA1-handshake gate expects) instead
 *  of guessing a URL. Pure. */
export function buildJoinLink(
  origin: string,
  code: string,
  params?: Record<string, string>,
  opts?: { relayUrl?: string; token?: string },
): string {
  const base = origin.replace(/\/+$/, '')
  const search = new URLSearchParams({ join: code.toUpperCase(), ...params })
  const relay = normalizeRelayUrl(opts?.relayUrl ?? '')
  if (relay.length > 0) search.set('relay', relay)
  if (opts?.token != null && opts.token.length > 0) search.set('token', opts.token)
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
 *  left the page posting into a dead socket — the "fallback" was a lie).
 *
 *  CLASS-WEBRTC: with `preferWebrtc` (and an environment that actually has
 *  RTCPeerConnection) the WebSocket is demoted to the SIGNALING channel —
 *  the presenter and each follower negotiate DTLS data channels over
 *  `signal` messages and RoomMessages then flow end-to-end encrypted,
 *  falling back to the socket per message while a channel is not open
 *  (see src/lib/webrtcTurn.ts for the honest NAT/TURN limits). */
export function openRoomChannel(
  code: string,
  role: RoomRole,
  opts: {
    relayUrl?: string
    onFallback?: (reason: string) => void
    preferWebrtc?: boolean
    turn?: TurnConfig
    seat?: string
    token?: string
  } = {},
): RoomTransport {
  const relay = normalizeRelayUrl(opts.relayUrl ?? '')
  if (relay.length === 0) return new BroadcastTransport(code, role)
  const ws = new RelayWithFallbackTransport(code, role, relay, opts.token, opts.onFallback)
  if (opts.preferWebrtc === true && typeof RTCPeerConnection !== 'undefined') {
    return new WebRtcTransport(
      code,
      role,
      role === 'presenter' ? 'presenter' : opts.seat ?? '',
      ws,
      opts.turn,
    )
  }
  return ws
}

/** The resolved room relay: the manual URL when one is set (the advanced
 *  path — a standalone/VPS relay), the site's own classroom server when
 *  auto-detection finds one (CLASS-RELAY-AUTO — the default, zero-config
 *  multi-device path), or '' for the same-browser channel. */
export type RoomRelayChoice =
  | { mode: 'manual'; url: string }
  | { mode: 'auto'; url: string; info: ClassroomServerInfo }
  | { mode: 'local' }

/** Resolve the relay a NEW room should ride. Precedence: the typed manual
 *  URL wins (an explicit override), then a shared link's encoded relay param
 *  (CLASS-LINK — a guest link from another institution), then the site's own
 *  classroom server, then the same-browser channel. */
export async function resolveRoomRelay(
  manualUrl: string,
  linkParams?: { relay?: string; token?: string },
): Promise<RoomRelayChoice> {
  const manual = normalizeRelayUrl(manualUrl)
  if (manual.length > 0) return { mode: 'manual', url: manual }
  const linked = normalizeRelayUrl(linkParams?.relay ?? '')
  if (linked.length > 0) return { mode: 'manual', url: linked }
  const info = await detectClassroomServer()
  if (info != null) return { mode: 'auto', url: autoRelayUrl(), info }
  return { mode: 'local' }
}

/* —————————————— the presenter-side seat fold (pure) —————————————— */

/** Fold ONE incoming hello into the presenter's live seat list. A ghost's
 *  hello (CLASS-GHOST) is roster-INVISIBLE: its seat never joins the list
 *  (and so never bumps the room's seat count) — the presenter still answers
 *  it with a full welcome so the ghost receives the state. An empty seat
 *  never lands either. Pure. */
export function FoldHelloIntoStudents(
  students: ReadonlyArray<string>,
  hello: { seat?: string; ghost?: boolean },
): string[] {
  const seat = hello.seat ?? ''
  if (seat.length === 0 || hello.ghost === true) return [...students]
  if (students.includes(seat)) return [...students]
  return [...students, seat]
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
    token?: string,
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
    }, token)
  }

  get kind(): 'local' | 'remote' {
    return this.active.kind
  }

  get transport(): 'ws' | 'webrtc' {
    return this.active.transport ?? 'ws'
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
  /** the socket path is the WebSocket relay itself. */
  readonly transport = 'ws' as const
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
    private readonly token?: string,
  ) {
    void this.connect()
  }

  private connect(): void {
    if (!this.alive) return
    const base = this.relay + (this.relay.includes('?') ? '&' : '?')
    // CLASS-LINK: the relay's token gate (a SHA1-handshake server created
    // with a token refuses any socket whose ?token= mismatches); a ghost or
    // linked-institution relay may carry one, so it rides every dial.
    const tokenParam =
      this.token != null && this.token.length > 0 ? `&token=${encodeURIComponent(this.token)}` : ''
    const url = `${base}room=${encodeURIComponent(this.code)}&role=${this.role}${tokenParam}`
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
