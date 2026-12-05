import { create } from "zustand"

/**
 * NavigationStore — the global navigation loading system (Bug 3b).
 *
 * One board tracks EVERY atlas navigation transition (system switch, region
 * switch, structure selection, view-tab activation) so a skeleton can be
 * committed in the SAME render as the navigation change — never one frame
 * after the new content paints (the "backwards skeleton" of Bug 2).
 *
 * The gate lifecycle is strictly one-way per episode:
 *   IDLE → LOADING → IDLE
 * `begin(kind, destination, minMs)` flips the gate to LOADING the instant a
 * navigation starts (event handlers call it BEFORE mutating the content
 * stores, so the flip and the content change land in the same React batch).
 * `settle()` retires the gate — but never faster than `minMs` after the
 * begin, so a skeleton can never flash for a sub-perceptual beat.
 *
 * Two internal timers make the store safe against lost settles:
 *   - a deferred-settle timer holds the gate for its minimum display time,
 *   - a watchdog timer (1200 ms) force-settles a gate whose settle never
 *     fired — a lost callback can never freeze the app behind a skeleton.
 *
 * Episode handoff (SKL-19): `begin` while another episode is still inside
 * its minimum hold does NOT replace the live gate — that would retire the
 * in-flight skeleton instantly and cut its fade-out short. Instead the new
 * episode queues (depth 1 — the newest queued episode wins) and activates
 * only once the in-flight episode's minimum hold elapses. The ACTIVE episode
 * always owns the gate over any queued one; an episode that activates
 * directly (idle gate, or the active episode already past its minimum hold)
 * supersedes any stale queued handoff. A handoff-activated episode is
 * pre-armed to settle at its own minimum hold, so a settle that fired while
 * it was still queued can never leave it stuck until the watchdog.
 */

/** The kinds of navigation the atlas tracks — each owns one skeleton variant. */
export type NavigationKind = "idle" | "system" | "region" | "structure" | "tab"

/** The live gate state one navigation episode exposes to consumers. */
export interface NavigationGate {
  /** Which navigation surface is in flight ("idle" = nothing loading). */
  kind: NavigationKind
  /** Where the navigation is heading (system id, region id, structure id or tab id). */
  destination: string | null
  /** Performance-timestamp recorded when the episode began (0 while idle). */
  startedAt: number
  /** The minimum skeleton display time this episode must honor. */
  minMs: number
}

/** Shape of the navigation store exposed through `useNavigationStore`. */
export interface NavigationStoreState {
  /** The single live gate — one navigation at a time owns the screen. */
  gate: NavigationGate
  /** Begin a navigation episode — arms the minimum hold and the watchdog. */
  begin: (kind: Exclude<NavigationKind, "idle">, destination?: string | null, minMs?: number) => void
  /** Retire the current episode — deferred until its minimum hold elapses. */
  settle: () => void
}

/** Watchdog limit — a lost settle can never freeze the app longer than this. */
const NAVIGATION_WATCHDOG_MS = 1200

/** Module-level timers owned by the current episode (hold + watchdog). */
let settleTimer: ReturnType<typeof setTimeout> | null = null
let watchdogTimer: ReturnType<typeof setTimeout> | null = null

/** A navigation episode waiting for the active one's minimum hold to elapse. */
interface QueuedEpisode {
  kind: Exclude<NavigationKind, "idle">
  destination: string | null
  minMs: number
}

/** The queued handoff (depth 1 — a newer episode supersedes an older queued one). */
let queuedEpisode: QueuedEpisode | null = null
/** Timer that activates the queued episode once the active one's hold elapses. */
let handoffTimer: ReturnType<typeof setTimeout> | null = null

/** The pristine idle gate reused (identical reference) while nothing loads. */
const IDLE_GATE: NavigationGate = { kind: "idle", destination: null, startedAt: 0, minMs: 300 }

/** Cancel every pending episode timer — a new begin replaces the episode. */
function clearNavigationTimers() {
  if (settleTimer != null) {
    clearTimeout(settleTimer)
    settleTimer = null
  }
  if (watchdogTimer != null) {
    clearTimeout(watchdogTimer)
    watchdogTimer = null
  }
}

/** Cancel a pending queued handoff and forget the queued episode (SKL-19). */
function clearQueuedHandoff() {
  if (handoffTimer != null) {
    clearTimeout(handoffTimer)
    handoffTimer = null
  }
  queuedEpisode = null
}

/** Force the gate to idle immediately and disarm every timer. */
function forceSettle(set: (fn: () => Partial<NavigationStoreState>) => void) {
  clearNavigationTimers()
  set(() => ({ gate: IDLE_GATE }))
}

/** The store setter signature used by the activation helper below. */
type NavigationSetter = (fn: () => Partial<NavigationStoreState>) => void
/** The store getter signature used by the activation helper below. */
type NavigationGetter = () => NavigationStoreState

/** Put one episode live on the gate — exclusive: activation always clears any
 *  pending queued handoff first, so a stale queue can never fire into a newer
 *  episode (SKL-19). */
