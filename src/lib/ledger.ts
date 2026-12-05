/**
 * ledger.ts — the shared grade ledger on the Origin Private File System
 * (Task 6, LEDGER-02).
 *
 * The honest architecture is device-local: the ledger is ONE JSON file
 * ("grade-ledger.json") inside this origin's private storage; every tab of
 * the app reads and appends through this module, and a BroadcastChannel
 * ("anatolab-ledger-sync") tells the other tabs to re-read after a change —
 * so the grade book stays identical whichever tab reads or exports it.
 * Nothing is uploaded anywhere.
 *
 * Graceful degradation: when OPFS is unavailable (older browsers, insecure
 * contexts) the module falls back to the legacy localStorage store (the
 * exact "al-grade-ledger" key src/lib/classRoster.ts owns), and when even
 * localStorage is absent (server-side / node tests) it degrades to a
 * session-memory copy. The first async access migrates any existing
 * localStorage rows into OPFS (deduped by row identity); the localStorage
 * copy itself is never deleted — the classroom page still reads it.
 */

import { ledgerToCsv, readLedger as readLegacyLedger, type LedgerRow as LegacyLedgerRow } from "@/lib/classRoster"

/** One graded pick — structurally identical to the legacy classRoster row. */
export interface LedgerRow {
  room: string
  seat: string
  caseId: string
  caseTitle: string
  pick: number
  correct: boolean
  at: string
}

/** Compile-time compatibility proof (exported so the checker keeps it alive):
 *  the async LedgerRow and the legacy classRoster row are mutually assignable. */
export type LedgerRowIsLegacy = LedgerRow extends LegacyLedgerRow
  ? LegacyLedgerRow extends LedgerRow
    ? true
    : never
  : never

// ——— the store's constants ———————————————————————————————————————————

/** The OPFS file name of the shared ledger. */
const LEDGER_FILE = "grade-ledger.json"
/** The BroadcastChannel every tab listens on for ledger changes. */
const SYNC_CHANNEL = "anatolab-ledger-sync"
/** Hard cap: the ledger keeps the newest 5000 rows. */
const LEDGER_CAP = 5000
/** The legacy localStorage key — must stay in lock-step with classRoster.ts. */
const LEGACY_LEDGER_KEY = "al-grade-ledger"

/** Where this tab's store actually lives. */
type StoreMode = "opfs" | "local" | "memory"

// ——— module state (one store per tab) ———————————————————————————————

/** The active storage mode (null until the first async access initialises it). */
let mode: StoreMode | null = null
/** The OPFS file handle (opfs mode only). */
let opfsFile: FileSystemFileHandle | null = null
/** The in-session copy of the whole ledger (oldest first). */
let rows: LedgerRow[] = []
/** The single init gate — every public async API enters through here. */
let initPromise: Promise<void> | null = null
/** Serialised read-modify-write chain — concurrent appends never interleave. */
let writeChain: Promise<unknown> = Promise.resolve()
/** The live subscribers (subscribeLedger). */
const listeners = new Set<(rows: LedgerRow[]) => void>()
/** The cross-tab sync channel, opened lazily on the first subscriber. */
let syncChannel: BroadcastChannel | null = null
let channelReady = false

// ——— small guards ———————————————————————————————————————————————————

/** localStorage access that never throws (node tests, private mode, disabled storage). */
function ls(): Storage | null {
  try {
    if (typeof localStorage === "undefined" || localStorage == null) return null
    return localStorage
  } catch {
    return null
  }
}

/** Row identity — the same room, seat, case, pick AND timestamp is a duplicate. */
function sameIdentity(a: LedgerRow, b: LedgerRow): boolean {
  return a.room === b.room && a.seat === b.seat && a.caseId === b.caseId && a.pick === b.pick && a.at === b.at
}

