// Verify the new Wiggers series: continuity at the wrap, phase boundaries,
// textbook values at 72 bpm, and the HR asymmetry. Run:
//   npx vitest run tests/wiggers-math.spec.ts
import { describe, expect, it } from 'vitest'
import { cardiacPhases, cardiacStepWindow, wiggerSeries } from '@/physiology-engine/curves'

describe('wiggers math', () => {
  it('phase windows track HR with the systole/diastole asymmetry', () => {
    const w72 = cardiacPhases(72)
    expect(w72.cycle).toBeCloseTo(60 / 72, 5)
    // systole ≈ 0.35 s at 72 bpm → 0.42 of the cycle after the 0.13 a-wave
    expect((w72.systoleEnd - w72.aWave) * w72.cycle).toBeGreaterThan(0.32)
    expect((w72.systoleEnd - w72.aWave) * w72.cycle).toBeLessThan(0.38)
    const w150 = cardiacPhases(150)
    // systole shortens less than diastole: at 150 the systole fraction grows
    const frac72 = (w72.systoleEnd - w72.aWave)
    const frac150 = (w150.systoleEnd - w150.aWave)
    expect(frac150).toBeGreaterThan(frac72)
    // diastole (filling) fraction shrinks
    expect(1 - w150.ivrEnd).toBeLessThan(1 - w72.ivrEnd)
    // windows stay ordered and bounded
    for (const w of [cardiacPhases(45), w72, cardiacPhases(120), w150, cardiacPhases(200)]) {
      expect(w.aWave).toBeGreaterThan(0)
      expect(w.ivcEnd).toBeGreaterThan(w.aWave)
      expect(w.systoleEnd).toBeGreaterThan(w.ivcEnd)
      expect(w.ivrEnd).toBeGreaterThan(w.systoleEnd)
      expect(w.ivrEnd).toBeLessThan(1)
    }
  })

  it('step windows partition the cycle in story order', () => {
    const hr = 72
    const kick = cardiacStepWindow('atrial-kick', hr)!
    const ivc = cardiacStepWindow('ivc', hr)!
    const eject = cardiacStepWindow('ejection', hr)!
    const ivr = cardiacStepWindow('ivr', hr)!
    const fill = cardiacStepWindow('filling', hr)!
    expect(kick[1]).toBeCloseTo(ivc[0], 12)
    expect(ivc[1]).toBeCloseTo(eject[0], 12)
    expect(eject[1]).toBeCloseTo(ivr[0], 12)
    expect(ivr[1]).toBeCloseTo(fill[0], 12)
    expect(fill[1]).toBe(1)
    expect(kick[0]).toBe(0)
    expect(cardiacStepWindow('unknown-step', hr)).toBeNull()
  })

  it('the volume trace is continuous at the wrap and hits EDV/ESV', () => {
    const p = { hr: 72, inotropy: 1, preloadMl: 120 }
    const n = 600
    let maxJump = 0
    for (let i = 0; i <= n; i++) {
      const a = wiggerSeries((i - 1) / n, p)
      const b = wiggerSeries(i / n, p)
      maxJump = Math.max(maxJump, Math.abs(a.volume - b.volume))
    }
    // sampled at 600 points the per-step jumps are sub-mL; the WRAP jump is
    // included (index 0 vs the "previous cycle's" 1.0)
    expect(maxJump).toBeLessThan(0.6)
    // EDV at end of atrial systole, ESV at end of ejection
    const w = cardiacPhases(72)
    const atEdv = wiggerSeries(w.aWave - 0.001, p).volume
    const atEsv = wiggerSeries(w.systoleEnd - 0.001, p).volume
    const atKickStart = wiggerSeries(0.0005, p).volume
    expect(atEdv).toBeCloseTo(120, 0)
    expect(atEsv).toBeCloseTo(120 - 68, 0)
    // the a-wave actually FILLS (rises) through atrial systole
    expect(atEdv).toBeGreaterThan(atKickStart + 8)
    // volume never exceeds EDV nor dips below ESV
    for (let i = 0; i <= 200; i++) {
      const v = wiggerSeries(i / 200, p).volume
      expect(v).toBeLessThanOrEqual(120.01)
      expect(v).toBeGreaterThanOrEqual(51.99)
    }
  })

  it('pressures behave: aortic above LV in ejection, dicrotic notch present', () => {
    const p = { hr: 72, inotropy: 1, preloadMl: 120 }
    const w = cardiacPhases(72)
    // through ejection the aortic rides above the LV
    let violations = 0
    for (let i = 0; i <= 100; i++) {
      const u = w.ivcEnd + ((w.systoleEnd - w.ivcEnd) * i) / 100
      const t = wiggerSeries(u, p)
      if (t.aortic < t.lv) violations++
    }
    expect(violations).toBe(0)
    // the dicrotic notch: a local dip just after S2 followed by a bump
    const at = (u: number) => wiggerSeries(u, p).aortic
    const uS2 = w.systoleEnd
    const pre = at(uS2 - 0.01)
    const dip = at(uS2 + 0.02)
    const bump = at(uS2 + 0.05)
    expect(dip).toBeLessThan(pre)
    expect(bump).toBeGreaterThan(dip)
    // systolic/diastolic ballpark: peak ~118, floor ~80
    let peak = 0
    let floor = 200
    for (let i = 0; i <= 200; i++) {
      const t = wiggerSeries(i / 200, p)
      peak = Math.max(peak, t.aortic)
      floor = Math.min(floor, t.aortic)
    }
    expect(peak).toBeGreaterThan(110)
    expect(peak).toBeLessThan(135)
    expect(floor).toBeGreaterThan(74)
    expect(floor).toBeLessThan(90)
  })

  it('LV peaks near textbook 120 and falls to ~single digits in diastole', () => {
    const p = { hr: 72, inotropy: 1, preloadMl: 120 }
    let peak = 0
    let diastolicMin = 999
    const w = cardiacPhases(72)
    for (let i = 0; i <= 400; i++) {
      const t = wiggerSeries(i / 400, p)
      peak = Math.max(peak, t.lv)
      if (i / 400 > w.ivrEnd) diastolicMin = Math.min(diastolicMin, t.lv)
    }
    expect(peak).toBeGreaterThan(100)
    expect(peak).toBeLessThan(125)
    expect(diastolicMin).toBeLessThan(10)
  })

  it('inotropy scales the developed pressure', () => {
    const base = { hr: 72, inotropy: 1, preloadMl: 120 }
    const high = { ...base, inotropy: 1.6 }
    let peakBase = 0
    let peakHigh = 0
    for (let i = 0; i <= 200; i++) {
      peakBase = Math.max(peakBase, wiggerSeries(i / 200, base).lv)
      peakHigh = Math.max(peakHigh, wiggerSeries(i / 200, high).lv)
    }
    expect(peakHigh).toBeGreaterThan(peakBase + 15)
  })

  it('the atrial trace carries the a, c and v waves', () => {
    const p = { hr: 72, inotropy: 1, preloadMl: 120 }
    const w = cardiacPhases(72)
    const at = (u: number) => wiggerSeries(u, p).atrial
    // the a-wave peaks inside atrial systole
    let aPeak = 0
    for (let i = 0; i <= 50; i++) aPeak = Math.max(aPeak, at((w.aWave * i) / 50))
    expect(aPeak).toBeGreaterThan(8)
    // the c-wave right after S1
    const cPeak = at(w.aWave + 0.015)
    const xLow = at((w.aWave + w.systoleEnd) / 2)
    expect(cPeak).toBeGreaterThan(xLow + 0.5)
    // the v-wave peaks near the AV reopening then falls (y-descent)
    const vPeak = at(w.ivrEnd - 0.001)
    const yLow = at(w.ivrEnd + 0.12)
    expect(vPeak).toBeGreaterThan(8)
    expect(yLow).toBeLessThan(vPeak - 2)
  })
})
