import { create } from "zustand"

/**
 * LoadingStore — the global loading-state management store for the atlas.
 *
 * Every async atlas surface (system bundle fetch, tab activation, structure
 * detail resolution, diagram manifest, 3D model GLB streaming, image decode)
 * registers a keyed entry here. Consumers render skeleton placeholders from
 * these phases, so every transition in the app shares one coherent loading
 * language instead of ad-hoc spinners.
 *
 * Phases: "idle" → "loading" → "loaded" | "error" (retry loops back to "loading").
 *
 * A per-key watchdog timer guards against hung loads: after `timeoutMs`
 * (default 5000 ms) the entry flips to "error" with a timeout message, which
 * the UI surfaces with a red-tinted skeleton plus a retry button.
 */

/** The lifecycle of one loading entry. */
export type LoadPhase = "idle" | "loading" | "loaded" | "error"

/** Bookkeeping for one loading key. */
export interface LoadingEntry {
  /** Current lifecycle phase of this entry. */
  phase: LoadPhase
  /** Human-readable failure message (null while not failed). */
  message: string | null
  /** Load progress fraction in 0..1, when the producer can report it. */
  progress: number
  /** Monotonic attempt counter — bumping it tells the loader to re-run. */
  attempt: number
  /** Performance-timestamp recorded when the latest "loading" phase began. */
  startedAt: number
}

/** Options accepted by `begin`. */
export interface BeginOptions {
  /** Watchdog limit in ms before the entry fails with a timeout (default 5000). */
  timeoutMs?: number
}

/** Default watchdog limit — matches the task-11 requirement. */
const DEFAULT_TIMEOUT_MS = 5000

/** Maximum retry attempts before the store gives up on an endpoint (SKL-15). */
const MAX_ATTEMPTS = 5

/** Watchdog backoff multiplier applied per retry attempt (SKL-15). */
const BACKOFF_FACTOR = 1.5

/** Watchdog backoff ceiling — no retry ever arms a longer timer (SKL-15). */
const BACKOFF_CAP_MS = 15000

/** Entry cap — begin() prunes the oldest settled entries to stay at or under
 *  it (SKL-08), so rapid structure-to-structure browsing cannot grow the
 *  board without bound or leave stale entries that later flip to error. */
const MAX_ENTRIES = 48

/** Module-level watchdog timers keyed exactly like the store entries. */
const watchdogs = new Map<string, ReturnType<typeof setTimeout>>()
/** The watchdog budget each key's LAST begin() armed — a progress event
 *  re-arms the timer with the SAME budget, so a load that keeps advancing
 *  bytes can never be failed by its own watchdog while it is honestly
 *  streaming (the cold-cache fix: the first visit's eleven-GLB sweep takes
 *  longer than the ceiling, but every settled system advances the progress
 *  bar and the watchdog forgives the honest stream). */
const watchdogBudgets = new Map<string, number>()

/** Create a pristine entry for a key that has never been tracked. */
function freshEntry(): LoadingEntry {
  return { phase: "idle", message: null, progress: 0, attempt: 0, startedAt: 0 }
}

/** Read an entry safely even when the key was never begun. */
function entryOf(map: Record<string, LoadingEntry>, key: string): LoadingEntry {
  return map[key] ?? freshEntry()
}

/** Cancel the watchdog timer for a key, if one is armed. */
function clearWatchdog(key: string) {
  const timer = watchdogs.get(key)
  if (timer != null) {
    clearTimeout(timer)
    watchdogs.delete(key)
  }
  // a disarmed key has no live budget — the next begin() re-arms a fresh one
  watchdogBudgets.delete(key)
}

/** The zustand updater signature the store passes to the watchdog. */
type LoadingSetter = (fn: (state: LoadingStoreState) => Partial<LoadingStoreState>) => void

/** Drop the oldest SETTLED entries while the board is at the cap (SKL-08).
 *  Called from begin() BEFORE the new key is inserted; one slot is kept free
 *  so the board stays at or under MAX_ENTRIES after the insert. Only entries
 *  in a settled phase (loaded / error / idle) are prunable, oldest startedAt
 *  first — an entry whose watchdog is still armed (any loading entry) may
 *  still resolve and must survive. */
