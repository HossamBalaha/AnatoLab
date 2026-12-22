import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  AchievementRegistry,
  EvaluateAchievements,
  NewlyUnlocked,
  type AchievementProgress,
} from "@/lib/achievements"
import { newCard, review } from "@/quiz-engine/sm2"

/**
 * achievements.spec — the pure evaluator over fabricated progress
 * snapshots: every medal's unlock condition and progress bar, plus the
 * before/after diff the daily challenge's toast strip lists.
 */

/** A blank snapshot — every test layers only the facts it needs. */
function emptySnapshot(): AchievementProgress {
  return {
    mastery: {},
    bookmarks: [],
    exams: [],
    flashcards: {},
    studyDays: {},
    completedLabs: {},
    dailyChallenge: { lastDate: "", streak: 0, bestStreak: 0 },
  }
}

/** The row for one achievement id. */
function rowOf(rows: ReturnType<typeof EvaluateAchievements>, id: string) {
  const row = rows.find((r) => r.id === id)
  expect(row).toBeDefined()
  return row!
}

describe("the registry itself", () => {
  it("ships thirteen achievements with full metadata", () => {
    expect(AchievementRegistry.length).toBeGreaterThanOrEqual(12)
    expect(AchievementRegistry.length).toBe(13)
    for (const a of AchievementRegistry) {
      expect(a.id.length).toBeGreaterThan(0)
      expect(a.titleKey).toBe(`achievements.${a.id}.title`)
      expect(a.descKey).toBe(`achievements.${a.id}.desc`)
      expect(a.icon.length).toBeGreaterThan(0)
    }
  })
})

