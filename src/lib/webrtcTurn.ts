/**
 * webrtcTurn.ts — TURN/STUN configuration + the WebRTC room transport
 * (CLASS-WEBRTC): a DTLS-encrypted RTCDataChannel that carries the SAME
 * RoomMessage JSON as the WebSocket relay, with the relay itself demoted to
 * the signaling channel.
 *
 * Why this exists: the room's WebSocket path is honest but relayed — every
 * message transits the classroom server. When the instructor enables the
 * WebRTC transport (opt-in), the presenter and each follower negotiate a
 * direct RTCDataChannel; the messages between them are then end-to-end
 * encrypted by DTLS and never touch the relay. The relay stays connected
 * anyway: it carries the SDP/ICE `signal` messages during negotiation and
 * remains the fallback path whenever a data channel is not open.
 *
 * Honest limits (stated in the UI too):
 *  - without a TURN server, peers behind strict symmetric NATs cannot hole
 *    punch each other — those rooms keep riding the WebSocket relay (the
 *    transport falls back per-message, so the room never breaks);
 *  - the DIRECT profile (P2pIceServers) requests no ICE servers at all:
 *    only local host/mDNS candidates are gathered, so same-LAN pairs
 *    connect directly (offline-first) while WAN pairs behind strict NATs
 *    stay on the socket — TURN remains the strict-NAT answer, honestly;
 *  - the live RTCPeerConnection path cannot run inside vitest — everything
 *    pure (message framing, the negotiation state machine, the ICE config)
 *    is exported and tested; the transport itself is feature-detected on
 *    `typeof RTCPeerConnection !== 'undefined'`.
 */

import type { RoomMessage, RoomRole, RoomTransport } from "@/lib/classroomTransport"

// ——— the TURN/STUN configuration ——————————————————————————————————————

/** The classroom's ICE configuration. Defaults are EMPTY — WebRTC is
 *  opt-in; an empty config means "never request ICE at all". */
export interface TurnConfig {
  /** TURN or STUN urls (turn:/turns:/stun:/stuns:). */
  urls: string[]
  username?: string
  credential?: string
  /** whether rooms should PREFER the WebRTC transport — persisted with the
   *  rest of the config under the same key, false by default (opt-in). */
  enabled?: boolean
  /** the connectivity profile the settings panel picked (CLASS-P2P):
   *  "direct" (no ICE servers — LAN/offline-first host + mDNS candidates),
   *  "stun" (the public STUN default — works across most NATs), or "turn"
   *  (the user-hosted TURN relay — the strict-NAT answer). Absent reads as
   *  the legacy derivation (see TurnProfileOf). */
  mode?: "direct" | "stun" | "turn"
}

/** The localStorage key the ICE configuration persists under. */
const TURN_KEY = "al-classroom-turn"

/** The public STUN default every WebRTC room gets (only requested when
 *  WebRTC itself is enabled — a local room never touches the network). */
export const DEFAULT_STUN = "stun:stun.l.google.com:19302"

/** Read the stored ICE configuration (a missing/corrupted store reads as
 *  the disabled empty default — WebRTC stays opt-in). */
export function readTurnConfig(): TurnConfig {
  try {
    const raw = localStorage.getItem(TURN_KEY)
    if (!raw) return { urls: [], enabled: false }
    const parsed = JSON.parse(raw) as TurnConfig
    if (parsed == null || typeof parsed !== "object" || !Array.isArray(parsed.urls)) {
      return { urls: [], enabled: false }
    }
    return {
      urls: parsed.urls.filter((u) => typeof u === "string" && u.length > 0),
      username: typeof parsed.username === "string" ? parsed.username : undefined,
      credential: typeof parsed.credential === "string" ? parsed.credential : undefined,
      enabled: parsed.enabled === true,
      mode: parsed.mode === "direct" || parsed.mode === "stun" || parsed.mode === "turn" ? parsed.mode : undefined,
    }
  } catch {
    return { urls: [], enabled: false }
  }
}

/** Persist (or clear with empty urls) the ICE configuration. */
export function saveTurnConfig(cfg: TurnConfig): void {
  try {
    if (cfg.urls.length === 0 && cfg.enabled !== true) localStorage.removeItem(TURN_KEY)
    else localStorage.setItem(TURN_KEY, JSON.stringify(cfg))
  } catch {
    /* private mode — the configuration lives for this session only */
  }
}

