import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { todayKey } from '@/lib/utils'
import type { PrintSheet } from '@/lib/printExam'

export interface MasteryEntry {
  seen: number
  correct: number
  wrong: number
  lastSeen: string
}

export interface ExamRecord {
  id: string
  blueprint: string
  date: string
  scorePct: number
  total: number
  correct: number
  perSystem: Record<string, { correct: number; total: number }>
}

export interface FlashcardState {
  ease: number
  interval: number
  due: string
  reps: number
  lapses: number
}

/** Where an answer came from — every quizzing surface writes its own tag. */
export type QuestionMode = 'mcq' | 'daily' | 'exam' | 'weak' | 'teachback'

/** One per-question verdict (the event log behind the concept map's weakness
 *  edges and the study analytics): which bank item, which system, how the
 *  question was served, how long it took, and — whenever the bank item could
 *  be tied back to an atlas structure — which structure it was about. */
export interface QuestionEvent {
  qid: string
  system: string
  mode: QuestionMode
  /** the atlas structure the question maps to (bank tags → structure), when resolvable. */
  sid?: string
  correct: boolean
  /** milliseconds from question reveal to the answer pick. */
  ms: number
  /** the bank item's 1–3 difficulty band. */
  difficulty: number
  /** whether any rung of the hint ladder was opened before answering. */
  hintUsed?: boolean
  /** wall-clock stamp (Date.now()). */
  at: number
}

/** How many per-question events ride in the persisted state (newest first,
 *  drop-oldest beyond the cap — the same discipline exams follow). */
export const QUESTION_EVENTS_CAP = 4000

/** The daily challenge quest's persisted streak record (DAILY-01). */
export interface DailyChallengeState {
  /** YYYY-MM-DD of the last completed run ("" = never). */
  lastDate: string
  streak: number
  bestStreak: number
  lastResult?: { correct: number; total: number }
}

export interface ProgressState {
  mastery: Record<string, MasteryEntry>
  bookmarks: string[]
  exams: ExamRecord[]
  flashcards: Record<string, FlashcardState>
  studyDays: Record<string, number>
  /** physiology labs finished to the end, keyed by topic */
  completedLabs: Record<string, { date: string; runs: number }>
  /** lessons & lectures read through to the end, keyed by topic (LESSON-01) */
  completedLessons: Record<string, { date: string }>
  /** the generated study plan (STUDY-01): options + the day sessions */
  studyPlan: StudyPlan | null
  /** STUDY-HIST: every generated plan kept as history — the active plan
   *  always has a twin row here, so returning to an older plan (and its
   *  done marks) never loses a session. */
  studyPlans: StudyPlan[]
  /** the stored printed exam sheets (PRINT-EXAM): todo → grading → done */
  printSheets: PrintSheet[]
  /** the daily challenge quest's streak record (DAILY-01). */
  dailyChallenge: DailyChallengeState
  /** the per-question event log (newest first, capped at QUESTION_EVENTS_CAP). */
  questionEvents: QuestionEvent[]
  /** record one per-question verdict into the event log (capped drop-oldest). */
  recordQuestionEvent: (event: QuestionEvent) => void
  addResult: (sid: string, ok: boolean) => void
  touchStudy: () => void
  toggleBookmark: (sid: string) => void
  /** removes one bookmark (the manager row's remove action). */
  removeBookmark: (sid: string) => void
  /** empties the whole bookmark collection (the manager's Remove all). */
  clearBookmarks: () => void
  recordExam: (r: ExamRecord) => void
  setFlashcard: (sid: string, s: FlashcardState) => void
  getFlashcard: (sid: string) => FlashcardState | undefined
  completeLab: (topic: string) => void
  /** mark one lesson read (persisted locally, idempotent). */
  completeLesson: (topic: string) => void
  /** store a generated study plan (null clears it). A non-null plan also
   *  lands in the plan history (newest first, idempotent by plan id). */
  setStudyPlan: (plan: StudyPlan | null) => void
  /** toggle one plan session's done flag (by session id) — synced into the
   *  history twin so marks survive switching plans. */
  togglePlanSession: (sessionId: string) => void
  /** STUDY-HIST: make a stored history plan the active one again. */
  activateStudyPlan: (planId: string) => void
  /** STUDY-HIST: delete one plan from the history (and deactivate it if
   *  it was the active twin). */
  removeStudyPlan: (planId: string) => void
  /** STUDY-HIST: wipe the whole plan history (confirm-guarded in the UI). */
  clearStudyPlans: () => void
  /** store a printed exam sheet for later grading (PRINT-EXAM). */
  addPrintSheet: (sheet: PrintSheet) => void
  /** update one sheet's grading picks + state (by sheet id). */
  updatePrintSheet: (id: string, patch: Partial<PrintSheet>) => void
  /** complete one sheet's grading: scores it, records the exam into the
   *  history and locks the sheet (non-editable once done). */
  completePrintSheet: (id: string, verdict: { correct: number; total: number; pct: number }) => void
  /** remove one stored sheet (by sheet id). */
  removePrintSheet: (id: string) => void
  /** PRINT-MANAGE: remove many sheets at once (select-to-delete). */
  removePrintSheets: (ids: string[]) => void
  /** PRINT-MANAGE: wipe every stored sheet (Clear all). */
  clearPrintSheets: () => void
  /** DAILY-01: record one finished daily-challenge run — advances the
   *  streak only across consecutive days (a same-day rerun never inflates
   *  it), tracks the best streak and the freshest score. */
  completeDailyChallenge: (correct: number, total: number) => void
}

