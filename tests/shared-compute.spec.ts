import { describe, expect, it } from 'vitest'
import {
  CreateSharedBuffer,
  RunParticleIntegration,
  SharedComputeAvailable,
  SimulateDecayPool,
  advanceStep,
} from '@/lib/sharedCompute'

// the worker transport only exists on a cross-origin-isolated browser
// page — the node runner exercises the pure fallback honestly, and the
// worker path runs wherever SharedComputeAvailable() is true
const maybeIt = SharedComputeAvailable() ? it : it.skip

describe('advanceStep (the pure integrator)', () => {
  it('integrates free fall exactly (zero drag)', () => {
    const dt = 0.1
    const g = 10
    // one particle at the origin, at rest, in a [x,y,z,vx,vy,vz] state
    const state = new Float32Array([0, 0, 0, 0, 0, 0])
    advanceStep(state, dt, { count: 1, gravity: g, drag: 0 })
    // Float32 precision — six decimal digits of tolerance
    expect(state[4]!).toBeCloseTo(-g * dt, 6)
    expect(state[1]!).toBeCloseTo(-g * dt * dt, 6)
  })

  it('accumulates the ballistic closed form over many steps', () => {
    const dt = 0.05
    const g = 9.81
    const steps = 40
    const state = new Float32Array([0, 0, 0, 2, 5, -1])
    for (let s = 0; s < steps; s++) {
      advanceStep(state, dt, { count: 1, gravity: g, drag: 0 })
    }
    // v = v0 − g·t exactly; semi-implicit Euler position is
    // p = p0 + v0·t − ½g·t·(t + dt) — the velocity updates before the
    // position, one extra half-step of gravity (Float32 tolerance)
    const t = steps * dt
    expect(state[4]!).toBeCloseTo(5 - g * t, 4)
    expect(state[1]!).toBeCloseTo(5 * t - 0.5 * g * t * (t + dt), 3)
    // the untouched horizontal axes keep their velocity (Float32
    // accumulation over 40 additions — three decimal digits)
    expect(state[0]!).toBeCloseTo(2 * t, 3)
    expect(state[3]!).toBe(2)
    expect(state[5]!).toBe(-1)
  })

  it('applies linear drag to the velocity each step', () => {
    const dt = 0.1
    const lambda = 2
    const state = new Float32Array([0, 0, 0, 4, 0, 0])
    advanceStep(state, dt, { count: 1, gravity: 0, drag: lambda })
    expect(state[3]!).toBeCloseTo(4 * (1 - lambda * dt), 6)
  })

  it('advances every particle in the packed state', () => {
    const state = new Float32Array([0, 0, 0, 1, 0, 0, 10, 0, 0, 2, 0, 0])
    advanceStep(state, 1, { count: 2, gravity: 0, drag: 0 })
    expect(state[0]!).toBe(1)
    expect(state[6]!).toBe(12)
  })
})

describe('SharedArrayBuffer availability', () => {
  it('reports the cross-origin-isolated verdict honestly', () => {
    // the node runner is never isolated — the probe must say so
    const isolated =
      (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true
    expect(SharedComputeAvailable()).toBe(isolated)
  })

  it('creates a SAB-backed buffer only when isolation allows', () => {
    const buf = CreateSharedBuffer(6)
    if (SharedComputeAvailable()) {
      expect(buf).not.toBeNull()
      expect(buf!.length).toBe(6)
    } else {
      expect(buf).toBeNull()
    }
  })
})

describe('RunParticleIntegration', () => {
  it('matches the pure main-thread loop exactly (the fallback mirror)', async () => {
    const spec = { count: 3, gravity: 9.81, drag: 0.4 }
    const steps = 25
    const dt = 1 / 60
    const { state } = await RunParticleIntegration(steps, spec, dt)
    const mirror = new Float32Array(spec.count * 6)
    for (let s = 0; s < steps; s++) {
      advanceStep(mirror, dt, spec)
    }
    expect(Array.from(state)).toEqual(Array.from(mirror))
  })

  it('starts every particle at rest at the origin', async () => {
    const { state } = await RunParticleIntegration(1, { count: 2, gravity: 0, drag: 0 })
    expect(Array.from(state)).toEqual(new Array(12).fill(0))
  })

  maybeIt('advances through the shared worker (SAB isolated runner)', async () => {
    const { state, shared } = await RunParticleIntegration(10, { count: 4, gravity: 5, drag: 0.1 })
    expect(shared).toBe(true)
    expect(state.some((v) => v !== 0)).toBe(true)
  })
})

describe('SimulateDecayPool', () => {
  it('decays the population by the explicit Euler factor per step', async () => {
    const spec = { population: 1000, lambda: 1.5, dt: 0.01, steps: 30 }
    const final = await SimulateDecayPool(spec)
    // N(t) = N0 · (1 − λ·dt)^steps — the integrator's exact arithmetic
    // (Float32 accumulation — three decimal digits of tolerance)
    const expected = 1000 * Math.pow(1 - spec.lambda * spec.dt, spec.steps)
    expect(final).toBeCloseTo(expected, 3)
    expect(final).toBeLessThan(1000)
  })
})
