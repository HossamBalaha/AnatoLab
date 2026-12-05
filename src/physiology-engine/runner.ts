/**
 * Sim runner: drives the authored step scripts — play/pause/step/seek,
 * per-step durations (optionally coupled to lab parameters), callbacks for
 * 3D highlight, diagram regions, particle flow gating, narration and
 * end-of-run completion.
 */
import type { PhysiologyFile, SimStep } from '@/types/content'

export interface RunnerState {
  idx: number
  playing: boolean
  /** seconds elapsed inside the current step (scaled, wall-clock seconds × speed) */
  elapsedInStep: number
  /** true after the final step finished — the run has an ending now */
  ended: boolean
}

export interface RunnerCallbacks {
  onStep?: (step: SimStep, idx: number) => void
  onTick?: (state: RunnerState) => void
  /** fires whenever playback starts or pauses (no polling needed) */
  onPlayState?: (playing: boolean) => void
  /** fires once when the last step completes (an ending, not a silent loop) */
  onEnd?: () => void
  /** fires when the run is reset/replayed from the end state */
  onReplay?: () => void
}

/**
 * Duration coupling: return a multiplier for a step's authored duration.
 * > 1 stretches the step, < 1 shortens it. Used to make step durations
 * follow live parameters (heart rate, breathing rate, …) so the timeline
 * itself reacts to the lab bench, not just the graphs.
 */
export type DurationScale = (step: SimStep, idx: number) => number

export class SimRunner {
  private file: PhysiologyFile
  private cb: RunnerCallbacks
  private raf = 0
  private last = 0
  /** playback speed multiplier (0.5–2) */
  speed = 1
  /** external duration coupling (params → step durations) */
  scale: DurationScale | null = null
  state: RunnerState = { idx: 0, playing: false, elapsedInStep: 0, ended: false }

  constructor(file: PhysiologyFile, cb: RunnerCallbacks = {}) {
    this.file = file
    this.cb = cb
    this.emit()
  }

  private get step(): SimStep {
    return this.file.steps[this.state.idx]
  }

  /** authored duration of a step under the current coupling */
  durationOf(step: SimStep, idx: number): number {
    const k = this.scale ? this.scale(step, idx) : 1
    return Math.max(0.2, step.duration * (Number.isFinite(k) && k > 0 ? k : 1))
  }

  /** total timeline length in seconds (current coupling) */
  get totalDuration(): number {
    return this.file.steps.reduce((acc, s, i) => acc + this.durationOf(s, i), 0)
  }

  /** seconds elapsed in the whole timeline (start of run → current instant) */
  get elapsedTotal(): number {
    let t = 0
    for (let i = 0; i < this.state.idx; i++) t += this.durationOf(this.file.steps[i]!, i)
    return t + Math.min(this.state.elapsedInStep, this.durationOf(this.step, this.state.idx))
  }

  /** fraction of the whole timeline that has played (0..1) — the scrub bar */
  get progressTotal(): number {
    const total = this.totalDuration
    return total <= 0 ? 0 : Math.min(1, this.elapsedTotal / total)
  }

  private emit() {
    this.cb.onStep?.(this.step, this.state.idx)
    this.cb.onTick?.({ ...this.state })
  }

  play() {
    if (this.state.playing) return
    if (this.state.ended) {
      // replay from the top when play is pressed after the ending
      this.replay()
    }
    this.state.playing = true
    this.cb.onPlayState?.(true)
    this.last = performance.now()
    const tick = () => {
      if (!this.state.playing) return
      const now = performance.now()
      const dt = (now - this.last) / 1000
      this.last = now
      this.state.elapsedInStep += dt * this.speed
      const dur = this.durationOf(this.step, this.state.idx)
      if (this.state.elapsedInStep >= dur) {
        if (this.state.idx >= this.file.steps.length - 1) {
          // ——— the run has an ending ———
          this.state.elapsedInStep = dur
          this.state.playing = false
          this.state.ended = true
          cancelAnimationFrame(this.raf)
          this.cb.onPlayState?.(false)
          this.cb.onEnd?.()
          this.cb.onTick?.({ ...this.state })
          return
        }
        this.advance()
      } else {
        this.cb.onTick?.({ ...this.state })
      }
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  pause() {
    if (!this.state.playing) return
    this.state.playing = false
    cancelAnimationFrame(this.raf)
    this.cb.onPlayState?.(false)
    this.cb.onTick?.({ ...this.state })
  }

  toggle() {
    if (this.state.playing) this.pause()
    else this.play()
  }

  private advance() {
    this.state.idx += 1
    this.state.elapsedInStep = 0
    this.emit()
  }

  next() {
    if (this.state.idx >= this.file.steps.length - 1) {
      // manual skip on the last step also lands on the ending
      this.state.idx = this.file.steps.length - 1
      this.state.elapsedInStep = this.durationOf(this.step, this.state.idx)
      this.state.playing = false
      this.state.ended = true
      cancelAnimationFrame(this.raf)
      this.cb.onPlayState?.(false)
      this.cb.onEnd?.()
      this.emit()
      return
    }
    this.state.ended = false
    this.state.idx = Math.min(this.file.steps.length - 1, this.state.idx + 1)
    this.state.elapsedInStep = 0
    this.emit()
  }

  prev() {
    this.state.ended = false
    this.state.idx = Math.max(0, this.state.idx - 1)
    this.state.elapsedInStep = 0
    this.emit()
  }

  goto(idx: number) {
    this.state.ended = false
    this.state.idx = Math.max(0, Math.min(this.file.steps.length - 1, idx))
    this.state.elapsedInStep = 0
    this.emit()
  }

  /** frame-step forward/backward by `dt` seconds of the timeline (, and .) */
  nudge(dt: number) {
    this.seek(Math.max(0, Math.min(this.totalDuration, this.elapsedTotal + dt)), true)
  }

  /** seek anywhere on the global timeline (the scrub bar / cursor drag) */
  seek(seconds: number, keepPlaying = true) {
    const total = this.totalDuration
    let t = Math.max(0, Math.min(total, seconds))
    let idx = 0
    while (idx < this.file.steps.length - 1 && t > this.durationOf(this.file.steps[idx]!, idx)) {
      t -= this.durationOf(this.file.steps[idx]!, idx)
      idx++
    }
    const wasPlaying = this.state.playing
    this.state.ended = false
    this.state.idx = idx
    this.state.elapsedInStep = t
    this.emit()
    if (!keepPlaying && wasPlaying) this.pause()
  }

  /** restart from step 0 (the Replay button on the end card) */
  replay() {
    this.state.idx = 0
    this.state.elapsedInStep = 0
    this.state.ended = false
    this.cb.onReplay?.()
    this.emit()
  }

  get progressInStep(): number {
    return Math.min(1, this.state.elapsedInStep / this.durationOf(this.step, this.state.idx))
  }

  dispose() {
    cancelAnimationFrame(this.raf)
  }
}