/** One block of a plan session — a concrete study action with its link. */
export interface StudyPlanBlock {
  /** the block's study verb: read a lesson / run a lab / quiz / atlas / review */
  kind: 'lesson' | 'lab' | 'quiz' | 'atlas' | 'review'
  /** the target route (or fragment) the block opens */
  target: string
  /** the block's short label */
  label: string
  /** the topic/system id the block belongs to (for coverage math) */
  ref: string
}

/** One dated session of the generated plan. */
export interface StudyPlanSession {
  id: string
  /** YYYY-MM-DD */
  date: string
  /** the day's blocks (2–4, sized by the minutes option) */
  blocks: StudyPlanBlock[]
  done: boolean
}

/** The persisted generated plan (STUDY-01). */
export interface StudyPlan {
  /** stable identity for the history list (defaults to createdAt-derived). */
  id?: string
  createdAt: string
  /** the options the plan was generated from (audit + regenerate) */
  options: {
    goal: 'exam' | 'mastery' | 'catchup'
    /** the target date (YYYY-MM-DD) the plan runs to */
    targetDate: string
    /** study days per week (1–7, Mon-based bitmap) */
    daysMask: number
    minutes: number
    systems: string[]
    weakestFirst: boolean
    includeQuizzes: boolean
  }
  sessions: StudyPlanSession[]
}

/** STUDY-HIST: a plan's stable id (falls back to its creation stamp). */
export function studyPlanId(plan: StudyPlan): string {
  return plan.id ?? `plan-${plan.createdAt}`
}

