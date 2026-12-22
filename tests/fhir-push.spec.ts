import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { makeFetchStub, type FetchCall } from "./helpers/fetchStub"

/**
 * fhir-push.spec.ts — the user-authorized FHIR push (EXPORT-FHIR-PUSH):
 * the honest POST shape (URL normalization, the application/fhir+json
 * pair, the Bearer header), the accept path, the OperationOutcome-safe
 * refusal mapping, the plain network failure, the 10 s abort and the
 * target's localStorage persistence (stubbed — the token stays on the
 * device).
 */

/** The freshly imported module type (each test re-imports after resetModules). */
type FhirModule = typeof import("@/lib/fhirExport")

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

/** One small bundle to push. */
function bundle() {
  return {
    resourceType: "Bundle" as const,
    type: "collection" as const,
    timestamp: "2025-06-01T10:00:00.000Z",
    meta: { source: "anatolab" },
    entry: [
      {
        fullUrl: "urn:anatolab:observation:cardiac-pump:m1",
        resource: {
          resourceType: "Observation" as const,
          id: "anatolab-cardiac-pump-obs-m1",
          status: "final" as const,
          category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "laboratory" }] }],
          code: { text: "Cardiac output = 5.04 L/min" },
          subject: { display: "AnatoLab user" },
          effectiveDateTime: "2025-06-01T10:00:00.000Z",
          valueQuantity: { value: 5.04, unit: "L/min" },
        },
      },
    ],
  }
}

describe("PushFhirBundle — the transport", () => {
  let calls: FetchCall[]
  let fhir: FhirModule

  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    calls = []
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it("POSTs the bundle to the base URL with the fhir+json pair + Bearer header", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 201, json: { resourceType: "Bundle" } }))
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "https://fhir.example.org/baseR4", token: "tok-1" })
    expect(res.ok).toBe(true)
    expect(res.status).toBe(201)
    expect(res.message).toContain("1 resources")
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("https://fhir.example.org/baseR4")
    const headers = calls[0].init.headers as Record<string, string>
    expect(headers.accept).toBe("application/fhir+json")
    expect(headers["content-type"]).toBe("application/fhir+json")
    expect(headers.authorization).toBe("Bearer tok-1")
    const body = JSON.parse(String(calls[0].init.body)) as { resourceType: string }
    expect(body.resourceType).toBe("Bundle")
  })

  it("normalizes the trailing slash and sends no Bearer header without a token", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 200, json: {} }))
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "https://fhir.example.org/baseR4/" })
    expect(res.ok).toBe(true)
    expect(calls[0].url).toBe("https://fhir.example.org/baseR4")
    expect((calls[0].init.headers as Record<string, string>).authorization).toBeUndefined()
  })

  it("refuses to push without a configured URL", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 200, json: {} }))
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "   " })
    expect(res.ok).toBe(false)
    expect(res.status).toBe(0)
    expect(res.message).toContain("no FHIR server URL")
    expect(calls).toHaveLength(0)
  })

  it("maps a refusal through the server's own OperationOutcome text (never raw)", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal(
      "fetch",
      makeFetchStub(calls, {
        status: 422,
        json: { resourceType: "OperationOutcome", issue: [{ diagnostics: "Observation.status is required" }] },
      }),
    )
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "https://fhir.example.org/baseR4" })
    expect(res.ok).toBe(false)
    expect(res.status).toBe(422)
    expect(res.message).toBe("Observation.status is required")
  })

  it("falls back to a plain HTTP message when the body is not an OperationOutcome", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal("fetch", makeFetchStub(calls, { status: 401, json: { error: "internal stack trace 192.168.0.1" } }))
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "https://fhir.example.org/baseR4" })
    expect(res.ok).toBe(false)
    expect(res.status).toBe(401)
    expect(res.message).toContain("HTTP 401")
    // no raw internals leak into the user-facing message
    expect(res.message).not.toContain("192.168.0.1")
  })

  it("maps a plain network failure to status 0 with an honest message", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.stubGlobal(
      "fetch",
      (async () => {
        throw new TypeError("fetch failed")
      }) as unknown as typeof fetch,
    )
    const res = await fhir.PushFhirBundle(bundle(), { baseUrl: "https://unreachable.invalid" })
    expect(res).toEqual({ ok: false, status: 0, message: "the server could not be reached — check the URL, the network and CORS" })
  })

  it("aborts after 10 s and maps it to the timeout message", async () => {
    fhir = await import("@/lib/fhirExport")
    vi.useFakeTimers()
    vi.stubGlobal("fetch", makeFetchStub(calls, { hang: true }))
    const pending = fhir.PushFhirBundle(bundle(), { baseUrl: "https://slow.example.org/baseR4" })
    await vi.advanceTimersByTimeAsync(10_500)
    const res = await pending
    expect(res.ok).toBe(false)
    expect(res.status).toBe(0)
    expect(res.message).toContain("timed out")
  })
})

describe("the FHIR target persistence (al-fhir-target)", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("saves and loads the target; the token rides along only when set", async () => {
    const fhir: FhirModule = await import("@/lib/fhirExport")
    expect(fhir.LoadFhirTarget()).toBeNull()
    fhir.SaveFhirTarget({ baseUrl: "https://fhir.example.org/baseR4", token: "secret-tok" })
    expect(fhir.LoadFhirTarget()).toEqual({ baseUrl: "https://fhir.example.org/baseR4", token: "secret-tok" })
    fhir.SaveFhirTarget({ baseUrl: "https://fhir.example.org/baseR4" })
    expect(fhir.LoadFhirTarget()?.token).toBeUndefined()
    // a blank or corrupted store reads as "nothing saved"
    localStorage.setItem(fhir.FHIR_TARGET_KEY, "{not json")
    expect(fhir.LoadFhirTarget()).toBeNull()
    localStorage.setItem(fhir.FHIR_TARGET_KEY, JSON.stringify({ baseUrl: "  " }))
    expect(fhir.LoadFhirTarget()).toBeNull()
  })

  it("builds the whole-library bundle without a download (the push's builder)", async () => {
    const fhir: FhirModule = await import("@/lib/fhirExport")
    const built = await fhir.BuildAllLabDataFhirBundle()
    expect(built.resourceType).toBe("Bundle")
    expect(built.type).toBe("collection")
    expect(Array.isArray(built.entry)).toBe(true)
  })
})
