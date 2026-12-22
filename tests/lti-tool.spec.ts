import { describe, expect, it, beforeEach, afterEach, vi } from "vitest"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  B64UrlDecode,
  B64UrlEncode,
  BuildClientAssertion,
  BuildContentItemsJwt,
  BuildJwks,
  CLAIM_CONTENT_ITEMS,
  CLAIM_DL_DATA,
  CLAIM_MESSAGE_TYPE,
  CLAIM_ROLES,
  CreateNonceCache,
  DecodeJwt,
  KeysFromJwks,
  LoadPlatformConfig,
  MapLtiRolesToRole,
  MESSAGE_RESOURCE_LINK,
  SignRsaJwt,
  ValidateLtiClaims,
  VerifyJwtSignature,
  CreateLtiTool,
  PLATFORM_CONFIG_NAME,
} from "../tools/ltiTool.mjs"
import { generateKeyPairSync, createPublicKey, createPrivateKey } from "node:crypto"
import { ReadLtiLaunchQuery, BuildLtiScoreBody, EmitLtiScore } from "@/lib/ltiKeys"

/**
 * lti-tool.spec.ts — the LTI 1.3 tool's headless accept/reject matrix
 * (LTI-13): a fake platform keypair signs launch id_tokens and the
 * verifier must accept the honest one while refusing every attack shape —
 * a tampered payload, a wrong issuer, a wrong audience, an expired token,
 * a replayed nonce, a wrong message type, a missing roles claim. The JWKS
 * shape, the client_assertion shape, the deep-link response shape and the
 * browser-side launch reader ride alongside.
 */

/** A fresh RSA keypair (the fake platform's and the tool's). */
function makeKeyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  })
  return { publicPem: publicKey, privatePem: privateKey }
}

const CFG = {
  issuer: "https://lms.example.edu",
  audience: "anatolab-client-1",
  deploymentId: "deployment-7",
  jwksUrl: "https://lms.example.edu/api/lti/security/jwks",
  accessTokenUrl: "https://lms.example.edu/login/oauth2/token",
}

/** One honest LTI 1.3 resource-launch payload with overridable claims. */
function launchPayload(over: Record<string, unknown> = {}, now = Date.now()) {
  return {
    iss: CFG.issuer,
    aud: CFG.audience,
    sub: "user-42",
    exp: Math.floor(now / 1000) + 600,
    nonce: `nonce-${Math.random()}`,
    name: "Dr. Test Instructor",
    [CLAIM_MESSAGE_TYPE]: MESSAGE_RESOURCE_LINK,
    "https://purl.imsglobal.org/spec/lti/claim/deployment_id": CFG.deploymentId,
    [CLAIM_ROLES]: ["http://purl.imsglobal.org/vocab/lis/v2/institution/person#Instructor"],
    "https://purl.imsglobal.org/spec/lti/claim/ags": { lineitem: "https://lms.example.edu/api/lti/courses/1/line_items/9" },
    ...over,
  }
}

/** Sign a launch token with the fake platform key. */
function signLaunch(keys: { privatePem: string }, payload: Record<string, unknown>) {
  return SignRsaJwt(createPrivateKey(keys.privatePem), { kid: "plat-1" }, payload)
}

describe("the JWT primitives", () => {
  it("base64url round-trips bytes", () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255])
    expect([...B64UrlDecode(B64UrlEncode(bytes))]).toEqual([...bytes])
  })

  it("decodes a compact JWT into header, payload and signature", () => {
    const platform = makeKeyPair()
    const token = signLaunch(platform, launchPayload())
    const decoded = DecodeJwt(token)
    expect(decoded).not.toBeNull()
    expect(decoded!.header.alg).toBe("RS256")
    expect(decoded!.header.kid).toBe("plat-1")
    expect(decoded!.payload.sub).toBe("user-42")
    expect(decoded!.signature.length).toBeGreaterThan(0)
  })

  it("refuses malformed tokens (wrong segment count, bad base64, bad JSON)", () => {
    expect(DecodeJwt("only-two.parts")).toBeNull()
    expect(DecodeJwt("a.!!!.b")).toBeNull()
    expect(DecodeJwt("")).toBeNull()
  })
})

