/**
 * webDav.ts — the WebDAV client of the end-to-end encrypted state sync
 * (SYNC-E2E): the thin, honest transport that moves the encrypted
 * snapshot to and from the user's OWN WebDAV server.
 *
 * The server is user-provided (a NAS, a Nextcloud, any WebDAV endpoint) —
 * nothing is hardcoded and nothing leaves the device except the encrypted
 * bytes. Authentication is HTTP Basic with the credentials UTF-8 encoded
 * first (non-Latin passwords survive the trip), and every failure mode is
 * typed honestly: a GET answers null on 404, and a transport failure /
 * wrong credentials / server error each throw their own plain message.
 */

/** The typed WebDAV failure — status 0 means the server was never reached. */
export class WebDavError extends Error {
  /** the HTTP status (0 when the request never landed). */
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "WebDavError"
    this.status = status
  }
}

/** UTF-8-safe HTTP Basic credentials — TextEncoder first so non-Latin
 *  passwords encode correctly before the base64 step. */
export function WebDavBasicAuth(user: string, password: string): string {
  const utf8 = new TextEncoder().encode(`${user}:${password}`)
  let binary = ""
  for (const byte of utf8) binary += String.fromCharCode(byte)
  return `Basic ${btoa(binary)}`
}

/** One WebDAV request's outcome. */
export interface WebDavResult {
  ok: boolean
  status: number
  message: string
}

/** The request timeout — a stalled NAS must not hang the settings tab. */
const WEBDAV_TIMEOUT_MS = 15_000

/** One timed WebDAV request (the AbortController never leaks the timer). */
async function davFetch(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), WEBDAV_TIMEOUT_MS)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } finally {
    clearTimeout(timer)
  }
}

/** The auth headers every WebDAV call carries. */
function authHeaders(user: string, password: string, contentType?: string): Record<string, string> {
  const headers: Record<string, string> = { authorization: WebDavBasicAuth(user, password) }
  if (contentType != null) headers["content-type"] = contentType
  return headers
}

/** PUT the bytes at the URL (creating or overwriting the resource). */
export async function WebDavPut(url: string, user: string, password: string, bytes: Uint8Array): Promise<WebDavResult> {
  try {
    // a fresh copy of the bytes satisfies the fetch BodyInit contract on
    // every lib version (the snapshot is small — the copy is negligible)
    const res = await davFetch(url, { method: "PUT", headers: authHeaders(user, password, "application/octet-stream"), body: new Uint8Array(bytes) })
    if (res.ok) return { ok: true, status: res.status, message: "saved" }
    throw new WebDavError(`the server refused the upload (HTTP ${res.status})`, res.status)
  } catch (err) {
    if (err instanceof WebDavError) throw err
    throw new WebDavError(abortOrNetworkMessage(err), 0)
  }
}

/** GET the resource as bytes — null on 404 (nothing stored there yet). */
export async function WebDavGet(url: string, user: string, password: string): Promise<Uint8Array | null> {
  try {
    const res = await davFetch(url, { method: "GET", headers: authHeaders(user, password) })
    if (res.status === 404) return null
    if (!res.ok) throw new WebDavError(`the server refused the download (HTTP ${res.status})`, res.status)
    return new Uint8Array(await res.arrayBuffer())
  } catch (err) {
    if (err instanceof WebDavError) throw err
    throw new WebDavError(abortOrNetworkMessage(err), 0)
  }
}

/** DELETE the resource (a missing resource is a success — the goal state
 *  is "nothing there"). */
export async function WebDavDelete(url: string, user: string, password: string): Promise<WebDavResult> {
  try {
    const res = await davFetch(url, { method: "DELETE", headers: authHeaders(user, password) })
    if (res.ok || res.status === 404) return { ok: true, status: res.status, message: "deleted" }
    throw new WebDavError(`the server refused the delete (HTTP ${res.status})`, res.status)
  } catch (err) {
    if (err instanceof WebDavError) throw err
    throw new WebDavError(abortOrNetworkMessage(err), 0)
  }
}

/** MKCOL the sync folder. 201 (created) and 405 (already exists) both
 *  mean the folder is there — WebDAV has no idempotent create. */
export async function WebDavMkcol(url: string, user: string, password: string): Promise<WebDavResult> {
  try {
    const res = await davFetch(url, { method: "MKCOL", headers: authHeaders(user, password) })
    if (res.status === 201 || res.status === 200 || res.status === 405) {
      return { ok: true, status: res.status, message: "the sync folder is there" }
    }
    throw new WebDavError(`the server refused the folder creation (HTTP ${res.status})`, res.status)
  } catch (err) {
    if (err instanceof WebDavError) throw err
    throw new WebDavError(abortOrNetworkMessage(err), 0)
  }
}

/** The honest message for an abort vs a plain network failure. */
function abortOrNetworkMessage(err: unknown): string {
  if (err instanceof DOMException && err.name === "AbortError") {
    return "the WebDAV server did not answer within 15 s"
  }
  return "the WebDAV server could not be reached — check the URL, the network and CORS"
}
