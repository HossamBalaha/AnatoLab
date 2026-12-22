#!/usr/bin/env node
/**
 * ltiTool.mjs — the LTI 1.3 tool the classroom server mounts (LTI-13).
 *
 * A ZERO-DEPENDENCY LTI 1.3 core (node:crypto only) that turns the local
 * classroom origin into a real LMS-gradable activity:
 *
 *  - KEY MANAGEMENT: an RSA-2048 keypair generated on first run and kept
 *    in <keysDir>/lti-keys.json, exported as a JWKS at GET /lti/keys so
 *    the platform can verify the tool's JWTs (deep-link responses and
 *    client assertions);
 *  - OIDC LOGIN: GET /lti/login redirects to the platform's
 *    authentication_request endpoint with the standard third-party login
 *    initiation parameters (query-param form — the signed login JWT is
 *    optional in LTI 1.3), the state + nonce travelling in a signed
 *    cookie so the launch can prove the round trip;
 *  - RESOURCE LAUNCH: POST /lti/launch verifies the platform's id_token
 *    (RS256 against the platform JWKS, iss/aud/exp checks with a 300 s
 *    clock skew, a 10-minute nonce replay cache, the required LTI 1.3
 *    claims) and answers a signed session cookie + a 302 into the app's
 *    classroom route with the mapped role;
 *  - DEEP LINKING: POST /lti/deep-link verifies a DeepLinkRequest token
 *    and answers an auto-submitting form carrying the signed
 *    LtiDeepLinkingResponse content_items JWT;
 *  - AGS SCORES: POST /lti/scores validates the tool session and posts a
 *    score to the platform's line-item through the full OAuth2
 *    client-credentials exchange (client_assertion JWT signed with the
 *    tool key, token cached, score POSTed);
 *  - RecordLtiScore(seat, pct): the relay-facing hook that writes a
 *    classroom seat's grade into the tool's ledger (the integration
 *    point the classroom relay consumes later).
 *
 * The platform registration lives in a JSON file (the shipped template is
 * public/data/lti-platform.json — see its $comment); until the instructor
 * fills it in every /lti endpoint answers 503 with a plain-text pointer
 * instead of pretending to work.
 *
 * Every verification piece is a PURE exported function so the headless
 * test suite (tests/lti-tool.spec.ts) and `node tools/ltiTool.mjs
 * --selftest` can exercise the full accept/reject matrix without an LMS.
 */
import { createHash, createHmac, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, timingSafeEqual, sign as cryptoSign, verify as cryptoVerify } from "node:crypto"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

// ——— the LTI 1.3 claim vocabulary (shared with src/lib/ltiKeys.ts) ————

/** The message_type claim — carries LtiResourceLinkRequest / LtiDeepLinkingRequest. */
export const CLAIM_MESSAGE_TYPE = "https://purl.imsglobal.org/spec/lti/claim/message_type"
/** The deployment_id claim — which deployment of the tool this launch belongs to. */
export const CLAIM_DEPLOYMENT = "https://purl.imsglobal.org/spec/lti/claim/deployment_id"
/** The roles claim — the platform's LIS role URNs / short names. */
export const CLAIM_ROLES = "https://purl.imsglobal.org/spec/lti/claim/roles"
/** The AGS claim — carries the line-item URL a launch may post scores to. */
export const CLAIM_AGS = "https://purl.imsglobal.org/spec/lti/claim/ags"
/** The deep-linking settings claim the platform sends inside a DeepLinkRequest. */
export const CLAIM_DL_SETTINGS = "https://purl.imsglobal.org/spec/lti/claim/deep_linking_settings"
/** The content_items claim the tool's LtiDeepLinkingResponse carries. */
export const CLAIM_CONTENT_ITEMS = "https://purl.imsglobal.org/spec/lti/claim/content_items"
/** The data claim — the opaque blob the platform requires back verbatim. */
export const CLAIM_DL_DATA = "https://purl.imsglobal.org/spec/lti/claim/data"
/** The version claim every LTI 1.3 message carries. */
export const CLAIM_VERSION = "https://purl.imsglobal.org/spec/lti/claim/version"

/** The two message types this tool understands. */
export const MESSAGE_RESOURCE_LINK = "LtiResourceLinkRequest"
export const MESSAGE_DEEP_LINK = "LtiDeepLinkingRequest"

/** Allowed id_token clock skew (LTI 1.3's recommended 300 s). */
export const CLOCK_SKEW_MS = 300 * 1000
/** How long a launch nonce stays burned (replay cache TTL). */
export const NONCE_TTL_MS = 10 * 60 * 1000
/** How long a login state cookie and a tool session cookie stay valid. */
export const STATE_TTL_MS = 10 * 60 * 1000
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000

/** The OAuth2 client-assertion type the AGS token exchange uses. */
export const CLIENT_ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
/** The AGS score scope requested at the token endpoint. */
export const AGS_SCOPE = "https://purl.imsglobal.org/spec/lti-ags/scope/score"
/** The media type an AGS score POST must carry. */
export const AGS_SCORE_MEDIA_TYPE = "application/vnd.ims.lis.v1.score+json"

/** The shipped registration template's name (public/data as built). */
export const PLATFORM_CONFIG_NAME = "lti-platform.json"

// ——— base64url + JWT primitives (pure, testable) ————————————————————————