/** Keep only well-shaped rows — a corrupted file must never crash the ledger. */
function sanitizeRows(parsed: unknown): LedgerRow[] {
  if (!Array.isArray(parsed)) return []
  return parsed.filter(
    (r): r is LedgerRow =>
      !!r &&
      typeof r === "object" &&
      typeof (r as LedgerRow).room === "string" &&
      typeof (r as LedgerRow).seat === "string" &&
      typeof (r as LedgerRow).caseId === "string" &&
      typeof (r as LedgerRow).caseTitle === "string" &&
      typeof (r as LedgerRow).pick === "number" &&
      typeof (r as LedgerRow).correct === "boolean" &&
      typeof (r as LedgerRow).at === "string",
  )
}

// ——— OPFS primitives ————————————————————————————————————————————————

/** Read the whole OPFS file as text (an empty file reads as ""). */
async function readOpfsText(handle: FileSystemFileHandle): Promise<string> {
  const file = await handle.getFile()
  return file.text()
}

/** Overwrite the whole OPFS file with one JSON array of rows. */
async function writeOpfsRows(handle: FileSystemFileHandle, next: LedgerRow[]): Promise<void> {
  const writable = await handle.createWritable()
  await writable.write(JSON.stringify(next))
  await writable.close()
}

/** Persist the rows to whichever store this tab owns (best-effort — a failed
 *  write never rolls back the session copy that already serves this tab). */
async function persist(next: LedgerRow[]): Promise<void> {
  if (mode === "opfs" && opfsFile) {
    await writeOpfsRows(opfsFile, next)
    return
  }
  if (mode === "local") {
    const store = ls()
    if (store) {
      try {
        store.setItem(LEGACY_LEDGER_KEY, JSON.stringify(next))
      } catch {
        /* private mode / quota — the session copy still serves this tab */
      }
    }
  }
}

/** The legacy localStorage rows, sanitized (oldest first). */
function readLegacyRows(): LedgerRow[] {
  if (!ls()) return []
  return sanitizeRows(readLegacyLedger())
}

// ——— init + migration ———————————————————————————————————————————————

/** One-time migration: import the legacy localStorage rows into OPFS,
 *  deduped by row identity. The localStorage copy is deliberately kept —
 *  the classroom page still reads it; the merge is idempotent, so a later
 *  session re-checks and never duplicates anything. */
async function migrateLegacyRows(): Promise<void> {
  const legacy = readLegacyRows()
  if (legacy.length === 0) return
  const merged = [...rows]
  let changed = false
  for (const row of legacy) {
    if (merged.some((r) => sameIdentity(r, row))) continue
    merged.push(row)
    changed = true
  }
  if (!changed) return
  rows = merged.slice(-LEDGER_CAP)
  try {
    await persist(rows)
  } catch {
    /* best-effort: the merged rows still serve this session's memory copy */
  }
}

/** Initialise the store: pick OPFS (and migrate), else fall back to the
 *  legacy localStorage store, else keep a session-memory copy. */
async function initStore(): Promise<void> {
  if (mode != null) return
  // 1. OPFS — the preferred store (secure contexts, modern browsers).
  if (typeof navigator !== "undefined" && navigator.storage?.getDirectory) {
    try {
      const root = await navigator.storage.getDirectory()
      const handle = await root.getFileHandle(LEDGER_FILE, { create: true })
      let parsed: unknown = []
      try {
        parsed = JSON.parse((await readOpfsText(handle)) || "[]")
      } catch {
        // a corrupted ledger file starts over rather than taking the app down
        parsed = []
      }
      rows = sanitizeRows(parsed)
      opfsFile = handle
      mode = "opfs"
      await migrateLegacyRows()
      return
    } catch {
      // OPFS refused (older browser, insecure context, quota) — fall through
      opfsFile = null
    }
  }
  // 2. the legacy localStorage store — the graceful fallback.
  if (ls()) {
    mode = "local"
    rows = readLegacyRows()
    return
  }
  // 3. last resort: a session-memory copy (nothing persists, nothing crashes).
  mode = "memory"
  rows = []
}

/** The single init gate — every public async API enters through here. */
function ensureInit(): Promise<void> {
  if (!initPromise) {
    initPromise = initStore().catch(() => {
      // even the fallback failed — degrade to a memory-only session
      if (mode == null) {
        mode = "memory"
        rows = []
      }
    })
  }
  return initPromise
}

