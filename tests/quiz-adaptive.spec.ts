import { describe, expect, it } from "vitest"
import {
  InitialAdaptiveDifficultyState,
  NextAdaptiveBand,
  RecordAdaptiveResult,
  SelectAdaptiveMcqs,
  type AdaptiveDifficultyState,
} from "@/quiz-engine/scoring"

/**
 * quiz-adaptive.spec — the adaptive difficulty ladder's math: the moving
 * success-rate estimator behind NextAdaptiveBand (hold on thin evidence,
 * climb on fast-and-accurate, drop on misses, clamp at the rails) and the
 * progressive dealer SelectAdaptiveMcqs (current band first, widening one
 * band out, then everything — deterministically).
 */

/** A state shortcut: a window with the given answers at fixed speeds. */
function stateWith(correct: boolean[], ms: number[], band: 1 | 2 | 3 = 1, windowSize = 8): AdaptiveDifficultyState {
  return { windowSize, recentCorrect: correct, recentMs: ms, currentBand: band }
}

/** A one-second median for the speed tests (1000 ms samples). */
const SEC = 1000

describe("NextAdaptiveBand — the moving estimator", () => {
  it("holds the band until three observations exist", () => {
    let s = InitialAdaptiveDifficultyState()
    expect(NextAdaptiveBand(s, true, 10)).toBe(1)
    s = stateWith([true], [10])
    expect(NextAdaptiveBand(s, true, 10)).toBe(1)
  })

  it("climbs one band when the rate clears target+0.15 AND the answer is fast", () => {
    // four answers, all correct at ~1 s; the fifth is correct at 0.4 s
    const s = stateWith([true, true, true, true], [SEC, SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(s, true, 400)).toBe(2)
  })

  it("refuses to climb when the answer is correct but slow", () => {
    // rate 1.0 clears the bar, but 2 s beats 0.6× the 1 s median → hold
    const s = stateWith([true, true, true], [SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(s, true, 2 * SEC)).toBe(1)
  })

  it("refuses to climb at exactly the target rate (needs target+0.15)", () => {
    // 3 of 4 = 0.75 — above 0.7 but not above 0.85, and fast → hold
    const s = stateWith([true, true, false, true], [SEC, SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(s, true, 400)).toBe(1)
  })

  it("drops one band when the rate falls under target−0.15", () => {
    // two of four recent answers wrong → 0.5 < 0.55 → down
    const s = stateWith([true, false, true, false], [SEC, SEC, SEC, SEC], 2)
    expect(NextAdaptiveBand(s, false, SEC)).toBe(1)
  })

  it("clamps at both rails (never 0, never 4)", () => {
    const floor = stateWith([false, false, false], [SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(floor, false, SEC)).toBe(1)
    const ceiling = stateWith([true, true, true], [SEC, SEC, SEC], 3)
    expect(NextAdaptiveBand(ceiling, true, 100)).toBe(3)
  })

  it("respects a custom target rate", () => {
    // at target 0.5: rate 0.75 > 0.65 and fast → climb
    const s = stateWith([true, false, true], [SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(s, true, 400, 0.5)).toBe(2)
    // at target 0.5 the same answer at 0.75 rate is NOT under 0.35 → hold
    const s2 = stateWith([true, false, true], [SEC, SEC, SEC], 1)
    expect(NextAdaptiveBand(s2, true, 2 * SEC, 0.5)).toBe(1)
  })
})

describe("RecordAdaptiveResult — the window slide", () => {
  it("folds the observation into the window and the band together", () => {
    const s = RecordAdaptiveResult(stateWith([true, true, true], [SEC, SEC, SEC], 1), true, 100)
    expect(s.currentBand).toBe(2)
    expect(s.recentCorrect).toEqual([true, true, true, true])
    expect(s.recentMs).toEqual([SEC, SEC, SEC, 100])
  })

  it("drops the oldest observation once the window fills", () => {
    const full = stateWith(
      [true, true, true, true, true, true, true, true],
      Array.from({ length: 8 }, () => SEC),
      2,
      8,
    )
    const next = RecordAdaptiveResult(full, true, 100)
    expect(next.recentCorrect).toHaveLength(8)
    expect(next.recentMs).toHaveLength(8)
    expect(next.recentMs[7]).toBe(100)
  })

  it("never mutates the input state (pure fold)", () => {
    const s = stateWith([true, true], [SEC, SEC], 1)
    const before = JSON.stringify(s)
    RecordAdaptiveResult(s, true, 100)
    expect(JSON.stringify(s)).toBe(before)
  })
})

describe("SelectAdaptiveMcqs — the progressive dealer", () => {
  const bank = (n: number, difficulty: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `q${difficulty}-${i}`, difficulty }))

  it("deals from the current band first", () => {
    const pool = [...bank(10, 1), ...bank(10, 2), ...bank(10, 3)]
    const state = stateWith([], [], 2)
    const dealt = SelectAdaptiveMcqs(pool, state, 5, 11)
    expect(dealt).toHaveLength(5)
    for (const q of dealt) expect(q.difficulty).toBe(2)
  })

  it("widens one band out when the current band runs short", () => {
    const pool = [...bank(2, 1), ...bank(4, 2), ...bank(10, 3)]
    const state = stateWith([], [], 1)
    const dealt = SelectAdaptiveMcqs(pool, state, 5, 11)
    expect(dealt).toHaveLength(5)
    // the two band-1 items plus three band-2 neighbours
    expect(dealt.filter((q) => q.difficulty === 1)).toHaveLength(2)
    expect(dealt.filter((q) => q.difficulty === 2)).toHaveLength(3)
  })

  it("falls all the way open when even ±1 underfills (never underfills a run)", () => {
    const pool = [...bank(1, 1), ...bank(1, 2), ...bank(8, 3)]
    const state = stateWith([], [], 1)
    const dealt = SelectAdaptiveMcqs(pool, state, 6, 11)
    expect(dealt).toHaveLength(6)
  })

  it("is deterministic — the same bank, state and seed deal the same items", () => {
    const pool = [...bank(10, 1), ...bank(10, 2)]
    const state = stateWith([], [], 1)
    const one = SelectAdaptiveMcqs(pool, state, 7, 42)
    const two = SelectAdaptiveMcqs(pool, state, 7, 42)
    expect(one).toEqual(two)
  })

  it("honours the count (including zero) and the bank cap", () => {
    const pool = bank(3, 2)
    const state = stateWith([], [], 2)
    expect(SelectAdaptiveMcqs(pool, state, 0, 3)).toEqual([])
    expect(SelectAdaptiveMcqs(pool, state, 99, 3)).toHaveLength(3)
  })
})
