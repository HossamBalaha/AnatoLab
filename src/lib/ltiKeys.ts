/**
 * ltiKeys.ts — the browser side of the LTI 1.3 launch (LTI-13).
 *
 * The tool itself lives on the classroom server (tools/ltiTool.mjs): it
 * verifies the platform's id_token, issues the signed session cookie and
 * 302s into `/#/classroom?lti=1&role=presenter|follower`. THIS module is
 * the app-side reader of that landing: pure helpers that read the launch
 * flags out of the hash route and the score emitter that posts a seat's
 * grade back through the server's AGS pipeline (the cookie the launch
 * issued rides the same-origin fetch automatically).
 *
 * Nothing here talks to any cloud — every call targets the origin the
 * app is served from, the same server the LTI tool is mounted on.
 */

/** The LTI 1.3 claim vocabulary (mirrors tools/ltiTool.mjs). */
export const LTI_CLAIMS = {
  messageType: "https://purl.imsglobal.org/spec/lti/claim/message_type",
  deployment: "https://purl.imsglobal.org/spec/lti/claim/deployment_id",
  roles: "https://purl.imsglobal.org/spec/lti/claim/roles",
  ags: "https://purl.imsglobal.org/spec/lti/claim/ags",
  deepLinkingSettings: "https://purl.imsglobal.org/spec/lti/claim/deep_linking_settings",
  contentItems: "https://purl.imsglobal.org/spec/lti/claim/content_items",
} as const

/** What the launch redirect leaves in the classroom route's query. */
export interface LtiLaunchQuery {
  /** true when the current hash route carries ?lti=1. */
  active: boolean
  /** the mapped classroom role the server derived from the LTI roles. */
  role: "presenter" | "follower" | null
}

/**
 * Read the LTI landing flags out of the hash route. The app rides a
 * HashRouter, so the query rides INSIDE the hash —
 * `#/classroom?lti=1&role=presenter` — and this parser never needs the
 * router to be mounted (a plain window.location.hash read).
 */
export function ReadLtiLaunchQuery(hash: string = typeof window !== "undefined" ? window.location.hash : ""): LtiLaunchQuery {
  const query = hash.startsWith("#") ? hash.slice(1) : hash
  const mark = query.indexOf("?")
  if (mark < 0) return { active: false, role: null }
  const params = new URLSearchParams(query.slice(mark + 1))
  const active = params.get("lti") === "1"
  const rawRole = params.get("role")
  const role = rawRole === "presenter" || rawRole === "follower" ? rawRole : null
  return { active, role }
}

/** The /lti/scores POST body — one seat's percentage grade. */
export interface LtiScoreBody {
  seat: string
  pct: number
  lineitem?: string
}

/** Build the score POST body (clamping the percentage honestly). */
export function BuildLtiScoreBody(seat: string, pct: number, lineitem?: string): LtiScoreBody {
  const body: LtiScoreBody = { seat, pct: Math.max(0, Math.min(100, Math.round(pct))) }
  if (lineitem != null) body.lineitem = lineitem
  return body
}

/** What a /lti/scores round trip answers. */
export interface LtiScoreResult {
  ok: boolean
  /** true only when the platform's line item actually accepted the score. */
  pushed: boolean
  message: string
}

/**
 * Emit one classroom seat's grade through the LTI AGS pipeline — POSTs to
 * the origin's own /lti/scores with the launch's session cookie attached
 * (same-origin fetch, credentials included). The server does the OAuth2
 * client-credentials exchange and the line-item POST; a launch without an
 * AGS line item still records the row in the server's ledger and says so
 * honestly.
 */
export async function EmitLtiScore(seat: string, pct: number, lineitem?: string): Promise<LtiScoreResult> {
  try {
    const res = await fetch("/lti/scores", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(BuildLtiScoreBody(seat, pct, lineitem)),
    })
    const body = (await res.json().catch(() => null)) as { pushed?: boolean; message?: string } | null
    if (!res.ok) {
      return { ok: false, pushed: false, message: body?.message ?? `the LTI score endpoint answered HTTP ${res.status}` }
    }
    return {
      ok: true,
      pushed: body?.pushed === true,
      message: body?.message ?? (body?.pushed === true ? "the platform accepted the score" : "the score was recorded"),
    }
  } catch (err) {
    return { ok: false, pushed: false, message: err instanceof Error ? err.message : "the LTI score request failed" }
  }
}

/** What the origin's /lti/status endpoint reports about the mounted tool. */
export interface LtiStatus {
  /** the origin carries a configured LTI tool. */
  available: boolean
  /** the honest unconfigured-reason when unavailable (null otherwise). */
  error: string | null
}

/**
 * Ask the origin whether the LTI tool is mounted and configured (the
 * classroom page shows its LTI badge from this). A non-LTI origin
 * answers 404 — that maps to available: false, not an error.
 */
export async function FetchLtiStatus(): Promise<LtiStatus> {
  try {
    const res = await fetch("/lti/status", { credentials: "same-origin" })
    if (res.status === 404) return { available: false, error: null }
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
    if (body == null) return { available: false, error: null }
    return { available: body.ok === true, error: typeof body.error === "string" ? body.error : null }
  } catch {
    return { available: false, error: null }
  }
}
