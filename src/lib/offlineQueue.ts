/**
 * offlineQueue.ts — CLASS-OFFLINE: the outbound message queue that holds
 * classroom messages (picks, ledger rows, laser/pin broadcasts) while the
 * room's transport is disconnected, and re-delivers them the moment the
 * connection returns.
 *
 * Storage is abstracted behind OutboxStore: IndexedDB ("anatolab-sync" →
 * "outbox" + "dead") with a graceful localStorage fallback, and an
 * in-memory implementation for tests (fake-indexeddb is not a dependency
 * here).
 *
 * Delivery is also abstracted: FlushOutbox() defaults to an HTTP POST with
 * a 4-second timeout, and callers may pass their own poster — the
 * classroom page flushes through the live reconnected transport. Failures
 * are honest and bounded (CLASS-OFFLINE-BACKOFF): every failed attempt
 * stamps the row's lastError and schedules the next try on an exponential
 * ladder — 15 s, 60 s, 5 min, 30 min, 2 h — and a row that fails more
 * than OUTBOX_MAX_TRIES times moves to a dead-letter list in the store
 * (never dropped silently). SubscribeOutboxFailures fires once a row has
 * hit three attempts, so the settings Data tab can surface the retry
 * affordance.
 */

import type { RoomMessage } from "@/lib/classroomTransport"

/** One queued outbound message. */
export interface OutboxRow {
  id: string
  /** the absolute URL the row wants to reach (the relay's HTTP form). */
  target: string
  /** the serialized RoomMessage JSON. */
  payload: string
  at: number
  tries: number
  /** epoch ms after which the next attempt may run (the backoff ladder). */
  nextAttemptAt?: number
  /** the honest reason of the last failed attempt (never a secret). */
  lastError?: string
}

/** The storage seam — IndexedDB, localStorage or an in-memory test double. */
export interface OutboxStore {
  all(): Promise<OutboxRow[]>
  put(row: OutboxRow): Promise<void>
  remove(id: string): Promise<void>
  /** the dead-letter rows (delivered never, after the retry cap). */
  dead(): Promise<OutboxRow[]>
  putDead(row: OutboxRow): Promise<void>
  clearDead(): Promise<void>
}

/** The delivery seam: resolve true when the row was delivered. A poster
 *  may answer the richer form ({ok, error}) — booleans stay the simple
 *  contract every existing poster already speaks. */
export type OutboxPoster = (row: OutboxRow) => Promise<boolean | { ok: boolean; error?: string }>

/** Retry cap: a row that failed more attempts than this moves to the
 *  dead-letter list instead of retrying forever. */
export const OUTBOX_MAX_TRIES = 5

/** The exponential backoff ladder — a row's Nth failure schedules the
 *  next attempt at ladder[min(N, 5) - 1]: 15 s, 60 s, 5 min, 30 min, 2 h. */
export const OUTBOX_BACKOFF_MS = [15_000, 60_000, 300_000, 1_800_000, 7_200_000] as const

/** The backoff for a row that has failed `tries` attempts (capped at the
 *  ladder's end — pure, the scheduling table the tests read). */
export function OutboxBackoffMs(tries: number): number {
  const index = Math.max(1, Math.min(tries, OUTBOX_BACKOFF_MS.length))
  return OUTBOX_BACKOFF_MS[index - 1]!
}

// ——— the storage implementations ——————————————————————————————————————

/** An in-memory OutboxStore (tests; also the last-resort fallback). */
export function memoryOutboxStore(): OutboxStore {
  const rows = new Map<string, OutboxRow>()
  const deadRows = new Map<string, OutboxRow>()
  return {
    async all() {
      return [...rows.values()].sort((a, b) => a.at - b.at)
    },
    async put(row) {
      rows.set(row.id, row)
    },
    async remove(id) {
      rows.delete(id)
    },
    async dead() {
      return [...deadRows.values()].sort((a, b) => a.at - b.at)
    },
    async putDead(row) {
      deadRows.set(row.id, row)
    },
    async clearDead() {
      deadRows.clear()
    },
  }
}

