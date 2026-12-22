import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

/**
 * quiz-events.spec — the per-question event log: the recordQuestionEvent
 * action prepends newest-first, the cap drops the oldest verdicts beyond
 * 4000, the default state starts empty, and the persisted shape re-emerges
 * through the store's migrate path (a v6-era state without the array
 * gains an empty one — old installs never crash the first record).
 */

type ProgressModule = typeof import("@/stores/progress")

/** A minimal in-memory Storage for the node test environment. */
function makeLocalStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    },
  }
}

/** One verdict shortcut. */
function event(n: number, over: Partial<import("@/stores/progress").QuestionEvent> = {}) {
  return {
    qid: `skeletal-q${n}`,
    system: "skeletal",
    mode: "mcq" as const,
    sid: "femur",
    correct: n % 2 === 0,
    ms: 1200 + n,
    difficulty: 1,
    at: n,
    ...over,
  }
}

describe("the per-question event log (the record + the cap)", () => {
  let progress: ProgressModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    progress = await import("@/stores/progress")
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("starts empty on a fresh state", () => {
    expect(progress.useProgressStore.getState().questionEvents).toEqual([])
  })

  it("records newest-first with every field intact", () => {
    const s = progress.useProgressStore.getState()
    s.recordQuestionEvent(event(1))
    s.recordQuestionEvent({ ...event(2), hintUsed: true })
    const log = progress.useProgressStore.getState().questionEvents
    expect(log).toHaveLength(2)
    expect(log[0]).toMatchObject({ qid: "skeletal-q2", system: "skeletal", mode: "mcq", sid: "femur", correct: true, ms: 1202, difficulty: 1, hintUsed: true, at: 2 })
    expect(log[1]).toMatchObject({ qid: "skeletal-q1" })
    // the field stays optional: a no-hint event reads as undefined, never as true
    expect(log[1].hintUsed).toBeUndefined()
  })

  it("drops the OLDEST events beyond the cap (the first 4000 survive)", () => {
    const s = progress.useProgressStore.getState()
    for (let i = 0; i < progress.QUESTION_EVENTS_CAP + 5; i++) {
      s.recordQuestionEvent(event(i))
    }
    const log = progress.useProgressStore.getState().questionEvents
    expect(log).toHaveLength(progress.QUESTION_EVENTS_CAP)
    expect(log[0]).toMatchObject({ at: progress.QUESTION_EVENTS_CAP + 4 })
    // the very first five records (at 0..4) were dropped
    expect(log.some((e) => e.at < 5)).toBe(false)
    expect(log[log.length - 1]).toMatchObject({ at: 5 })
  })

  it("keeps every mode the grammar allows", () => {
    const s = progress.useProgressStore.getState()
    for (const mode of ["mcq", "daily", "exam", "weak", "teachback"] as const) {
      s.recordQuestionEvent(event(1, { mode }))
    }
    const modes = new Set(progress.useProgressStore.getState().questionEvents.map((e) => e.mode))
    expect(modes).toEqual(new Set(["mcq", "daily", "exam", "weak", "teachback"]))
  })
})

describe("the migrate path re-emerges old states with the log", () => {
  beforeEach(() => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    // zustand's default persist storage reads window.localStorage — without
    // a window the node environment silently skips hydration entirely
    vi.stubGlobal("window", globalThis)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("a stored v6-shaped state (no questionEvents) gains an empty array", async () => {
    // a pre-v7 persisted blob: everything the old shape had, no event log
    const stored = {
      state: {
        mastery: { femur: { seen: 2, correct: 1, wrong: 1, lastSeen: "2025-01-01" } },
        bookmarks: [],
        exams: [],
        flashcards: {},
        studyDays: {},
        completedLabs: {},
        completedLessons: {},
        studyPlan: null,
        studyPlans: [],
        printSheets: [],
        dailyChallenge: { lastDate: "2025-06-01", streak: 1, bestStreak: 1 },
      },
      version: 6,
    }
    localStorage.setItem("al-progress", JSON.stringify(stored))
    const progress = await import("@/stores/progress")
    // the persist middleware hydrates asynchronously — one macrotask
    // lets the migrate path finish before anything is read back
    await new Promise((resolve) => setTimeout(resolve, 0))
    const s = progress.useProgressStore.getState()
    expect(s.questionEvents).toEqual([])
    expect(s.mastery.femur.seen).toBe(2)
    expect(s.dailyChallenge.streak).toBe(1)
    // the migrated store still records normally
    s.recordQuestionEvent(event(9))
    expect(progress.useProgressStore.getState().questionEvents).toHaveLength(1)
  })

  it("a corrupted (non-array) questionEvents re-emerges as an empty array", async () => {
    const stored = {
      state: { mastery: {}, questionEvents: { not: "an array" }, dailyChallenge: { lastDate: "", streak: 0, bestStreak: 0 } },
      version: 7,
    }
    localStorage.setItem("al-progress", JSON.stringify(stored))
    const progress = await import("@/stores/progress")
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(progress.useProgressStore.getState().questionEvents).toEqual([])
  })
})