export const useProgressStore = create<ProgressState>()(
  persist(
    (set, get) => ({
      mastery: {},
      bookmarks: [],
      exams: [],
      flashcards: {},
      studyDays: {},
      completedLabs: {},
      completedLessons: {},
      studyPlan: null,
      studyPlans: [],
      printSheets: [],
      dailyChallenge: { lastDate: "", streak: 0, bestStreak: 0 },
      questionEvents: [],
      recordQuestionEvent: (event) =>
        set((s) => ({ questionEvents: [event, ...s.questionEvents].slice(0, QUESTION_EVENTS_CAP) })),
      addResult: (sid, ok) => {
        const today = todayKey()
        set((s) => {
          const m = { ...(s.mastery[sid] ?? { seen: 0, correct: 0, wrong: 0, lastSeen: today }) }
          m.seen += 1
          if (ok) m.correct += 1
          else m.wrong += 1
          m.lastSeen = today
          return { mastery: { ...s.mastery, [sid]: m } }
        })
        get().touchStudy()
      },
      touchStudy: () => {
        const today = todayKey()
        set((s) => {
          const n = s.studyDays[today] ?? 0
          return { studyDays: { ...s.studyDays, [today]: n + 1 } }
        })
      },
      toggleBookmark: (sid) =>
        set((s) => ({
          bookmarks: s.bookmarks.includes(sid) ? s.bookmarks.filter((b) => b !== sid) : [...s.bookmarks, sid],
        })),
      removeBookmark: (sid) =>
        set((s) => ({
          bookmarks: s.bookmarks.filter((b) => b !== sid),
        })),
      clearBookmarks: () => set({ bookmarks: [] }),
      recordExam: (r) => set((s) => ({ exams: [r, ...s.exams].slice(0, 60) })),
      setFlashcard: (sid, st) => set((s) => ({ flashcards: { ...s.flashcards, [sid]: st } })),
      getFlashcard: (sid) => get().flashcards[sid],
      completeLab: (topic) => {
        const today = todayKey()
        set((s) => {
          const prev = s.completedLabs[topic] ?? { date: today, runs: 0 }
          return { completedLabs: { ...s.completedLabs, [topic]: { date: today, runs: prev.runs + 1 } } }
        })
        get().touchStudy()
      },
      completeLesson: (topic) => {
        const today = todayKey()
        set((s) => {
          if (s.completedLessons[topic] != null) return {}
          return { completedLessons: { ...s.completedLessons, [topic]: { date: today } } }
        })
        get().touchStudy()
      },
      setStudyPlan: (plan) =>
        set((s) => {
          // null clears the active plan only — the history rows stay
          if (plan == null) return { studyPlan: null }
          // every generated plan lands in the history (newest first); a
          // regeneration of the same instant replaces its twin, not dups it
          const id = studyPlanId(plan)
          const history = [plan, ...s.studyPlans.filter((p) => studyPlanId(p) !== id)].slice(0, 20)
          return { studyPlan: plan, studyPlans: history }
        }),
      togglePlanSession: (sessionId) =>
        set((s) => {
          const plan = s.studyPlan
          if (plan == null) return {}
          const sessions = plan.sessions.map((x) =>
            x.id === sessionId ? { ...x, done: !x.done } : x,
          )
          const next = { ...plan, sessions }
          // keep the history twin in lockstep — done marks must survive
          // activating another plan and coming back later
          const id = studyPlanId(plan)
          const studyPlans = s.studyPlans.map((p) => (studyPlanId(p) === id ? next : p))
          return { studyPlan: next, studyPlans }
        }),
      activateStudyPlan: (planId) =>
        set((s) => {
          const found = s.studyPlans.find((p) => studyPlanId(p) === planId)
          return found ? { studyPlan: found } : {}
        }),
      removeStudyPlan: (planId) =>
        set((s) => ({
          studyPlans: s.studyPlans.filter((p) => studyPlanId(p) !== planId),
          studyPlan: s.studyPlan != null && studyPlanId(s.studyPlan) === planId ? null : s.studyPlan,
        })),
      clearStudyPlans: () => set({ studyPlan: null, studyPlans: [] }),
      addPrintSheet: (sheet) => set((s) => ({ printSheets: [sheet, ...s.printSheets].slice(0, 50) })),
      updatePrintSheet: (id, patch) =>
        set((s) => ({
          printSheets: s.printSheets.map((x) => (x.id === id ? { ...x, ...patch } : x)),
        })),
      completePrintSheet: (id, verdict) => {
        // the sheet locks (non-editable) AND the score lands in the history —
        // one graded printed paper behaves exactly like a digital exam row
        const sheet = useProgressStore.getState().printSheets.find((x) => x.id === id)
        set((s) => ({
          printSheets: s.printSheets.map((x) =>
            x.id === id
              ? { ...x, state: 'done', score: { ...verdict, at: new Date().toISOString() } }
              : x,
          ),
          exams: [
            {
              id: `print-${id}`,
              blueprint: `print:${sheet?.name ?? 'exam'}`,
              date: todayKey(),
              scorePct: verdict.pct,
              total: verdict.total,
              correct: verdict.correct,
              perSystem: {},
            },
            ...s.exams,
          ].slice(0, 60),
        }))
      },
      removePrintSheet: (id) => set((s) => ({ printSheets: s.printSheets.filter((x) => x.id !== id) })),
      removePrintSheets: (ids) =>
        set((s) => {
          // PRINT-MANAGE: bulk delete — the selected set leaves in one write
          const kill = new Set(ids)
          return { printSheets: s.printSheets.filter((x) => !kill.has(x.id)) }
        }),
      clearPrintSheets: () => set({ printSheets: [] }),
      completeDailyChallenge: (correct, total) => {
        const today = todayKey()
        set((s) => {
          const prev = s.dailyChallenge
          // a same-day rerun keeps the streak exactly as it is — only the
          // freshest score rides along
          if (prev.lastDate === today) {
            return { dailyChallenge: { ...prev, lastResult: { correct, total } } }
          }
          const yesterday = todayKey(new Date(Date.now() - 86400000))
          const streak = prev.lastDate === yesterday ? prev.streak + 1 : 1
          return {
            dailyChallenge: {
              lastDate: today,
              streak,
              bestStreak: Math.max(prev.bestStreak, streak),
              lastResult: { correct, total },
            },
          }
        })
        get().touchStudy()
      },
    }),
    {
      name: 'al-progress',
      version: 7,
      /** The merge sanitizes what migrate cannot see: a SAME-version blob
       * skips the migration path entirely, so a corrupted collection (a
       * half-written questionEvents object) would otherwise ride straight
       * into the live state and crash the first `[event, ...log]` spread.
       * Every persisted collection is re-checked here, whatever its version. */
      merge(persistedState: unknown, currentState: ProgressState): ProgressState {
        const stored = (persistedState ?? {}) as Partial<ProgressState>
        return {
          ...currentState,
          ...stored,
          questionEvents: Array.isArray(stored.questionEvents) ? stored.questionEvents : [],
          bookmarks: Array.isArray(stored.bookmarks) ? stored.bookmarks : currentState.bookmarks,
          exams: Array.isArray(stored.exams) ? stored.exams : currentState.exams,
          printSheets: Array.isArray(stored.printSheets) ? stored.printSheets : currentState.printSheets,
          studyPlans: Array.isArray(stored.studyPlans) ? stored.studyPlans : currentState.studyPlans,
        }
      },
      /** The real migration: whatever an older or partially-corrupted shape
       * was stored (v1/v2 or a half-written state), it re-emerges complete
       * with every collection present and well-typed — a null `mastery`
       * from a bad write can never again crash the first `addResult`.
       * v5 also seeds STUDY-HIST's plan history from a lone v4 studyPlan.
       * v6 adds the daily-challenge quest record (DAILY-01).
       * v7 adds the per-question event log (the concept map's weakness
       * edges + the study analytics read it). */
      migrate(persisted: unknown): ProgressState {
        const old = (persisted ?? {}) as Record<string, unknown>
        const obj = <T,>(v: unknown): Record<string, T> =>
          v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {}
        const studyPlanRaw = old.studyPlan
        const legacyPlan =
          studyPlanRaw && typeof studyPlanRaw === 'object' ? (studyPlanRaw as StudyPlan) : null
        const historyRaw = Array.isArray(old.studyPlans) ? (old.studyPlans as StudyPlan[]) : []
        const printSheetsRaw = Array.isArray(old.printSheets) ? (old.printSheets as PrintSheet[]) : []
        const dcRaw = old.dailyChallenge as Record<string, unknown> | undefined
        const eventsRaw = Array.isArray(old.questionEvents) ? (old.questionEvents as QuestionEvent[]) : []
        const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0)
        const lastResultRaw =
          dcRaw?.lastResult && typeof dcRaw.lastResult === "object"
            ? (dcRaw.lastResult as { correct: unknown; total: unknown })
            : null
        const dailyChallenge: DailyChallengeState = dcRaw
          ? {
              lastDate: typeof dcRaw.lastDate === "string" ? dcRaw.lastDate : "",
              streak: num(dcRaw.streak),
              bestStreak: num(dcRaw.bestStreak),
              lastResult: lastResultRaw
                ? { correct: num(lastResultRaw.correct), total: num(lastResultRaw.total) }
                : undefined,
            }
          : { lastDate: "", streak: 0, bestStreak: 0 }
        return {
          mastery: obj<MasteryEntry>(old.mastery),
          bookmarks: Array.isArray(old.bookmarks) ? (old.bookmarks as string[]) : [],
          exams: Array.isArray(old.exams) ? (old.exams as ExamRecord[]) : [],
          flashcards: obj<FlashcardState>(old.flashcards),
          studyDays: obj<number>(old.studyDays),
          completedLabs: obj<{ date: string; runs: number }>(old.completedLabs),
          completedLessons: obj<{ date: string }>(old.completedLessons),
          studyPlan: legacyPlan,
          // a pre-v5 active plan enters the history so it can be revisited
          studyPlans: legacyPlan
            ? [legacyPlan, ...historyRaw.filter((p) => studyPlanId(p) !== studyPlanId(legacyPlan))]
            : historyRaw,
          printSheets: printSheetsRaw,
          dailyChallenge,
          questionEvents: eventsRaw,
          // the actions are re-created by the store itself; persist only
          // merges data, so they are intentionally absent here
        } as unknown as ProgressState
      },
    },
  ),
)