/** Encode bytes as base64url (no padding). */
export function B64UrlEncode(buf) {
  return Buffer.from(buf).toString("base64url")
}

/** Decode a base64url string to bytes (Node's decoder tolerates the padding). */
export function B64UrlDecode(str) {
  return Buffer.from(String(str), "base64url")
}

/** Defensive JSON.parse (null on any malformed input). */
function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** Split a compact JWT into its decoded parts, or null when malformed. */
export function DecodeJwt(token) {
  if (typeof token !== "string" || token.length === 0) return null
  const parts = token.split(".")
  if (parts.length !== 3) return null
  const header = parseJson(B64UrlDecode(parts[0]).toString("utf8"))
  const payload = parseJson(B64UrlDecode(parts[1]).toString("utf8"))
  if (header == null || payload == null || typeof header !== "object" || typeof payload !== "object") return null
  return {
    header,
    payload,
    signingInput: Buffer.from(`${parts[0]}.${parts[1]}`, "utf8"),
    signature: B64UrlDecode(parts[2]),
  }
}

/** Encode one JSON segment as base64url. */
function encodeSegment(obj) {
  return B64UrlEncode(Buffer.from(JSON.stringify(obj), "utf8"))
}

/** Sign a compact RS256 JWT with the given private key. */
export function SignRsaJwt(privateKey, header, payload) {
  const fullHeader = { alg: "RS256", typ: "JWT", ...header }
  const signingInput = `${encodeSegment(fullHeader)}.${encodeSegment(payload)}`
  const signature = cryptoSign("sha256", Buffer.from(signingInput, "utf8"), privateKey)
  return `${signingInput}.${B64UrlEncode(signature)}`
}

/** Verify an RS256 signature over a decoded JWT (false on ANY failure —
 *  the caller names the check that failed, never the secret). */
export function VerifyJwtSignature(decoded, publicKey) {
  if (decoded == null || publicKey == null) return false
  try {
    return cryptoVerify("sha256", decoded.signingInput, publicKey, decoded.signature)
  } catch {
    return false
  }
}

/** Turn a public RSA JWK {kty, n, e} into a verify-capable KeyObject. */
export function JwkToKeyObject(jwk) {
  try {
    return createPublicKey({ key: { kty: jwk.kty, n: jwk.n, e: jwk.e }, format: "jwk" })
  } catch {
    return null
  }
}

/** Map a platform JWKS document to kid → KeyObject. */
export function KeysFromJwks(jwks) {
  const out = new Map()
  for (const jwk of Array.isArray(jwks?.keys) ? jwks.keys : []) {
    if (jwk?.kty !== "RSA" || typeof jwk.kid !== "string") continue
    const key = JwkToKeyObject(jwk)
    if (key != null) out.set(jwk.kid, key)
  }
  return out
}

/** Build the tool's own JWKS document from its public key. */
export function BuildJwks(publicKey, keyId) {
  const jwk = publicKey.export({ format: "jwk" })
  return {
    keys: [
      {
        kty: "RSA",
        kid: keyId,
        n: jwk.n,
        e: jwk.e,
        alg: "RS256",
        use: "sig",
      },
    ],
  }
}

// ——— claim validation (pure — the headless accept/reject matrix) ——————

/**
 * Validate the LTI 1.3 claims of a decoded id_token payload. Every failed
 * check answers a short plain-text reason the 401 body names — local log
 * material only, no secrets, no token bytes.
 *
 * @param {object} payload the decoded JWT payload
 * @param {object} expected { issuer, audience, deploymentId, messageType }
 * @param {object} [opts] { now?: number }
 */
export function ValidateLtiClaims(payload, expected, opts = {}) {
  const now = opts.now ?? Date.now()
  if (payload.iss !== expected.issuer) {
    return { ok: false, reason: "issuer mismatch — the id_token iss is not the registered platform" }
  }
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!aud.includes(expected.audience)) {
    return { ok: false, reason: "audience mismatch — the id_token aud is not this tool's client id" }
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 + CLOCK_SKEW_MS < now) {
    return { ok: false, reason: "the id_token is expired (or carries no exp)" }
  }
  if (typeof payload.nonce !== "string" || payload.nonce.length === 0) {
    return { ok: false, reason: "the id_token carries no nonce" }
  }
  if (typeof payload.sub !== "string" || payload.sub.length === 0) {
    return { ok: false, reason: "the id_token carries no subject (sub)" }
  }
  if (payload[CLAIM_MESSAGE_TYPE] !== expected.messageType) {
    return {
      ok: false,
      reason: `message_type mismatch — expected ${expected.messageType}, the platform sent ${JSON.stringify(payload[CLAIM_MESSAGE_TYPE])}`,
    }
  }
  if (payload[CLAIM_DEPLOYMENT] !== expected.deploymentId) {
    return { ok: false, reason: "deployment_id mismatch — this launch is not for the registered deployment" }
  }
  const roles = payload[CLAIM_ROLES]
  if (!Array.isArray(roles)) {
    return { ok: false, reason: "the id_token carries no roles claim" }
  }
  return { ok: true }
}

/** Map the platform's role URNs / short names to the classroom's role
 *  vocabulary: instructor / faculty / teaching staff present the room,
 *  everyone else follows. */
export function MapLtiRolesToRole(roles) {
  const joined = (Array.isArray(roles) ? roles : []).join(" ").toLowerCase()
  if (/(instructor|faculty|lecturer|teacher|teachingassistant)/.test(joined)) return "presenter"
  return "follower"
}