describe("the JWKS contract", () => {
  it("exports one RS256 sig key with base64url n and e", () => {
    const tool = makeKeyPair()
    const jwks = BuildJwks(createPublicKey(tool.publicPem), "tool-key-1")
    expect(jwks.keys).toHaveLength(1)
    const key = jwks.keys[0] as { kty: string; kid: string; n: string; e: string; alg: string; use: string }
    expect(key.kty).toBe("RSA")
    expect(key.kid).toBe("tool-key-1")
    expect(key.alg).toBe("RS256")
    expect(key.use).toBe("sig")
    // n decodes back to the modulus bytes; e is the standard 65537
    expect(B64UrlDecode(key.n).length).toBe(256)
    expect(B64UrlDecode(key.e).toString("utf8")).toBe("\u0001\u0000\u0001")
  })

  it("converts a platform JWKS into verify-capable keys, per kid", () => {
    const platform = makeKeyPair()
    const jwk = createPublicKey(platform.publicPem).export({ format: "jwk" }) as { n: string; e: string }
    const keys = KeysFromJwks({ keys: [{ kty: "RSA", kid: "plat-1", n: jwk.n, e: jwk.e }] })
    expect(keys.size).toBe(1)
    const token = signLaunch(platform, launchPayload())
    expect(VerifyJwtSignature(DecodeJwt(token)!, [...keys.values()][0]!)).toBe(true)
    // non-RSA entries and kid-less entries are skipped honestly
    expect(KeysFromJwks({ keys: [{ kty: "oct", kid: "x" }, { n: jwk.n, e: jwk.e }] }).size).toBe(0)
  })
})

describe("the launch accept/reject matrix", () => {
  const platform = makeKeyPair()
  const platformKey = createPublicKey(platform.publicPem)
  const now = Date.parse("2025-06-01T10:00:00Z")
  const expected = {
    issuer: CFG.issuer,
    audience: CFG.audience,
    deploymentId: CFG.deploymentId,
    messageType: MESSAGE_RESOURCE_LINK,
  }

  it("accepts an honestly signed, honest-claims launch token", () => {
    const token = signLaunch(platform, launchPayload({}, now))
    const decoded = DecodeJwt(token)!
    expect(VerifyJwtSignature(decoded, platformKey)).toBe(true)
    const verdict = ValidateLtiClaims(decoded.payload, expected, { now })
    expect(verdict.ok).toBe(true)
  })

  it("rejects a tampered payload (the signature no longer matches)", () => {
    const segments = signLaunch(platform, launchPayload({}, now)).split(".")
    const forged = B64UrlEncode(Buffer.from(JSON.stringify({ ...DecodeJwt(segments.join("."))!.payload, sub: "attacker" })))
    const tampered = DecodeJwt([segments[0], forged, segments[2]].join("."))!
    expect(VerifyJwtSignature(tampered, platformKey)).toBe(false)
  })

  it("rejects a token signed by another key", () => {
    const attacker = makeKeyPair()
    const token = DecodeJwt(signLaunch(attacker, launchPayload({}, now)))!
    expect(VerifyJwtSignature(token, platformKey)).toBe(false)
  })

  it("rejects a wrong issuer and a wrong audience", () => {
    const wrongIss = DecodeJwt(signLaunch(platform, launchPayload({ iss: "https://evil.example" }, now)))!
    const wrongAud = DecodeJwt(signLaunch(platform, launchPayload({ aud: "other-client" }, now)))!
    const issVerdict = ValidateLtiClaims(wrongIss.payload, expected, { now })
    expect(issVerdict.ok).toBe(false)
    expect(issVerdict.reason).toContain("issuer")
    const audVerdict = ValidateLtiClaims(wrongAud.payload, expected, { now })
    expect(audVerdict.ok).toBe(false)
    expect(audVerdict.reason).toContain("audience")
    // an aud ARRAY containing the client id is legal per the OIDC contract
    const audArray = DecodeJwt(signLaunch(platform, launchPayload({ aud: [CFG.audience, "someone-else"] }, now)))!
    expect(ValidateLtiClaims(audArray.payload, expected, { now }).ok).toBe(true)
  })

  it("rejects an expired token but honors the 300 s clock skew", () => {
    const expired = DecodeJwt(signLaunch(platform, launchPayload({ exp: Math.floor(now / 1000) - 1000 }, now)))!
    const verdict = ValidateLtiClaims(expired.payload, expected, { now })
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toContain("expired")
    // 200 s stale is inside the skew window — accepted
    const stale = DecodeJwt(signLaunch(platform, launchPayload({ exp: Math.floor(now / 1000) - 200 }, now)))!
    expect(ValidateLtiClaims(stale.payload, expected, { now }).ok).toBe(true)
  })

  it("rejects a missing nonce, a missing subject and a replayed nonce", () => {
    const noNonce = DecodeJwt(signLaunch(platform, launchPayload({ nonce: undefined }, now)))!
    expect(ValidateLtiClaims(noNonce.payload, expected, { now }).ok).toBe(false)
    const noSub = DecodeJwt(signLaunch(platform, launchPayload({ sub: "" }, now)))!
    expect(ValidateLtiClaims(noSub.payload, expected, { now }).ok).toBe(false)
    // the replay cache: first consumption true, replay false
    const cache = CreateNonceCache()
    expect(cache.consume("abc-1", now)).toBe(true)
    expect(cache.consume("abc-1", now)).toBe(false)
    // TTL: after 10 minutes the nonce is forgotten
    expect(cache.consume("abc-2", now)).toBe(true)
    expect(cache.consume("abc-2", now + 10 * 60 * 1000 + 1)).toBe(true)
  })

  it("rejects the wrong message type and a missing roles claim", () => {
    const deepLink = DecodeJwt(signLaunch(platform, launchPayload({ [CLAIM_MESSAGE_TYPE]: "LtiDeepLinkingRequest" }, now)))!
    const wrongType = ValidateLtiClaims(deepLink.payload, expected, { now })
    expect(wrongType.ok).toBe(false)
    expect(wrongType.reason).toContain("message_type")
    const noRolesPayload: Record<string, unknown> = launchPayload({}, now)
    delete noRolesPayload[CLAIM_ROLES]
    const noRoles = ValidateLtiClaims(DecodeJwt(signLaunch(platform, noRolesPayload))!.payload, expected, { now })
    expect(noRoles.ok).toBe(false)
    expect(noRoles.reason).toContain("roles")
  })

  it("maps the LTI roles to the classroom roles honestly", () => {
    expect(MapLtiRolesToRole(["http://purl.imsglobal.org/vocab/lis/v2/institution/person#Instructor"])).toBe("presenter")
    expect(MapLtiRolesToRole(["Instructor"])).toBe("presenter")
    expect(MapLtiRolesToRole(["Faculty"])).toBe("presenter")
    expect(MapLtiRolesToRole(["http://purl.imsglobal.org/vocab/lis/v2/institution/person#Student"])).toBe("follower")
    expect(MapLtiRolesToRole([])).toBe("follower")
  })
})