/** The localStorage fallback store (a corrupted payload reads as empty). */
function localStorageOutboxStore(): OutboxStore {
  const KEY = "al-outbox"
  const DEAD_KEY = "al-outbox-dead"
  const read = (key: string): OutboxRow[] => {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return []
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) return []
      return parsed.filter(
        (r): r is OutboxRow =>
          r != null &&
          typeof r === "object" &&
          typeof (r as OutboxRow).id === "string" &&
          typeof (r as OutboxRow).payload === "string",
      )
    } catch {
      return []
    }
  }
  const write = (key: string, rows: OutboxRow[]) => {
    try {
      localStorage.setItem(key, JSON.stringify(rows))
    } catch {
      /* private mode — the queue lives for this session only */
    }
  }
  return {
    async all() {
      return read(KEY)
    },
    async put(row) {
      const rows = read(KEY).filter((r) => r.id !== row.id)
      rows.push(row)
      write(KEY, rows)
    },
    async remove(id) {
      write(KEY, read(KEY).filter((r) => r.id !== id))
    },
    async dead() {
      return read(DEAD_KEY)
    },
    async putDead(row) {
      const rows = read(DEAD_KEY).filter((r) => r.id !== row.id)
      rows.push(row)
      write(DEAD_KEY, rows)
    },
    async clearDead() {
      write(DEAD_KEY, [])
    },
  }
}

/** The IndexedDB store (db "anatolab-sync", object stores "outbox" and
 *  "dead"; the dead store rides the version-2 upgrade). */
function indexedDbOutboxStore(): Promise<OutboxStore> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no indexedDB"))
      return
    }
    const req = indexedDB.open("anatolab-sync", 2)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains("outbox")) db.createObjectStore("outbox", { keyPath: "id" })
      // CLASS-OFFLINE-BACKOFF: the dead-letter list rides its own store so
      // the live queue stays a pure "to deliver" list
      if (!db.objectStoreNames.contains("dead")) db.createObjectStore("dead", { keyPath: "id" })
    }
    req.onsuccess = () => {
      const db = req.result
      const wrap = (tx: IDBTransactionMode, store: string, fn: (store: IDBObjectStore) => IDBRequest) =>
        new Promise((res: (v: unknown) => void, rej: (e: unknown) => void) => {
          try {
            const tx0 = db.transaction(store, tx)
            const request = fn(tx0.objectStore(store))
            request.onsuccess = () => res(request.result)
            request.onerror = () => rej(request.error)
          } catch (err) {
            rej(err)
          }
        })
      const sorted = (rows: unknown) =>
        Array.isArray(rows) ? ([...rows] as OutboxRow[]).sort((a, b) => a.at - b.at) : []
      resolve({
        async all() {
          return sorted(await wrap("readonly", "outbox", (s) => s.getAll()))
        },
        async put(row) {
          await wrap("readwrite", "outbox", (s) => s.put(row))
        },
        async remove(id) {
          await wrap("readwrite", "outbox", (s) => s.delete(id))
        },
        async dead() {
          return sorted(await wrap("readonly", "dead", (s) => s.getAll()))
        },
        async putDead(row) {
          await wrap("readwrite", "dead", (s) => s.put(row))
        },
        async clearDead() {
          await wrap("readwrite", "dead", (s) => s.clear())
        },
      })
    }
    req.onerror = () => reject(req.error ?? new Error("indexedDB open failed"))
  })
}

// ——— module state (one queue per tab) —————————————————————————————————

let storePromise: Promise<OutboxStore> | null = null
let storeOverride: OutboxStore | null = null

/** Swap the queue's storage (the test seam; null restores the defaults). */
export function setOutboxStoreOverride(store: OutboxStore | null): void {
  storeOverride = store
  storePromise = null
}

/** The active store: the override when set, else IndexedDB with the
 *  localStorage fallback, else memory (a storage-less environment). */
function openStore(): Promise<OutboxStore> {
  if (storeOverride != null) return Promise.resolve(storeOverride)
  storePromise ??= indexedDbOutboxStore().catch(() => localStorageOutboxStore())
  return storePromise
}

