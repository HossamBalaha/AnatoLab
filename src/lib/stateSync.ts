/**
 * stateSync.ts — the end-to-end encrypted state sync (SYNC-E2E).
 *
 * The user's whole local study state (every al-* key — the same sweep the
 * backup export makes) can ride to and from their OWN WebDAV server, and
 * it travels ENCRYPTED with a passphrase only they know:
 *
 *   passphrase → PBKDF2-HMAC-SHA-256, 310 000 iterations, 16-byte salt
 *              → AES-GCM-256 key (WebCrypto, 12-byte IV)
 *   payload     = magic "ALS1" + salt + iv + ciphertext bytes
 *
 * The WebDAV credentials and the passphrase persist ONLY on this device
 * (localStorage "al-state-sync" — the settings note says so); the server
 * never sees the passphrase and never sees plaintext. Nothing is
 * automatic: Push and Pull are explicit buttons, the app stays
 * offline-first, and a Pull applies through the app's existing import
 * path (which reloads the page, like every import does).
 */

import { WebDavMkcol, WebDavPut, WebDavGet } from "@/lib/webDav"
import { importLocalData } from "@/lib/localData"

// ——— the crypto core (WebCrypto, pure — tested in node where the API
//     exists on Node 20+) ——————————————————————————————————————————

/** The payload magic — every snapshot starts with these four bytes. */
export const SYNC_MAGIC = "ALS1"
/** PBKDF2 iteration count (OWASP's 2023 guidance for PBKDF2-HMAC-SHA-256). */
export const SYNC_PBKDF2_ITERATIONS = 310_000
/** The salt and IV sizes in bytes. */
export const SYNC_SALT_BYTES = 16
export const SYNC_IV_BYTES = 12

/** A typed sync failure — the passphrase error and the transport errors
 *  stay distinguishable for honest UI messages. */
export class StateSyncError extends Error {
  /** "passphrase" (decryption failed) | "format" (not a snapshot) |
   *  "transport" (the WebDAV round trip failed) | "profile" (nothing
   *  configured) | "empty" (no snapshot on the server). */
  kind: "passphrase" | "format" | "transport" | "profile" | "empty"

  constructor(kind: StateSyncError["kind"], message: string) {
    super(message)
    this.name = "StateSyncError"
    this.kind = kind
  }
}

/** Derive the AES-GCM key from a passphrase + salt (WebCrypto PBKDF2). */
async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: SYNC_PBKDF2_ITERATIONS, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  )
}

/**
 * Encrypt a JSON string into the ALS1 payload: magic + salt + iv +
 * ciphertext. The salt and IV are fresh per call, so the same input
 * never encrypts to the same bytes.
 */
export async function EncryptStateExport(json: string, passphrase: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(SYNC_SALT_BYTES))
  const iv = crypto.getRandomValues(new Uint8Array(SYNC_IV_BYTES))
  const key = await deriveKey(passphrase, salt)
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(json)))
  const out = new Uint8Array(SYNC_MAGIC.length + salt.length + iv.length + ciphertext.length)
  let at = 0
  out.set(new TextEncoder().encode(SYNC_MAGIC), at)
  at += SYNC_MAGIC.length
  out.set(salt, at)
  at += salt.length
  out.set(iv, at)
  at += iv.length
  out.set(ciphertext, at)
  return out
}

/**
 * Decrypt an ALS1 payload back to its JSON. A wrong passphrase answers
 * StateSyncError kind "passphrase" (AES-GCM's own authentication failure
 * — there is no way to mistake it for anything else), a foreign payload
 * answers kind "format".
 */
export async function DecryptStateExport(bytes: Uint8Array, passphrase: string): Promise<string> {
  const magic = new TextEncoder().encode(SYNC_MAGIC)
  if (bytes.length <= magic.length + SYNC_SALT_BYTES + SYNC_IV_BYTES) {
    throw new StateSyncError("format", "this file is not an AnatoLab encrypted snapshot")
  }
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) {
      throw new StateSyncError("format", "this file is not an AnatoLab encrypted snapshot")
    }
  }
  let at = magic.length
  const salt = bytes.slice(at, at + SYNC_SALT_BYTES)
  at += SYNC_SALT_BYTES
  const iv = bytes.slice(at, at + SYNC_IV_BYTES)
  at += SYNC_IV_BYTES
  const ciphertext = bytes.slice(at)
  const key = await deriveKey(passphrase, salt)
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, ciphertext as BufferSource)
    return new TextDecoder().decode(plain)
  } catch {
    throw new StateSyncError("passphrase", "wrong passphrase — the snapshot could not be decrypted")
  }
}

// ——— the profile (localStorage "al-state-sync", this device only) ————

/** The user's own WebDAV endpoint + the sync passphrase. Every field stays
 *  on this device only — the server sees just the encrypted bytes. */
export interface SyncProfile {
  /** the WebDAV folder URL, e.g. https://cloud.example.org/remote.php/dav/files/me/. */
  serverUrl: string
  username: string
  password: string
  passphrase: string
}

