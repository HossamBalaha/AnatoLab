/**
 * SharedArrayBuffer multi-threaded compute (A11Y/PERF): the integration
 * pool behind particle-like simulation systems. When the page is
 * cross-origin isolated (SharedArrayBuffer available), the state array
 * lives in a SAB and a module worker advances it off the main thread —
 * the worker posts back "done" only, the data itself never crosses the
 * boundary. Without SAB the SAME pure advanceStep runs on the main thread
 * as the honest single-threaded fallback.
 *
 * Consumers: RunParticleIntegration (the pool entry point) and
 * SimulateDecayPool (a population-decay trajectory through the same
 * integrator — drag is the decay constant). Settings → 3D Models reports
 * the live parallelism verdict via SharedComputeAvailable().
 */

/** The particle-integration spec: N particles in a [x,y,z,vx,vy,vz] state. */
export interface IntegrationSpec {
  /** particle count */
  count: number
  /** gravity acceleration along −y (units/s²) */
  gravity: number
  /** linear drag coefficient (1/s) applied to every velocity */
  drag: number
}

/** The population-decay spec (SimulateDecayPool). */
export interface DecaySpec {
  /** initial population */
  population: number
  /** decay constant (1/s) */
  lambda: number
  /** integration timestep (s) */
  dt: number
  /** number of steps to integrate */
  steps: number
}

/**
 * advanceStep — the PURE integrator, mirrored verbatim in
 * src/workers/compute.worker.ts (one semi-implicit Euler step over the
 * whole state: v += (g − drag·v)·dt, then p += v·dt).
 */
export function advanceStep(state: Float32Array, dt: number, spec: IntegrationSpec): void {
  for (let i = 0; i < state.length; i += 6) {
    const vx = state[i + 3]!
    const vy = state[i + 4]!
    const vz = state[i + 5]!
    const d = 1 - spec.drag * dt
    state[i + 3]! = vx * d
    state[i + 4]! = (vy - spec.gravity * dt) * d
    state[i + 5]! = vz * d
    state[i]! += state[i + 3]! * dt
    state[i + 1]! += state[i + 4]! * dt
    state[i + 2]! += state[i + 5]! * dt
  }
}

/** True when this page is cross-origin isolated and SharedArrayBuffer can
 *  back shared compute memory (COOP/COEP headers present). */
export function SharedComputeAvailable(): boolean {
  return (
    typeof SharedArrayBuffer === "function" &&
    (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated === true
  )
}

/** Create an n-float state buffer backed by a SharedArrayBuffer when the
 *  platform allows it — null otherwise (the caller falls back to a plain
 *  main-thread Float32Array). */
export function CreateSharedBuffer(n: number): Float32Array | null {
  if (!SharedComputeAvailable()) return null
  try {
    return new Float32Array(new SharedArrayBuffer(n * 4))
  } catch {
    return null
  }
}

/** The worker protocol: one run request carries the (SAB-backed) state, the
 *  spec and the step count; the worker posts back "done" only. */
interface RunMessage {
  type: "run"
  buffer: Float32Array
  spec: IntegrationSpec
  dt: number
  steps: number
}

/** Can a module worker be spawned in this environment (browser)? */
function workerAvailable(): boolean {
  return typeof window !== "undefined" && typeof Worker === "function"
}

/**
 * ComputePool — one lazily-spawned module worker that advances SAB-backed
 * integration state off the main thread. Without SAB (or in non-browser
 * environments like the unit runner) run() resolves through the identical
 * main-thread advanceStep loop — the fallback IS the mirror of the worker
 * math, so results match bit for bit.
 */
export class ComputePool {
  private worker: Worker | null = null
  private busy = false

  /** Whether runs go through the worker (true) or the main-thread mirror. */
  get parallel(): boolean {
    return SharedComputeAvailable() && workerAvailable()
  }

  private ensureWorker(): Worker | null {
    if (!this.parallel) return null
    this.worker ??= new Worker(new URL("../workers/compute.worker.ts", import.meta.url), {
      type: "module",
    })
    return this.worker
  }

  /** Advance a state buffer `steps` times. SAB-backed buffers run in the
   *  worker; plain buffers run inline (the identical pure function). */
  async run(state: Float32Array, spec: IntegrationSpec, dt: number, steps: number): Promise<boolean> {
    if (state.buffer instanceof SharedArrayBuffer && !this.busy) {
      const worker = this.ensureWorker()
      if (worker) {
        this.busy = true
        try {
          await new Promise<void>((resolve, reject) => {
            const msg: RunMessage = { type: "run", buffer: state, spec, dt, steps }
            worker.onmessage = (e: MessageEvent<{ type: string }>) => {
              if (e.data?.type === "done") resolve()
            }
            worker.onerror = (err) => reject(err)
            worker.postMessage(msg)
          })
          return true
        } catch {
          /* the worker died mid-run — the main-thread mirror takes over */
        } finally {
          this.busy = false
        }
      }
    }
    // the honest fallback: the same pure integrator, same step count
    for (let s = 0; s < steps; s++) {
      advanceStep(state, dt, spec)
    }
    return false
  }

  dispose(): void {
    this.worker?.terminate()
    this.worker = null
    this.busy = false
  }
}

/** The module-wide pool (small, reusable, terminated on demand). */
let pool: ComputePool | null = null

function sharedPool(): ComputePool {
  pool ??= new ComputePool()
  return pool
}

/** Stop the shared compute worker (page teardown, memory pressure). */
export function disposeComputePool(): void {
  pool?.dispose()
  pool = null
}

/** The result of a pool run: the final state and whether it advanced in
 *  the worker (true) or on the main thread (false). */
export interface IntegrationResult {
  state: Float32Array
  shared: boolean
}

/**
 * RunParticleIntegration — integrate `spec.count` particles from rest for
 * `steps` steps of `dt` seconds: SAB + worker when available, the mirrored
 * pure loop otherwise. The state layout is [x,y,z,vx,vy,vz] per particle.
 */
export async function RunParticleIntegration(
  steps: number,
  spec: IntegrationSpec,
  dt = 1 / 60,
): Promise<IntegrationResult> {
  const count = Math.max(1, Math.floor(spec.count))
  const state = CreateSharedBuffer(count * 6) ?? new Float32Array(count * 6)
  const shared = await sharedPool().run(state, spec, dt, Math.max(0, Math.floor(steps)))
  return { state, shared }
}

/**
 * SimulateDecayPool — a population-decay trajectory through the same
 * integrator: the population rides a single particle's velocity with drag
 * as the decay constant (explicit Euler: N(t+dt) = N·(1 − λ·dt)). Returns
 * the final population after `steps` steps.
 */
export async function SimulateDecayPool(spec: DecaySpec): Promise<number> {
  const state = CreateSharedBuffer(6) ?? new Float32Array(6)
  state[3] = spec.population
  await sharedPool().run(state, { count: 1, gravity: 0, drag: spec.lambda }, spec.dt, spec.steps)
  return state[3]!
}