export function masteryPct(e: MasteryEntry | undefined): number {
  if (!e || e.seen === 0) return 0
  return e.correct / e.seen
}

/** How many SM-2 flashcards of a given sid set are due today. */
export function dueCount(flashcards: Record<string, FlashcardState>, sids: string[]): number {
  const today = todayKey()
  let n = 0
  for (const sid of sids) {
    const f = flashcards[sid]
    if (f && f.due <= today) n++
  }
  return n
}

export function streakDays(studyDays: Record<string, number>): number {
  let streak = 0
  const d = new Date()
  for (;;) {
    const key = todayKey(d)
    if ((studyDays[key] ?? 0) > 0) {
      streak += 1
      d.setDate(d.getDate() - 1)
    } else if (streak === 0 && (studyDays[todayKey()] ?? 0) === 0) {
      // today not studied yet: streak counts from yesterday
      d.setDate(d.getDate() - 1)
      if ((studyDays[todayKey(d)] ?? 0) > 0) continue
      return 0
    } else {
      return streak
    }
  }
}

/* ——— rolling local snapshots (data durability) —————————————————————————
 *
 * Months of SM-2 scheduling lived in one localStorage key with no backup.
 * Now the FIRST state change of each day writes a dated copy, and the three
 * most recent days are kept (re-exported with every data export because
 * they live under the same `al-` namespace, and restorable from Settings →
 * Data). Best-effort by design: private mode simply skips the snapshot.
 */