describe("EvaluateAchievements over fabricated snapshots", () => {
  it("a fresh profile unlocks nothing but computes honest zero bars", () => {
    const rows = EvaluateAchievements(emptySnapshot())
    expect(rows.every((r) => !r.unlocked)).toBe(true)
    expect(rowOf(rows, "firstSteps").progressPct).toBe(0)
  })

  it("FirstSteps unlocks on the first recorded answer", () => {
    const p = emptySnapshot()
    p.mastery["femur"] = { seen: 1, correct: 0, wrong: 1, lastSeen: "2025-06-10" }
    const row = rowOf(EvaluateAchievements(p), "firstSteps")
    expect(row.unlocked).toBe(true)
    expect(row.progressPct).toBe(100)
  })

  it("Century follows the total correct answers across every mode key", () => {
    const p = emptySnapshot()
    p.mastery["femur"] = { seen: 60, correct: 60, wrong: 0, lastSeen: "2025-06-10" }
    p.mastery["skeletal:skeletal-q01"] = { seen: 30, correct: 25, wrong: 5, lastSeen: "2025-06-10" }
    const rows = EvaluateAchievements(p)
    expect(rowOf(rows, "century").unlocked).toBe(false)
    expect(rowOf(rows, "century").progressPct).toBe(85)
    p.mastery["nervous:nervous-q01"] = { seen: 20, correct: 15, wrong: 5, lastSeen: "2025-06-10" }
    expect(rowOf(EvaluateAchievements(p), "century").unlocked).toBe(true)
  })

  it("SystemsTour counts the composite quiz grammar's system prefixes", () => {
    const p = emptySnapshot()
    for (const sys of ["skeletal", "muscular", "cardiovascular", "nervous", "urinary"]) {
      p.mastery[`${sys}:${sys}-q01`] = { seen: 1, correct: 1, wrong: 0, lastSeen: "2025-06-10" }
    }
    const rows = EvaluateAchievements(p)
    expect(rowOf(rows, "systemsTour").progressPct).toBe(83)
    p.mastery["respiratory:respiratory-q01"] = { seen: 1, correct: 1, wrong: 0, lastSeen: "2025-06-10" }
    expect(rowOf(EvaluateAchievements(p), "systemsTour").unlocked).toBe(true)
  })

  it("SevenDayStreak follows the consecutive study-day log", () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2025-06-07T12:00:00Z"))
    try {
      const p = emptySnapshot()
      // six consecutive days ending yesterday — today not studied yet
      for (let i = 1; i <= 6; i++) {
        p.studyDays[`2025-06-0${i}`] = 1
      }
      const rows = EvaluateAchievements(p)
      expect(rowOf(rows, "sevenDayStreak").unlocked).toBe(false)
      expect(rowOf(rows, "sevenDayStreak").progressPct).toBe(86)
      p.studyDays["2025-06-07"] = 1
      expect(rowOf(EvaluateAchievements(p), "sevenDayStreak").unlocked).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it("ThirtyDayChallenge reads the daily quest's best streak", () => {
    const p = emptySnapshot()
    p.dailyChallenge = { lastDate: "2025-06-10", streak: 12, bestStreak: 30 }
    const row = rowOf(EvaluateAchievements(p), "thirtyDayChallenge")
    expect(row.unlocked).toBe(true)
    expect(row.progressPct).toBe(100)
    p.dailyChallenge = { lastDate: "2025-06-10", streak: 3, bestStreak: 7 }
    const locked = rowOf(EvaluateAchievements(p), "thirtyDayChallenge")
    expect(locked.unlocked).toBe(false)
    expect(locked.progressPct).toBe(23)
  })

  it("LabPractitioner and LabMaster count distinct completed lab topics", () => {
    const p = emptySnapshot()
    for (let i = 0; i < 10; i++) p.completedLabs[`topic-${i}`] = { date: "2025-06-01", runs: 1 }
    const rows = EvaluateAchievements(p)
    expect(rowOf(rows, "labPractitioner").unlocked).toBe(true)
    expect(rowOf(rows, "labMaster").unlocked).toBe(false)
    expect(rowOf(rows, "labMaster").progressPct).toBe(40)
  })

  it("DeckKeeper counts every scheduled SM-2 key", () => {
    const p = emptySnapshot()
    for (let i = 0; i < 200; i++) p.flashcards[`fact-${i}`] = newCard()
    expect(rowOf(EvaluateAchievements(p), "deckKeeper").unlocked).toBe(true)
  })

  it("DueZero needs a 50-card deck AND an empty due queue", () => {
    const p = emptySnapshot()
    // 60 cards, 30 due today — a big deck, but not clear
    for (let i = 0; i < 60; i++) {
      p.flashcards[`fact-${i}`] = { ...newCard(), due: i < 30 ? "2025-06-10" : "2027-01-01" }
    }
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2025-06-10T12:00:00Z"))
    try {
      const rows = EvaluateAchievements(p)
      expect(rowOf(rows, "dueZero").unlocked).toBe(false)
      expect(rowOf(rows, "dueZero").progressPct).toBe(50)
      for (const key of Object.keys(p.flashcards)) p.flashcards[key]!.due = "2027-01-01"
      expect(rowOf(EvaluateAchievements(p), "dueZero").unlocked).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it("Sharpshooter needs both bars: 25 correct AND 90% accuracy", () => {
    const p = emptySnapshot()
    // 25 correct of 30 = 83% accuracy — the count fills, the aim does not
    p.mastery["femur"] = { seen: 30, correct: 25, wrong: 5, lastSeen: "2025-06-10" }
    let rows = EvaluateAchievements(p)
    expect(rowOf(rows, "sharpshooter").unlocked).toBe(false)
    expect(rowOf(rows, "sharpshooter").progressPct).toBe(93)
    // 27 of 30 = 90% — both bars clear
    p.mastery["femur"] = { seen: 30, correct: 27, wrong: 3, lastSeen: "2025-06-10" }
    rows = EvaluateAchievements(p)
    expect(rowOf(rows, "sharpshooter").unlocked).toBe(true)
  })

  it("ExamVeteran counts the recorded exam history", () => {
    const p = emptySnapshot()
    for (let i = 0; i < 5; i++) {
      p.exams.push({
        id: `ex-${i}`,
        blueprint: "anatomy-midterm",
        date: "2025-06-01",
        scorePct: 60,
        total: 20,
        correct: 12,
        perSystem: {},
      })
    }
    expect(rowOf(EvaluateAchievements(p), "examVeteran").unlocked).toBe(true)
  })

  it("TeachingAssistant counts the teachback-<sid> SM-2 keys the studio schedules", () => {
    const p = emptySnapshot()
    for (let i = 0; i < 9; i++) p.flashcards[`teachback-structure-${i}`] = newCard()
    let rows = EvaluateAchievements(p)
    expect(rowOf(rows, "teachingAssistant").unlocked).toBe(false)
    expect(rowOf(rows, "teachingAssistant").progressPct).toBe(90)
    p.flashcards["teachback-structure-9"] = review(newCard(), 4)
    rows = EvaluateAchievements(p)
    expect(rowOf(rows, "teachingAssistant").unlocked).toBe(true)
  })

  it("AtlasExplorer counts bookmarks", () => {
    const p = emptySnapshot()
    p.bookmarks = Array.from({ length: 15 }, (_, i) => `sid-${i}`)
    expect(rowOf(EvaluateAchievements(p), "atlasExplorer").unlocked).toBe(true)
  })
})

describe("NewlyUnlocked — the before/after diff", () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.resetModules()
  })

  it("lists only the rows that flipped to unlocked between the two evaluations", () => {
    const before = EvaluateAchievements(emptySnapshot())
    const afterP = emptySnapshot()
    afterP.mastery["femur"] = { seen: 1, correct: 1, wrong: 0, lastSeen: "2025-06-10" }
    afterP.bookmarks = Array.from({ length: 15 }, (_, i) => `sid-${i}`)
    const after = EvaluateAchievements(afterP)
    const fresh = NewlyUnlocked(before, after)
    expect(fresh.map((r) => r.id).sort()).toEqual(["atlasExplorer", "firstSteps"])
  })

  it("is empty when nothing flipped (or when rows merely progress)", () => {
    const before = EvaluateAchievements(emptySnapshot())
    const p = emptySnapshot()
    // ten bookmarks merely PROGRESS the AtlasExplorer bar (still below the
    // 15-bookmark threshold) — nothing flips to unlocked, so nothing lists
    for (let i = 0; i < 10; i++) p.bookmarks.push(`sid-${i}`)
    const after = EvaluateAchievements(p)
    expect(NewlyUnlocked(before, after)).toEqual([])
  })
})
