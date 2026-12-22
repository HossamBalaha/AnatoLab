/**
 * classroom-p2p.spec.ts — CLASS-P2P (Known Issue 2): the no-TURN direct
 * P2P path and the renegotiation budget. P2pIceServers is the EMPTY ICE
 * configuration (pure local host + mDNS candidates — no server round trip
 * at all), TurnProfileOf maps a stored config to its connectivity profile,
 * iceServersOf honors the direct mode (not even the public STUN), and
 * nextLinkState tolerates TWO re-dials before the pair rides the socket.
 */
import { describe, expect, it } from "vitest"
import {
  DEFAULT_STUN, P2pIceServers, RtcConfigOf, TurnProfileOf, iceServersOf, nextLinkState,
} from "@/lib/webrtcTurn"

describe("P2pIceServers (the no-TURN direct path)", () => {
  it("is the EMPTY server list — no ICE server is contacted at all", () => {
    expect(P2pIceServers()).toEqual([])
    expect(P2pIceServers()).toHaveLength(0)
  })
})

describe("TurnProfileOf (the connectivity profile map)", () => {
  it("maps explicit modes first", () => {
    expect(TurnProfileOf({ urls: [], mode: "direct" })).toBe("direct")
    expect(TurnProfileOf({ urls: [], mode: "stun" })).toBe("stun-only")
    expect(TurnProfileOf({ urls: [], mode: "turn" })).toBe("turn")
  })

  it("derives legacy configs from their urls and enable flag", () => {
    expect(TurnProfileOf({ urls: ["turn:turn.example.org:3478"] })).toBe("turn")
    expect(TurnProfileOf({ urls: ["stun:stun.example.org:3478"] })).toBe("stun-only")
    expect(TurnProfileOf({ urls: [], enabled: true })).toBe("stun-only")
    // an absent/disabled config is the pure-local floor
    expect(TurnProfileOf({ urls: [], enabled: false })).toBe("direct")
    expect(TurnProfileOf(undefined)).toBe("direct")
  })

  it("a turn: url outranks a mode that disagrees (the urls are what dial out)", () => {
    expect(TurnProfileOf({ urls: ["turn:turn.example.org:3478"], mode: "stun" })).toBe("turn")
  })
})

describe("iceServersOf (the profile → ICE servers mapping)", () => {
  it("the direct profile short-circuits to P2pIceServers — even the public STUN stays untouched", () => {
    expect(iceServersOf({ urls: ["stun:stun.example.org"], enabled: true, mode: "direct" })).toEqual([])
    expect(iceServersOf({ urls: [], mode: "direct" })).toEqual(P2pIceServers())
  })

  it("the legacy behavior holds for configs without a mode (urls + the public STUN default)", () => {
    const servers = iceServersOf({
      urls: ["turn:turn.example.org:3478"],
      username: "u",
      credential: "p",
      enabled: true,
    })
    expect(servers[0]).toEqual({ urls: ["turn:turn.example.org:3478"], username: "u", credential: "p" })
    expect(servers[1]).toEqual({ urls: [DEFAULT_STUN] })
    // an enabled empty config still dials the public STUN default
    expect(iceServersOf({ urls: [], enabled: true })).toEqual([{ urls: [DEFAULT_STUN] }])
  })
})

describe("RtcConfigOf (the full RTC configuration)", () => {
  it("direct: no ICE servers and an iceCandidatePoolSize of 0 (a pure local gather)", () => {
    const cfg = RtcConfigOf({ urls: [], mode: "direct" })
    expect(cfg.iceServers).toEqual([])
    expect(cfg.iceCandidatePoolSize).toBe(0)
  })

  it("stun: the public default rides with the same zero pool", () => {
    const cfg = RtcConfigOf({ urls: [], enabled: true })
    expect(cfg.iceServers).toEqual([{ urls: [DEFAULT_STUN] }])
    expect(cfg.iceCandidatePoolSize).toBe(0)
  })
})

describe("nextLinkState (two renegotiations, then the socket carries)", () => {
  it("the happy pairing: idle → dialing → open", () => {
    expect(nextLinkState("idle", "ready", 0)).toBe("dialing")
    expect(nextLinkState("dialing", "answer", 1)).toBe("open")
  })
  it("the follower side: idle → answering → open", () => {
    expect(nextLinkState("idle", "offer", 0)).toBe("answering")
    expect(nextLinkState("answering", "open", 0)).toBe("open")
  })
  it("a drop closes the link for renegotiation", () => {
    expect(nextLinkState("open", "close", 1)).toBe("closed")
    expect(nextLinkState("dialing", "close", 1)).toBe("closed")
  })

  it("the renegotiation table: TWO re-dials are tolerated, the third fails the link", () => {
    // after the FIRST dial (renegotiations = 1), a drop + ready re-dials
    expect(nextLinkState("closed", "ready", 1)).toBe("dialing")
    // after the SECOND dial (renegotiations = 2), the next ready fails it
    expect(nextLinkState("closed", "ready", 2)).toBe("failed")
    // a close while closed (a second drop without a ready) fails it too
    expect(nextLinkState("closed", "close", 1)).toBe("failed")
  })

  it("a fresh link (renegotiations = 0) still re-dials from closed", () => {
    expect(nextLinkState("closed", "ready", 0)).toBe("dialing")
  })

  it("failed is terminal — no event revives it", () => {
    expect(nextLinkState("failed", "ready", 2)).toBe("failed")
    expect(nextLinkState("failed", "offer", 2)).toBe("failed")
  })

  it("irrelevant events leave every state untouched", () => {
    expect(nextLinkState("idle", "open", 0)).toBe("idle")
    expect(nextLinkState("open", "answer", 1)).toBe("open")
    expect(nextLinkState("open", "offer", 1)).toBe("open")
  })
})