describe("the AGS client-credentials assertion", () => {
  it("builds iss=sub=client id, aud=token url, a unique jti — RS256-signed", () => {
    const tool = makeKeyPair()
    const now = Date.parse("2025-06-01T10:00:00Z")
    const one = BuildClientAssertion({
      privateKey: createPrivateKey(tool.privatePem),
      keyId: "tool-1",
      clientId: "anatolab-client-1",
      tokenUrl: CFG.accessTokenUrl,
      now,
    })
    const two = BuildClientAssertion({
      privateKey: createPrivateKey(tool.privatePem),
      keyId: "tool-1",
      clientId: "anatolab-client-1",
      tokenUrl: CFG.accessTokenUrl,
      now,
    })
    for (const assertion of [one, two]) {
      const decoded = DecodeJwt(assertion.token)!
      expect(decoded.header.alg).toBe("RS256")
      expect(decoded.header.kid).toBe("tool-1")
      expect(decoded.payload.iss).toBe("anatolab-client-1")
      expect(decoded.payload.sub).toBe("anatolab-client-1")
      expect(decoded.payload.aud).toBe(CFG.accessTokenUrl)
      expect(typeof decoded.payload.jti).toBe("string")
      expect(decoded.payload.exp).toBe((decoded.payload.iat as number) + 300)
      expect(VerifyJwtSignature(decoded, createPublicKey(tool.publicPem))).toBe(true)
    }
    // every assertion carries a fresh jti
    expect(DecodeJwt(one.token)!.payload.jti).not.toBe(DecodeJwt(two.token)!.payload.jti)
  })
})

