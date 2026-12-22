import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeFetchStub, type FetchCall } from "./helpers/fetchStub"
import { WebDavBasicAuth, WebDavDelete, WebDavGet, WebDavMkcol, WebDavPut, WebDavError } from "@/lib/webDav"

/**
 * webdav.spec.ts — the sync transport's headless contract (SYNC-E2E): the
 * UTF-8-safe Basic header (non-Latin passwords survive the base64 step),
 * the URL + method + header shape of every verb, the 404 → null GET
 * contract, the 405-already-exists MKCOL tolerance, the honest error
 * typing (status 0 = never reached) and the 15 s abort.
 */

/** The test credentials (a non-Latin password exercises the UTF-8 path). */
const URL_ = "https://dav.example.org/me/anatolab-sync.bin"
const USER = "student"
const PASS = "ContraseñaΩ-夜"

describe("WebDavBasicAuth — UTF-8 before base64", () => {
  it("encodes the classic ascii pair", () => {
    expect(WebDavBasicAuth("user", "pass")).toBe(`Basic ${btoa("user:pass")}`)
  })

  it("encodes non-Latin credentials as UTF-8 bytes (never latin-1 garbage)", () => {
    const header = WebDavBasicAuth(USER, PASS)
    expect(header.startsWith("Basic ")).toBe(true)
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(header.slice("Basic ".length)), (c) => c.charCodeAt(0)),
    )
    expect(decoded).toBe(`${USER}:${PASS}`)
  })
})

describe("the verbs against a stubbed server", () => {
  let calls: FetchCall[]

  beforeEach(() => {
    calls = []
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("GET answers the bytes, null on 404, and a typed error on 500", async () => {
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 200, bytes: new Uint8Array([1, 2, 3, 4]) }))
    const bytes = await WebDavGet(URL_, USER, PASS)
    expect(bytes != null && [...bytes!]).toEqual([1, 2, 3, 4])
    expect(calls[0].init.method).toBe("GET")
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe(WebDavBasicAuth(USER, PASS))

    calls.length = 0
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 404 }))
    expect(await WebDavGet(URL_, USER, PASS)).toBeNull()

    calls.length = 0
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 500 }))
    await expect(WebDavGet(URL_, USER, PASS)).rejects.toMatchObject({ status: 500 })
  })

  it("PUT sends the octet-stream body with the Basic header", async () => {
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 201 }))
    const res = await WebDavPut(URL_, USER, PASS, new Uint8Array([9, 8, 7]))
    expect(res.ok).toBe(true)
    expect(res.status).toBe(201)
    expect(calls[0].init.method).toBe("PUT")
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers["content-type"]).toBe("application/octet-stream")
    expect(headers.authorization).toBe(WebDavBasicAuth(USER, PASS))
  })

  it("MKCOL accepts created and already-exists, refuses everything else", async () => {
    for (const status of [201, 200, 405]) {
      calls.length = 0
      vi.stubGlobal("fetch", makeFetchStub(calls, { status }))
      const res = await WebDavMkcol("https://dav.example.org/me/", USER, PASS)
      expect(res.ok).toBe(true)
      expect(calls[0].init.method).toBe("MKCOL")
    }
    calls.length = 0
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 403 }))
    await expect(WebDavMkcol("https://dav.example.org/me/", USER, PASS)).rejects.toMatchObject({ status: 403 })
  })

  it("DELETE treats a missing resource as done", async () => {
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 404 }))
    const res = await WebDavDelete(URL_, USER, PASS)
    expect(res.ok).toBe(true)
    expect(calls[0].init.method).toBe("DELETE")
    calls.length = 0
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 500 }))
    await expect(WebDavDelete(URL_, USER, PASS)).rejects.toBeInstanceOf(WebDavError)
  })

  it("a stalled server answers status 0 with the honest timeout message", async () => {
    vi.useFakeTimers()
    vi.stubGlobal("fetch", makeFetchStub(calls, { hang: true }))
    const pending = WebDavPut(URL_, USER, PASS, new Uint8Array([1]))
    // attach the rejection handler BEFORE the timers advance — otherwise the
    // promise rejects unhandled for one tick and the suite reports noise
    const expectation = expect(pending).rejects.toMatchObject({ status: 0 })
    await vi.advanceTimersByTimeAsync(15_500)
    await expectation
  })

  it("a refused connection answers status 0 with the honest network message", async () => {
    vi.stubGlobal(
      "fetch",
      (async () => {
        throw new TypeError("fetch failed")
      }) as unknown as typeof fetch,
    )
    await expect(WebDavGet(URL_, USER, PASS)).rejects.toMatchObject({ status: 0 })
  })
})