// ——— the connectivity profiles (CLASS-P2P) ——————————————————————————

/** The connectivity profile a WebRTC room dials with. */
export type TurnProfile = "turn" | "stun-only" | "direct"

/** The NO-TURN ICE configuration (Known Issue 2): an EMPTY server list —
 *  the browser then gathers only local host candidates (mDNS-obfuscated
 *  by modern browsers by default), so same-LAN pairs connect DIRECTLY with
 *  no server round trip at all. Honest limit: WAN pairs behind strict
 *  symmetric NATs cannot hole punch with host candidates alone — those
 *  pairs stay on the socket (or a user-hosted TURN). Pure. */
export function P2pIceServers(): Array<{ urls: string[] }> {
  return []
}

/** The profile a stored config resolves to (pure, tested):
 *  - any turn:/turns: url → "turn" (the user-hosted relay — strict NATs);
 *  - an explicit mode, else any stun url, else enabled → "stun-only"
 *    (the public STUN default — most NATs);
 *  - an absent/disabled config → "direct" (the pure-local floor: host +
 *    mDNS candidates, no ICE server contacted at all). */
export function TurnProfileOf(config?: TurnConfig): TurnProfile {
  const urls = config?.urls ?? []
  if (urls.some((u) => /^(turn|turns):/.test(u))) return "turn"
  if (config?.mode === "direct") return "direct"
  if (config?.mode === "turn") return "turn"
  if (config?.mode === "stun") return "stun-only"
  if (config?.enabled === true || urls.some((u) => /^(stun|stuns):/.test(u))) return "stun-only"
  return "direct"
}

/** The ICE servers a WebRTC room dials: the configured TURN/STUN urls
 *  (credentials attached when present) plus the public STUN default. The
 *  DIRECT profile short-circuits to P2pIceServers() — not even the public
 *  STUN is contacted (offline-first). Pure. */
export function iceServersOf(turn?: TurnConfig): Array<{ urls: string[]; username?: string; credential?: string }> {
  if (turn?.mode === "direct") return P2pIceServers()
  const out: Array<{ urls: string[]; username?: string; credential?: string }> = []
  const urls = (turn?.urls ?? []).filter((u) => /^(turn|turns|stun|stuns):/.test(u))
  if (urls.length > 0) {
    out.push({
      urls,
      ...(turn?.username != null && turn.username.length > 0 ? { username: turn.username } : {}),
      ...(turn?.credential != null && turn.credential.length > 0 ? { credential: turn.credential } : {}),
    })
  }
  out.push({ urls: [DEFAULT_STUN] })
  return out
}

/** The full RTCConfiguration a WebRTC room constructs: the profile's ICE
 *  servers plus an iceCandidatePoolSize of 0 (no pre-allocated candidates —
 *  the direct profile stays a pure local gather). Pure. */
export function RtcConfigOf(
  turn?: TurnConfig,
): { iceServers: Array<{ urls: string[]; username?: string; credential?: string }>; iceCandidatePoolSize: number } {
  return { iceServers: iceServersOf(turn), iceCandidatePoolSize: 0 }
}

// ——— the data-channel framing ——————————————————————————————————————————

/** Serialize one RoomMessage for the data channel (JSON, one message per
 *  string frame — the channel is ordered and reliable, so this is a byte
 *  for byte JSON copy of the relay's own wire format). Pure. */
export function encodeChannelMessage(msg: RoomMessage): string {
  return JSON.stringify(msg)
}

/** Parse one data-channel frame back into a RoomMessage for the given
 *  room; a malformed frame or a foreign room code reads as null (a broken
 *  frame never crashes the room). Pure. */
export function parseChannelMessage(text: string, code: string): RoomMessage | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return null
  }
  if (parsed == null || typeof parsed !== "object") return null
  const m = parsed as RoomMessage
  if (typeof m.kind !== "string" || m.code !== code) return null
  return m
}

// ——— the negotiation state machine (pure) ————————————————————————————

/** One peer link's negotiation state. */
export type LinkState = "idle" | "dialing" | "answering" | "open" | "closed" | "failed"

/** The events that move a link. */
export type LinkEvent = "ready" | "offer" | "answer" | "open" | "close"