describe("the deep-linking response", () => {
  it("carries an ltiLink content item and the platform data verbatim", () => {
    const tool = makeKeyPair()
    const content = BuildContentItemsJwt({
      privateKey: createPrivateKey(tool.privatePem),
      keyId: "tool-1",
      clientId: "anatolab-client-1",
      issuer: CFG.issuer,
      deploymentId: CFG.deploymentId,
      returnUrl: "https://lms.example.edu/deep-linking-return",
      data: "opaque-blob-7",
      targetUrl: "http://127.0.0.1:4317/#/classroom",
      title: "AnatoLab classroom",
      now: Date.parse("2025-06-01T10:00:00Z"),
    })
    const decoded = DecodeJwt(content.token)!
    expect(decoded.payload[CLAIM_MESSAGE_TYPE]).toBe("LtiDeepLinkingResponse")
    expect(decoded.payload[CLAIM_DL_DATA]).toBe("opaque-blob-7")
    const items = decoded.payload[CLAIM_CONTENT_ITEMS] as { type: string; url: string; title: string }[]
    expect(items).toHaveLength(1)
    expect(items[0].type).toBe("ltiLink")
    expect(items[0].url).toBe("http://127.0.0.1:4317/#/classroom")
    expect(VerifyJwtSignature(decoded, createPublicKey(tool.publicPem))).toBe(true)
    expect(content.returnUrl).toBe("https://lms.example.edu/deep-linking-return")
  })
})

describe("the whole tool instance against a stubbed platform", () => {
  const platform = makeKeyPair()
  const platformKey = createPublicKey(platform.publicPem)
  let tool: ReturnType<typeof CreateLtiTool>
  let dirs: string[] = []
  let jwksRequests = 0

  beforeEach(() => {
    const dir = mkdtempSync(join(tmpdir(), "anatolab-lti-test-"))
    dirs.push(dir)
    const configPath = join(dir, PLATFORM_CONFIG_NAME)
    writeFileSync(
      configPath,
      JSON.stringify({
        issuer: CFG.issuer,
        clientId: CFG.audience,
        deploymentId: CFG.deploymentId,
        authRequestUrl: "https://lms.example.edu/api/lti/authorize_redirect",
        jwksUrl: CFG.jwksUrl,
        accessTokenUrl: CFG.accessTokenUrl,
      }),
    )
    jwksRequests = 0
    // the platform JWKS stub: serves the fake platform key under kid plat-1
    const fetchImpl = async (url: string) => {
      if (String(url).startsWith(CFG.jwksUrl)) {
        jwksRequests += 1
        const jwk = platformKey.export({ format: "jwk" }) as { n: string; e: string }
        return new Response(JSON.stringify({ keys: [{ kty: "RSA", kid: "plat-1", n: jwk.n, e: jwk.e, alg: "RS256", use: "sig" }] }), { status: 200 })
      }
      return new Response("not found", { status: 404 })
    }
    tool = CreateLtiTool({ configPath, keysDir: dir, log: () => {}, fetchImpl: fetchImpl as unknown as typeof fetch })
  })

  afterEach(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
    dirs = []
  })

  it("loads the registration and verifies an honest launch end to end", async () => {
    const { config } = tool.loadConfig()
    expect(config?.issuer).toBe(CFG.issuer)
    const token = signLaunch(platform, launchPayload())
    const verdict = await tool.verifyIdToken(token, config!, MESSAGE_RESOURCE_LINK)
    expect(verdict.ok).toBe(true)
    expect(jwksRequests).toBe(1)
  })

  it("refuses the SAME nonce twice (the replay cache) and names it", async () => {
    const { config } = tool.loadConfig()
    const payload = launchPayload()
    const token = signLaunch(platform, payload)
    const first = await tool.verifyIdToken(token, config!, MESSAGE_RESOURCE_LINK)
    expect(first.ok).toBe(true)
    const replay = await tool.verifyIdToken(signLaunch(platform, payload), config!, MESSAGE_RESOURCE_LINK)
    expect(replay.ok).toBe(false)
    expect(replay.reason).toContain("replay")
  })

  it("refuses a tampered token with the signature reason (no secrets)", async () => {
    const { config } = tool.loadConfig()
    const segments = signLaunch(platform, launchPayload()).split(".")
    const forged = B64UrlEncode(Buffer.from(JSON.stringify({ ...DecodeJwt(segments.join("."))!.payload, sub: "attacker" })))
    const verdict = await tool.verifyIdToken([segments[0], forged, segments[2]].join("."), config!, MESSAGE_RESOURCE_LINK)
    expect(verdict.ok).toBe(false)
    expect(verdict.reason).toContain("signature")
  })

  it("refuses an expired token and a wrong issuer through the instance path", async () => {
    const { config } = tool.loadConfig()
    const expired = signLaunch(platform, launchPayload({ exp: Math.floor(Date.now() / 1000) - 4000 }))
    const expiredVerdict = await tool.verifyIdToken(expired, config!, MESSAGE_RESOURCE_LINK)
    expect(expiredVerdict.ok).toBe(false)
    expect(expiredVerdict.reason).toContain("expired")
    const wrongIss = signLaunch(platform, launchPayload({ iss: "https://evil.example" }))
    const issVerdict = await tool.verifyIdToken(wrongIss, config!, MESSAGE_RESOURCE_LINK)
    expect(issVerdict.ok).toBe(false)
    expect(issVerdict.reason).toContain("issuer")
  })

  it("records relay grade rows through the RecordLtiScore hook", () => {
    const res = tool.recordScore("seat-3", 87)
    expect(res).toEqual({ recorded: true, seat: "seat-3", pct: 87 })
    // out-of-range percentages clamp honestly
    expect(tool.recordScore("seat-3", 250).pct).toBe(100)
    expect(tool.recordScore("seat-3", -5).pct).toBe(0)
    const ledger = tool.ledgerSnapshot()
    expect(ledger).toHaveLength(1)
    expect(ledger[0].pct).toBe(0)
  })
})

