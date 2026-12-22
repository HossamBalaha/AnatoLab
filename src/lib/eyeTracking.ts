import { useEffect } from "react"
import { useThemeStore } from "@/stores/theme"

/**
 * Eye-tracking integration (A11Y) — honest and guarded. Two gaze sources:
 *
 *  - PointerGazeSource — the pointer position as the gaze proxy. Works
 *    everywhere (mouse, trackpad, any head-tracker that drives the cursor);
 *    labelled honestly as "pointer-gaze".
 *  - TobiiGazeSource — the Tobii Stream Engine companion bridge (an
 *    `onGaze(cb)` subscription injected as window.ttSE or window.tobii by
 *    the companion app). When the bridge is absent the source simply
 *    reports unavailable — nothing is ever fabricated.
 *
 * Behaviors driven by gaze: dwell-to-select over `[data-gaze-target]`
 * controls (the on-screen switch pad and the switch-control highlight), and
 * the gentle gaze-rest orbit nudge on a 3D canvas (Viewer3D wires it with
 * its live SceneManager).
 */

/** A live gaze position in viewport pixels (clientX/clientY space). */
export interface GazePoint {
  x: number
  y: number
}

/** A gaze source — the abstraction both providers implement. */
export interface GazeTracker {
  /** honest identity: 'pointer-gaze' or 'tobii' */
  readonly kind: "pointer-gaze" | "tobii"
  /** true when this source can actually deliver gaze points here */
  available(): boolean
  /** subscribe to gaze frames; returns the unsubscribe function */
  start(onPoint: (p: GazePoint) => void): () => void
}

/** The pointer-as-gaze proxy — works everywhere, zero hardware. */
export class PointerGazeSource implements GazeTracker {
  readonly kind = "pointer-gaze"

  available(): boolean {
    return typeof window !== "undefined" && typeof window.addEventListener === "function"
  }

  start(onPoint: (p: GazePoint) => void): () => void {
    const move = (e: PointerEvent) => onPoint({ x: e.clientX, y: e.clientY })
    window.addEventListener("pointermove", move, { passive: true })
    return () => window.removeEventListener("pointermove", move)
  }
}

/** The minimal contract the Tobii Stream Engine companion bridge exposes:
 *  an onGaze subscription returning (optionally) an unsubscribe. */
interface TobiiBridge {
  onGaze?: (cb: (p: GazePoint) => void) => (() => void) | void
}

function tobiiBridge(): TobiiBridge | null {
  if (typeof window === "undefined") return null
  const w = window as unknown as { ttSE?: TobiiBridge; tobii?: TobiiBridge }
  const bridge = w.ttSE ?? w.tobii ?? null
  return bridge && typeof bridge.onGaze === "function" ? bridge : null
}

/** The Tobii source — only available when the companion app injected its
 *  bridge; never simulates hardware. */
export class TobiiGazeSource implements GazeTracker {
  readonly kind = "tobii"

  available(): boolean {
    return tobiiBridge() != null
  }

  start(onPoint: (p: GazePoint) => void): () => void {
    const bridge = tobiiBridge()
    if (!bridge?.onGaze) return () => undefined
    // the companion may emit normalized 0…1 coordinates — rescale those to
    // viewport pixels so both shapes land in clientX/clientY space
    const cb = (p: GazePoint) => {
      onPoint({
        x: p.x <= 1 ? p.x * window.innerWidth : p.x,
        y: p.y <= 1 ? p.y * window.innerHeight : p.y,
      })
    }
    const stop = bridge.onGaze(cb)
    return () => stop?.()
  }
}

/** The best available gaze source: real Tobii hardware when the companion
 *  bridge is present, the pointer proxy otherwise. */
export function bestGazeSource(): GazeTracker {
  const tobii = new TobiiGazeSource()
  if (tobii.available()) return tobii
  return new PointerGazeSource()
}

/* ——— dwell-to-select ——————————————————————————————————————————————
   A global singleton: dwell 900 ms over a [data-gaze-target] control
   triggers its click. Mounted from the Accessibility tab and re-armed on
   boot by any live 3D viewer, so it survives settings-tab unmounts. */

const DWELL_MS = 900
const dwell = { armed: false, stopSource: null as (() => void) | null, target: null as Element | null, since: 0, timer: 0 as unknown as number, ring: null as HTMLDivElement | null }

/** The nearest gaze-target ancestor of the element under a point. */
function gazeTargetAt(x: number, y: number): Element | null {
  const hit = document.elementFromPoint(x, y)
  return hit?.closest("[data-gaze-target]") ?? null
}

/** The dwell progress ring over the current target. */
function paintDwell(fraction: number): void {
  const ring = dwell.ring
  if (!ring) return
  const el = dwell.target as HTMLElement | null
  if (!el || fraction <= 0) {
    ring.style.display = "none"
    return
  }
  const rect = el.getBoundingClientRect()
  ring.style.display = "block"
  ring.style.left = `${rect.left - 3}px`
  ring.style.top = `${rect.top - 3}px`
  ring.style.width = `${rect.width + 6}px`
  ring.style.height = `${rect.height + 6}px`
  // the ring sweeps from a faint to a full ink stroke as the dwell fills
  ring.style.border = `3px solid color-mix(in srgb, var(--primary) ${Math.round(20 + 80 * fraction)}%, transparent)`
}