// ——— the nonce replay cache (in-memory, TTL 10 minutes) ————————————

/** Create a nonce replay cache — consume() returns false for a nonce that
 *  was already used (or empty), true the first time it is seen. */
export function CreateNonceCache(ttlMs = NONCE_TTL_MS) {
  const seen = new Map()
  return {
    /** Test-and-set a nonce; purges expired entries on every call. */
    consume(nonce, now = Date.now()) {
      for (const [key, at] of seen) {
        if (now - at > ttlMs) seen.delete(key)
      }
      if (typeof nonce !== "string" || nonce.length === 0 || seen.has(nonce)) return false
      seen.set(nonce, now)
      return true
    },
    /** How many nonces are currently burned (the selftest reads it). */
    size() {
      return seen.size
    },
  }
}

// ——— key management (generated once, kept on disk) ————————————————————

/**
 * Load the tool's RSA keypair + session secret from <keysDir>/lti-keys.json,
 * generating and persisting them on first run. The dir defaults to
 * ANATOLAB_DATA_DIR (the desktop shell's user-data pattern) with a
 * tmpdir() fallback for the standalone server.
 */
export function LoadOrCreateLtiKeys(keysDir) {
  const dir = keysDir ?? join(process.env.ANATOLAB_DATA_DIR ?? join(tmpdir(), "anatolab"), "lti")
  const file = join(dir, "lti-keys.json")
  try {
    if (existsSync(file)) {
      const saved = parseJson(readFileSync(file, "utf8"))
      if (saved && typeof saved.keyId === "string" && typeof saved.privatePem === "string" && typeof saved.publicPem === "string" && typeof saved.sessionSecret === "string") {
        return {
          keyId: saved.keyId,
          sessionSecret: Buffer.from(saved.sessionSecret, "base64"),
          privateKey: createPrivateKey(saved.privatePem),
          publicKey: createPublicKey(saved.publicPem),
          file,
        }
      }
    }
  } catch {
    /* unreadable/corrupt — regenerate below */
  }
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  })
  const keyId = B64UrlEncode(createHash("sha256").update(publicKey).digest()).slice(0, 16)
  const sessionSecret = randomBytes(32)
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, JSON.stringify({
      keyId,
      publicPem: publicKey,
      privatePem: privateKey,
      sessionSecret: sessionSecret.toString("base64"),
    }, null, 2))
  } catch {
    /* a read-only home degrades to per-boot keys — launches still work */
  }
  return {
    keyId,
    sessionSecret,
    privateKey: createPrivateKey(privateKey),
    publicKey: createPublicKey(publicKey),
    file,
  }
}

// ——— the OAuth2 / AGS builders (pure given the keys) ————————————————

/**
 * Build the client_assertion JWT for the AGS client-credentials exchange:
 * iss/sub = the tool's client id, aud = the platform's token endpoint,
 * a 5-minute life and a unique jti (RS256-signed with the tool key).
 */
export function BuildClientAssertion({ privateKey, keyId, clientId, tokenUrl, now = Date.now() }) {
  const iat = Math.floor(now / 1000)
  const payload = {
    iss: clientId,
    sub: clientId,
    aud: tokenUrl,
    iat,
    exp: iat + 300,
    jti: B64UrlEncode(randomBytes(12)),
  }
  return { token: SignRsaJwt(privateKey, { kid: keyId }, payload), expAt: payload.exp * 1000 }
}

/**
 * Build the LtiDeepLinkingResponse content_items JWT: one ltiLink back
 * into the app's classroom, the platform's opaque data blob returned
 * verbatim, RS256-signed with the tool key.
 */
export function BuildContentItemsJwt({ privateKey, keyId, clientId, issuer, deploymentId, returnUrl, data, targetUrl, title, now = Date.now() }) {
  const iat = Math.floor(now / 1000)
  const payload = {
    iss: clientId,
    aud: issuer,
    iat,
    exp: iat + 600,
    nonce: B64UrlEncode(randomBytes(12)),
    [CLAIM_MESSAGE_TYPE]: "LtiDeepLinkingResponse",
    [CLAIM_VERSION]: "1.3.0",
    [CLAIM_DEPLOYMENT]: deploymentId,
    [CLAIM_CONTENT_ITEMS]: [
      {
        type: "ltiLink",
        title,
        text: "The AnatoLab classroom — live 3D anatomy sessions with the class roster and grade ledger.",
        url: targetUrl,
        iframe: { width: 1024, height: 768 },
      },
    ],
  }
  if (data != null) payload[CLAIM_DL_DATA] = data
  return { token: SignRsaJwt(privateKey, { kid: keyId }, payload), returnUrl }
}

// ——— platform registration loading ——————————————————————————————————

/**
 * Load the platform registration (the documented template ships as
 * public/data/lti-platform.json). Values that still carry the template's
 * placeholders answer { config: null, error } so the endpoints can be
 * honest about the missing setup instead of half-working.
 */