/** The deterministic core of the pairing protocol: the presenter dials the
 *  first follower that announces `ready` (idle → dialing), the follower
 *  answers an incoming offer (idle → answering), and either side lands in
 *  `open` when its data channel connects. A drop closes the link for
 *  renegotiation (closed → dialing on the next ready); the link tolerates
 *  TWO re-dials before it fails permanently — the pair then rides the
 *  WebSocket. Pure. */
export function nextLinkState(state: LinkState, ev: LinkEvent, renegotiations: number): LinkState {
  switch (state) {
    case "idle":
      if (ev === "ready") return "dialing"
      if (ev === "offer") return "answering"
      return state
    case "dialing":
      if (ev === "answer") return "open"
      if (ev === "close") return "closed"
      return state
    case "answering":
      if (ev === "open") return "open"
      if (ev === "close") return "closed"
      return state
    case "open":
      if (ev === "close") return "closed"
      return state
    case "closed":
      // two renegotiations: the next two readies re-dial; after that the
      // link has failed for good and the socket carries the pair
      if (ev === "ready") return renegotiations >= 2 ? "failed" : "dialing"
      if (ev === "close") return "failed"
      return state
    case "failed":
      return state
  }
}

// ——— the signaling payloads (they ride the 'signal' message kind) ——————

/** One signaling envelope exchanged over the room's own channel. */
export interface SignalPayload {
  t: "ready" | "offer" | "answer" | "ice"
  /** the announcing side's seat ('presenter' for the presenter). */
  from: string
  sdp?: string
  candidate?: unknown
}

/** Build the 'signal' RoomMessage that carries one signaling envelope to a
 *  peer seat. Pure. */
export function makeSignal(
  code: string,
  role: RoomRole,
  toSeat: string,
  payload: SignalPayload,
): RoomMessage {
  return { kind: "signal", code, role, seat: toSeat, signalPayload: payload, at: Date.now() }
}

// ——— the live transport (feature-detected) ————————————————————————————

/** One negotiated peer: the RTCPeerConnection, its data channel, and how
 *  far the link state machine has travelled. */
interface PeerCtx {
  seat: string
  pc: RTCPeerConnection
  dc: RTCDataChannel | null
  state: LinkState
  /** how many times this seat's link has been re-dialled after a drop. */
  renegotiations: number
}

/** Whether this environment can open RTCPeerConnections at all. */
export function webrtcAvailable(): boolean {
  return typeof RTCPeerConnection !== "undefined"
}

/**
 * WebRtcTransport — a RoomTransport upgrade that rides DTLS data channels
 * between the presenter and the followers, with the room's own channel
 * (the WebSocket relay) demoted to the signaling + fallback path.
 *
 * The pairing is a star: the presenter dials EVERY follower that announces
 * readiness; a follower pairs with the presenter only. `post()` sends over
 * the data channels when EVERY known remote peer has an open channel (the
 * room is then fully E2E) and over the socket otherwise — a message is
 * never delivered twice. The presenter re-broadcasts anything a follower
 * sends over its channel to the rest of the room, preserving the relay's
 * broadcast semantics. On a channel drop the link renegotiates once, then
 * the pair stays on the socket.
 */
export class WebRtcTransport implements RoomTransport {
  readonly kind = "remote" as const
  private handler: ((m: RoomMessage) => void) | null = null
  private readonly peers = new Map<string, PeerCtx>()
  /** remote seats this side has heard on the room (the fan-out set). */
  private readonly known = new Set<string>()
  private closedByUs = false
  private readyTimer: ReturnType<typeof setInterval> | null = null

  constructor(
    private readonly code: string,
    private readonly role: RoomRole,
    private readonly mySeat: string,
    private readonly ws: RoomTransport,
    private readonly turn?: TurnConfig,
  ) {
    // the socket stays connected: it is the signaling channel AND the
    // fallback path. Signals are intercepted before the room handler.
    this.ws.onMessage((m) => this.onUnderlyingMessage(m))
    // a follower announces itself until its presenter channel opens (the
    // presenter answers each ready with an offer; see onSignal below)
    if (this.role === "follower") {
      this.readyTimer = setInterval(() => {
        if (this.closedByUs || this.presenterOpen()) return
        this.sendSignal("presenter", { t: "ready", from: this.mySeat })
      }, 3000)
    }
  }