/** Re-read the underlying store after another tab changed it (the migration
 *  does not re-run — it is a one-time, idempotent import). */
async function reloadFromStore(): Promise<void> {
  if (mode === "opfs" && opfsFile) {
    try {
      rows = sanitizeRows(JSON.parse((await readOpfsText(opfsFile)) || "[]"))
    } catch {
      /* keep the session copy on a read failure */
    }
    return
  }
  if (mode === "local") {
    rows = readLegacyRows()
  }
}

// ——— notification + cross-tab sync ———————————————————————————————————

/** Notify every subscriber with a fresh copy of the rows. */
function notify(): void {
  const snapshot = [...rows]
  for (const cb of listeners) {
    try {
      cb(snapshot)
    } catch {
      /* a broken subscriber never breaks the ledger */
    }
  }
}

/** Tell the other tabs of this origin to re-read (BroadcastChannel never
 *  echoes back to the posting context, so there is no self-loop). */
function broadcastChange(): void {
  if (!syncChannel) return
  try {
    syncChannel.postMessage({ kind: "ledger-changed" })
  } catch {
    /* a closed channel — the local tab still got its notify */
  }
}

/** Open the sync channel once, on the first subscriber. */
function ensureChannel(): void {
  if (channelReady) return
  channelReady = true
  if (typeof BroadcastChannel === "undefined") return
  try {
    syncChannel = new BroadcastChannel(SYNC_CHANNEL)
    syncChannel.onmessage = () => {
      void reloadFromStore()
        .then(() => notify())
        .catch(() => undefined)
    }
    // Node keeps the event loop alive on an open channel — unref when the
    // platform offers it (browsers have no unref; the guard fits both).
    ;(syncChannel as BroadcastChannel & { unref?: () => void }).unref?.()
  } catch {
    syncChannel = null
  }
}

/** Run a mutation inside the serialised write chain (read-modify-write). */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = writeChain.then(task)
  writeChain = next.catch(() => undefined)
  return next
}

// ——— the public API —————————————————————————————————————————————————

/** Read the whole ledger (oldest first). */
export async function listLedger(): Promise<LedgerRow[]> {
  await ensureInit()
  return [...rows]
}

/** Append one row — idempotent on the row identity (room+seat+caseId+pick+at).
 *  Returns true when the row was new, false when that identity already exists. */
export async function appendLedgerRowAsync(row: LedgerRow): Promise<boolean> {
  await ensureInit()
  return enqueue(async () => {
    if (rows.some((r) => sameIdentity(r, row))) return false
    rows = [...rows, row].slice(-LEDGER_CAP)
    try {
      await persist(rows)
    } catch {
      /* best-effort persistence — the session copy still serves this tab */
    }
    notify()
    broadcastChange()
    return true
  })
}

/** Drop the whole ledger. The OPFS file AND the legacy localStorage copy are
 *  both cleared — a clear that resurrected rows on the next reload (via the
 *  migration path) would not be honest. */
export async function clearLedgerAsync(): Promise<void> {
  await ensureInit()
  await enqueue(async () => {
    rows = []
    try {
      await persist([])
    } catch {
      /* best-effort persistence — the session copy is already empty */
    }
    const store = ls()
    if (store) {
      try {
        store.removeItem(LEGACY_LEDGER_KEY)
      } catch {
        /* private mode */
      }
    }
    notify()
    broadcastChange()
  })
}

/** The ledger as an instructor-friendly CSV — the exact legacy format
 *  (classRoster.ledgerToCsv), so every export stays interchangeable. */
export function exportLedgerCsv(rows: LedgerRow[]): string {
  return ledgerToCsv(rows)
}

/** Subscribe to ledger changes (local mutations AND other tabs). The
 *  callback is invoked immediately with the current snapshot; the returned
 *  function unsubscribes. */
export function subscribeLedger(cb: (rows: LedgerRow[]) => void): () => void {
  listeners.add(cb)
  ensureChannel()
  // push the current snapshot straight away (async init, best-effort)
  void listLedger()
    .then((current) => cb(current))
    .catch(() => undefined)
  return () => {
    listeners.delete(cb)
  }
}
