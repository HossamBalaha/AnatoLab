import { describe, expect, it } from 'vitest'
import {
  DailyActivity,
  Recommendations,
  RiskSignals,
  RISK_BANDS,
  type RiskInput,
} from '@/lib/predictiveAnalytics'
import type { FlashcardState, MasteryEntry } from '@/stores/progress'

/** A mastery entry shortcut. */
function entry(seen: number, correct: number): MasteryEntry {
  return { seen, correct, wrong: seen - correct, lastSeen: '2025-01-01' }
}

/** A flashcard state shortcut (due today by default). */
function card(due: string): FlashcardState {
  return { ease: 2.5, interval: 3, due, reps: 2, lapses: 0 }
}

/** The today key in the same format the app writes (UTC YYYY-MM-DD). */
function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10)
}

/** A day key N days offset from today (negative = the past). */
function dayKey(offset: number): string {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
}

/** An empty-but-typed input. */
const EMPTY: RiskInput = { mastery: {}, flashcards: {}, studyDays: {} }

describe('RiskSignals', () => {
  it('a fresh profile reads zero risk across the board', () => {
    const s = RiskSignals(EMPTY)
    expect(s.overdueCount).toBe(0)
    expect(s.decayRate).toBe(0)
    expect(s.riskScore).toBe(RISK_BANDS[0]!.min + 15) // only the never-studied gap signal
    expect(s.band).toBe('low')
    expect(s.weakestSystems).toEqual([])
  })

  it('counts overdue cards against the whole deck', () => {
    const s = RiskSignals({
      ...EMPTY,
      flashcards: {
        due1: card(todayKey()),
        due2: card('2024-01-01'),
        future: card(dayKey(5)),
      },
    })
    expect(s.overdueCount).toBe(2)
  })

  it('decay counts only seen structures under 50% correct', () => {
    const s = RiskSignals({
      ...EMPTY,
      mastery: {
        good: entry(4, 4),
        half: entry(4, 2),
        weak: entry(2, 0),
      },
    })
    // half = exactly 50% (not < 50%), weak = 0% — one of three decayed
    expect(s.decayRate).toBeCloseTo(1 / 3)
  })

  it('weakest systems bucket composite keys by prefix and bare sids by the resolver', () => {
    const s = RiskSignals({
      ...EMPTY,
      mastery: {
        'cardiovascular:q1': entry(4, 1),
        'cardiovascular:q2': entry(2, 1),
        femur: entry(4, 4),
      },
      sidSystems: { femur: 'skeletal' },
    })
    expect(s.weakestSystems.map((w) => w.system)).toEqual(['cardiovascular', 'skeletal'])
    expect(s.weakestSystems[0]!.masteryPct).toBeCloseTo((1 + 1) / 6)
  })

  it('inactivity accumulates from the last study day', () => {
    const s = RiskSignals({
      ...EMPTY,
      studyDays: { [dayKey(-3)]: 5 },
    })
    expect(s.daysSinceActivity).toBe(3)
  })

  it('velocity is the recent 14-day rate', () => {
    const studyDays: Record<string, number> = {}
    for (let i = 0; i < 14; i++) studyDays[dayKey(-i)] = 2
    const s = RiskSignals({ ...EMPTY, studyDays })
    expect(s.velocityPerDay).toBeCloseTo(2)
  })

  it('a fully-decayed, all-overdue, inactive profile lands in the high band', () => {
    const studyDays: Record<string, number> = { [dayKey(-30)]: 10 }
    const flashcards: Record<string, FlashcardState> = {}
    const mastery: Record<string, MasteryEntry> = {}
    for (let i = 0; i < 10; i++) {
      flashcards[`c${i}`] = card('2024-01-01')
      mastery[`s${i}`] = entry(5, 0)
    }
    const s = RiskSignals({ mastery, flashcards, studyDays })
    expect(s.riskScore).toBeGreaterThanOrEqual(RISK_BANDS[2]!.min)
    expect(s.band).toBe('high')
    expect(s.riskScore).toBeLessThanOrEqual(100)
  })

  it('an active, healthy profile stays in the low band', () => {
    const studyDays: Record<string, number> = {}
    for (let i = 0; i < 20; i++) studyDays[dayKey(-i)] = 3
    const flashcards: Record<string, FlashcardState> = {}
    const mastery: Record<string, MasteryEntry> = {}
    for (let i = 0; i < 10; i++) {
      flashcards[`c${i}`] = card(dayKey(10))
      mastery[`s${i}`] = entry(5, 5)
    }
    const s = RiskSignals({ mastery, flashcards, studyDays })
    expect(s.band).toBe('low')
    expect(s.riskScore).toBeLessThan(RISK_BANDS[1]!.min)
  })

  it('the risk score is capped at 100', () => {
    const flashcards: Record<string, FlashcardState> = { c: card('2024-01-01') }
    const mastery: Record<string, MasteryEntry> = { s: entry(9, 0) }
    const s = RiskSignals({ mastery, flashcards, studyDays: {} })
    expect(s.riskScore).toBeLessThanOrEqual(100)
  })
})

describe('Recommendations', () => {
  it('emits the overdue recommendation when cards are due', () => {
    const recs = Recommendations({
      overdueCount: 7,
      decayRate: 0,
      velocityPerDay: 1,
      daysSinceActivity: 0,
      weakestSystems: [],
      riskScore: 10,
      band: 'low',
    })
    expect(recs.map((r) => r.id)).toContain('overdue')
    expect(recs.find((r) => r.id === 'overdue')!.values.count).toBe(7)
  })

  it('lists the weakest system and the weakest structures together', () => {
    const recs = Recommendations(
      {
        overdueCount: 0,
        decayRate: 0,
        velocityPerDay: 2,
        daysSinceActivity: 0,
        weakestSystems: [{ system: 'cardiovascular' as const, masteryPct: 0.3, seen: 10 }],
        riskScore: 5,
        band: 'low',
      },
      ['Aorta', 'Left ventricle', 'SA node'],
    )
    expect(recs.map((r) => r.id)).toEqual(['weakest-system', 'weak-structures'])
    expect(recs[1]!.values.names).toBe('Aorta, Left ventricle, SA node')
  })

  it('surfaces inactivity and decay signals honestly', () => {
    const recs = Recommendations({
      overdueCount: 0,
      decayRate: 0.55,
      velocityPerDay: 0.1,
      daysSinceActivity: 6,
      weakestSystems: [],
      riskScore: 40,
      band: 'watch',
    })
    const ids = recs.map((r) => r.id)
    expect(ids).toContain('inactive')
    expect(ids).toContain('decay')
    expect(ids).toContain('velocity')
  })

  it('a clean profile gets the keep-going note, never silence', () => {
    const recs = Recommendations({
      overdueCount: 0,
      decayRate: 0,
      velocityPerDay: 3,
      daysSinceActivity: 0,
      weakestSystems: [],
      riskScore: 0,
      band: 'low',
    })
    expect(recs).toHaveLength(1)
    expect(recs[0]!.id).toBe('keep')
  })
})

describe('DailyActivity', () => {
  it('returns a zero-filled series ending today', () => {
    const today = todayKey()
    const series = DailyActivity({ [today]: 4 }, 7)
    expect(series).toHaveLength(7)
    expect(series[6]!.date).toBe(today)
    expect(series[6]!.count).toBe(4)
    expect(series[5]!.count).toBe(0)
  })

  it('maps past days onto their own slots', () => {
    const series = DailyActivity({ [dayKey(-1)]: 2 }, 3)
    expect(series[1]!.count).toBe(2)
  })
})