const SNAPSHOT_KEY = 'al-progress-snapshots'
const SNAPSHOT_KEEP = 3

export interface ProgressSnapshot {
  date: string
  /** the persisted data-only state (JSON round-trip strips the actions) */
  state: Record<string, unknown>
}

/** Read the kept snapshots (newest first). Never throws. */
export function readProgressSnapshots(): ProgressSnapshot[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as ProgressSnapshot[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Take a snapshot now (dated today), rotating the ring. Returns the copies. */
function writeSnapshot(state: ProgressState): void {
  // actions vanish in the JSON round-trip — only data survives, which is
  // exactly what the migrate path expects
  const stateData = JSON.parse(JSON.stringify(state)) as Record<string, unknown>
  const today = todayKey()
  const copies = readProgressSnapshots().filter((c) => c.date !== today)
  const next = [{ date: today, state: stateData }, ...copies].slice(0, SNAPSHOT_KEEP)
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next))
  } catch {
    /* private mode / quota — snapshots are best-effort */
  }
}

// arm once per day: the first progress write of each day is snapshotted
{
  let snapshottedToday: string | null = null
  useProgressStore.subscribe((state) => {
    const today = todayKey()
    if (snapshottedToday === today) return
    if (readProgressSnapshots()[0]?.date === today) {
      snapshottedToday = today
      return
    }
    snapshottedToday = today
    writeSnapshot(state)
  })
}

/** Restore a snapshot copy by index (0 = newest). Reloads on success. */
export function restoreProgressSnapshot(index: number): void {
  const copies = readProgressSnapshots()
  const chosen = copies[index]
  if (!chosen || typeof localStorage === 'undefined') return
  try {
    const current = useProgressStore.getState()
    const data = JSON.parse(JSON.stringify(chosen.state)) as Record<string, unknown>
    const merged = { ...current, ...data }
    localStorage.setItem('al-progress', JSON.stringify({ state: merged, version: 4 }))
    window.location.reload()
  } catch {
    /* never reload on a bad restore */
  }
}