// ——— the queue's public API ———————————————————————————————————————————

/** Queue one outbound message for the given absolute relay target (the
 *  transport is down — the row waits for the next flush). */
export async function EnqueueOutbox(msg: RoomMessage, target: string): Promise<void> {
  const store = await openStore()
  const now = Date.now()
  const row: OutboxRow = {
    id: `o-${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    target,
    payload: JSON.stringify(msg),
    at: now,
    tries: 0,
    nextAttemptAt: now,
  }
  await store.put(row)
  notifyCount()
}

/** The default poster: an HTTP POST of the serialized message with a 4 s
 *  timeout. The relay answers 2xx when it accepts the row. */
export const fetchOutboxPoster: OutboxPoster = async (row) => {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 4000)
  try {
    const res = await fetch(row.target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: row.payload,
      signal: ctrl.signal,
    })
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` }
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Normalize a poster's answer into {ok, error}. */
function posterVerdict(result: boolean | { ok: boolean; error?: string }): { ok: boolean; error?: string } {
  if (typeof result === "boolean") return { ok: result }
  return { ok: result.ok, error: result.error }
}

/** What one flush run honors. */
export interface FlushOutboxOptions {
  /** attempt EVERY pending row immediately, ignoring each row's backoff
   *  due time (the settings Data tab's manual "retry now" affordance). */
  force?: boolean
}

/**
 * Flush the queue: deliver every DUE row through the poster (a row whose
 * backoff has not elapsed is skipped — its time has not come; the force
 * option makes a manual retry attempt every pending row), delete the
 * delivered ones, and on a failure stamp the row's lastError, schedule its
 * next attempt on the backoff ladder and — past the retry cap — move it to
 * the dead-letter list. Returns how many rows went out.
 */
export async function FlushOutbox(post: OutboxPoster = fetchOutboxPoster, opts: FlushOutboxOptions = {}): Promise<number> {
  const store = await openStore()
  const rows = await store.all()
  const now = Date.now()
  let delivered = 0
  for (const row of rows) {
    // the backoff ladder: a row not yet due keeps waiting (never starves
    // the rows that ARE due); a forced retry runs every pending row now
    if (opts.force !== true && typeof row.nextAttemptAt === "number" && row.nextAttemptAt > now) continue
    let verdict: { ok: boolean; error?: string }
    try {
      verdict = posterVerdict(await post(row))
    } catch {
      verdict = { ok: false }
    }
    if (verdict.ok) {
      await store.remove(row.id)
      delivered += 1
      continue
    }
    const tries = row.tries + 1
    const lastError = verdict.error ?? `delivery failed (attempt ${tries})`
    if (tries > OUTBOX_MAX_TRIES) {
      // the retry cap: a row that cannot be delivered after the cap moves
      // to the dead-letter list — surfaced, never silently dropped
      console.warn(`[anatolab] offline queue dead-lettered a row after ${tries} tries`, row.id)
      await store.putDead({ ...row, tries, lastError })
      await store.remove(row.id)
      notifyFailure({ ...row, tries, lastError })
      continue
    }
    await store.put({ ...row, tries, lastError, nextAttemptAt: now + OutboxBackoffMs(tries) })
    // the settings warning rides on rows that keep failing (3+ attempts)
    if (tries >= 3) notifyFailure({ ...row, tries, lastError })
  }
  await notifyCount()
  return delivered
}

/** How many rows currently wait in the queue (best-effort, never throws). */
export async function outboxCount(): Promise<number> {
  const store = await openStore()
  return (await store.all()).length
}

/** The queue's live depth: pending rows plus dead-lettered rows. */
export async function outboxDepth(): Promise<{ pending: number; dead: number }> {
  const store = await openStore()
  const [pending, dead] = await Promise.all([store.all(), store.dead()])
  return { pending: pending.length, dead: dead.length }
}

/** Read the dead-letter rows (the settings Data tab's clear affordance). */
export async function readOutboxDead(): Promise<OutboxRow[]> {
  const store = await openStore()
  return store.dead()
}

/** Clear the dead-letter list (an explicit user action — the rows are
 *  gone for good). */
export async function clearOutboxDead(): Promise<void> {
  const store = await openStore()
  await store.clearDead()
  await notifyCount()
}

// ——— the live count chip + auto-flush wiring —————————————————————————

/** The live subscribers of the queue's depth (the room header's chip). */
const listeners = new Set<(n: number, depth: OutboxDepthInfo) => void>()

/** The queue's depth, as the count subscribers read it. */
export interface OutboxDepthInfo {
  pending: number
  dead: number
}

/** The live subscribers of the queue's depth (the room header's chip).
 *  The callback receives the pending count (the historical numeric
 *  contract the classroom chip reads) and the full depth as its second
 *  argument ({pending, dead} — the settings Data tab reads it).
 *  Returns the unsubscribe function. */
export function subscribeOutboxCount(cb: (n: number, depth: OutboxDepthInfo) => void): () => void {
  listeners.add(cb)
  // push the current depth straight away (best-effort)
  void outboxDepth()
    .then((depth) => cb(depth.pending, depth))
    .catch(() => undefined)
  return () => {
    listeners.delete(cb)
  }
}

/** Push the current depth to every subscriber. */
async function notifyCount(): Promise<void> {
  const depth = await outboxDepth().catch(() => ({ pending: 0, dead: 0 }) as OutboxDepthInfo)
  for (const cb of listeners) {
    try {
      cb(depth.pending, depth)
    } catch {
      /* a broken subscriber never breaks the queue */
    }
  }
}

/** The live subscribers of failing rows (3+ attempts, and the move to the
 *  dead-letter list). */
const failureListeners = new Set<(row: OutboxRow) => void>()

/** Subscribe to the queue's failing rows — fires when a delivery failure
 *  leaves a row at three or more attempts, and when a row crosses the
 *  retry cap into the dead-letter list. Returns the unsubscribe function. */
export function SubscribeOutboxFailures(cb: (row: OutboxRow) => void): () => void {
  failureListeners.add(cb)
  return () => {
    failureListeners.delete(cb)
  }
}

/** Push a failing row to every subscriber. */
function notifyFailure(row: OutboxRow): void {
  for (const cb of [...failureListeners]) {
    try {
      cb(row)
    } catch {
      /* a broken subscriber never breaks the queue */
    }
  }
}

// ——— the live count chip's subscriber set ———————————————————————————

/** How often the auto-flush sweep runs — FlushOutbox itself skips rows
 *  whose backoff has not elapsed, so a cheap tick keeps the due-time
 *  contract without spinning the transport. */
const AUTO_FLUSH_INTERVAL_MS = 30_000

/**
 * Wire the automatic flushes: the browser's `online` event, the Web
 * Background Sync tag (registered when the platform offers it), and a
 * 30-second sweep that honors each row's due time. Returns the disposer.
 * The caller keeps ownership of the poster — the classroom page passes
 * one that re-posts through the live transport when it is connected, so
 * a reconnect re-delivers everything the offline spell queued.
 */
export function installOutboxAutoFlush(post: OutboxPoster): () => void {
  const flush = () => {
    void FlushOutbox(post).catch(() => undefined)
  }
  window.addEventListener("online", flush)
  // the due-time sweep: rows become deliverable again on the backoff
  // ladder even without a connectivity event to wake the queue
  const timer = setInterval(flush, AUTO_FLUSH_INTERVAL_MS)
  // the Background Sync registration is guarded twice: the platform may
  // have no service worker at all, and the registration may expose no
  // sync manager (Safari, Firefox)
  if (typeof navigator !== "undefined" && navigator.serviceWorker?.ready?.then) {
    navigator.serviceWorker
      .ready.then((reg) => {
        const sync = (reg as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync
        if (sync?.register) return sync.register("anatolab-classroom-sync")
        return undefined
      })
      .catch(() => undefined)
  }
  return () => {
    window.removeEventListener("online", flush)
    clearInterval(timer)
  }
}
