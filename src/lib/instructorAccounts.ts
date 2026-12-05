/**
 * instructorAccounts.ts — device-local instructor accounts (Task 6).
 *
 * HONEST SCOPE: this is a device-local identity gate, NOT server security.
 * The accounts and the grade ledger never leave this device: names, emails
 * and salted password hashes live in this browser's localStorage and are
 * used only to decide whether THIS device shows the instructor tools
 * (ledger export / clear). Anyone with access to the device's storage can
 * read the data — there is no server, no network call, and no claim of real
 * authentication anywhere in this module.
 *
 * Storage: the account list under "al-instructor-accounts" and the signed-in
 * account under "al-instructor-session" (just the account id + timestamp).
 * Passwords are never stored — only salt + SHA-256(salt+password) hex hashes
 * via crypto.subtle (a weaker deterministic digest stands in when subtle is
 * unavailable, e.g. insecure contexts; the gate stays local either way).
 */

import { useState } from "react"

// ——— the stored shapes —————————————————————————————————————————————

/** One instructor account — everything the local gate needs, nothing more. */
export interface InstructorAccount {
  /** stable local id ("ins-<time>-<random>") */
  id: string
  name: string
  email: string
  /** 16 random bytes as hex — the per-account salt */
  salt: string
  /** hex SHA-256 of salt+password (never the password itself) */
  passHash: string
  /** ISO timestamp of the registration */
  createdAt: string
}

/** The registration input. */
export interface RegisterInstructorInput {
  name: string
  email: string
  password: string
}

/** The signed-in marker — just the account id and when the sign-in happened. */
export interface InstructorSession {
  id: string
  at: string
}

/** localStorage keys (the app's al- namespace). */
const ACCOUNTS_KEY = "al-instructor-accounts"
const SESSION_KEY = "al-instructor-session"

/** The machine-readable failure codes registerInstructor can throw. */
export type InstructorErrorCode = "invalid-input" | "duplicate-email"

/** A coded register failure the UI can map to an honest message. */
export class InstructorAccountError extends Error {
  constructor(public readonly code: InstructorErrorCode) {
    super(code)
    this.name = "InstructorAccountError"
  }
}

// ——— storage helpers (never throw) ————————————————————————————————

/** localStorage access that never throws (node tests, private mode). */
function ls(): Storage | null {
  try {
    if (typeof localStorage === "undefined" || localStorage == null) return null
    return localStorage
  } catch {
    return null
  }
}

/** Session-memory copies for environments with no localStorage — the gate
 *  degrades to a per-session identity rather than disappearing entirely. */
let memoryAccounts: InstructorAccount[] = []
let memorySession: InstructorSession | null = null

/** Read the account list (empty when absent or corrupt). */
function readAccounts(): InstructorAccount[] {
  const store = ls()
  if (!store) return [...memoryAccounts]
  try {
    const parsed = JSON.parse(store.getItem(ACCOUNTS_KEY) ?? "[]") as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (a): a is InstructorAccount =>
        !!a &&
        typeof a === "object" &&
        typeof (a as InstructorAccount).id === "string" &&
        typeof (a as InstructorAccount).name === "string" &&
        typeof (a as InstructorAccount).email === "string" &&
        typeof (a as InstructorAccount).salt === "string" &&
        typeof (a as InstructorAccount).passHash === "string" &&
        typeof (a as InstructorAccount).createdAt === "string",
    )
  } catch {
    return []
  }
}

/** Persist the account list (best-effort — the memory copy is always kept). */
function writeAccounts(accounts: InstructorAccount[]): void {
  memoryAccounts = [...accounts]
  const store = ls()
  if (!store) return
  try {
    store.setItem(ACCOUNTS_KEY, JSON.stringify(accounts))
  } catch {
    /* private mode — the account exists only for this session */
  }
}

/** Read the signed-in session marker, if any. */
function readSession(): InstructorSession | null {
  const store = ls()
  if (!store) return memorySession
  try {
    const parsed = JSON.parse(store.getItem(SESSION_KEY) ?? "null") as unknown
    if (!parsed || typeof parsed !== "object") return null
    const s = parsed as Partial<InstructorSession>
    if (typeof s.id !== "string" || typeof s.at !== "string") return null
    return { id: s.id, at: s.at }
  } catch {
    return null
  }
}

/** Persist (or clear) the signed-in session marker. */
function writeSession(session: InstructorSession | null): void {
  memorySession = session
  const store = ls()
  if (!store) return
  try {
    if (session) store.setItem(SESSION_KEY, JSON.stringify(session))
    else store.removeItem(SESSION_KEY)
  } catch {
    /* private mode */
  }
}