/** Reset the current dwell (target changed or gaze wandered off). */
function resetDwell(): void {
  dwell.target = null
  dwell.since = 0
  paintDwell(0)
}

/** Arm or disarm the dwell-to-select behavior (idempotent). */
export function setDwellSelect(on: boolean): void {
  if (on === dwell.armed) return
  dwell.armed = on
  if (on) {
    const source = bestGazeSource()
    dwell.ring = document.createElement("div")
    dwell.ring.setAttribute("aria-hidden", "true")
    Object.assign(dwell.ring.style, {
      position: "fixed",
      display: "none",
      zIndex: "82",
      borderRadius: "12px",
      pointerEvents: "none",
      transition: "border-color 80ms linear",
    } satisfies Partial<CSSStyleDeclaration>)
    document.body.appendChild(dwell.ring)
    dwell.stopSource = source.start((p) => {
      const target = gazeTargetAt(p.x, p.y)
      if (target !== dwell.target) {
        dwell.target = target
        dwell.since = performance.now()
        paintDwell(0)
        return
      }
      if (!target) {
        resetDwell()
      }
    })
    // the dwell fill runs on its own beat so a stationary gaze over a
    // target completes even without fresh gaze frames
    dwell.timer = window.setInterval(() => {
      if (!dwell.target || dwell.since === 0) return
      const elapsed = performance.now() - dwell.since
      paintDwell(Math.min(1, elapsed / DWELL_MS))
      if (elapsed >= DWELL_MS) {
        const el = dwell.target as HTMLElement
        resetDwell()
        try {
          el.click()
        } catch {
          /* the element may have been unmounted mid-dwell */
        }
      }
    }, 60)
  } else {
    window.clearInterval(dwell.timer)
    dwell.stopSource?.()
    dwell.stopSource = null
    resetDwell()
    dwell.ring?.remove()
    dwell.ring = null
  }
}

/** Re-arm the gaze behaviors from the persisted preference (idempotent —
 *  called by the Accessibility tab on change and by any live 3D viewer on
 *  boot so a stored profile survives reloads). */
export function armGazeFromPrefs(): void {
  const { gazeControl } = useThemeStore.getState()
  setDwellSelect(gazeControl === "dwell" || gazeControl === "orbit")
}

/** The React control surface for the gaze behaviors — same singleton
 *  contract as the switch-control runtime: survives settings-tab unmounts,
 *  re-syncs whenever the preference changes. */
export function GazeRuntimeControl(): null {
  const mode = useThemeStore((s) => s.gazeControl)
   
  useEffect(() => {
    armGazeFromPrefs()
  }, [mode])
  return null
}

/* ——— gaze-rest orbit nudge —————————————————————————————————————————
   When the gaze RESTS inside the outer 15% band of a 3D canvas, the camera
   orbits gently toward that side (the same direction the arrow keys nudge).
   Viewer3D passes its live SceneManager's nudgeOrbit as the sink. */

const EDGE_BAND = 0.15
const REST_MS = 250
const NUDGE_TICK_MS = 120

/** Per-tick nudge strength in degrees — a gentle drift, not a flick. */
const NUDGE_RATE = 0.55

/**
 * startGazeOrbitNudge — wire the gaze-rest orbit to one canvas host.
 * Returns the stop function. The nudges pause while a pointer drag orbits
 * the camera manually (the user is already driving).
 */
export function startGazeOrbitNudge(
  host: HTMLElement,
  onNudge: (dxDeg: number, dyDeg: number) => void,
): () => void {
  const source = bestGazeSource()
  let point: GazePoint | null = null
  let lastMoveAt = 0
  let dragging = false
  let stopped = false

  const down = () => {
    dragging = true
  }
  const up = () => {
    dragging = false
  }
  host.addEventListener("pointerdown", down)
  window.addEventListener("pointerup", up, { passive: true })

  const stopSource = source.start((p) => {
    // any real movement resets the rest clock; sub-pixel jitter is ignored
    const moved = point != null && Math.hypot(p.x - point.x, p.y - point.y) > 6
    point = p
    if (moved) lastMoveAt = performance.now()
  })

  const tick = () => {
    if (stopped) return
    const rect = host.getBoundingClientRect()
    if (point && !dragging && performance.now() - lastMoveAt >= REST_MS) {
      const nx = (point.x - rect.left) / rect.width
      const ny = (point.y - rect.top) / rect.height
      // resting inside the canvas's outer band: nudge toward that side —
      // the left edge reads like holding ArrowLeft, the top like ArrowUp
      let dx = 0
      let dy = 0
      if (nx < EDGE_BAND) dx = NUDGE_RATE
      else if (nx > 1 - EDGE_BAND) dx = -NUDGE_RATE
      if (ny < EDGE_BAND) dy = NUDGE_RATE * 0.75
      else if (ny > 1 - EDGE_BAND) dy = -NUDGE_RATE * 0.75
      if (dx !== 0 || dy !== 0) onNudge(dx, dy)
    }
    timer = window.setTimeout(tick, NUDGE_TICK_MS)
  }
  let timer = window.setTimeout(tick, NUDGE_TICK_MS)

  return () => {
    stopped = true
    window.clearTimeout(timer)
    stopSource()
    host.removeEventListener("pointerdown", down)
    window.removeEventListener("pointerup", up)
  }
}