function pruneEntries(entries: Record<string, LoadingEntry>): Record<string, LoadingEntry> {
  // Keep one slot free for the incoming key so the cap holds after the insert.
  const excess = Object.keys(entries).length - (MAX_ENTRIES - 1)
  if (excess <= 0) {
    return entries
  }
  // Settled keys only — a loading entry or one with a live watchdog stays.
  const prunable = Object.keys(entries)
    .filter((k) => {
      const entry = entries[k]
      return entry != null && !watchdogs.has(k) && entry.phase !== "loading"
    })
    .sort((a, b) => (entries[a]?.startedAt ?? 0) - (entries[b]?.startedAt ?? 0))
  if (prunable.length === 0) {
    return entries
  }
  // Drop exactly the excess count, oldest settled first.
  const drop = new Set(prunable.slice(0, excess))
  const next: Record<string, LoadingEntry> = {}
  for (const k of Object.keys(entries)) {
    if (!drop.has(k)) {
      next[k] = entries[k] as LoadingEntry
    }
  }
  return next
}

/** Arm (or re-arm) the watchdog that fails a hung load after its deadline.
 *  The budget is remembered per key so a later progress event can re-arm
 *  the SAME ceiling without the caller passing it again. */
function armWatchdog(key: string, timeoutMs: number, set: LoadingSetter) {
  // Clear any previous timer first so a retry never stacks two watchdogs.
  clearWatchdog(key)
  watchdogBudgets.set(key, timeoutMs)
  const timer = setTimeout(() => {
    // The watchdog only matters while the entry is still loading.
    watchdogs.delete(key)
    watchdogBudgets.delete(key)
    set((state) => {
      const entry = entryOf(state.entries, key)
      if (entry.phase !== "loading") {
        // Nothing to fail — the load already settled inside the deadline.
        return {}
      }
      return { entries: { ...state.entries, [key]: { ...entry, phase: "error", message: "timeout" } } }
    })
  }, timeoutMs)
  watchdogs.set(key, timer)
}

/** Shape of the store exposed to React through `useLoadingStore`. */
export interface LoadingStoreState {
  /** All tracked entries keyed by domain ("system:urinary", "model3d:skeletal", …). */
  entries: Record<string, LoadingEntry>
  /** Mark a key as loading — arms the watchdog and stamps the start time. */
  begin: (key: string, opts?: BeginOptions) => void
  /** Mark a key as successfully loaded — disarms its watchdog. */
  succeed: (key: string) => void
  /** Mark a key as failed — disarms the watchdog and stores the message. */
  fail: (key: string, message?: string) => void
  /** Bump the attempt counter and return to loading — loaders re-run on the new attempt. */
  retry: (key: string, opts?: BeginOptions) => void
  /** Report byte-progress for streaming loads (3D GLB, large images). */
  setProgress: (key: string, fraction: number) => void
  /** Clear one key (or the whole board) back to pristine. */
  reset: (key?: string) => void
}

