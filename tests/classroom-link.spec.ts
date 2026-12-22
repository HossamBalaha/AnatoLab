/**
 * classroom-link.spec.ts — CLASS-LINK: cross-institution linking. The join
 * link builder carries an optional relay URL + token as encoded query
 * params (a guest from another institution opens it and dials that relay,
 * with the token its SHA1-handshake gate expects), and the relay
 * resolution honors the link's relay with the typed manual URL winning.
 */
import { describe, expect, it } from "vitest"
import {
  buildJoinLink, normalizeRelayUrl, resolveRoomRelay,
} from "@/lib/classroomTransport"

describe("buildJoinLink (the guest link shape)", () => {
  it("keeps building the plain link when no relay rides it", () => {
    expect(buildJoinLink("http://192.168.1.20:3000", "ab12cd")).toBe(
      "http://192.168.1.20:3000/#/classroom?join=AB12CD",
    )
  })

  it("carries the relay URL + token as encoded query params", () => {
    const link = buildJoinLink("https://site.example", "AB12CD", undefined, {
      relayUrl: "ws://relay.institution.example:8787",
      token: "gate-42",
    })
    const url = new URL(link.replace("/#/", "/"))
    expect(url.searchParams.get("join")).toBe("AB12CD")
    expect(url.searchParams.get("relay")).toBe("ws://relay.institution.example:8787")
    expect(url.searchParams.get("token")).toBe("gate-42")
    expect(link).toBe(
      "https://site.example/#/classroom?join=AB12CD&relay=ws%3A%2F%2Frelay.institution.example%3A8787&token=gate-42",
    )
  })

  it("normalizes the relay before it rides the link (an http:// paste upgrades to ws://)", () => {
    const link = buildJoinLink("https://site.example", "AB12CD", undefined, {
      relayUrl: "http://relay.example:8787",
    })
    expect(link).toContain("relay=ws%3A%2F%2Frelay.example%3A8787")
    // an unusable relay never rides the link at all
    expect(buildJoinLink("https://site.example", "AB12CD", undefined, { relayUrl: "not a url" })).toBe(
      "https://site.example/#/classroom?join=AB12CD",
    )
  })

  it("an empty token never rides the link", () => {
    const link = buildJoinLink("https://site.example", "AB12CD", undefined, { relayUrl: "ws://r:1", token: "" })
    expect(link).not.toContain("token=")
  })

  it("extra params still merge with the relay params", () => {
    const link = buildJoinLink("https://site.example", "xy99zz", { lang: "fr" }, { relayUrl: "ws://r:1" })
    expect(link).toContain("join=XY99ZZ&lang=fr&relay=ws%3A%2F%2Fr%3A1")
  })
})

describe("resolveRoomRelay (the link's relay + the manual precedence)", () => {
  it("the typed manual URL wins over the link's relay param", async () => {
    const choice = await resolveRoomRelay("ws://typed.example:8787", {
      relay: "ws://linked.example:8787",
      token: "tok",
    })
    expect(choice).toEqual({ mode: "manual", url: "ws://typed.example:8787" })
  })

  it("the link's relay wins when nothing is typed (the guest-link dial)", async () => {
    const choice = await resolveRoomRelay("", { relay: "ws://linked.example:8787", token: "tok" })
    expect(choice).toEqual({ mode: "manual", url: "ws://linked.example:8787" })
  })

  it("a link carrying an http:// relay upgrades it before dialing", async () => {
    const choice = await resolveRoomRelay("", { relay: "http://linked.example:8787" })
    expect(choice).toEqual({ mode: "manual", url: "ws://linked.example:8787" })
  })

  it("an unusable link relay falls through (node has no site server: local)", async () => {
    const choice = await resolveRoomRelay("", { relay: "not a url" })
    expect(choice.mode).toBe("local")
  })

  it("no manual, no link, no site server — the same-browser channel", async () => {
    const choice = await resolveRoomRelay("")
    expect(choice).toEqual({ mode: "local" })
  })

  it("the token normalizes nothing (it rides the dial verbatim, per the relay's own gate)", () => {
    // the token is opaque to the client — the SHA1-handshake relay checks it
    expect(normalizeRelayUrl("")).toBe("")
    expect(normalizeRelayUrl("wss://standalone.example/classroom-relay")).toBe(
      "wss://standalone.example/classroom-relay",
    )
  })
})