// ——— crypto helpers ————————————————————————————————————————————————

/** 16 random bytes as hex (crypto.getRandomValues, with a Math.random
 *  fallback for exotic runtimes — still device-local, only less random). */
function makeSalt(): string {
  const bytes = new Uint8Array(16)
  try {
    crypto.getRandomValues(bytes)
  } catch {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** Hex SHA-256 of salt+password via crypto.subtle. Insecure contexts lack
 *  subtle — a deterministic non-cryptographic digest stands in there (an
 *  FNV/djb2 pair): weaker, but the gate's honest scope is device-local. */
async function hashPassword(salt: string, password: string): Promise<string> {
  const input = `${salt}:${password}`
  try {
    if (typeof crypto !== "undefined" && crypto.subtle) {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input))
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
    }
  } catch {
    /* fall through to the weak local digest */
  }
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0
  }
  return (h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0")).repeat(4)
}

/** Compare two full hex strings in fixed time — constant-time-ish, exactly
 *  what a local gate needs (a length mismatch bails early, which is fine). */
function fullHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

// ——— the account API ———————————————————————————————————————————————

/** Register a new instructor account: validates the input, rejects a
 *  duplicate email with a coded error, hashes the password with a fresh
 *  salt, stores the account in the list AND signs it in (the session
 *  marker). Throws InstructorAccountError("invalid-input" | "duplicate-email"). */
export async function registerInstructor(input: RegisterInstructorInput): Promise<InstructorAccount> {
  const name = input.name.trim()
  const email = input.email.trim().toLowerCase()
  if (name.length === 0 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || input.password.length < 4) {
    throw new InstructorAccountError("invalid-input")
  }
  const accounts = readAccounts()
  if (accounts.some((a) => a.email === email)) {
    throw new InstructorAccountError("duplicate-email")
  }
  const salt = makeSalt()
  const account: InstructorAccount = {
    id: `ins-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    email,
    salt,
    passHash: await hashPassword(salt, input.password),
    createdAt: new Date().toISOString(),
  }
  writeAccounts([...accounts, account])
  writeSession({ id: account.id, at: new Date().toISOString() })
  return account
}

/** Sign an instructor in by email + password. Returns the account on
 *  success, null on unknown email or wrong password (the local gate never
 *  reveals which). */
export async function signInInstructor(email: string, password: string): Promise<InstructorAccount | null> {
  const normalized = email.trim().toLowerCase()
  const account = readAccounts().find((a) => a.email === normalized)
  if (!account) return null
  const attempt = await hashPassword(account.salt, password)
  if (!fullHexEqual(attempt, account.passHash)) return null
  writeSession({ id: account.id, at: new Date().toISOString() })
  return account
}

/** The currently signed-in instructor (null when nobody or a stale session). */
export function currentInstructor(): InstructorAccount | null {
  const session = readSession()
  if (!session) return null
  return readAccounts().find((a) => a.id === session.id) ?? null
}

/** Sign the current instructor out (drops the session marker). */
export function signOutInstructor(): void {
  writeSession(null)
}

/** Every registered account on this device. */
export function listInstructors(): InstructorAccount[] {
  return readAccounts()
}

// ——— the tiny React hook ———————————————————————————————————————————

/** The useInstructor hook surface — instructor state plus the actions. */
export interface UseInstructorApi {
  instructor: InstructorAccount | null
  signIn: (email: string, password: string) => Promise<InstructorAccount | null>
  signOut: () => void
  register: (input: RegisterInstructorInput) => Promise<InstructorAccount>
  busy: boolean
}

/** useInstructor — the compact identity-gate hook the panels mount. Keep it
 *  small: local state around the pure account functions above. register
 *  rejects with InstructorAccountError (coded) so the UI can toast the right
 *  message; signIn resolves null on bad credentials. */
export function useInstructor(): UseInstructorApi {
  const [instructor, setInstructor] = useState<InstructorAccount | null>(() => currentInstructor())
  const [busy, setBusy] = useState(false)

  const signIn = async (email: string, password: string): Promise<InstructorAccount | null> => {
    setBusy(true)
    try {
      const account = await signInInstructor(email, password)
      setInstructor(account)
      return account
    } catch {
      // the local gate never crashes the UI — a failed sign-in is just null
      return null
    } finally {
      setBusy(false)
    }
  }

  const register = async (input: RegisterInstructorInput): Promise<InstructorAccount> => {
    setBusy(true)
    try {
      const account = await registerInstructor(input)
      setInstructor(account)
      return account
    } finally {
      setBusy(false)
    }
  }

  const signOut = () => {
    signOutInstructor()
    setInstructor(null)
  }

  return { instructor, signIn, signOut, register, busy }
}