  /** 'webrtc' while the room's messages flow over DTLS; 'ws' otherwise. */
  get transport(): "ws" | "webrtc" {
    return this.allPeersOnChannels() ? "webrtc" : "ws"
  }

  /** true while the socket OR at least one data channel is alive. */
  get connected(): boolean {
    return this.ws.connected || [...this.peers.values()].some((p) => p.dc?.readyState === "open")
  }

  post(msg: Omit<RoomMessage, "code" | "role"> & { role?: RoomRole }): void {
    if (this.closedByUs) return
    const full = { ...msg, code: this.code, role: this.role } as RoomMessage
    if (this.allPeersOnChannels()) {
      // every known peer is on a channel: broadcast E2E, one copy each
      for (const p of this.peers.values()) this.channelSend(p, full)
      return
    }
    // mid-transition or unpaired: the socket carries everyone (no message
    // is ever sent over both paths — a peer would read it twice)
    this.ws.post(full)
  }

  onMessage(handler: (m: RoomMessage) => void): void {
    this.handler = handler
  }

  close(): void {
    this.closedByUs = true
    if (this.readyTimer) clearInterval(this.readyTimer)
    this.readyTimer = null
    for (const p of this.peers.values()) {
      try {
        p.dc?.close()
      } catch {
        /* already gone */
      }
      try {
        p.pc.close()
      } catch {
        /* already gone */
      }
    }
    this.peers.clear()
    this.ws.close()
  }

  // ——— the underlying (signaling) channel ——————————————————————————

  private onUnderlyingMessage(m: RoomMessage): void {
    if (m.code !== this.code) return
    if (m.kind === "signal") {
      this.onSignal(m)
      return
    }
    // remember the remote peers this room actually has — the fan-out set
    // decides between the E2E path and the socket path
    if (m.seat != null && m.seat.length > 0 && m.seat !== this.mySeat) this.known.add(m.seat)
    if (m.role != null && m.role !== this.role && this.role === "follower") this.known.add("presenter")
    this.handler?.(m)
  }

  private onSignal(m: RoomMessage): void {
    const payload = m.signalPayload as SignalPayload | undefined
    if (payload == null || typeof payload !== "object" || typeof payload.t !== "string") return
    const from = typeof payload.from === "string" && payload.from.length > 0 ? payload.from : m.seat ?? ""
    if (from.length === 0 || from === this.mySeat) return
    // a follower only ever pairs with the presenter — offers addressed to
    // ANOTHER follower (or to the presenter seat) are not for this side
    const addressedToMe = m.seat === this.mySeat || m.seat === "presenter"
    switch (payload.t) {
      case "ready":
        if (this.role !== "presenter") return
        this.known.add(from)
        void this.dial(from)
        return
      case "offer":
        if (this.role !== "follower" || !addressedToMe) return
        this.known.add("presenter")
        void this.answer(from, payload)
        return
      case "answer":
        if (this.role !== "presenter") return
        void this.acceptAnswer(from, payload)
        return
      case "ice":
        if (!addressedToMe) return
        void this.addIce(from, payload.candidate)
        return
    }
  }