function activateEpisode(
  set: NavigationSetter,
  get: NavigationGetter,
  kind: Exclude<NavigationKind, "idle">,
  destination: string | null,
  minMs: number,
) {
  // A directly-activating episode supersedes anything still queued.
  clearQueuedHandoff()
  // Cancel the previous episode's pending settle and watchdog so timers from
  // the old gate can never fire into the new episode and retire it early.
  clearNavigationTimers()
  set(() => ({ gate: { kind, destination, startedAt: performance.now(), minMs } }))
  // Arm the lost-settle watchdog: whichever way the episode ends, the gate
  // can never stay stuck in LOADING past the watchdog window.
  watchdogTimer = setTimeout(() => {
    if (get().gate.kind !== "idle") {
      forceSettle(set)
    }
  }, NAVIGATION_WATCHDOG_MS)
}

/** The singleton navigation store — one gate for the whole atlas module. */
export const useNavigationStore = create<NavigationStoreState>((set, get) => ({
  gate: IDLE_GATE,

  begin: (kind, destination = null, minMs = 300) => {
    const gate = get().gate
    if (gate.kind !== "idle") {
      // Honor the in-flight episode's minimum hold (SKL-19): replacing its
      // gate now would cut its skeleton short without the fade-out.
      const elapsed = performance.now() - gate.startedAt
      const remaining = Math.max(0, gate.minMs - elapsed)
      if (remaining > 0) {
        // Queue the new episode (depth 1 — the newest queued episode wins) —
        // the ACTIVE episode keeps the gate until its hold elapses.
        queuedEpisode = { kind, destination, minMs }
        if (handoffTimer == null) {
          handoffTimer = setTimeout(() => {
            handoffTimer = null
            const next = queuedEpisode
            queuedEpisode = null
            if (next != null) {
              // The active episode's minimum hold has elapsed — hand the
              // gate to the queued episode now, pre-armed to retire at its
              // OWN minimum hold: the begin+settle pair that queued it may
              // have fired its settle against the old gate already, and any
              // later settle() converges on the same startedAt+minMs
              // deadline, so the pre-arm can never retire the episode early.
              activateEpisode(set, get, next.kind, next.destination, next.minMs)
              settleTimer = setTimeout(() => {
                settleTimer = null
                forceSettle(set)
              }, next.minMs)
            }
          }, remaining)
        }
        return
      }
    }
    // Nothing in flight (or the active episode already honored its hold) —
    // the new episode takes the gate immediately.
    activateEpisode(set, get, kind, destination, minMs)
  },

  settle: () => {
    const gate = get().gate
    // Settling an idle gate is a no-op — double settles are absorbed here.
    if (gate.kind === "idle") {
      return
    }
    // Honor the minimum display time: a settle that arrives too early waits
    // out the remainder so the skeleton can never flash.
    const elapsed = performance.now() - gate.startedAt
    const remaining = Math.max(0, gate.minMs - elapsed)
    if (remaining === 0) {
      forceSettle(set)
      return
    }
    // Cancel any earlier deferred settle so only the latest one is armed.
    if (settleTimer != null) {
      clearTimeout(settleTimer)
    }
    settleTimer = setTimeout(() => {
      settleTimer = null
      forceSettle(set)
    }, remaining)
  },
}))

/**
 * useNavigationGate — subscribe one component to the live navigation gate.
 * Select the stable `gate` object so re-renders only happen on begin/settle.
 */
export function useNavigationGate(): NavigationGate {
  return useNavigationStore((s) => s.gate)
}

/** Metadata for each navigation skeleton variant (Bug 2/3 skeletons).
 *  `labelKey` is the pre-added i18n announcement key; `minMs` is the default
 *  minimum hold for that kind of navigation. */
export const NAVIGATION_SKELETONS: Record<
  Exclude<NavigationKind, "idle">,
  { labelKey: string; minMs: number }
> = {
  // The whole-workspace shimmer shown while a system bundle resolves.
  system: { labelKey: "atlas.loadSystem", minMs: 380 },
  // The workspace-covering shimmer shown while a region filter reframes.
  region: { labelKey: "atlas.loadRegion", minMs: 300 },
  // The structure-detail shimmer shown while the camera focuses.
  structure: { labelKey: "atlas.loadStructure", minMs: 300 },
  // The pane-shaped shimmer shown while a view tab activates.
  tab: { labelKey: "atlas.loadTab", minMs: 300 },
}

/** Convenience accessor for event handlers: begin without subscribing. */
export function beginNavigation(
  kind: Exclude<NavigationKind, "idle">,
  destination?: string | null,
  minMs?: number,
) {
  useNavigationStore.getState().begin(kind, destination, minMs ?? NAVIGATION_SKELETONS[kind].minMs)
}

/** Convenience accessor for settle paths that do not need the hook. */
export function settleNavigation() {
  useNavigationStore.getState().settle()
}
