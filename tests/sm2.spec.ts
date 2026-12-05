import { describe, expect, it } from 'vitest'
import { isDue, newCard, review } from '@/quiz-engine/sm2'

describe('SM-2 scheduler', () => {
  it('first “good” schedules for tomorrow', () => {
    const c = review(newCard(), 4)
    expect(c.interval).toBe(1)
    expect(c.reps).toBe(1)
    expect(isDue(c)).toBe(false)
  })

  it('“again” resets the interval and drops ease', () => {
    let c = review(newCard(), 4)
    c = review(c, 4)
    const easeBefore = c.ease
    c = review(c, 1)
    expect(c.interval).toBe(0)
    expect(c.ease).toBeLessThan(easeBefore)
    expect(isDue(c)).toBe(true)
    expect(c.lapses).toBe(1)
  })

  it('ease never drops below 1.3', () => {
    let c = newCard()
    for (let i = 0; i < 30; i++) c = review(c, 1)
    expect(c.ease).toBeGreaterThanOrEqual(1.3)
  })

  it('intervals grow with consecutive goods', () => {
    let c = review(newCard(), 4)
    const i1 = c.interval
    c = review(c, 4)
    const i2 = c.interval
    c = review(c, 4)
    const i3 = c.interval
    expect(i2).toBeGreaterThan(i1)
    expect(i3).toBeGreaterThan(i2)
  })

  it('easy outruns good', () => {
    let a = newCard()
    let b = newCard()
    for (let i = 0; i < 4; i++) {
      a = review(a, 4)
      b = review(b, 5)
    }
    expect(b.interval).toBeGreaterThan(a.interval)
  })
})