  private async dial(seat: string): Promise<void> {
    const existing = this.peers.get(seat)
    // the renegotiation cap: two re-dials per dropped link, then the socket
    if (existing != null && existing.state === "open") return
    if (existing != null && existing.renegotiations >= 2 && existing.state !== "closed") return
    try {
      await this.teardown(seat)
      const pc = new RTCPeerConnection(RtcConfigOf(this.turn))
      const ctx: PeerCtx = {
        seat,
        pc,
        dc: null,
        state: nextLinkState("idle", "ready", existing?.renegotiations ?? 0),
        renegotiations: (existing?.renegotiations ?? 0) + 1,
      }
      this.peers.set(seat, ctx)
      const dc = pc.createDataChannel("anatolab-classroom", { ordered: true })
      this.wireChannel(ctx, dc)
      pc.onicecandidate = (ev) => {
        if (ev.candidate != null) this.sendSignal(seat, { t: "ice", from: this.mySeat, candidate: ev.candidate.toJSON() })
      }
      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)
      this.sendSignal(seat, { t: "offer", from: this.mySeat, sdp: pc.localDescription?.sdp ?? "" })
    } catch {
      // a failed dial leaves the pair on the socket — never crash the room
      await this.teardown(seat)
    }
  }

  private async answer(seat: string, payload: SignalPayload): Promise<void> {
    if (payload.sdp == null || payload.sdp.length === 0) return
    const existing = this.peers.get(seat)
    if (existing?.state === "open") return
    try {
      await this.teardown(seat)
      const pc = new RTCPeerConnection(RtcConfigOf(this.turn))
      const ctx: PeerCtx = { seat, pc, dc: null, state: "answering", renegotiations: 0 }
      this.peers.set(seat, ctx)
      pc.ondatachannel = (ev) => this.wireChannel(ctx, ev.channel)
      pc.onicecandidate = (ev) => {
        if (ev.candidate != null) this.sendSignal(seat, { t: "ice", from: this.mySeat, candidate: ev.candidate.toJSON() })
      }
      await pc.setRemoteDescription({ type: "offer", sdp: payload.sdp })
      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)
      this.sendSignal(seat, { t: "answer", from: this.mySeat, sdp: pc.localDescription?.sdp ?? "" })
    } catch {
      await this.teardown(seat)
    }
  }

  private async acceptAnswer(seat: string, payload: SignalPayload): Promise<void> {
    const ctx = this.peers.get(seat)
    if (ctx == null || payload.sdp == null || payload.sdp.length === 0) return
    try {
      await ctx.pc.setRemoteDescription({ type: "answer", sdp: payload.sdp })
      ctx.state = nextLinkState(ctx.state, "answer", ctx.renegotiations)
    } catch {
      /* a malformed answer leaves the link dialing — the socket carries */
    }
  }

  private async addIce(seat: string, candidate: unknown): Promise<void> {
    const ctx = this.peers.get(seat)
    if (ctx == null || candidate == null) return
    try {
      await ctx.pc.addIceCandidate(candidate as RTCIceCandidateInit)
    } catch {
      /* a stale candidate is dropped — ICE keeps trying the rest */
    }
  }

  private wireChannel(ctx: PeerCtx, dc: RTCDataChannel): void {
    ctx.dc = dc
    dc.onopen = () => {
      ctx.state = nextLinkState(ctx.state, "open", ctx.renegotiations)
    }
    dc.onmessage = (ev) => {
      const m = parseChannelMessage(String(ev.data), this.code)
      if (m == null) return
      if (this.role === "presenter") {
        // the presenter is the star's hub: re-broadcast the follower's
        // message to the rest of the room exactly like the relay would
        if (this.allPeersOnChannels()) {
          for (const other of this.peers.values()) {
            if (other !== ctx) this.channelSend(other, m)
          }
        } else {
          this.ws.post(m)
        }
      }
      this.handler?.(m)
    }
    dc.onclose = () => {
      ctx.state = nextLinkState(ctx.state, "close", ctx.renegotiations)
      // the room instantly falls back to the socket for every post (the
      // all-peers-connected check fails); the next `ready` re-dials once
      this.handler?.({ kind: "bye", code: this.code, role: this.role, seat: ctx.seat, at: Date.now() })
    }
  }

  private channelSend(ctx: PeerCtx, m: RoomMessage): void {
    if (ctx.dc?.readyState !== "open") return
    try {
      ctx.dc.send(encodeChannelMessage(m))
    } catch {
      /* a dropped frame is retried by the protocol's own beats */
    }
  }

  private sendSignal(toSeat: string, payload: SignalPayload): void {
    if (this.closedByUs) return
    this.ws.post(makeSignal(this.code, this.role, toSeat, payload))
  }

  private presenterOpen(): boolean {
    if (this.role !== "follower") return false
    const p = this.peers.get("presenter")
    return p?.dc?.readyState === "open"
  }

  /** every known remote peer has an open data channel (and there is at
   *  least one) — the moment the room's posts can ride DTLS end to end. */
  private allPeersOnChannels(): boolean {
    if (this.known.size === 0) return false
    for (const seat of this.known) {
      const p = this.peers.get(seat)
      if (p?.dc?.readyState !== "open") return false
    }
    return true
  }

  private async teardown(seat: string): Promise<void> {
    const ctx = this.peers.get(seat)
    if (ctx == null) return
    try {
      ctx.dc?.close()
    } catch {
      /* already gone */
    }
    try {
      ctx.pc.close()
    } catch {
      /* already gone */
    }
    this.peers.delete(seat)
  }
}