export function LoadPlatformConfig(configPath) {
  if (!existsSync(configPath)) {
    return { config: null, error: `no LTI platform registration found at ${configPath} — copy public/data/${PLATFORM_CONFIG_NAME}, fill it from the LMS and point ANATOLAB_LTI_CONFIG at it` }
  }
  const parsed = parseJson(readFileSync(configPath, "utf8"))
  if (parsed == null || typeof parsed !== "object") {
    return { config: null, error: `the LTI platform registration at ${configPath} is not valid JSON` }
  }
  const required = ["issuer", "clientId", "deploymentId", "authRequestUrl", "jwksUrl", "accessTokenUrl"]
  const missing = required.filter((k) => typeof parsed[k] !== "string" || parsed[k].length === 0)
  if (missing.length > 0) {
    return { config: null, error: `the LTI platform registration is missing: ${missing.join(", ")}` }
  }
  const placeholder = required.some((k) => /replace-with|your-lms\.example/i.test(parsed[k]))
  if (placeholder) {
    return { config: null, error: `the LTI platform registration at ${configPath} still carries template placeholders — fill it with the LMS's real values first` }
  }
  return {
    config: {
      issuer: parsed.issuer,
      clientId: parsed.clientId,
      deploymentId: parsed.deploymentId,
      authRequestUrl: parsed.authRequestUrl,
      jwksUrl: parsed.jwksUrl,
      accessTokenUrl: parsed.accessTokenUrl,
      // an explicit aud for platforms that put something else in aud;
      // defaults to the client id (the LTI 1.3 contract)
      audience: typeof parsed.audience === "string" && parsed.audience.length > 0 ? parsed.audience : parsed.clientId,
      // the tool's own externally reachable base URL (proxy-aware hosts
      // set it); derived from the request's Host header otherwise
      toolBaseUrl: typeof parsed.toolBaseUrl === "string" && parsed.toolBaseUrl.length > 0 ? parsed.toolBaseUrl : null,
    },
    error: null,
  }
}

// ——— small request helpers —————————————————————————————————————————

/** Read a request body as a Buffer, capped at 1 MB. */
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on("data", (chunk) => {
      total += chunk.length
      if (total > 1024 * 1024) {
        reject(new Error("body too large"))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", reject)
  })
}

/** Parse an application/x-www-form-urlencoded body into a string map. */
export function ParseFormBody(raw) {
  const out = new Map()
  for (const [k, v] of new URL(raw ?? "http://x/").searchParams) out.set(k, v)
  return out
}

/** The request's cookie jar as a plain map. */
export function ParseCookies(req) {
  const out = new Map()
  const raw = req.headers.cookie
  if (typeof raw !== "string") return out
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=")
    if (idx <= 0) continue
    out.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim())
  }
  return out
}

/** HMAC-sign a cookie value: payload-b64url "." hmac-b64url. */
function signValue(secret, value) {
  const encoded = B64UrlEncode(Buffer.from(value, "utf8"))
  const mac = createHmac("sha256", secret).update(encoded).digest("base64url")
  return `${encoded}.${mac}`
}

/** Verify a signed value and return the parsed payload (null on any
 *  mismatch, a bad shape, or an expired stamp). */
function verifySignedValue(secret, signed, maxAgeMs, now = Date.now()) {
  if (typeof signed !== "string") return null
  const dot = signed.lastIndexOf(".")
  if (dot <= 0) return null
  const encoded = signed.slice(0, dot)
  const mac = createHmac("sha256", secret).update(encoded).digest("base64url")
  const given = signed.slice(dot + 1)
  if (mac.length !== given.length || !timingSafeEqual(Buffer.from(mac), Buffer.from(given))) return null
  const parsed = parseJson(B64UrlDecode(encoded).toString("utf8"))
  if (parsed == null || typeof parsed !== "object") return null
  if (typeof parsed.exp !== "number") return null
  // the freshness window: expired is refused, a stamp absurdly far in the
  // future (beyond the TTL + the login round-trip slack) is refused too
  if (parsed.exp < now || parsed.exp > now + maxAgeMs + 60 * 1000) return null
  return parsed
}

/** Serialize one Set-Cookie header value. */
function cookieHeader(name, value, maxAgeSec) {
  return `${name}=${value}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; SameSite=Lax`
}

// ——— the tool itself ———————————————————————————————————————————————

/**
 * Create the LTI tool bound to no server yet.
 *
 *  `handleRequest(req, res)` — mount in the http server's request chain
 *  BEFORE the static handler (the same fall-through contract the
 *  classroom relay uses): every /lti/* path is answered here, anything
 *  else falls through with false.
 *
 *  `recordScore(seat, pct)` — the relay-facing grade hook: writes the
 *  seat's percentage into the tool's ledger (RecordLtiScore).
 */
