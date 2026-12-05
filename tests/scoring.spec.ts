import { describe, expect, it } from 'vitest'
import { aggregateExam, pickMcqs, shuffle } from '@/quiz-engine/scoring'
import { cardiacState, gfrAt, respWave } from '@/physiology-engine/curves'

describe('scoring utils', () => {
  it('shuffle preserves membership and length', () => {
    const arr = [1, 2, 3, 4, 5, 6, 7, 8]
    const out = shuffle(arr, 3)
    expect(out).toHaveLength(arr.length)
    for (const v of arr) expect(out).toContain(v)
    expect(arr).toEqual([1, 2, 3, 4, 5, 6, 7, 8]) // input untouched
  })

  it('pickMcqs caps at bank size', () => {
    const bank = Array.from({ length: 20 }, (_, i) => i).map((i) => ({
      id: `q${i}`,
      stem: { en: `s${i}?` },
      options: { en: ['a', 'b', 'c', 'd'] },
      answer: 0,
      explanation: { en: 'e'.repeat(70) },
      difficulty: 1 as const,
      tags: ['t'],
    }))
    expect(pickMcqs(bank, 5, 1)).toHaveLength(5)
    expect(pickMcqs(bank, 50, 1)).toHaveLength(20)
  })

  it('aggregateExam computes per-system breakdown', () => {
    const rec = aggregateExam('x', [
      { system: 'skeletal', correct: 3, total: 4 },
      { system: 'skeletal', correct: 2, total: 2 },
      { system: 'muscular', correct: 1, total: 4 },
    ])
    expect(rec.total).toBe(10)
    expect(rec.correct).toBe(6)
    expect(rec.scorePct).toBe(60)
    expect(rec.perSystem.skeletal).toEqual({ correct: 5, total: 6 })
  })
})

describe('physiology models hit textbook numbers', () => {
  it('cardiac output at rest ≈ 5 L/min', () => {
    const st = cardiacState({ hr: 72, inotropy: 1, preloadMl: 120 })
    expect(st.sv).toBeGreaterThan(60)
    expect(st.sv).toBeLessThan(85)
    expect(st.co).toBeGreaterThan(4)
    expect(st.co).toBeLessThan(6.5)
    expect(st.ef).toBeGreaterThan(0.5)
    expect(st.ef).toBeLessThan(0.7)
  })

  it('GFR at defaults ≈ 125 mL/min', () => {
    const { gfr } = gfrAt({ ra: 2, re: 2, pa: 100, tgf: true })
    expect(gfr).toBeGreaterThan(100)
    expect(gfr).toBeLessThan(150)
  })

  it('autoregulation flattens the GFR-pressure curve', () => {
    const flat = (re: number, tgf: boolean) => {
      const ys: number[] = []
      for (let pa = 90; pa <= 180; pa += 10) {
        const ra = 2 + (tgf ? Math.max(0, (pa - 100) / 60) * 0.8 : 0)
        ys.push(gfrAt({ ra, re, pa, tgf }).gfr)
      }
      return (Math.max(...ys) - Math.min(...ys)) / Math.max(...ys)
    }
    expect(flat(2, true)).toBeLessThan(flat(2, false))
  })

  it('tidal volume follows compliance × driving pressure', () => {
    const stiff = respWave({ rate: 12, compliance: 0.03, raw: 2 })
    const normal = respWave({ rate: 12, compliance: 0.06, raw: 2 })
    expect(Math.round(normal.vt)).toBeGreaterThan(Math.round(stiff.vt) * 1.6)
  })
})
