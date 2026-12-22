/**
 * fetchStub.ts — the shared global-fetch test double: every stubbed call is
 * recorded (url + init) and answered from the canned script, so the
 * transport specs (FHIR push, WebDAV, sync) all mock the same way.
 */

/** One recorded fetch call. */
export interface FetchCall {
  url: string
  init: RequestInit
}

/** What one stubbed request answers. */
export interface FetchStubResponse {
  /** the HTTP status the stub answers (default 200). */
  status?: number
  /** a JSON body answered as-is. */
  json?: unknown
  /** raw bytes answered instead of JSON (GET bodies). */
  bytes?: Uint8Array
  /** when true the request never settles on its own — it only rejects on
   *  the caller's abort signal (timeout tests). */
  hang?: boolean
}

/** A URL-matched script: map an exact URL to its canned response. */
export type FetchStubScript = (url: string, init: RequestInit) => FetchStubResponse | undefined

/**
 * Make a fetch stub: every call is pushed onto `calls` and answered from
 * the single canned response, a per-URL script, or 404 by default.
 */
export function makeFetchStub(calls: FetchCall[], single: FetchStubResponse = {}, script?: FetchStubScript): typeof fetch {
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
    calls.push({ url, init })
    const canned = script?.(url, init) ?? single
    if (canned.hang === true) {
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
      })
    }
    const status = canned.status ?? 200
    if (canned.bytes != null) {
      return new Response(new Uint8Array(canned.bytes), { status })
    }
    if (canned.json != null) {
      return new Response(JSON.stringify(canned.json), { status, headers: { "content-type": "application/json" } })
    }
    return new Response(null, { status })
  }) as unknown as typeof fetch
}
