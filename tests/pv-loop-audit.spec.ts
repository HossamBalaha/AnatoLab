// Inspect the PV loop data the chart actually receives.
import { describe, expect, it } from 'vitest'
import { pvLoop, cardiacState } from '@/physiology-engine/curves'
import { cardiacGraphs } from '@/physiology-engine/graphs'

describe('pv loop data', () => {
  it('prints the loop and the graph spec data arrays', () => {
    const p = { hr: 72, inotropy: 1, preloadMl: 120 }
    const st = cardiacState(p)
    const loop = pvLoop(p)
    console.log('state:', { edv: st.edv, esv: st.esv, sv: st.sv, ef: st.ef })
    console.log('loop points:', loop.map(([v, pr]) => `(${v.toFixed(1)},${pr.toFixed(1)})`).join(' '))
    const gs = cardiacGraphs(p)
    const pv = gs[0]!
    const x = pv.data[0] as number[]
    const y = pv.data[1] as number[]
    console.log('pv data x:', x.map((v) => v.toFixed(0)).join(','))
    console.log('pv data y:', y.map((v) => v.toFixed(0)).join(','))
    console.log('pv series count:', (pv.opts.series as unknown[]).length)
    // assertions: the loop must cover the full quadrilateral — x from esv to
    // edv, y from diastolic floor up to ~pesp
    const xSorted = [...x].sort((a, b) => a - b)
    expect(xSorted[0]).toBeLessThanOrEqual(st.esv + 1)
    expect(xSorted[xSorted.length - 1]!).toBeGreaterThanOrEqual(st.edv - 1)
    expect(Math.max(...y)).toBeGreaterThan(60)
    expect(Math.min(...y)).toBeLessThanOrEqual(10)
  })
})
