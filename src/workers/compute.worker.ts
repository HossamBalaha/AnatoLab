/**
 * compute.worker — the SharedArrayBuffer integration worker. Receives a
 * SAB-backed Float32Array state plus an IntegrationSpec, advances it with
 * advanceStep (the MIRROR of the pure function in src/lib/sharedCompute.ts
 * — kept verbatim in both places so the worker never loads the main
 * bundle), and posts back "done" only: the data itself lives in the shared
 * buffer and never crosses the boundary.
 */

interface IntegrationSpec {
  /** particle count */
  count: number
  /** gravity acceleration along −y (units/s²) */
  gravity: number
  /** linear drag coefficient (1/s) applied to every velocity */
  drag: number
}

interface RunMessage {
  type: "run"
  buffer: Float32Array
  spec: IntegrationSpec
  dt: number
  steps: number
}

/** advanceStep — the pure integrator, mirrored from src/lib/sharedCompute.ts. */
function advanceStep(state: Float32Array, dt: number, spec: IntegrationSpec): void {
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

self.onmessage = (e: MessageEvent<RunMessage>) => {
  const msg = e.data
  if (msg?.type !== "run" || !(msg.buffer instanceof Float32Array)) return
  for (let s = 0; s < msg.steps; s++) {
    advanceStep(msg.buffer, msg.dt, msg.spec)
  }
  // the data lives in the SAB — only the completion signal travels back
  ;(self as unknown as Worker).postMessage({ type: "done" })
}