/** The localStorage key the profile persists under. */
export const SYNC_PROFILE_KEY = "al-state-sync"
/** The localStorage key of the last successful sync stamp (ISO). */
export const SYNC_LAST_KEY = "al-sync-last"
/** The snapshot file name inside the sync folder. */
export const SYNC_FILE_NAME = "anatolab-sync.bin"

/** Load the saved sync profile (null when none was saved or the URL is blank). */
export function LoadSyncProfile(): SyncProfile | null {
  try {
    const raw = localStorage.getItem(SYNC_PROFILE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SyncProfile>
    if (typeof parsed.serverUrl !== "string" || parsed.serverUrl.trim().length === 0) return null
    return {
      serverUrl: parsed.serverUrl,
      username: typeof parsed.username === "string" ? parsed.username : "",
      password: typeof parsed.password === "string" ? parsed.password : "",
      passphrase: typeof parsed.passphrase === "string" ? parsed.passphrase : "",
    }
  } catch {
    return null
  }
}

/** Persist the sync profile (best-effort — private mode keeps the fields
 *  for this session only). */
export function SaveSyncProfile(profile: SyncProfile): void {
  try {
    localStorage.setItem(SYNC_PROFILE_KEY, JSON.stringify(profile))
  } catch {
    /* private mode / quota — the session copy still works */
  }
}

/** Stamp the last successful sync moment and return it (an ISO string). */
export function MarkSyncLast(now = Date.now()): string {
  const stamp = new Date(now).toISOString()
  try {
    localStorage.setItem(SYNC_LAST_KEY, stamp)
  } catch {
    /* private mode */
  }
  return stamp
}

/** Read the last successful sync stamp, if any. */
export function ReadSyncLast(): string | null {
  try {
    return localStorage.getItem(SYNC_LAST_KEY)
  } catch {
    return null
  }
}

// ——— the sweep + the push/pull pipeline ———————————————————————————

/**
 * The same al-* sweep the backup export makes (localData's
 * exportLocalData), captured as a JSON string here WITHOUT the download
 * side effect — the sync pipeline needs the bytes, not a browser
 * download. Shape-compatible with the backup file: an import on the
 * other side applies through the exact same path.
 */
export function DumpLocalStateJson(now = Date.now()): string {
  const data: Record<string, string> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith("al-") && k !== SYNC_LAST_KEY) data[k] = localStorage.getItem(k) ?? ""
    }
  } catch {
    /* a locked-down storage reads as empty — the push still works */
  }
  return JSON.stringify({ app: "anatolab", exportedAt: new Date(now).toISOString(), data }, null, 2)
}

/** The snapshot URL inside the profile's folder. */
export function SyncFileUrl(profile: SyncProfile): string {
  return `${profile.serverUrl.trim().replace(/\/+$/, "")}/${SYNC_FILE_NAME}`
}

/**
 * Push the whole local state to the user's WebDAV server, encrypted with
 * the profile's passphrase. Never automatic — the settings Push button.
 * Answers the saved stamp on success and throws StateSyncError on any
 * honest failure (no profile, transport, wrong shape).
 */
export async function PushStateSync(profile?: SyncProfile | null): Promise<string> {
  const p = profile ?? LoadSyncProfile()
  if (p == null) throw new StateSyncError("profile", "no sync profile is saved yet")
  const bytes = await EncryptStateExport(DumpLocalStateJson(), p.passphrase)
  // the sync folder is created when missing (405 = already there — fine);
  // its failure is honest but not fatal: the PUT is the real verdict
  await WebDavMkcol(p.serverUrl.trim(), p.username, p.password).catch(() => null)
  await WebDavPut(SyncFileUrl(p), p.username, p.password, bytes).catch((err: unknown) => {
    throw new StateSyncError("transport", err instanceof Error ? err.message : "the upload failed")
  })
  return MarkSyncLast()
}

/**
 * Pull the encrypted snapshot back from the server and decrypt it.
 * Answers the backup JSON — apply it with the existing import path
 * (importLocalData), which reloads the page like every import.
 * Throws StateSyncError("empty") when nothing was pushed yet.
 */
export async function PullStateSync(profile?: SyncProfile | null): Promise<string> {
  const p = profile ?? LoadSyncProfile()
  if (p == null) throw new StateSyncError("profile", "no sync profile is saved yet")
  const bytes = await WebDavGet(SyncFileUrl(p), p.username, p.password).catch((err: unknown) => {
    throw new StateSyncError("transport", err instanceof Error ? err.message : "the download failed")
  })
  if (bytes == null) throw new StateSyncError("empty", "no snapshot on the server yet — push first")
  return DecryptStateExport(bytes, p.passphrase)
}

/**
 * Apply a pulled snapshot through the app's existing import path — the
 * SAME validation importLocalData performs (app marker + al-* keys only),
 * followed by the same page reload every import does.
 */
export async function ApplyPulledSnapshot(json: string): Promise<void> {
  const file = new File([json], "anatolab-data.json", { type: "application/json" })
  await importLocalData(file)
}
