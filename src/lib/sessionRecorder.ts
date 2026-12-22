/**
 * sessionRecorder.ts — CLASS-REPLAY: the instructor session recorder and
 * its pure timeline math. While the presenter runs a case, the page feeds
 * the recorder: phase changes, the staged case, structure focuses, laser
 * pointers, shared pins, and periodic camera snapshots (the SceneManager's
 * captureView()/restoreView() pose, serialized to plain tuples so the
 * session is portable JSON).
 *
 * The recorded session is a single JSON file: downloadable, importable,
 * and kept on this device (localStorage, newest 10). A student who opens
 * a shared file gets the ReplayPlayer — a scrub bar over the timeline
 * (play/pause, 0.5–2×) that re-renders the phase banner, restores the
 * camera poses, and pulses the focused structures, with an optional
 * overlay quiz at the diagnose phase that grades SM-2 + the local ledger.
 */

import type { RoomPhase } from "@/lib/classroomTransport"

// ——— the session shape ——————————————————————————————————————————————

/** A camera pose as portable JSON (captureView()'s Vector3s as tuples). */
export interface SerializedView {
  position: [number, number, number]
  target: [number, number, number]
}

/** One recorded event (all timestamps are epoch ms from the recorder's own
 *  clock; the timeline math works purely from the `at` offsets). */
export type SessionEvent =
  | { t: "phase"; at: number; phase: RoomPhase }
  | { t: "case"; at: number; caseId: string }
  | { t: "focus"; at: number; sid: string }
  | { t: "laser"; at: number; sid: string }
  | { t: "pin"; at: number; sid: string; color: string; seat?: string }
  | { t: "camera"; at: number; view: SerializedView }
  | { t: "note"; at: number; text: string }

/** One recorded session — pure JSON, one file, any device. */
export interface RecordedSession {
  meta: { title: string; caseId: string; at: number; durationMs: number }
  events: SessionEvent[]
}

/** Shape guard for imported files (a malformed file never crashes the
 *  player). Pure. */
export function isValidSession(v: unknown): v is RecordedSession {
  if (v == null || typeof v !== "object") return false
  const o = v as Record<string, unknown>
  const meta = o.meta as Record<string, unknown> | undefined
  if (meta == null || typeof meta !== "object") return false
  if (typeof meta.title !== "string" || typeof meta.caseId !== "string") return false
  if (typeof meta.at !== "number" || typeof meta.durationMs !== "number") return false
  if (!Array.isArray(o.events)) return false
  return o.events.every((e) => {
    if (e == null || typeof e !== "object") return false
    const ev = e as Record<string, unknown>
    return typeof ev.at === "number" && typeof ev.t === "string"
  })
}

// ——— the recorder ————————————————————————————————————————————————————

/**
 * SessionRecorder — the live recorder the presenter's page drives. Events
 * are held in memory while recording; `stop()` closes the session (its
 * duration measured from the first event) and returns the portable JSON.
 */
export class SessionRecorder {
  private events: SessionEvent[] = []
  private startedAt = 0
  private stopped = false
  private title = ""
  private caseId = ""

  /** Start a recording: meta stamps the session's title + case; `at`
   *  defaults to now (tests may pin it). */
  start(meta: { title: string; caseId: string; at?: number }): void {
    this.events = []
    this.title = meta.title
    this.caseId = meta.caseId
    this.startedAt = meta.at ?? Date.now()
    this.stopped = false
    this.record({ t: "case", at: this.startedAt, caseId: meta.caseId })
  }

  /** Append one event (ignored after stop — a closed tape is closed). */
  record(evt: SessionEvent): void {
    if (this.stopped) return
    this.events.push(evt)
  }

  /** Whether the recorder is currently taping. */
  get running(): boolean {
    return !this.stopped && this.startedAt > 0
  }

  /** Close the tape and return the portable session (duration = first →
   *  last event; a single-event session lasts 0 ms). */
  stop(): RecordedSession {
    this.stopped = true
    const last = this.events.length > 0 ? this.events[this.events.length - 1]!.at : this.startedAt
    const first = this.events.length > 0 ? this.events[0]!.at : this.startedAt
    return {
      meta: {
        title: this.title,
        caseId: this.caseId,
        at: this.startedAt,
        durationMs: Math.max(0, last - first),
      },
      events: [...this.events],
    }
  }
}

// ——— the pure timeline math ———————————————————————————————————————————

/** The replay state at one playhead offset — the LATEST of each tracked
 *  dimension whose event has already passed. Pure. */
export interface ReplayState {
  phase: RoomPhase
  caseId: string
  /** the newest focus/laser/pin structure at or before the playhead. */
  focusSid: string | null
  view: SerializedView | null
}

/** Walk one session's events up to `tMs` (relative to the session start)
 *  and fold them into the replay state at that offset. Pure. */
export function sessionStateAt(session: RecordedSession, tMs: number): ReplayState {
  const start = session.meta.at
  const out: ReplayState = { phase: "lobby", caseId: session.meta.caseId, focusSid: null, view: null }
  for (const e of session.events) {
    if (e.at - start > tMs) break
    if (e.t === "phase") out.phase = e.phase
    else if (e.t === "case") out.caseId = e.caseId
    else if (e.t === "focus" || e.t === "laser" || e.t === "pin") out.focusSid = e.sid
    else if (e.t === "camera") out.view = e.view
  }
  return out
}

/** The session's events that fall inside the playhead window (from, to] —
 *  the incremental feed the player applies while playing. Pure. */
export function sessionEventsBetween(session: RecordedSession, fromMs: number, toMs: number): SessionEvent[] {
  const start = session.meta.at
  return session.events.filter((e) => {
    const off = e.at - start
    return off > fromMs && off <= toMs
  })
}

/** A session's timeline length: the meta duration, but never shorter than
 *  the last event's offset (a stopped-too-early recorder still scrubs to
 *  everything it taped). Pure. */
export function sessionDurationMs(session: RecordedSession): number {
  const lastOff =
    session.events.length > 0 ? session.events[session.events.length - 1]!.at - session.meta.at : 0
  return Math.max(session.meta.durationMs, lastOff)
}

// ——— the local session library ————————————————————————————————————————

/** The localStorage key the recorded-session library persists under. */
const SESSIONS_KEY = "al-classroom-sessions"
/** Keep the newest 10 recordings. */
const SESSIONS_CAP = 10

/** Read the local session library (newest first; a corrupted store reads
 *  as empty — never a crash). */
export function listRecordedSessions(): RecordedSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isValidSession)
  } catch {
    return []
  }
}

/** Save one session into the library (newest first, capped at 10). */
export function saveRecordedSession(session: RecordedSession): void {
  const lib = [session, ...listRecordedSessions().filter((s) => s.meta.at !== session.meta.at)]
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(lib.slice(0, SESSIONS_CAP)))
  } catch {
    /* private mode — the session lives for this session only */
  }
}

/** Drop one session from the library by its start timestamp. */
export function deleteRecordedSession(at: number): void {
  try {
    localStorage.setItem(
      SESSIONS_KEY,
      JSON.stringify(listRecordedSessions().filter((s) => s.meta.at !== at)),
    )
  } catch {
    /* private mode */
  }
}

/** Parse an imported session file ('' when the file is not a session). */
export function parseSessionJson(text: string): RecordedSession | null {
  try {
    const parsed = JSON.parse(text) as unknown
    return isValidSession(parsed) ? parsed : null
  } catch {
    return null
  }
}
