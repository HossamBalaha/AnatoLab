/**
 * ltiTool.d.mts — the LTI 1.3 tool module's type surface (the module itself
 * is plain .mjs; the spec file and the server mount import it).
 */
import type { KeyObject } from "node:crypto"

export declare const CLAIM_MESSAGE_TYPE: "https://purl.imsglobal.org/spec/lti/claim/message_type"
export declare const CLAIM_DEPLOYMENT: "https://purl.imsglobal.org/spec/lti/claim/deployment_id"
export declare const CLAIM_ROLES: "https://purl.imsglobal.org/spec/lti/claim/roles"
export declare const CLAIM_AGS: "https://purl.imsglobal.org/spec/lti/claim/ags"
export declare const CLAIM_DL_SETTINGS: "https://purl.imsglobal.org/spec/lti/claim/deep_linking_settings"
export declare const CLAIM_CONTENT_ITEMS: "https://purl.imsglobal.org/spec/lti/claim/content_items"
export declare const CLAIM_DL_DATA: "https://purl.imsglobal.org/spec/lti/claim/data"
export declare const CLAIM_VERSION: "https://purl.imsglobal.org/spec/lti/claim/version"
export declare const MESSAGE_RESOURCE_LINK: "LtiResourceLinkRequest"
export declare const MESSAGE_DEEP_LINK: "LtiDeepLinkingRequest"
export declare const PLATFORM_CONFIG_NAME: string

export interface LtiJwtHeader {
  alg: string
  kid?: string
  typ?: string
  [key: string]: unknown
}

export interface LtiJwt {
  raw: string
  header: LtiJwtHeader
  payload: Record<string, unknown>
  signature: string
  signingInput: string
}

export interface LtiExpected {
  issuer: string
  audience: string
  deploymentId: string
  messageType: string
}

export interface LtiClaimsVerdict {
  ok: boolean
  reason?: string
}

export interface NonceCache {
  consume(nonce: string, now?: number): boolean
  size(): number
}

export interface LtiKeyPair {
  publicKey: KeyObject
  privateKey: KeyObject
  keyId: string
  jwks: { keys: { kty: string; kid: string; n: string; e: string; alg: string; use: string }[] }
}

export interface LtiPlatformConfig {
  issuer: string
  clientId: string
  audience: string
  deploymentId: string
  authRequestUrl: string
  jwksUrl: string
  accessTokenUrl: string
  targetLinkUri: string
  [key: string]: unknown
}

export declare function B64UrlEncode(buf: Uint8Array | ArrayBuffer): string
export declare function B64UrlDecode(str: string): Buffer
export declare function DecodeJwt(token: string): LtiJwt | null
export declare function SignRsaJwt(privateKey: KeyObject, header: Record<string, unknown>, payload: Record<string, unknown>): string
export declare function VerifyJwtSignature(decoded: LtiJwt, publicKey: KeyObject): boolean
export declare function JwkToKeyObject(jwk: Record<string, string>): KeyObject
export declare function KeysFromJwks(jwks: { keys?: Record<string, string>[] }): Map<string, KeyObject>
export declare function BuildJwks(publicKey: KeyObject, keyId: string): LtiKeyPair["jwks"]
export declare function ValidateLtiClaims(payload: Record<string, unknown>, expected: LtiExpected, opts?: { now?: number }): LtiClaimsVerdict
export declare function MapLtiRolesToRole(roles: string[]): "presenter" | "follower"
export declare function CreateNonceCache(ttlMs?: number): NonceCache
export declare function LoadOrCreateLtiKeys(keysDir?: string): LtiKeyPair
export declare function BuildClientAssertion(opts: { privateKey: KeyObject; keyId: string; clientId: string; tokenUrl: string; now?: number }): { token: string; expAt: number }
export declare function BuildContentItemsJwt(opts: { privateKey: KeyObject; keyId: string; clientId: string; issuer: string; deploymentId: string; returnUrl: string; data?: string; targetUrl: string; title?: string; now?: number }): { token: string; returnUrl: string }
export declare function LoadPlatformConfig(configPath?: string): { config: LtiPlatformConfig | null; error?: string }
export declare function ParseFormBody(raw: string | Buffer): Record<string, string>
export declare function ParseCookies(req: { headers: Record<string, string | string[] | undefined> }): Record<string, string>

export interface LtiToolInstance {
  mount(server: import("node:http").Server, prefix?: string): void
  loadConfig(): { config: LtiPlatformConfig | null; error?: string }
  verifyIdToken(token: string, cfg: LtiPlatformConfig, expectedMessageType: string, now?: number): Promise<LtiClaimsVerdict>
  recordScore(seat: string, pct: number): { recorded: boolean; seat: string; pct: number }
  ledgerSnapshot(): { seat: string; pct: number; at: number }[]
}

export declare function CreateLtiTool(opts?: { configPath?: string; keysDir?: string; log?: (msg: string, ...rest: unknown[]) => void; fetchImpl?: typeof fetch }): LtiToolInstance