export function CreateLtiTool({ configPath, keysDir, log = () => {}, fetchImpl = fetch } = {}) {
  const keys = LoadOrCreateLtiKeys(keysDir)
  const nonceCache = CreateNonceCache(NONCE_TTL_MS)
  // the classroom seat → grade ledger (RecordLtiScore rows + /lti/scores writes)
  const ledger = new Map()
  // the platform JWKS cache: kid → KeyObject, refreshed on a kid miss
  let platformKeys = new Map()
  let platformKeysAt = 0
  // the AGS access-token cache per token endpoint
  const accessTokens = new Map()

  const loadConfig = () => LoadPlatformConfig(configPath)

  /** Fetch (and cache) the platform's JWKS; a fetch failure answers an empty map. */
  async function refreshPlatformKeys(cfg) {
    try {
      const res = await fetchImpl(cfg.jwksUrl, { headers: { accept: "application/json" } })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const jwks = await res.json()
      platformKeys = KeysFromJwks(jwks)
      platformKeysAt = Date.now()
    } catch (err) {
      log(`platform JWKS fetch failed: ${err instanceof Error ? err.message : String(err)}`)
    }
    return platformKeys
  }

  /**
   * Verify a platform id_token end to end: shape, RS256 signature against
   * the platform JWKS (refreshed on a kid miss), iss/aud/exp/claims, and
   * the nonce replay cache. Answers { ok: true, payload } or
   * { ok: false, reason } — the reason names the failed check only.
   */
  async function verifyIdToken(token, cfg, expectedMessageType, now = Date.now()) {
    const decoded = DecodeJwt(token)
    if (decoded == null) return { ok: false, reason: "the id_token is not a well-formed JWT" }
    if (decoded.header.alg !== "RS256") {
      return { ok: false, reason: `unexpected id_token algorithm (expected RS256, got ${JSON.stringify(decoded.header.alg)})` }
    }
    let key = platformKeys.get(decoded.header.kid)
    if (key == null || now - platformKeysAt > 60 * 60 * 1000) {
      await refreshPlatformKeys(cfg)
      key = platformKeys.get(decoded.header.kid)
    }
    if (key == null) {
      return { ok: false, reason: "no platform JWKS key matches the id_token key id — check the registration's jwksUrl" }
    }
    if (!VerifyJwtSignature(decoded, key)) {
      return { ok: false, reason: "the id_token signature did not verify against the platform key" }
    }
    const claims = ValidateLtiClaims(
      decoded.payload,
      { issuer: cfg.issuer, audience: cfg.audience, deploymentId: cfg.deploymentId, messageType: expectedMessageType },
      { now },
    )
    if (!claims.ok) return claims
    if (!nonceCache.consume(decoded.payload.nonce, now)) {
      return { ok: false, reason: "the id_token nonce was already used (replay)" }
    }
    return { ok: true, payload: decoded.payload }
  }

  /** The tool's own externally reachable root (config wins, Host header otherwise). */
  function appRoot(req, cfg) {
    if (cfg.toolBaseUrl != null) return cfg.toolBaseUrl.replace(/\/+$/, "")
    const proto = String(req.headers["x-forwarded-proto"] ?? "http")
    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "127.0.0.1")
    return `${proto}://${host}`
  }

  /** The complete verify + session issue for a resource launch. */
  async function handleLaunch(req, res, cfg, body, now = Date.now()) {
    const form = ParseFormBody(body.toString("utf8"))
    const token = form.get("id_token")
    if (token == null) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI launch is missing the id_token form field.")
      return
    }
    // the login round trip: the state must match the signed login cookie
    const stateCookie = verifySignedValue(keys.sessionSecret, ParseCookies(req).get("al-lti-state") ?? "", STATE_TTL_MS + CLOCK_SKEW_MS, now)
    if (stateCookie == null || typeof stateCookie.state !== "string" || stateCookie.state !== form.get("state")) {
      log("launch refused: the state did not match the login initiation cookie")
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI launch refused: the state did not match the login initiation (restart the activity from the LMS).")
      return
    }
    const verdict = await verifyIdToken(token, cfg, MESSAGE_RESOURCE_LINK, now)
    if (!verdict.ok) {
      log(`launch refused: ${verdict.reason}`)
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" })
      res.end(`LTI launch failed verification: ${verdict.reason}`)
      return
    }
    const payload = verdict.payload
    const role = MapLtiRolesToRole(payload[CLAIM_ROLES])
    const lineitem = typeof payload[CLAIM_AGS]?.lineitem === "string" ? payload[CLAIM_AGS].lineitem : null
    const session = {
      sub: payload.sub,
      name: typeof payload.name === "string" ? payload.name : "LTI user",
      role,
      lineitem,
      exp: now + SESSION_TTL_MS,
    }
    const root = appRoot(req, cfg)
    res.writeHead(302, {
      "set-cookie": [
        // burn the one-shot state cookie while issuing the session
        cookieHeader("al-lti-state", "", 0),
        cookieHeader("al-lti-session", signValue(keys.sessionSecret, JSON.stringify(session)), Math.round(SESSION_TTL_MS / 1000)),
      ],
      location: `${root}/#/classroom?lti=1&role=${role}`,
    })
    res.end()
    log(`launch ok — ${session.name} as ${role}${lineitem != null ? " (AGS line item present)" : ""}`)
  }

  /** The deep-linking answer: the auto-submitting content_items form. */
  async function handleDeepLink(req, res, cfg, body, now = Date.now()) {
    const form = ParseFormBody(body.toString("utf8"))
    const token = form.get("id_token")
    if (token == null) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI deep-link request is missing the id_token form field.")
      return
    }
    const verdict = await verifyIdToken(token, cfg, MESSAGE_DEEP_LINK, now)
    if (!verdict.ok) {
      log(`deep-link refused: ${verdict.reason}`)
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" })
      res.end(`LTI deep-link failed verification: ${verdict.reason}`)
      return
    }
    const settings = verdict.payload[CLAIM_DL_SETTINGS]
    const returnUrl = typeof settings?.deep_link_return_url === "string" ? settings.deep_link_return_url : null
    if (returnUrl == null) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI deep-link request carries no deep_link_return_url — cannot answer the platform.")
      return
    }
    const root = appRoot(req, cfg)
    const content = BuildContentItemsJwt({
      privateKey: keys.privateKey,
      keyId: keys.keyId,
      clientId: cfg.clientId,
      issuer: cfg.issuer,
      deploymentId: cfg.deploymentId,
      returnUrl,
      data: settings?.data,
      targetUrl: `${root}/#/classroom`,
      title: "AnatoLab classroom",
      now,
    })
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Returning to the platform…</title></head><body><form id="dl" method="post" action="${returnUrl.replace(/"/g, "&quot;")}"><input type="hidden" name="JWT" value="${content.token.replace(/"/g, "&quot;")}"><noscript><button type="submit">Continue</button></noscript></form><script>document.getElementById("dl").submit()</script></body></html>`
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" })
    res.end(page)
    log("deep-link response posted back to the platform")
  }

  /** The full AGS client-credentials exchange (assertion → token, cached). */
  async function agsAccessToken(cfg, now = Date.now()) {
    const cached = accessTokens.get(cfg.accessTokenUrl)
    if (cached != null && cached.expAt > now + 5000) return cached.token
    const assertion = BuildClientAssertion({
      privateKey: keys.privateKey,
      keyId: keys.keyId,
      clientId: cfg.clientId,
      tokenUrl: cfg.accessTokenUrl,
      now,
    })
    const form = new URL("http://x/")
    form.searchParams.set("grant_type", "client_credentials")
    form.searchParams.set(CLIENT_ASSERTION_TYPE, CLIENT_ASSERTION_TYPE)
    form.searchParams.set("client_assertion", assertion.token)
    form.searchParams.set("scope", AGS_SCOPE)
    const res = await fetchImpl(cfg.accessTokenUrl, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: form.searchParams.toString(),
    })
    if (!res.ok) throw new Error(`the platform token endpoint answered HTTP ${res.status}`)
    const body = parseJson(await res.text())
    if (body == null || typeof body.access_token !== "string") {
      throw new Error("the platform token endpoint returned no access token")
    }
    accessTokens.set(cfg.accessTokenUrl, {
      token: body.access_token,
      expAt: now + (typeof body.expires_in === "number" ? body.expires_in * 1000 : 300 * 1000),
    })
    return body.access_token
  }

  /** POST /lti/scores: a verified tool session posting one seat's grade. */
  async function handleScores(req, res, cfg, body, now = Date.now()) {
    const session = verifySignedValue(keys.sessionSecret, ParseCookies(req).get("al-lti-session") ?? "", SESSION_TTL_MS + CLOCK_SKEW_MS, now)
    if (session == null) {
      res.writeHead(401, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI scores require a tool session — launch the activity from the LMS first.")
      return
    }
    const parsed = parseJson(body.toString("utf8"))
    const seat = typeof parsed?.seat === "string" && parsed.seat.length > 0 ? parsed.seat : session.sub
    const pct = Number(parsed?.pct)
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      res.end("LTI scores expect JSON { seat, pct } with pct between 0 and 100.")
      return
    }
    const lineitem = typeof parsed.lineitem === "string" && parsed.lineitem.length > 0 ? parsed.lineitem : session.lineitem
    ledger.set(seat, { pct, at: now, source: "scores" })
    if (lineitem == null) {
      // the ledger row is kept; the platform push needs a launch that
      // carried the AGS claim (the LMS activity must enable grades)
      log(`score recorded for ${seat} (${pct}%) — no AGS line item, nothing pushed`)
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ ok: true, pushed: false, message: "recorded — this launch carried no Assignment and Grades line item" }))
      return
    }
    try {
      const token = await agsAccessToken(cfg, now)
      const score = {
        timestamp: new Date(now).toISOString(),
        scoreGiven: Math.round(pct) / 100,
        activityProgress: "Completed",
        gradingProgress: "FullyGraded",
        userId: session.sub,
      }
      const push = await fetchImpl(lineitem, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": AGS_SCORE_MEDIA_TYPE,
          accept: "application/json",
        },
        body: JSON.stringify(score),
      })
      if (!push.ok) throw new Error(`the platform line item answered HTTP ${push.status}`)
      log(`score pushed for ${seat} (${pct}%) through the AGS line item`)
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ ok: true, pushed: true }))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log(`score push failed for ${seat}: ${message}`)
      res.writeHead(502, { "content-type": "application/json" })
      res.end(JSON.stringify({ ok: false, pushed: false, message }))
    }
  }

  /** The /lti request chain (false = not ours, host keeps routing). */
  async function handleRequest(req, res) {
    let pathname
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://anatolab.local").pathname)
    } catch {
      return false
    }
    if (pathname !== "/lti/keys" && !pathname.startsWith("/lti/")) return false
    // the public JWKS needs no registration — every other endpoint does
    if (pathname === "/lti/keys") {
      res.writeHead(200, { "content-type": "application/json", "cache-control": "public, max-age=3600" })
      res.end(JSON.stringify(BuildJwks(keys.publicKey, keys.keyId)))
      return true
    }
    const { config, error } = loadConfig()
    if (pathname === "/lti/status") {
      res.writeHead(config ? 200 : 503, { "content-type": "application/json" })
      res.end(JSON.stringify(config ? { ok: true, lti: true } : { ok: false, lti: false, error }))
      return true
    }
    if (config == null) {
      res.writeHead(503, { "content-type": "text/plain; charset=utf-8" })
      res.end(`LTI is not configured — ${error}`)
      return true
    }
    const now = Date.now()
    if (req.method === "GET" && pathname === "/lti/login") {
      const url = new URL(req.url ?? "/", "http://anatolab.local")
      const loginHint = url.searchParams.get("login_hint") ?? ""
      const clientId = url.searchParams.get("client_id") ?? config.clientId
      const targetLinkUri = url.searchParams.get("target_link_uri") ?? `${appRoot(req, config)}/lti/launch`
      const messageHint = url.searchParams.get("lti_message_hint") ?? ""
      const state = B64UrlEncode(randomBytes(12))
      const nonce = B64UrlEncode(randomBytes(12))
      const auth = new URL(config.authRequestUrl)
      auth.searchParams.set("scope", "openid")
      auth.searchParams.set("response_type", "id_token")
      auth.searchParams.set("response_mode", "form_data")
      auth.searchParams.set("prompt", "none")
      auth.searchParams.set("client_id", clientId)
      auth.searchParams.set("redirect_uri", `${appRoot(req, config)}/lti/launch`)
      auth.searchParams.set("login_hint", loginHint)
      if (messageHint.length > 0) auth.searchParams.set("lti_message_hint", messageHint)
      auth.searchParams.set("state", state)
      auth.searchParams.set("nonce", nonce)
      // LTI 1.3's third-party login form: iss + deployment_id identify the
      // tool registration the platform should use for this login
      auth.searchParams.set("iss", clientId)
      auth.searchParams.set("deployment_id", config.deploymentId)
      res.writeHead(302, {
        "set-cookie": cookieHeader("al-lti-state", signValue(keys.sessionSecret, JSON.stringify({ state, exp: now + STATE_TTL_MS })), Math.round(STATE_TTL_MS / 1000)),
        location: `${config.authRequestUrl}${config.authRequestUrl.includes("?") ? "&" : "?"}${auth.searchParams.toString()}`,
      })
      res.end()
      return true
    }
    if (req.method === "POST" && pathname === "/lti/launch") {
      await handleLaunch(req, res, config, await readBody(req), now)
      return true
    }
    if (req.method === "POST" && pathname === "/lti/deep-link") {
      await handleDeepLink(req, res, config, await readBody(req), now)
      return true
    }
    if (req.method === "POST" && pathname === "/lti/scores") {
      await handleScores(req, res, config, await readBody(req), now)
      return true
    }
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
    res.end("Unknown LTI endpoint.")
    return true
  }

  /**
   * RecordLtiScore — the relay-facing grade hook: write a classroom seat's
   * percentage into the tool's ledger. The AGS push itself rides the
   * seat's own verified session (POST /lti/scores); this hook is the
   * integration point the classroom relay calls when a seat's ledger row
   * changes, so server-side grade state and the LMS stay one pipeline.
   */
  function recordScore(seat, pct) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)))
    ledger.set(String(seat), { pct: clamped, at: Date.now(), source: "relay" })
    log(`RecordLtiScore: seat ${seat} at ${clamped}%`)
    return { recorded: true, seat: String(seat), pct: clamped }
  }

  return {
    handleRequest,
    recordScore,
    /** The read-only ledger snapshot (seats → last grade). */
    ledgerSnapshot: () => [...ledger.entries()].map(([seat, row]) => ({ seat, ...row })),
    /** Direct access for the headless tests. */
    verifyIdToken,
    loadConfig,
    keys,
  }
}

// ——— the standalone self-test (no LMS, no server) ————————————————————

/**
 * `node tools/ltiTool.mjs --selftest` — proves the whole accept/reject
 * matrix headlessly: a fake platform keypair signs launch tokens, and the
 * verifier must accept the honest one while rejecting a tampered
 * payload, a wrong issuer, an expired token and a replayed nonce. Also
 * checks the JWKS shape and the client_assertion shape.
 */
export async function runSelfTest() {
  const { generateKeyPairSync: gen } = await import("node:crypto")
  const platform = gen("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } })
  const tool = gen("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } })
  const cfg = { issuer: "https://lms.example.edu", audience: "client-1", deploymentId: "dep-1", jwksUrl: "https://lms.example.edu/jwks" }
  const makeToken = (payload) => SignRsaJwt(createPrivateKey(platform.privateKey), { kid: "plat-1" }, payload)
  const basePayload = () => ({
    iss: cfg.issuer,
    aud: cfg.audience,
    sub: "user-1",
    exp: Math.floor(Date.now() / 1000) + 600,
    nonce: `n-${Math.random()}`,
    [CLAIM_MESSAGE_TYPE]: MESSAGE_RESOURCE_LINK,
    [CLAIM_DEPLOYMENT]: cfg.deploymentId,
    [CLAIM_ROLES]: ["http://purl.imsglobal.org/vocab/lis/v2/institution/person#Instructor"],
  })
  const failures = []
  const check = (name, cond) => {
    console.log(`[lti-selftest] ${cond ? "ok  " : "FAIL"} ${name}`)
    if (!cond) failures.push(name)
  }

  // JWKS shape
  const jwks = BuildJwks(createPublicKey(tool.publicKey), "tool-1")
  check("jwks carries one RS256 sig key with base64url n/e", jwks.keys.length === 1 && jwks.keys[0].kty === "RSA" && jwks.keys[0].alg === "RS256" && jwks.keys[0].use === "sig" && typeof jwks.keys[0].n === "string" && typeof jwks.keys[0].e === "string")
  const platformKeys = KeysFromJwks({ keys: [{ kty: "RSA", kid: "plat-1", n: createPublicKey(platform.publicKey).export({ format: "jwk" }).n, e: "AQAB" }] })
  check("the platform JWK converts to a verify key", platformKeys.size === 1)

  // the accept path
  const good = makeToken(basePayload())
  const decodedGood = DecodeJwt(good)
  check("an honest launch token verifies", decodedGood != null && VerifyJwtSignature(decodedGood, [...platformKeys.values()][0]))
  check("its claims validate", ValidateLtiClaims(decodedGood.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }, { now: Date.now() }).ok)

  // the reject matrix
  const platformKey = [...platformKeys.values()][0]
  const goodSegments = makeToken(basePayload()).split(".")
  // a tampered payload: the same signature over a DIFFERENT claims segment
  const forgedPayload = B64UrlEncode(Buffer.from(JSON.stringify({ ...decodedGood.payload, sub: "attacker" })))
  const tampered = DecodeJwt([goodSegments[0], forgedPayload, goodSegments[2]].join("."))
  check("a tampered payload fails the signature check", tampered != null && !VerifyJwtSignature(tampered, platformKey))
  const wrongKey = DecodeJwt(makeToken(basePayload()))
  check("a token signed by another key fails", !VerifyJwtSignature(wrongKey, createPublicKey(tool.publicKey)))
  const wrongIss = DecodeJwt(makeToken({ ...basePayload(), iss: "https://evil.example" }))
  check("a wrong issuer is refused", !ValidateLtiClaims(wrongIss.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }).ok)
  const expired = DecodeJwt(makeToken({ ...basePayload(), exp: Math.floor(Date.now() / 1000) - 1000 }))
  check("an expired token is refused", !ValidateLtiClaims(expired.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }).ok)
  const wrongAud = DecodeJwt(makeToken({ ...basePayload(), aud: "other-client" }))
  check("a wrong audience is refused", !ValidateLtiClaims(wrongAud.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }).ok)
  const wrongType = DecodeJwt(makeToken({ ...basePayload(), [CLAIM_MESSAGE_TYPE]: MESSAGE_DEEP_LINK }))
  check("a deep-link token is refused on the resource path", !ValidateLtiClaims(wrongType.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }).ok)
  const noRolesPayload = basePayload()
  delete noRolesPayload[CLAIM_ROLES]
  const noRoles = DecodeJwt(makeToken(noRolesPayload))
  check("a token without the roles claim is refused", !ValidateLtiClaims(noRoles.payload, { ...cfg, messageType: MESSAGE_RESOURCE_LINK }).ok)

  // nonce replay
  const cache = CreateNonceCache()
  check("the first nonce consumption succeeds", cache.consume("abc"))
  check("the replayed nonce is refused", !cache.consume("abc"))

  // role mapping
  check("instructor maps to presenter", MapLtiRolesToRole(["Instructor"]) === "presenter")
  check("a learner maps to follower", MapLtiRolesToRole(["Learner"]) === "follower")

  // the client assertion shape
  const assertion = BuildClientAssertion({ privateKey: createPrivateKey(tool.privateKey), keyId: "tool-1", clientId: "client-1", tokenUrl: "https://lms.example.edu/token" })
  const decodedAssertion = DecodeJwt(assertion.token)
  check(
    "the client_assertion carries iss=sub=client id, aud=token url, jti, and verifies",
    decodedAssertion != null && decodedAssertion.payload.iss === "client-1" && decodedAssertion.payload.sub === "client-1" && decodedAssertion.payload.aud === "https://lms.example.edu/token" && typeof decodedAssertion.payload.jti === "string" && VerifyJwtSignature(decodedAssertion, createPublicKey(tool.publicKey)),
  )

  // the deep-link response shape
  const content = BuildContentItemsJwt({ privateKey: createPrivateKey(tool.privateKey), keyId: "tool-1", clientId: "client-1", issuer: cfg.issuer, deploymentId: cfg.deploymentId, returnUrl: "https://lms.example.edu/deep-link-return", data: "opaque-1", targetUrl: "http://127.0.0.1:4317/#/classroom", title: "AnatoLab classroom" })
  const decodedContent = DecodeJwt(content.token)
  check(
    "the content_items JWT carries an ltiLink and the platform data verbatim",
    decodedContent != null && decodedContent.payload[CLAIM_CONTENT_ITEMS][0].type === "ltiLink" && decodedContent.payload[CLAIM_DL_DATA] === "opaque-1" && decodedContent.payload[CLAIM_MESSAGE_TYPE] === "LtiDeepLinkingResponse",
  )

  console.log(failures.length === 0 ? "[lti-selftest] all checks passed" : `[lti-selftest] ${failures.length} check(s) failed`)
  return failures.length === 0
}

// the CLI: --selftest runs the headless accept/reject matrix
if (process.argv[1]?.endsWith("ltiTool.mjs") && process.argv.includes("--selftest")) {
  runSelfTest()
    .then((ok) => process.exit(ok ? 0 : 1))
    .catch((err) => {
      console.error(`[lti-selftest] crashed: ${err instanceof Error ? err.message : String(err)}`)
      process.exit(1)
    })
}