/** The singleton loading store — one board for the whole atlas module. */
export const useLoadingStore = create<LoadingStoreState>((set, get) => ({
  entries: {},

  begin: (key, opts) => {
    // The watchdog deadline comes from the caller or the global default.
    const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS
    set((state) => {
      // Prune the settled history BEFORE inserting so the board stays bounded (SKL-08).
      const base = pruneEntries(state.entries)
      return {
        entries: {
          ...base,
          // Begin keeps the attempt counter so retry() and begin() compose.
          [key]: { ...entryOf(state.entries, key), phase: "loading", message: null, progress: 0, startedAt: performance.now() },
        },
      }
    })
    armWatchdog(key, timeoutMs, set)
  },

  succeed: (key) => {
    // Completing a load always disarms its watchdog timer.
    clearWatchdog(key)
    set((state) => {
      const entry = state.entries[key]
      // An unknown key has nothing to succeed.
      if (entry == null) {
        return state
      }
      // Already loaded — an idempotent no-op.
      if (entry.phase === "loaded") {
        return state
      }
      // A late success clears even a watchdog-set error (SKL-02): the load
      // genuinely finished after the timeout, so the retryable error card
      // must not stay stuck forever. An idle entry resolves the same way.
      return { entries: { ...state.entries, [key]: { ...entry, phase: "loaded", progress: 1, message: null } } }
    })
  },

  fail: (key, message) => {
    // Failing a load always disarms its watchdog timer.
    clearWatchdog(key)
    set((state) => {
      const entry = entryOf(state.entries, key)
      // Only a loading entry can transition to error.
      if (entry.phase !== "loading") {
        return state
      }
      return { entries: { ...state.entries, [key]: { ...entry, phase: "error", message: message ?? "error" } } }
    })
  },

  retry: (key, opts) => {
    const baseTimeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS
    // The pre-retry entry drives both the attempt cap and the backoff exponent.
    const entry = entryOf(get().entries, key)
    // The attempt cap (SKL-15): a persistently failing endpoint must not loop
    // forever — the entry stays in the error phase with a gave-up message.
    if (entry.attempt >= MAX_ATTEMPTS) {
      clearWatchdog(key)
      set((state) => ({
        entries: { ...state.entries, [key]: { ...entryOf(state.entries, key), phase: "error", message: "gave-up" } },
      }))
      return
    }
    const nextAttempt = entry.attempt + 1
    set((state) => ({
      entries: {
        ...state.entries,
        [key]: { ...entryOf(state.entries, key), phase: "loading", message: null, progress: 0, attempt: nextAttempt, startedAt: performance.now() },
      },
    }))
    // Short exponential backoff on the watchdog (SKL-15): 1.5× the base per
    // attempt, capped at 15 s so a slow endpoint still fails reasonably fast.
    const backoffMs = Math.min(BACKOFF_CAP_MS, baseTimeoutMs * Math.pow(BACKOFF_FACTOR, nextAttempt))
    armWatchdog(key, backoffMs, set)
  },

  setProgress: (key, fraction) => {
    set((state) => {
      const entry = entryOf(state.entries, key)
      // Progress only flows while loading — late events must not revive a dead entry.
      if (entry.phase !== "loading") {
        return {}
      }
      // Clamp to a sane 0..1 range so renderers never see nonsense.
      const clamped = Math.min(1, Math.max(0, fraction))
      return { entries: { ...state.entries, [key]: { ...entry, progress: clamped } } }
    })
    // A load that ADVANCES is alive: re-arm the watchdog with the same
    // budget so an honest stream (the cold-cache 3D body sweep) is never
    // failed by a deadline it is actively beating (the stuck-on-first-
    // visit fix — the old flat timer flipped mid-stream loads to the error
    // card, which read as "stuck until I refresh").
    if (watchdogs.has(key)) {
      const budget = watchdogBudgets.get(key)
      if (budget != null) {
        armWatchdog(key, budget, set)
      }
    }
  },

  reset: (key) => {
    if (key == null) {
      // Resetting the board disarms every watchdog at once.
      for (const timer of watchdogs.values()) {
        clearTimeout(timer)
      }
      watchdogs.clear()
      set({ entries: {} })
      return
    }
    clearWatchdog(key)
    set((state) => {
      const next = { ...state.entries }
      delete next[key]
      return { entries: next }
    })
  },
}))


/** Convenience key builders so call sites stay consistent. */
export const LoadingKeys = {
  /** System bundle content fetch (also whole-body browsing). */
  system: (system: string) => `system:${system}`,
  /** 3D model scene assembly for a system (or the whole body). */
  model3d: (system: string) => `model3d:${system}`,
  /** Structure detail resolution. */
  structure: (sid: string) => `structure:${sid}`,
  /** Diagram manifest resolution for a structure/system diagram view. */
  diagram: (scope: string) => `diagram:${scope}`,
  /** Figures manifest fetch. */
  figures: () => "figures:manifest",
  /** A single image asset decode. */
  image: (src: string) => `image:${src}`,
}
