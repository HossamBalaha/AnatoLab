import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { isDue, newCard, review } from "@/quiz-engine/sm2"

/**
 * tests/daily-challenge.spec.ts — DAILY-01/02 + WEAK-01's data-flow cover:
 * the persisted daily-challenge streak across its day boundaries (first
 * run, same-day rerun, next-day advance, skipped-day reset), the SR
 * write-through the mixed run's flashcard grading performs, the composite
 * mastery grammar its MCQ verdicts land in, the per-deck due aggregation
 * the Progress "Today" panel reads, and the en UI bundle carrying every
 * new key the features render.
 */

/** The freshly imported store module type (each test re-imports after resetModules). */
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

/** The per-deck classification the Progress "Today" panel iterates — the
 *  same pattern rules (fact- / micro- / lab- prefixed keys, everything
 *  else a structure card) over the same store map. */
function dueDeckCountsOf(flashcards: Record<string, { due: string }>): {
  structure: number
  fact: number
  lab: number
  micro: number
} {
  const today = new Date().toISOString().slice(0, 10)
  const counts = { structure: 0, fact: 0, lab: 0, micro: 0 }
  for (const [key, st] of Object.entries(flashcards)) {
    if (st.due > today) continue
    if (key.startsWith("fact-")) counts.fact += 1
    else if (key.startsWith("micro-")) counts.micro += 1
    else if (key.startsWith("lab-") && (key.includes("-f-") || key.includes("-s-"))) counts.lab += 1
    else counts.structure += 1
  }
  return counts
}

describe("the daily challenge quest (DAILY-01)", () => {
  let progress: ProgressModule

  beforeEach(async () => {
    vi.resetModules()
    vi.stubGlobal("localStorage", makeLocalStorage())
    // a fixed UTC noon so every day boundary below is deterministic
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2025-06-10T12:00:00Z"))
    progress = await import("@/stores/progress")
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("a first completion starts the streak at 1 and records the score", () => {
    progress.useProgressStore.getState().completeDailyChallenge(8, 12)
    const d = progress.useProgressStore.getState().dailyChallenge
    expect(d.lastDate).toBe("2025-06-10")
    expect(d.streak).toBe(1)
    expect(d.bestStreak).toBe(1)
    expect(d.lastResult).toEqual({ correct: 8, total: 12 })
  })

  it("a same-day rerun never inflates the streak (only the freshest score rides)", () => {
    const s = progress.useProgressStore.getState()
    s.completeDailyChallenge(10, 12)
    s.completeDailyChallenge(3, 12)
    const d = progress.useProgressStore.getState().dailyChallenge
    expect(d.streak).toBe(1)
    expect(d.bestStreak).toBe(1)
    expect(d.lastResult).toEqual({ correct: 3, total: 12 })
  })

  it("a next-day completion advances the streak and the best", () => {
    progress.useProgressStore.getState().completeDailyChallenge(10, 12)
    vi.setSystemTime(new Date("2025-06-11T12:00:00Z"))
    progress.useProgressStore.getState().completeDailyChallenge(9, 12)
    const d = progress.useProgressStore.getState().dailyChallenge
    expect(d.streak).toBe(2)
    expect(d.bestStreak).toBe(2)
    expect(d.lastDate).toBe("2025-06-11")
  })

  it("a skipped day resets the streak to 1 while the best survives", () => {
    progress.useProgressStore.getState().completeDailyChallenge(10, 12)
    vi.setSystemTime(new Date("2025-06-11T12:00:00Z"))
    progress.useProgressStore.getState().completeDailyChallenge(9, 12)
    // two silent days — the chain breaks
    vi.setSystemTime(new Date("2025-06-14T12:00:00Z"))
    progress.useProgressStore.getState().completeDailyChallenge(7, 12)
    const d = progress.useProgressStore.getState().dailyChallenge
    expect(d.streak).toBe(1)
    expect(d.bestStreak).toBe(2)
  })

  it("finishing the quest also feeds the per-day study log (the heatmap's feed)", () => {
    progress.useProgressStore.getState().completeDailyChallenge(10, 12)
    expect(progress.useProgressStore.getState().studyDays["2025-06-10"]).toBeGreaterThanOrEqual(1)
  })

  it("the mixed run's MCQ verdicts land in the composite mastery grammar", () => {
    progress.useProgressStore.getState().addResult("skeletal:skeletal-q01", true)
    progress.useProgressStore.getState().addResult("skeletal:skeletal-q02", false)
    const m = progress.useProgressStore.getState().mastery
    expect(m["skeletal:skeletal-q01"]).toMatchObject({ seen: 1, correct: 1, wrong: 0 })
    expect(m["skeletal:skeletal-q02"]).toMatchObject({ seen: 1, correct: 0, wrong: 1 })
  })

  it("the SR grading writes straight through the SM-2 scheduler (the flashcards path)", () => {
    const s = progress.useProgressStore.getState()
    // a due card graded through the same review() the run calls
    s.setFlashcard("fact-skel-001", newCard())
    const before = progress.useProgressStore.getState().flashcards["fact-skel-001"]!
    expect(isDue(before)).toBe(true)
    s.setFlashcard("fact-skel-001", review(before, 4))
    const after = progress.useProgressStore.getState().flashcards["fact-skel-001"]!
    expect(after.reps).toBe(1)
    expect(after.interval).toBe(1)
    expect(isDue(after)).toBe(false)
  })

  it("the Today panel's due aggregation buckets every deck correctly", () => {
    const s = progress.useProgressStore.getState()
    const today = "2025-06-10"
    const tomorrow = "2025-06-11"
    // one due card per deck pattern + one not-yet-due structure card
    s.setFlashcard("femur", { ...newCard(), due: today })
    s.setFlashcard("fact-skel-001", { ...newCard(), due: today })
    s.setFlashcard("lab-cardiac-cycle-f-fick", { ...newCard(), due: today })
    s.setFlashcard("micro-slide-07", { ...newCard(), due: today })
    s.setFlashcard("tibia", { ...newCard(), due: tomorrow })
    const counts = dueDeckCountsOf(progress.useProgressStore.getState().flashcards)
    expect(counts).toEqual({ structure: 1, fact: 1, lab: 1, micro: 1 })
  })
})

describe("the en UI bundle carries every new feature key", () => {
  it("ships the daily / weak / today / heat / narration strings", () => {
    const en = JSON.parse(readFileSync("src/locales/en/ui.json", "utf8")) as Record<
      string,
      Record<string, unknown>
    >
    const quizDaily = en.quiz?.daily as Record<string, string> | undefined
    expect(quizDaily?.title).toBe("Daily challenge")
    expect(quizDaily?.streakBadge).toContain("{{count}}")
    expect(quizDaily?.mixTimer).toContain("{{min}}")
    const quizWeak = en.quiz?.weak as Record<string, string> | undefined
    expect(quizWeak?.title).toBe("Target my weaknesses")
    const progress = en.progress as Record<string, string> | undefined
    expect(progress?.todayTitle).toBe("Today")
    expect(progress?.todayStartReview).toBeTruthy()
    expect(progress?.heatCalendarTitle).toContain("26 weeks")
    expect(progress?.heatWeekdayMon).toBe("Mon")
    const lessons = en.lessons as Record<string, string> | undefined
    expect(lessons?.narrationListen).toBe("Listen to this lesson")
    expect(lessons?.narrationObjective).toContain("{{n}}")
  })
})
