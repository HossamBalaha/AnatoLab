/**
 * focusAnnouncer.ts — the dedicated aria-live feed for atlas focus changes.
 *
 * The atlas page already runs a coarse "loading structure…" announcer tied
 * to its navigation gates; this module is the FINER channel: every actual
 * structure focus/selection (tree row, canvas pick, explorer probe) can push
 * the structure's real name onto the polite live region through
 * AnnounceFocus, debounced so a burst of re-selections collapses into one
 * clean line.
 *
 * The transport is a plain window CustomEvent ("al-focus-announce" carrying
 * {sid, name}) so any surface can listen — the FocusAnnouncer live region
 * and the sign-language picture-in-picture overlay both ride it — while
 * ConsumeFocusAnnouncement lets a late-mounting consumer pick up the newest
 * announcement without having missed the event.
 */

/** The window event every announcement rides. */
export const FOCUS_ANNOUNCE_EVENT = "al-focus-announce"

/** One focus announcement — the selected structure's id and display name. */
export interface FocusAnnouncement {
  sid: string
  name: string
}

/** The debounce window (ms) — a burst of re-selections reads as one pick. */
const FOCUS_ANNOUNCE_DEBOUNCE_MS = 120

/** The announcement waiting for its debounce to elapse. */
let pending: FocusAnnouncement | null = null
/** The newest announced (dispatched) focus — what a late consumer reads. */
let latest: FocusAnnouncement | null = null
/** The pending debounce timer (null when the channel is idle) — window timeout ids vary by lib (DOM number, Node object), so both shapes are accepted. */
let timer: ReturnType<typeof setTimeout> | null = null

/**
 * AnnounceFocus — queue a debounced polite announcement of one structure
 * focus. Consecutive identical announcements never re-fire (re-selecting the
 * same structure must not chatter the live region), and a burst of different
 * selections collapses to the newest. Safe to call anywhere: without a
 * window (server-side rendering, node tests) it is a silent no-op.
 */
export function AnnounceFocus(sid: string, name: string): void {
  if (typeof window === "undefined") return
  if (!sid) return
  pending = { sid, name }
  if (timer != null) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    const next = pending
    pending = null
    if (!next) return
    // the same structure, re-announced verbatim — the live region already
    // holds it; repeating the identical line would only add noise
    if (latest && latest.sid === next.sid && latest.name === next.name) return
    latest = next
    try {
      window.dispatchEvent(new CustomEvent<FocusAnnouncement>(FOCUS_ANNOUNCE_EVENT, { detail: next }))
    } catch {
      /* an exotic engine without CustomEvent — the live region stays quiet */
    }
  }, FOCUS_ANNOUNCE_DEBOUNCE_MS)
}

/**
 * ConsumeFocusAnnouncement — hand the newest announcement to a consumer and
 * clear it (idempotent between announcements). A component that mounts
 * after the event already fired reads the current focus this way instead of
 * announcing nothing until the next selection.
 */
export function ConsumeFocusAnnouncement(): FocusAnnouncement | null {
  const out = latest
  latest = null
  return out
}

/** Read the newest announcement WITHOUT clearing (state probes, tests). */
export function PeekFocusAnnouncement(): FocusAnnouncement | null {
  return latest
}