describe("the shipped platform registration template", () => {
  it("loads as an honest unconfigured template (placeholders refused)", () => {
    const { config, error } = LoadPlatformConfig(join(process.cwd(), "public", "data", PLATFORM_CONFIG_NAME))
    expect(config).toBeNull()
    expect(error).toContain("placeholders")
  })
})

describe("the browser-side launch reader (src/lib/ltiKeys.ts)", () => {
  it("reads the lti landing flags out of the hash route", () => {
    expect(ReadLtiLaunchQuery("#/classroom?lti=1&role=presenter")).toEqual({ active: true, role: "presenter" })
    expect(ReadLtiLaunchQuery("#/classroom?lti=1&role=follower")).toEqual({ active: true, role: "follower" })
    expect(ReadLtiLaunchQuery("#/classroom")).toEqual({ active: false, role: null })
    expect(ReadLtiLaunchQuery("#/classroom?lti=1&role=hacker")).toEqual({ active: true, role: null })
  })

  it("builds and clamps the score POST body", () => {
    expect(BuildLtiScoreBody("seat-2", 91)).toEqual({ seat: "seat-2", pct: 91 })
    expect(BuildLtiScoreBody("seat-2", 91.4, "https://lms/lineitems/1")).toEqual({ seat: "seat-2", pct: 91, lineitem: "https://lms/lineitems/1" })
    expect(BuildLtiScoreBody("seat-2", 999).pct).toBe(100)
    expect(BuildLtiScoreBody("seat-2", -3).pct).toBe(0)
  })

  it("emits a score to the origin's /lti/scores with the same-origin cookie", async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const stub = (await import("./helpers/fetchStub")).makeFetchStub(calls, { status: 200, json: { ok: true, pushed: true } })
    vi.stubGlobal("fetch", stub)
    const result = await EmitLtiScore("seat-9", 64)
    expect(result.ok).toBe(true)
    expect(result.pushed).toBe(true)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe("/lti/scores")
    expect(calls[0].init.credentials).toBe("same-origin")
    const body = JSON.parse(String(calls[0].init.body)) as { seat: string; pct: number }
    expect(body).toEqual({ seat: "seat-9", pct: 64 })
    vi.unstubAllGlobals()
  })

  it("reports the honest failure when the endpoint refuses", async () => {
    const stub = (await import("./helpers/fetchStub")).makeFetchStub([], { status: 401, json: { ok: false } })
    vi.stubGlobal("fetch", stub)
    const result = await EmitLtiScore("seat-9", 64)
    expect(result.ok).toBe(false)
    expect(result.pushed).toBe(false)
    expect(result.message).toContain("401")
    vi.unstubAllGlobals()
  })
})
