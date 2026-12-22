import * as THREE from "three"
import type { SceneManager } from "@/three/scene/SceneManager"
import type { Structure } from "@/types/content"
import {
  acidBaseClassify,
  clearanceHalfMs,
  eppAmplitude,
  forceVelocity,
  quantalContent,
  thermoSim,
} from "./curves"
import { EffectiveKe } from "./pkInteractions"

/**
 * bodyOverlays — the per-topic 3D lab overlays. Every physiology lab that
 * owns a bench-worthy process gets a live overlay mounted on the model
 * stage: particle kinetics, micro-dioramas, body-space markers and heat
 * maps, each driven by the lab's OWN parameter sliders through
 * applyValues().
 *
 * The contract mirrors flows.ts's ParticleFlow: an overlay exposes an
 * object3d the host attaches via SceneManager.attach(), plus update(dt, t)
 * (called by the React host's own frame clock) and dispose(). The host
 * (Lab3DOverlay) never reaches into overlay internals; overlays never
 * touch the host.
 *
 * Space honesty: the stage is owned either by the ~470-unit procedural
 * body or by the real mm-space GLB (≈ 1700 mm tall). Overlays resolve
 * their placement per frame (see BODY_FRAMES) — body-space authored
 * coordinates are anchored to the heart landmark of whichever frame is
 * live, and bead trains prefer the LIVE scene's own curves
 * (SceneManager.buildFlowCurves) with the authored path as fallback.
 * When an overlay's expected anatomy is absent (a lab rendered without
 * its system scene) it degrades to the micro-diorama pattern instead of
 * failing.
 */

/* ============================================================
 * The overlay contract
 * ============================================================ */

export interface LabOverlayContext {
  mgr: SceneManager
  topic: string
  values: Record<string, number>
  /** The live scene's resolved structures (may be empty while the system
   *  bundle is still loading — overlays must treat that as "unknown",
   *  never as "absent"). */
  getStructures(): Structure[]
  /** True once the real-mesh GLB owns the stage (mm-space frame). */
  realSpace?: boolean
}

export interface LabOverlay {
  object3d: THREE.Object3D
  update(dt: number, t: number): void
  /** The lab's parameter sliders moved — re-read every coupling. */
  applyValues(values: Record<string, number>): void
  dispose(): void
}

export interface LabOverlaySpec {
  id: string
  matchTopics: string[]
  build(ctx: LabOverlayContext): LabOverlay | null
}

/** First-match-wins topic resolver for the registry. */
export function overlayForTopic(topic: string): LabOverlaySpec | null {
  for (const spec of LAB_OVERLAYS) {
    if (spec.matchTopics.includes(topic)) return spec
  }
  return null
}

/* ============================================================
 * Shared helpers
 * ============================================================ */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** True when the user asked for reduced motion (the app-wide switch plus
 *  the OS preference — the same signals SceneManager honours). */
export function reduceMotionActive(): boolean {
  if (typeof window === "undefined") return false
  if (document.documentElement.classList.contains("al-reduce-motion")) return true
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** The two authored body frames the stage can own. `k` is the
 *  procedural→real scale factor (≈3.68: the ~460-unit procedural body vs
 *  the ~1700 mm real GLB, both heart-anchored). */
const BODY_FRAMES = {
  procedural: { heart: V(4, 356, 14), k: 1 },
  real: { heart: V(0, 1210, 40), k: 3.68 },
}

/** Map an authored procedural body-space point into the live frame — a
 *  heart-anchored affine (uniform scale + heart offset), which keeps every
 *  landmark in its anatomical neighbourhood whichever mesh owns the stage. */
export function mapPoint(p: THREE.Vector3, realSpace: boolean): THREE.Vector3 {
  const f = realSpace ? BODY_FRAMES.real : BODY_FRAMES.procedural
  const base = BODY_FRAMES.procedural
  return V(
    f.heart.x + (p.x - base.heart.x) * f.k,
    f.heart.y + (p.y - base.heart.y) * f.k,
    f.heart.z + (p.z - base.heart.z) * f.k,
  )
}

/** The soft round sprite the bead trains share (the same luminous-bead
 *  look flows.ts draws, generated once per module). */
let spriteTexture: THREE.Texture | null = null
function makeSpriteTexture(): THREE.Texture {
  if (spriteTexture) return spriteTexture
  const size = 64
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext("2d")!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2)
  grad.addColorStop(0, "rgba(255,255,255,1)")
  grad.addColorStop(0.4, "rgba(255,255,255,0.95)")
  grad.addColorStop(0.75, "rgba(255,255,255,0.28)")
  grad.addColorStop(1, "rgba(255,255,255,0)")
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  spriteTexture = new THREE.CanvasTexture(canvas)
  spriteTexture.colorSpace = THREE.SRGBColorSpace
  return spriteTexture
}

/** A bead train the overlays own — THREE.Points with per-bead colors,
 *  rendered through the anatomy exactly like flows.ts's flows. */
class BeadSet {
  readonly object3d: THREE.Points
  readonly count: number
  private posAttr: THREE.BufferAttribute
  private colAttr: THREE.BufferAttribute

  constructor(count: number, size: number) {
    this.count = count
    const geo = new THREE.BufferGeometry()
    this.posAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    this.colAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    geo.setAttribute("position", this.posAttr)
    geo.setAttribute("color", this.colAttr)
    const mat = new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      depthTest: false,
      depthWrite: false,
      map: makeSpriteTexture(),
      alphaTest: 0.08,
    })
    this.object3d = new THREE.Points(geo, mat)
    this.object3d.renderOrder = 999
    this.object3d.frustumCulled = false
  }

  setBead(i: number, x: number, y: number, z: number, c: THREE.Color) {
    this.posAttr.setXYZ(i, x, y, z)
    this.colAttr.setXYZ(i, c.r, c.g, c.b)
  }

  flush() {
    this.posAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
  }

  setSize(size: number) {
    ;(this.object3d.material as THREE.PointsMaterial).size = size
  }

  dispose() {
    this.object3d.geometry.dispose()
    ;(this.object3d.material as THREE.Material).dispose()
  }
}

/** A small always-lit sphere marker (organ pings, gland markers). */
class Marker {
  readonly mesh: THREE.Mesh
  private mat: THREE.MeshBasicMaterial
  constructor(radius: number, color: number, opacity = 0.9) {
    this.mat = new THREE.MeshBasicMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      depthTest: false,
      depthWrite: false,
    })
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 14, 10), this.mat)
    this.mesh.renderOrder = 998
  }

  /** Drive the marker by a 0..1 activation: brightness + scale pulse. */
  glow(level: number, hot: number) {
    const l = clamp01(level)
    const c = new THREE.Color(hot).lerp(new THREE.Color(0x3a4a55), 1 - l)
    this.mat.color.copy(c)
    const s = 1 + 0.35 * l
    this.mesh.scale.setScalar(s)
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}

/** A text sprite label (lead names, phase labels) — canvas-textured so no
 *  DOM or CSS2D renderer is involved. */
function makeLabelSprite(text: string, color = "#f5f7f4", scale = 1): THREE.Sprite {
  const canvas = document.createElement("canvas")
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext("2d")!
  ctx.font = "800 34px system-ui, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.fillStyle = "rgba(12, 18, 14, 0.72)"
  ctx.fillRect(0, 0, 128, 64)
  ctx.fillStyle = color
  ctx.fillText(text, 64, 34)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }),
  )
  sprite.scale.set(10 * scale, 5 * scale, 1)
  sprite.renderOrder = 1000
  return sprite
}

/** Per-sid pulse throttle — repeated applyValues calls must not spam the
 *  highlight system with pulses. */
class PulseGate {
  private last = new Map<string, number>()
  fire(mgr: SceneManager, sid: string, ms = 700, minGapMs = 1400) {
    const now = performance.now()
    const last = this.last.get(sid) ?? -Infinity
    if (now - last < minGapMs) return
    this.last.set(sid, now)
    mgr.pulse(sid, ms)
  }
}

/** The teaching palette — the same hue language the particle flows use. */
const C = {
  plasma: 0x2c4b7c,
  filtrate: 0xe3c34d,
  secreted: 0x8a6fae,
  reabsorbed: 0x2fb3a3,
  arterial: 0xb03038,
  venous: 0x2c4b7c,
  hot: 0xe8604c,
  cool: 0x4a86c8,
}

/** Read one slider value with its authored default. */
const val = (v: Record<string, number>, id: string, fallback: number) =>
  Number.isFinite(v[id]) ? v[id]! : fallback

/* ============================================================
 * Pure physiology math (unit-testable, no THREE semantics)
 * ============================================================ */

/** Renal bead kinetics from the renal-clearance lab's own sliders
 *  (gfr, rpf, urine-flow — the real param ids). The bead train's teaching
 *  marker is filtered, PCT-reabsorbed (the urea-like flow-dependent
 *  fraction: low urine flow → more reabsorption, 30–70 % as taught) and
 *  DCT-secreted (the creatinine-like small secretion that grows as the
 *  surviving nephrons hyperfilter). */
export function RenalKinetics(p: {
  gfr: number
  rpf: number
  urineFlow: number
}): { filteredFrac: number; reabsorbedFrac: number; secretedFrac: number; clearanceMlMin: number } {
  const gfr = Math.max(1, p.gfr)
  const rpf = Math.max(gfr + 1, p.rpf)
  const filteredFrac = clamp01(gfr / rpf)
  // flow-dependent urea-like reabsorption: 0.30 (high flow) .. 0.70 (low flow)
  const reabsorbedFrac = Math.max(0.3, Math.min(0.7, 0.68 - 0.04 * Math.max(0, p.urineFlow)))
  // creatinine-like secretion grows as GFR falls (hyperfiltering remnants)
  const secretedFrac = Math.max(0, Math.min(0.15, 0.1 * (1 - gfr / 125)))
  const clearanceMlMin = gfr * (1 - reabsorbedFrac) + secretedFrac * rpf
  return { filteredFrac, reabsorbedFrac, secretedFrac, clearanceMlMin }
}

/** The active length–tension overlap of one sarcomere (µm): zero below
 *  1.6 (thick filaments jammed), plateau 2.0–2.2 (optimal overlap), zero
 *  above 3.6 (no cross-bridges) — the classic Gordon curve. */
export function SarcomereOverlap(lengthUm: number): number {
  if (lengthUm <= 1.6 || lengthUm >= 3.6) return 0
  if (lengthUm <= 2.0) return (lengthUm - 1.6) / 0.4
  if (lengthUm <= 2.2) return 1
  return Math.max(0, 1 - (lengthUm - 2.2) / 1.4)
}

/** One contraction cycle of the sliding filament: `phase` 0..1 slides the
 *  sarcomere from its resting length (2.4 µm) toward full shortening
 *  (1.8 µm) — overlap, ATP-driven cross-bridge cycling and Ca²⁺-troponin
 *  gating multiply into the delivered force percent. */
export function SarcomereState(
  phase: number,
  atp: number,
  ca: number,
): { overlapFrac: number; forcePct: number; lengthUm: number } {
  const ph = clamp01(phase)
  const lengthUm = 2.4 - 0.6 * ph
  const overlapFrac = SarcomereOverlap(lengthUm)
  const atpFactor = clamp01(atp)
  const caGate = clamp01(ca)
  // cross-bridge cycling needs ATP; force builds with the calcium transient
  const forcePct = clamp01(overlapFrac * atpFactor) * caGate
  return { overlapFrac, forcePct, lengthUm }
}

/** How long the fed pattern holds the MMC quiet after a meal (hours) —
 *  bigger meals suppress the migrating complex longer (2–6 h, textbook). */
export function FedDurationHours(mealGrams: number): number {
  return Math.max(2, Math.min(6, 2 + (mealGrams / 1200) * 4))
}

/** The migrating motor complex state at `t` hours since the meal: fed
 *  (postprandial mixing), then the 100-minute fasting cycle whose phase
 *  III front sweeps residue — 'front' during the ~14-minute housekeeper
 *  window, 'fasting' between sweeps. `fedHours` defaults to a 500 g meal's
 *  suppression window. */
export function MmcPhase(t: number, fedHours = FedDurationHours(500)): "fasting" | "fed" | "front" {
  if (t < 0 || t < fedHours) return "fed"
  const cyc = (t - fedHours) % 1.67
  return cyc > 1.53 ? "front" : "fasting"
}

/** A traveling peristaltic squeeze: a Gaussian contraction wave of
 *  `amplitude` at normalized gut position x (0..1) at time t — segmental
 *  mixing in the fed state, a single sweep in the fasting front. */
export function PeristalsisWave(x: number, t: number, amplitude: number): number {
  const period = 4.2
  const pos = ((t / period) % 1 + 1) % 1
  const d = Math.abs(x - pos)
  const d2 = Math.min(d, 1 - d)
  return amplitude * Math.exp(-(d2 * d2) / (2 * 0.06 * 0.06))
}

/** Textbook circadian hormone levels (0..1 normalized) at a clock hour:
 *  cortisol peaks ~08:00, melatonin only in the dark phase, growth hormone
 *  pulses in early slow-wave sleep (~00:30), TSH rises overnight to its
 *  ~02:00 peak. */
export function CircadianLevels(hour: number, caffeineMg = 0): {
  cortisol: number
  melatonin: number
  gh: number
  tsh: number
  alertness: number
} {
  const h = ((hour % 24) + 24) % 24
  const sstep = (x: number, lo: number, hi: number) => Math.max(0, Math.min(1, (x - lo) / (hi - lo)))
  // the dark gate wraps midnight: full dark from late evening to the
  // pre-dawn fade (the smoothstep pair below avoids the 0-crossing at 00:00)
  const duskRise = h < 12 ? 1 : sstep(h, 20, 21.5)
  const dawnFall = h < 12 ? sstep(h, 5.5, 7) : 0
  const darkGate = clamp01(duskRise - dawnFall)
  const cos = (peak: number, width = 24) => 0.5 + 0.5 * Math.cos((2 * Math.PI * (h - peak)) / width)
  const cortisol = clamp01(0.5 + 0.45 * Math.cos((2 * Math.PI * (h - 8)) / 24))
  // melatonin rides the dark gate: onset through the evening, high all
  // night, switched off after dawn
  const melatonin = 0.02 + darkGate * (0.45 + 0.45 * Math.cos((2 * Math.PI * (h - 3)) / 24))
  const gh = h <= 3.5 && h >= 22 ? clamp01(cos(0.5, 7)) : h >= 0 && h <= 3.5 ? cos(0.5, 7) : 0.05
  const tsh = clamp01(0.45 + 0.4 * Math.cos((2 * Math.PI * (h - 2)) / 24))
  // the two-process alertness readout: circadian drive minus the sleep-debt
  // and caffeine-modulated homeostat (caffeine's half-life ≈ 5 h)
  const circ = 0.5 + 0.42 * Math.cos((2 * Math.PI * (h - 14)) / 24)
  const alertness = clamp01(circ - 0.1 * Math.sin((h / 24) * Math.PI) - caffeineMg / 2400)
  return {
    cortisol: +cortisol.toFixed(3),
    melatonin: +melatonin.toFixed(3),
    gh: +gh.toFixed(3),
    tsh: +tsh.toFixed(3),
    alertness: +alertness.toFixed(3),
  }
}

/** Laplace's law for one alveolus: the transmural pressure needed to hold
 *  radius r (µm) against lining tension (mN/m). Surfactant concentrates as
 *  the alveolus shrinks, so the effective tension falls with radius —
 *  without it P ∝ 1/r and small units collapse first; with it the
 *  2T/r curve flattens and the cluster inflates uniformly. Returns the
 *  pressure in cmH2O and whether the available swing holds the unit open. */
export function LaplaceCollapse(
  r: number,
  tensionMm: number,
  surfactantFrac: number,
  availCmH2o = 5,
): { tensionEff: number; pressureCmH2O: number; collapses: boolean } {
  const rRef = 150
  const shrink = clamp01(r / rRef)
  const tensionEff = tensionMm * (1 - clamp01(surfactantFrac) * (1 - shrink * 0.5))
  // 2T/r with T in mN/m and r in µm → 1 mN/m/µm ≡ 10.2 cmH2O
  const pressureCmH2O = (20.4 * tensionEff) / Math.max(20, r)
  return {
    tensionEff: +tensionEff.toFixed(2),
    pressureCmH2O: +pressureCmH2O.toFixed(2),
    collapses: pressureCmH2O > availCmH2o,
  }
}

/** The preterm surfactant story: below ~34 weeks the type II cells cannot
 *  keep the lining tension down, so the effective tension rises toward
 *  water's 72 mN/m no matter what the surfactant slider says. */
export function SurfactantTension(tensionMm: number, gestWeeks: number): number {
  const maturity = clamp01((gestWeeks - 24) / 10)
  return Math.max(tensionMm, 72 * (1 - maturity) + tensionMm * maturity)
}

/** The thermal tint for the thermoregulation heat-map: 35 °C (blue,
 *  vasoconstricted) → 37 (neutral) → 40 °C (red, vasodilated). `skinFlow`
 *  0..1 shifts the extremity tint toward hot-perfused red. */
export function HeatTint(coreTemp: number, skinFlow: number): { r: number; g: number; b: number } {
  const t = Math.max(0, Math.min(1, (coreTemp - 35) / 5))
  const flow = clamp01(skinFlow)
  // cold blue → neutral → hot red, pushed toward red by skin blood flow
  const mix = Math.min(1, t + 0.25 * flow)
  const cold = { r: 0.16, g: 0.34, b: 0.72 }
  const mid = { r: 0.28, g: 0.56, b: 0.5 }
  const hot = { r: 0.86, g: 0.22, b: 0.2 }
  const from = mix < 0.4 ? cold : mid
  const to = mix < 0.4 ? mid : hot
  const k = mix < 0.4 ? mix / 0.4 : (mix - 0.4) / 0.6
  return {
    r: +(from.r + (to.r - from.r) * k).toFixed(3),
    g: +(from.g + (to.g - from.g) * k).toFixed(3),
    b: +(from.b + (to.b - from.b) * k).toFixed(3),
  }
}

/** One-compartment (+ optional tissue compartment) pharmacokinetics with
 *  first-order oral absorption: mass balance is exact — gut + plasma +
 *  tissue + eliminated = dose for every t. RK4, dt 0.01 h. */
export function PkModel(p: {
  dose: number
  ka: number
  ke: number
  t: number
  k12?: number
  k21?: number
}): { gut: number; plasma: number; tissue: number; eliminated: number } {
  const k12 = p.k12 ?? 0
  const k21 = p.k21 ?? 0
  const dt = 0.01
  let gut = p.dose
  let plas = 0
  let tis = 0
  let elim = 0
  const steps = Math.max(0, Math.round(p.t / dt))
  const deriv = (g: number, c: number, s: number) => ({
    dg: -p.ka * g,
    dc: p.ka * g - p.ke * c - k12 * c + k21 * s,
    ds: k12 * c - k21 * s,
    de: p.ke * c,
  })
  for (let i = 0; i < steps; i++) {
    const a = deriv(gut, plas, tis)
    const b = deriv(gut + (a.dg * dt) / 2, plas + (a.dc * dt) / 2, tis + (a.ds * dt) / 2)
    const c = deriv(gut + (b.dg * dt) / 2, plas + (b.dc * dt) / 2, tis + (b.ds * dt) / 2)
    const d = deriv(gut + c.dg * dt, plas + c.dc * dt, tis + c.ds * dt)
    gut += (dt / 6) * (a.dg + 2 * b.dg + 2 * c.dg + d.dg)
    plas += (dt / 6) * (a.dc + 2 * b.dc + 2 * c.dc + d.dc)
    tis += (dt / 6) * (a.ds + 2 * b.ds + 2 * c.ds + d.ds)
    elim += (dt / 6) * (a.de + 2 * b.de + 2 * c.de + d.de)
  }
  return {
    gut: +gut.toFixed(3),
    plasma: +plas.toFixed(3),
    tissue: +tis.toFixed(3),
    eliminated: +elim.toFixed(3),
  }
}

/** The frontal-plane mean electrical axis through one beat (phase 0..1 of
 *  the cardiac cycle): the P-wave dipole is small and heads ~45°, the QRS
 *  dominates (rotating through ~+60°), the T-wave repolarization vector
 *  follows. Magnitude is normalized to the QRS peak. */
export function MeanAxisVector(phase: number): { angleDeg: number; magnitude: number } {
  const ph = ((phase % 1) + 1) % 1
  let angleDeg = 60
  let magnitude = 0
  if (ph < 0.1) {
    // P wave — atrial depolarization, small, slightly superior
    magnitude = 0.3 * Math.sin(Math.PI * (ph / 0.1))
    angleDeg = 45
  } else if (ph >= 0.13 && ph < 0.24) {
    // QRS — the big loop: initial Q dip left, R swings through +60°, S tail
    const q = (ph - 0.13) / 0.11
    magnitude = q < 0.12 ? -0.18 * (q / 0.12) : Math.sin(Math.PI * ((q - 0.12) / 0.88))
    angleDeg = 60 + 28 * Math.sin(Math.PI * clamp01(q))
  } else if (ph >= 0.36 && ph < 0.58) {
    // T wave — repolarization follows the depolarization axis
    magnitude = 0.4 * Math.sin(Math.PI * ((ph - 0.36) / 0.22))
    angleDeg = 62
  }
  return { angleDeg, magnitude: +magnitude.toFixed(3) }
}

/** The frontal-plane vectorcardiogram loop at one phase: (x, y) in lead-I /
 *  lead-aVF units. A small counterclockwise P loop, the large QRS loop and
 *  the wide small T loop — the same three-loop VCG every textbook draws. */
export function VcgLoop(phase: number): { x: number; y: number } {
  const ph = ((phase % 1) + 1) % 1
  if (ph < 0.1) {
    const q = ph / 0.1
    return { x: 0.2 * Math.cos(2 * Math.PI * q), y: 0.12 * Math.sin(2 * Math.PI * q) }
  }
  if (ph >= 0.13 && ph < 0.24) {
    const q = (ph - 0.13) / 0.11
    // the QRS eponymous notches: Q dip, R apex, S return
    const qrs = (f: number) => ({ x: 0.85 * Math.cos(2 * Math.PI * f), y: 1.0 * Math.sin(2 * Math.PI * f) })
    if (q < 0.12) return { x: -0.3 * (q / 0.12), y: -0.15 * (q / 0.12) }
    return qrs((q - 0.12) / 0.88)
  }
  if (ph >= 0.36 && ph < 0.58) {
    const q = (ph - 0.36) / 0.22
    return { x: 0.35 * Math.cos(2 * Math.PI * q), y: 0.3 * Math.sin(2 * Math.PI * q) }
  }
  return { x: 0, y: 0 }
}

/** One second of vesicle turnover at the active zone: every AP (stimHz)
 *  releases a `prob` fraction of the readily-releasable pool, recovery
 *  refills it between arrivals — high rates deplete the pool (the
 *  synaptic-depression teaching beat). Returns the events released in the
 *  window and whether the pool fell under 30 % of reserve. */
export function VesicleRelease(
  stimHz: number,
  prob: number,
  reserve: number,
): { events: number; depleted: boolean } {
  const dt = 0.005
  let pool = reserve
  let events = 0
  let minPool = reserve
  let sinceAp = 1 / Math.max(0.05, stimHz)
  const isi = 1 / Math.max(0.05, stimHz)
  for (let t = 0; t < 1; t += dt) {
    if (sinceAp >= isi) {
      sinceAp = 0
      const released = pool * clamp01(prob)
      events += released
      pool -= released
    }
    sinceAp += dt
    // mobilization refills the readily-releasable dock at ~12 % of reserve/s
    pool += (reserve - pool) * 0.12 * dt
    if (pool < minPool) minPool = pool
  }
  return { events: +events.toFixed(2), depleted: minPool < 0.3 * reserve }
}

/** The Davenport operating point from the acid-base-balance lab's own two
 *  sliders (hco3, pco2 — the real param ids), classified by the same
 *  engine the lab's graphs use. */
export function DavenportPointFromParams(values: Record<string, number>): {
  ph: number
  hco3: number
  pco2: number
  cls: string
  compensated: boolean
} {
  const hco3 = val(values, "hco3", 24)
  const pco2 = val(values, "pco2", 40)
  const cls = acidBaseClassify({ hco3, pco2 })
  return { ph: +cls.ph.toFixed(3), hco3, pco2, cls: cls.label, compensated: cls.compensated }
}

/** The iso-PCO2 curve of a Davenport diagram: [HCO3-] at a given pH along
 *  the Henderson–Hasselbalch relationship. */
export function IsoPco2Curve(pco2: number, phLo: number, phHi: number, samples = 24): { ph: number[]; hco3: number[] } {
  const ph: number[] = []
  const hco3: number[] = []
  for (let i = 0; i <= samples; i++) {
    const p = phLo + ((phHi - phLo) * i) / samples
    ph.push(+p.toFixed(4))
    hco3.push(+(0.03 * pco2 * Math.pow(10, p - 6.1)).toFixed(3))
  }
  return { ph, hco3 }
}

/* ============================================================
 * 1 — Renal clearance dial (topic renal-clearance)
 * ============================================================ */

/** The macro nephron's authored filtrate path through the procedural
 *  urinary scene's own nephron (base −40, 300, 6 — see
 *  three/builders/urinary.ts): glomerulus → PCT → loop → DCT → duct. */
function nephronPath(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    V(-46, 304, 8), V(-40, 300, 6), V(-34, 298, 9), V(-28, 296, 10), V(-22, 297, 11),
    V(-18, 296, 11), V(-14, 286, 10), V(-13, 272, 8), V(-14, 286, 6), V(-16, 298, 8),
    V(-16, 300, 8), V(-22, 304, 9), V(-28, 305, 10), V(-30, 310, 10), V(-31, 318, 8), V(-32, 326, 6),
  ])
}

/** The peritubular vascular companion: the efferent arc sweeping back
 *  alongside the tubule (the plasma that does NOT filter, plus the
 *  reabsorbed return). Derived from the filtrate path's own geometry so
 *  the pair tracks the live nephron in both frames. */
function peritubularPath(lumen: THREE.CatmullRomCurve3, offset: number): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = []
  const box = new THREE.Box3().setFromPoints(lumen.getPoints(24))
  const lateral = V(1, 0.12, 0.3).normalize().multiplyScalar(offset * (box.max.x - box.min.x + 1))
  for (let i = 0; i <= 10; i++) {
    const u = 0.12 + (i / 10) * 0.7
    pts.push(lumen.getPointAt(u).add(lateral))
  }
  return new THREE.CatmullRomCurve3(pts)
}

class RenalClearanceOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private beads: BeadSet
  private lumen: THREE.CatmullRomCurve3
  private vessels: THREE.CatmullRomCurve3
  private u: number[] = []
  private track: ("lumen" | "vessel")[] = []
  private seed: number[] = []
  private mgr: SceneManager
  private gate = new PulseGate()
  private kin = RenalKinetics({ gfr: 100, rpf: 600, urineFlow: 1 })
  private lastClearance = -1
  private lastProbe = 0
  private beadCount = 60
  private colors = {
    plasma: new THREE.Color(C.plasma),
    filtrate: new THREE.Color(C.filtrate),
    reabsorbed: new THREE.Color(C.reabsorbed),
    secreted: new THREE.Color(C.secreted),
  }

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    // prefer the LIVE scene's own nephron (the urinary scene's macro
    // supplement resolves the filtrate route once it attaches); the
    // authored path matches the procedural scene's nephron exactly
    const live = ctx.mgr.buildFlowCurves("filtrate")
    this.lumen = live && live.length > 0 ? live[0]! : nephronPath()
    this.vessels = peritubularPath(this.lumen, 0.28)
    const span = this.lumen.getLength()
    this.beads = new BeadSet(this.beadCount, Math.max(4.5, span * 0.012))
    this.object3d.add(this.beads.object3d)
    for (let i = 0; i < this.beadCount; i++) {
      this.u.push(i / this.beadCount)
      this.track.push("vessel")
      // a stable per-bead fate seed — the fractions stay steady as the
      // sliders move instead of every bead re-deciding each frame
      this.seed.push(((i * 2654435761) % 1000) / 1000)
    }
    this.applyValues(ctx.values)
    this.update(0)
  }

  applyValues(values: Record<string, number>) {
    this.kin = RenalKinetics({
      gfr: val(values, "gfr", 100),
      rpf: val(values, "rpf", 600),
      urineFlow: val(values, "urine-flow", 1),
    })
    // the clearance dial: the kidney pings whenever the marker's clearance
    // materially moves (the numeric readout lives in the Measurements shelf)
    if (Math.abs(this.kin.clearanceMlMin - this.lastClearance) > 2) {
      this.lastClearance = this.kin.clearanceMlMin
      this.gate.fire(this.mgr, "kidney", 800)
      this.gate.fire(this.mgr, "nephron", 800)
    }
  }

  update(dt: number) {
    void dt
    // re-arm onto the live nephron once the supplement attaches (the
    // procedural scene resolves no filtrate stops until then)
    if (performance.now() - this.lastProbe > 700) {
      this.lastProbe = performance.now()
      const live = this.mgr.buildFlowCurves("filtrate")
      if (live && live.length > 0 && live[0] !== this.lumen) {
        this.lumen = live[0]!
        this.vessels = peritubularPath(this.lumen, 0.28)
      }
    }
    const speed = 0.16
    const tmp = new THREE.Vector3()
    for (let i = 0; i < this.beadCount; i++) {
      let track = this.track[i]!
      let u = this.u[i]! + speed * dt
      const seed = this.seed[i]!
      // ——— the junction state machine ———
      if (track === "vessel") {
        // glomerulus junction: the filtration fraction crosses into the lumen
        if (u >= 0.3 && seed < this.kin.filteredFrac) {
          track = "lumen"
          u = 0.12
        }
      } else {
        // PCT: the reabsorbed fraction crosses back into the blood
        if (u >= 0.3 && seed * 0.999 < this.kin.reabsorbedFrac && this.track[i] === "lumen") {
          track = "vessel"
          u = 0.5
        }
      }
      if (track === "vessel") {
        // DCT window: the secreted fraction joins the tubule from plasma
        if (u >= 0.62 && u < 0.66 && seed > 0.72 && seed < 0.72 + this.kin.secretedFrac * 0.5) {
          track = "lumen"
          u = 0.56
        }
      }
      if (u >= 1) {
        // excreted into the pelvis → respawn in the afferent inflow
        u -= 1
        track = "vessel"
      }
      this.track[i] = track
      this.u[i] = u
      const curve = track === "lumen" ? this.lumen : this.vessels
      curve.getPointAt(clamp01(u), tmp)
      let color = this.colors.plasma
      if (track === "lumen") {
        color = u < 0.56 ? this.colors.filtrate : this.colors.secreted
        if (u > 0.9) color = this.colors.secreted
      } else if (seed < this.kin.reabsorbedFrac && this.track[i] === "vessel" && u > 0.5 && u < 0.8) {
        color = this.colors.reabsorbed
      }
      this.beads.setBead(i, tmp.x, tmp.y, tmp.z, color)
    }
    this.beads.flush()
  }

  dispose() {
    this.beads.dispose()
  }
}

/* ============================================================
 * 2 — Sarcomere sliding-filament diorama
 *    (topics sarcomere-length-tension, force-velocity-power,
 *     muscle-contraction)
 * ============================================================ */

class SarcomereOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private zDiscs: THREE.Mesh[] = []
  private actin: THREE.Group[] = []
  private myosin = new THREE.Group()
  private heads: THREE.Mesh[] = []
  private titin: THREE.Line[] = []
  private forceMat: THREE.MeshBasicMaterial
  private phase = 0
  private ca = 1
  private atp = 1
  private stiffness = 1
  private velocity = 1
  private reduceMotion = false

  constructor(ctx: LabOverlayContext) {
    this.reduceMotion = reduceMotionActive()
    // the diorama floats beside the torso — a teaching magnification of one
    // sarcomere, the same pattern as the nephron supplement beside the kidney
    const anchor = mapPoint(V(64, 330, 26), ctx.realSpace === true)
    const s = ctx.realSpace ? 3.68 : 1
    this.object3d.position.copy(anchor)
    this.object3d.scale.setScalar(s * 0.72)
    // Z-discs — the two boundary plates
    for (const x of [-22, 22]) {
      const disc = new THREE.Mesh(
        new THREE.BoxGeometry(1.6, 26, 10),
        new THREE.MeshBasicMaterial({ color: 0xd8dee4, transparent: true, opacity: 0.85 }),
      )
      disc.position.set(x, 0, 0)
      this.zDiscs.push(disc)
      this.object3d.add(disc)
    }
    // actin thin filaments — two pairs anchored at each Z-disc
    for (const side of [-1, 1]) {
      for (const dy of [-6.5, 6.5]) {
        const g = new THREE.Group()
        for (const dz of [-2.6, 2.6]) {
          const strand = new THREE.Mesh(
            new THREE.CylinderGeometry(0.55, 0.55, 15, 8),
            new THREE.MeshBasicMaterial({ color: 0x62d0c8, transparent: true, opacity: 0.9 }),
          )
          strand.rotation.z = Math.PI / 2
          strand.position.set(-side * 7.5, 0, dz)
          g.add(strand)
        }
        g.position.set(side * 22, dy, 0)
        this.actin.push(g)
        this.object3d.add(g)
      }
    }
    // myosin thick filament + the nub heads that reach for actin
    this.myosin.position.set(0, 0, 0)
    const tail = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.7, 30, 10),
      new THREE.MeshBasicMaterial({ color: 0x9a7bd8, transparent: true, opacity: 0.92 }),
    )
    tail.rotation.z = Math.PI / 2
    this.myosin.add(tail)
    this.forceMat = new THREE.MeshBasicMaterial({ color: 0xe8604c })
    for (let i = 0; i < 12; i++) {
      const x = -12 + (i % 6) * 4.8
      const dy = i < 6 ? -6.5 : 6.5
      const head = new THREE.Mesh(new THREE.SphereGeometry(1.15, 10, 8), this.forceMat)
      head.position.set(x, dy, i % 2 === 0 ? -2.6 : 2.6)
      this.heads.push(head)
      this.myosin.add(head)
    }
    this.object3d.add(this.myosin)
    // titin springs — the elastic strand from each Z-disc to the thick filament
    for (const side of [-1, 1]) {
      const geo = new THREE.BufferGeometry().setFromPoints([V(side * 22, -6.5, 0), V(side * 8, -6.5, 0)])
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({ color: 0xd9484f, transparent: true, opacity: 0.8 }),
      )
      this.titin.push(line)
      this.object3d.add(line)
    }
    this.applyValues(ctx.values)
  }

  applyValues(values: Record<string, number>) {
    // the three muscular labs drive the diorama with their own real params:
    // the length lab holds the authored sarcomere length, the Hill lab sets
    // the shortening velocity from its load, and the isometric lab follows
    // its load fraction
    this.ca = val(values, "activation", 1)
    this.stiffness = val(values, "titin-stiffness", 1)
    const load = val(values, "load-fraction", val(values, "load", -1))
    if (load >= 0) this.velocity = Math.max(0, forceVelocity(load).vAt)
    const lengthParam = values["sarcomere-length"]
    if (Number.isFinite(lengthParam)) {
      // hold the authored length: the slide starts from it, not from 2.4 µm
      this.phase = clamp01((2.4 - lengthParam) / 0.6)
    }
  }

  update(dt: number, t: number) {
    void dt
    // the contraction cycle: a twitch every ~2.4 s, sliding at the Hill
    // velocity the load dictates
    if (this.reduceMotion) {
      // jump-cut between the resting and contracted states
      this.phase = Math.floor(t * 1000 / 1200) % 2 === 0 ? 0 : 1
    } else {
      const cyc = 2.4 / Math.max(0.15, this.velocity)
      const ph = (t % cyc) / cyc
      this.phase = ph < 0.4 ? ph / 0.4 : Math.max(0, 1 - (ph - 0.4) / 0.6)
    }
    const st = SarcomereState(this.phase, this.atp, this.ca)
    // the Z-discs slide inward by the shortened length
    const slide = (2.4 - st.lengthUm) * 18
    for (let i = 0; i < 2; i++) {
      const dir = i === 0 ? -1 : 1
      this.zDiscs[i]!.position.x = dir * (22 - slide / 2)
      this.actin[i * 2]!.position.x = dir * (22 - slide / 2)
      this.actin[i * 2 + 1]!.position.x = dir * (22 - slide / 2)
      // titin stretches as the sarcomere lengthens, stiff titin pulls harder
      const titinLine = this.titin[i]!
      const from = titinAnchor(dir)
      const geo = titinLine.geometry as THREE.BufferGeometry
      geo.setFromPoints([from, V(dir * 8, -6.5, 0)])
      const mat = titinLine.material as THREE.LineBasicMaterial
      mat.opacity = Math.min(1, 0.45 + 0.4 * this.stiffness * (st.lengthUm - 1.8))
    }
    // the cross-bridge heads brighten with delivered force
    const c = new THREE.Color().setHSL(0.02, 0.75, 0.25 + 0.45 * st.forcePct)
    this.forceMat.color.copy(c)
  }

  dispose() {
    this.object3d.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
  }
}

function titinAnchor(dir: number): THREE.Vector3 {
  return V(dir * 22, -6.5, 0)
}

/* ============================================================
 * 3 — GI motility (topic digestion-transit)
 * ============================================================ */

/** The authored gut course through the procedural digestive scene's own
 *  stations (stomach → duodenum → jejunoileal coil → the colon frame →
 *  rectum — see three/builders/digestive.ts). */
function gutPath(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    V(10, 328, 24), V(14, 318, 22), V(4, 314, 22), V(2, 306, 24),
    V(8, 300, 24), V(-6, 296, 24), V(8, 290, 24), V(-8, 284, 24), V(2, 276, 22),
    V(-30, 292, 18), V(-33, 304, 18), V(-35, 314, 19), V(-33, 318, 21),
    V(-14, 322, 24), V(0, 324, 26), V(18, 322, 24), V(33, 316, 22),
    V(33, 306, 16), V(32, 292, 16), V(28, 280, 18), V(16, 262, 20), V(4, 248, 19), V(0, 228, 17), V(0, 214, 16),
  ])
}

class GiMotilityOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private mgr: SceneManager
  private beads: BeadSet
  private sweep: THREE.Group
  private pings: Marker[] = []
  private curve: THREE.CatmullRomCurve3
  private hoursSinceMeal = 0
  private phaseT = 0
  private mealGrams = 500
  private fiber = 0.4
  private gate = new PulseGate()
  private lastProbe = 0

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    const live = ctx.mgr.buildFlowCurves("chyme")
    this.curve = live && live.length > 0 ? live[0]! : gutPath()
    const span = this.curve.getLength()
    // the MMC front — a glowing band of pings that travels the course
    this.sweep = new THREE.Group()
    const bandSize = Math.max(3, span * 0.008)
    for (let i = 0; i < 10; i++) {
      const m = new Marker(bandSize, 0xe3a13c, 0.85)
      this.pings.push(m)
      this.sweep.add(m.mesh)
    }
    this.object3d.add(this.sweep)
    // the residue beads riding the tract — the front's cargo
    this.beads = new BeadSet(30, Math.max(3.5, span * 0.009))
    this.object3d.add(this.beads.object3d)
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    this.mealGrams = val(values, "meal-grams", 500)
    this.fiber = val(values, "fiber", 0.4)
    // the fed state pulses the stomach: a bigger meal holds it longer
    this.gate.fire(this.mgr, "stomach", 900, 2600)
  }

  update(dt: number, t: number) {
    if (performance.now() - this.lastProbe > 700) {
      this.lastProbe = performance.now()
      const live = this.mgr.buildFlowCurves("chyme")
      if (live && live.length > 0 && live[0] !== this.curve) this.curve = live[0]!
    }
    // wall-clock hours since the meal at teaching speed (1 real s ≈ 6 min)
    this.hoursSinceMeal += dt / 10
    this.phaseT += dt
    const fedHours = FedDurationHours(this.mealGrams)
    const phase = MmcPhase(this.hoursSinceMeal, fedHours)
    const tmp = new THREE.Vector3()
    if (phase === "front") {
      // the housekeeper wave sweeps stomach → colon once per fasting cycle
      const cycPos = ((this.hoursSinceMeal - fedHours) % 1.67) / 1.67
      const head = 0.06 + cycPos * 0.88
      this.sweep.visible = true
      for (let i = 0; i < this.pings.length; i++) {
        const u = clamp01(head - i * 0.012)
        this.curve.getPointAt(u, tmp)
        const m = this.pings[i]!
        m.mesh.position.copy(tmp)
        m.glow(0.9, 0xe3a13c)
      }
      // the front's passage pings the station it is sweeping through
      if (cycPos > 0.06 && cycPos < 0.5) this.gate.fire(this.mgr, "small-intestine", 650, 3000)
    } else {
      // fed pattern: intermittent segmental mixing pings along the small bowel
      this.sweep.visible = true
      for (let i = 0; i < this.pings.length; i++) {
        const u = ((i / this.pings.length + 0.15 * Math.sin(this.phaseT * 0.4 + i)) % 1 + 1) % 1
        this.curve.getPointAt(u, tmp)
        const m = this.pings[i]!
        m.mesh.position.copy(tmp)
        const amp = phase === "fed" ? 0.55 : 0.3
        m.glow(amp * (0.5 + 0.5 * Math.sin(this.phaseT * 2 + i)), 0xe3a13c)
      }
    }
    // the peristaltic proxy — residue beads squeeze along the wave
    const amp = phase === "fed" ? 1 : 0.6
    for (let i = 0; i < 30; i++) {
      const u = (i / 30 + t * (phase === "front" ? 0.02 : 0.008)) % 1
      this.curve.getPointAt(u, tmp)
      const wave = PeristalsisWave(u, t * (1 + this.fiber), amp)
      tmp.y += wave * 2
      this.beads.setBead(i, tmp.x, tmp.y, tmp.z, new THREE.Color(C.filtrate).lerp(new THREE.Color(0xc98a3a), wave))
    }
    this.beads.flush()
  }

  dispose() {
    this.beads.dispose()
    for (const p of this.pings) p.dispose()
  }
}

/* ============================================================
 * 4 — Endocrine circadian dial (topics endocrine-feedback,
 *     sleep-circadian)
 * ============================================================ */

interface GlandMarker {
  sid: string
  marker: Marker
  color: number
}

class EndocrineCircadianOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private mgr: SceneManager
  private dial = new THREE.Group()
  private hand: THREE.Mesh
  private markers: GlandMarker[] = []
  private gate = new PulseGate()
  private hour: number
  private wallHour: number | null = null
  private caffeine = 0
  private endoDisturbance = 0

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    // the gland positions in the authored body space (the endocrine
    // builder's own seats: pituitary (0, 418, 6), pineal (0, 424, −2),
    // thyroid at the trachea (0, 393, 20), adrenals on the kidney poles)
    const real = ctx.realSpace === true
    const mk = (p: THREE.Vector3, sid: string, color: number) => {
      const r = real ? 4.2 : 1.5
      const marker = new Marker(r, color)
      marker.mesh.position.copy(mapPoint(p, real))
      this.object3d.add(marker.mesh)
      this.markers.push({ sid, marker, color })
    }
    mk(V(0, 418, 6), "pituitary", 0x62b8e8)
    mk(V(0, 424, -2), "pineal-gland", 0x8a7ae8)
    mk(V(0, 393, 20), "thyroid", 0x48c9a0)
    mk(V(14.5, 293, -13), "adrenal-glands", 0xe8a04c)
    mk(V(-14.5, 293, -13), "adrenal-glands", 0xe8a04c)
    mk(V(0, 320, 17), "pancreatic-islets", 0x5fb8d8)
    // the 24-hour dial — a billboarded ring with tick marks and an hour hand,
    // parked in front of the chest where it never fights the anatomy
    const center = mapPoint(V(0, 362, 62), real)
    this.dial.position.copy(center)
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.05, 8, 48),
      new THREE.MeshBasicMaterial({ color: 0xd8dee4, transparent: true, opacity: 0.8, depthTest: false }),
    )
    ring.scale.setScalar(real ? 18 : 5)
    this.dial.add(ring)
    this.hand = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xe8604c, depthTest: false }),
    )
    this.hand.scale.set(real ? 2.6 : 0.72, real ? 15 : 4.2, real ? 2.6 : 0.72)
    this.hand.position.y = (real ? 15 : 4.2) / 2
    const handPivot = new THREE.Group()
    handPivot.add(this.hand)
    this.dial.add(handPivot)
    this.dial.userData.pivot = handPivot
    // the hour ticks + labels (00 at bottom-left, 06 left, 12 top, 18 right)
    for (let h = 0; h < 24; h += 3) {
      const a = (h / 24) * Math.PI * 2 - Math.PI / 2
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(real ? 0.5 : 0.14, real ? 1.4 : 0.4, real ? 0.5 : 0.14),
        new THREE.MeshBasicMaterial({ color: h % 6 === 0 ? 0xe8604c : 0x8b96a0, depthTest: false }),
      )
      const r = real ? 18 : 5
      tick.position.set(Math.cos(a) * (r + (real ? 1.4 : 0.4)), Math.sin(a) * (r + (real ? 1.4 : 0.4)), 0)
      tick.rotation.z = a - Math.PI / 2
      this.dial.add(tick)
    }
    this.object3d.add(this.dial)
    this.hour = val(ctx.values, "circadian-phase", -1)
    if (!Number.isFinite(ctx.values["circadian-phase"])) this.wallHour = 9
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    // sleep-circadian owns a clock-hour slider (circadian-phase); the
    // endocrine lab does not, so its dial runs a 60× teaching wall clock
    if (Number.isFinite(values["circadian-phase"])) this.hour = values["circadian-phase"]!
    this.caffeine = val(values, "caffeine", 0)
    this.endoDisturbance = val(values, "disturbance", 0)
  }

  update(dt: number, t: number) {
    if (this.wallHour != null) {
      this.wallHour = (this.wallHour + (dt * 60) / 3600) % 24
      this.hour = this.wallHour
    }
    const hour = ((this.hour % 24) + 24) % 24
    const lv = CircadianLevels(hour, this.caffeine)
    // the stress input of the endocrine lab rides on top of the rhythm
    const stressBoost = clamp01(this.endoDisturbance / 3) * 0.5
    // hormone → gland marker glows: cortisol on the adrenals, melatonin on
    // the pineal, GH on the anterior pituitary, TSH on the thyroid/pituitary
    const glowOf = (m: GlandMarker, level: number) => m.marker.glow(level, m.color)
    for (const m of this.markers) {
      if (m.sid === "adrenal-glands") glowOf(m, clamp01(lv.cortisol + stressBoost))
      else if (m.sid === "pineal-gland") glowOf(m, lv.melatonin)
      else if (m.sid === "pituitary") glowOf(m, Math.max(lv.gh, lv.tsh * 0.8))
      else if (m.sid === "thyroid") glowOf(m, lv.tsh)
      else glowOf(m, lv.alertness)
    }
    // the peak of each hormone pings its gland (throttled)
    if (lv.cortisol > 0.9) this.gate.fire(this.mgr, "adrenal-glands", 700, 3000)
    if (lv.melatonin > 0.9) this.gate.fire(this.mgr, "pineal-gland", 700, 3000)
    if (lv.tsh > 0.82) this.gate.fire(this.mgr, "thyroid", 700, 3000)
    if (lv.gh > 0.85) this.gate.fire(this.mgr, "pituitary", 700, 3000)
    // the clock hand sweeps the dial; the whole dial billboards to the camera
    const pivot = this.dial.userData.pivot as THREE.Group
    pivot.rotation.z = -(hour / 24) * Math.PI * 2
    this.dial.onBeforeRender = (
      _r: THREE.WebGLRenderer,
      _s: THREE.Scene,
      cam: THREE.Camera,
      _g: THREE.BufferGeometry,
      _m: THREE.Material,
      _gr: THREE.Group,
    ) => {
      this.dial.quaternion.copy(cam.quaternion)
    }
    void t
  }

  dispose() {
    for (const m of this.markers) m.marker.dispose()
    this.dial.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
  }
}

/* ============================================================
 * 5 — Pulmonary surfactant compliance (topic surfactant-compliance)
 * ============================================================ */

class SurfactantOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private alveoli: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; baseR: number }[] = []
  private radius = 150
  private tension = 25
  private swing = 5
  private gest = 40
  private tidal = 500
  private breathT = 0
  private phase = 0
  private reduceMotion = false

  constructor(ctx: LabOverlayContext) {
    this.reduceMotion = reduceMotionActive()
    // the micro-scene floats in front of the lung field — 14 alveoli of
    // graded sizes so the Laplace inequality is visible at a glance
    const center = mapPoint(V(30, 344, 52), ctx.realSpace === true)
    const s = ctx.realSpace ? 3.68 : 1
    this.object3d.position.copy(center)
    for (let i = 0; i < 14; i++) {
      const baseR = (0.55 + 0.45 * ((i * 7919) % 100) / 100) * 7 * s * 0.35
      const mat = new THREE.MeshBasicMaterial({
        color: 0x62d0c8,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      })
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(baseR, 18, 12), mat)
      const ang = (i / 14) * Math.PI * 2
      const rr = 16 * s * 0.35 * (1 + 0.18 * Math.sin(ang * 3))
      mesh.position.set(
        Math.cos(ang) * rr + (i % 3) * 2.2 * s * 0.35,
        Math.sin(ang * 1.7) * rr * 0.6,
        Math.sin(ang) * rr * 0.55,
      )
      mesh.renderOrder = 990
      this.alveoli.push({ mesh, mat, baseR })
      this.object3d.add(mesh)
    }
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    this.radius = val(values, "alveolus-radius", 150)
    this.tension = val(values, "surface-tension", 25)
    this.swing = val(values, "pleural-swing", 5)
    this.gest = val(values, "gestational-age", 40)
    this.tidal = val(values, "tidal-volume", 500)
  }

  update(dt: number, t: number) {
    // respiratory rate rides the tidal volume (bigger breaths run slower):
    // 500 mL → ~15 breaths/min, an honest mapping — the lab carries no
    // explicit rate slider
    const bpm = Math.max(8, Math.min(20, 20 - this.tidal / 100))
    if (this.reduceMotion) {
      this.breathT = 0.25
    } else {
      this.breathT += dt * (bpm / 60)
    }
    this.phase = 0.5 - 0.5 * Math.cos(this.breathT * Math.PI * 2)
    // the surfactant fraction from the lining tension the lab sets, floored
    // by the preterm maturity story (SurfactantTension)
    const tensionEff = SurfactantTension(this.tension, this.gest)
    const surfFrac = clamp01((72 - tensionEff) / 67)
    // scale the whole cluster to the authored radius (150 µm → 1.0)
    const sizeScale = this.radius / 150
    for (let i = 0; i < this.alveoli.length; i++) {
      const a = this.alveoli[i]!
      const rUm = a.baseR * 21.4 * sizeScale * (0.55 + 0.45 * this.phase)
      const lap = LaplaceCollapse(rUm, tensionEff, surfFrac, this.swing)
      const target = lap.collapses ? 0.32 : 1
      // the radius eased toward its target — a collapse reads as a snap
      const cur = a.mesh.scale.x
      const next = cur + (target - cur) * Math.min(1, dt * 6)
      a.mesh.scale.setScalar(next)
      // color = transmural pressure (cool low → hot high)
      const heat = clamp01(lap.pressureCmH2O / Math.max(6, this.swing * 2))
      a.mat.color.setRGB(0.24 + 0.62 * heat, 0.72 - 0.42 * heat, 0.7 - 0.5 * heat)
      a.mat.opacity = lap.collapses ? 0.16 : 0.4 + 0.12 * heat
    }
    void t
  }

  dispose() {
    for (const a of this.alveoli) {
      a.mesh.geometry.dispose()
      a.mat.dispose()
    }
  }
}

/* ============================================================
 * 6 — Cardiac electrophysiology map (topics cardiac-cycle,
 *     hemodynamics-lab)
 * ============================================================ */

class CardiacElectroOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private mgr: SceneManager
  private arrow: THREE.Group
  private loopLine: THREE.Line
  private loopGeo: THREE.BufferGeometry
  private loopPts: THREE.Vector3[] = []
  private phase = 0
  private hr = 72
  private scaleUnit: number
  private gate = new PulseGate()
  private reduceMotion = false

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    this.reduceMotion = reduceMotionActive()
    const real = ctx.realSpace === true
    // Einthoven's triangle on the torso: the electrodes ride the shoulders
    // and the left hip (the clavicle/acromion and pubis landmarks the
    // integumentary + skeletal builders themselves use)
    const ra = mapPoint(V(-46, 388, 12), real)
    const la = mapPoint(V(46, 388, 12), real)
    const ll = mapPoint(V(14, 245, 16), real)
    const heart = mapPoint(V(4, 356, 14), real)
    this.scaleUnit = real ? 3.68 : 1
    // three electrode pads — flat discs on the skin
    for (const [p, label] of [
      [ra, "RA"],
      [la, "LA"],
      [ll, "LL"],
    ] as [THREE.Vector3, string][]) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(2.6 * this.scaleUnit, 2.6 * this.scaleUnit, 0.5 * this.scaleUnit, 20),
        new THREE.MeshBasicMaterial({ color: 0xe8604c, transparent: true, opacity: 0.8, depthTest: false }),
      )
      pad.position.copy(p)
      pad.renderOrder = 997
      this.object3d.add(pad)
      const label3d = makeLabelSprite(label, "#ffd9d4", this.scaleUnit)
      label3d.position.copy(p).add(V(0, 4.4 * this.scaleUnit, 0))
      this.object3d.add(label3d)
    }
    // the triangle's glow lines
    const triGeo = new THREE.BufferGeometry().setFromPoints([ra, la, ll, ra])
    const tri = new THREE.Line(
      triGeo,
      new THREE.LineBasicMaterial({ color: 0xe8a04c, transparent: true, opacity: 0.75, depthTest: false }),
    )
    tri.renderOrder = 996
    this.object3d.add(tri)
    // lead labels at the midpoints
    const mid = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().add(b).multiplyScalar(0.5)
    for (const [p, label] of [
      [mid(ra, la), "I"],
      [mid(ra, ll), "II"],
      [mid(la, ll), "III"],
    ] as [THREE.Vector3, string][]) {
      const label3d = makeLabelSprite(label, "#ffe2b8", this.scaleUnit * 0.9)
      label3d.position.copy(p).add(V(0, 2.6 * this.scaleUnit, 0))
      this.object3d.add(label3d)
    }
    // the mean electrical axis arrow — cylinder shaft + cone tip, pivoting
    // on the heart
    this.arrow = new THREE.Group()
    const shaftLen = 18 * this.scaleUnit
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9 * this.scaleUnit, 0.9 * this.scaleUnit, shaftLen, 10),
      new THREE.MeshBasicMaterial({ color: 0xe8604c, transparent: true, opacity: 0.9, depthTest: false }),
    )
    shaft.position.y = -shaftLen / 2
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(2.2 * this.scaleUnit, 5.5 * this.scaleUnit, 12),
      new THREE.MeshBasicMaterial({ color: 0xe8604c, transparent: true, opacity: 0.95, depthTest: false }),
    )
    tip.position.y = -shaftLen - 2.2 * this.scaleUnit
    this.arrow.add(shaft, tip)
    this.arrow.position.copy(heart)
    this.arrow.renderOrder = 998
    this.object3d.add(this.arrow)
    // the live VCG loop — the trace of the current cycle
    this.loopGeo = new THREE.BufferGeometry()
    this.loopLine = new THREE.Line(
      this.loopGeo,
      new THREE.LineBasicMaterial({ color: 0x62d0c8, transparent: true, opacity: 0.9, depthTest: false }),
    )
    this.loopLine.renderOrder = 998
    this.loopLine.frustumCulled = false
    this.object3d.add(this.loopLine)
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    this.hr = Math.max(30, val(values, "hr", 72))
  }

  update(dt: number, t: number) {
    const cycle = 60 / this.hr
    if (this.reduceMotion) {
      // static vector at end-systole — the QRS-dominated mean axis
      this.phase = 0.18
    } else {
      this.phase = ((this.phase + dt / cycle) % 1 + 1) % 1
    }
    const axis = MeanAxisVector(this.phase)
    // the frontal plane: +x toward LA (lead I positive), −y toward the feet
    // (lead II/aVF positive) — the normal +60° axis points down-left
    const angle = (axis.angleDeg * Math.PI) / 180
    const dir = V(Math.cos(angle), -Math.sin(angle), 0.12).normalize()
    const mag = Math.abs(axis.magnitude)
    this.arrow.scale.setScalar(0.25 + 0.85 * mag)
    this.arrow.quaternion.setFromUnitVectors(V(0, -1, 0), dir)
    // negative-magnitude moments (the Q dip) flip the arrow
    this.arrow.visible = mag > 0.02
    // trace the vector loop: (lead I, lead aVF) → the frontal plane
    const vcg = VcgLoop(this.phase)
    const heartPos = this.arrow.position
    const px = heartPos.x + vcg.x * 9 * this.scaleUnit + vcg.y * 2 * this.scaleUnit
    const py = heartPos.y - vcg.y * 9 * this.scaleUnit - vcg.x * 1.2 * this.scaleUnit
    this.loopPts.push(V(px, py, heartPos.z + 3 * this.scaleUnit))
    if (this.loopPts.length > 240) this.loopPts.shift()
    this.loopGeo.setFromPoints(this.loopPts)
    // the conduction sweep pings the heart through the QRS window
    if (this.phase >= 0.13 && this.phase < 0.24) {
      this.gate.fire(this.mgr, "left-ventricle", 260, 260)
      this.gate.fire(this.mgr, "interventricular-septum", 260, 260)
    }
    void t
  }

  dispose() {
    this.object3d.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        m.geometry.dispose()
        ;(m.material as THREE.Material).dispose()
      }
    })
    this.loopGeo.dispose()
  }
}

/* ============================================================
 * 7 — Synaptic transmission diorama (topic synaptic-transmission)
 * ============================================================ */

class SynapticOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private vesicles: THREE.Mesh[] = []
  private receptors: Marker[] = []
  private cleft: BeadSet
  private mgr: SceneManager
  private gate = new PulseGate()
  private sinceAp = 0
  private stimHz = 2
  private prob = 0.65
  private reserve = 180
  private caInflux = 90
  private vesiclePool = 180
  private receptorDensity = 100
  private achE = 100
  private beadLife: number[] = []
  private beadTargets: THREE.Vector3[] = []
  private reduceMotion = false

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    this.reduceMotion = reduceMotionActive()
    const real = ctx.realSpace === true
    const s = real ? 3.68 : 1
    this.object3d.position.copy(mapPoint(V(66, 396, 20), real))
    this.object3d.scale.setScalar(s * 0.62)
    // the presynaptic terminal — a translucent ellipsoid
    const terminal = new THREE.Mesh(
      new THREE.SphereGeometry(14, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0x8a6fae, transparent: true, opacity: 0.22, depthWrite: false }),
    )
    terminal.scale.set(1, 0.72, 0.9)
    terminal.position.set(0, 10, 0)
    this.object3d.add(terminal)
    // the postsynaptic membrane — a flat strip below the cleft
    const membrane = new THREE.Mesh(
      new THREE.BoxGeometry(40, 1.4, 16),
      new THREE.MeshBasicMaterial({ color: 0x3f5a52, transparent: true, opacity: 0.55 }),
    )
    membrane.position.set(0, -12, 0)
    this.object3d.add(membrane)
    this.cleft = new BeadSet(24, 2.2)
    this.object3d.add(this.cleft.object3d)
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    this.caInflux = val(values, "ca-influx", 90)
    this.vesiclePool = val(values, "vesicle-pool", 180)
    this.receptorDensity = val(values, "receptor-density", 100)
    this.achE = val(values, "ach-e", 100)
    // the synaptic-transmission lab carries no firing-rate slider: Ca²⁺
    // influx is the honest driver of both the rate and the release
    // probability (the 4th-power relation quantalContent encodes)
    this.stimHz = 0.4 + 2.6 * (this.caInflux / 100)
    this.prob = Math.min(0.92, Math.pow(this.caInflux / 100, 4) + 0.08)
    this.reserve = this.vesiclePool
    // rebuild the vesicle dock + receptor row for the new pool/density
    for (const v of this.vesicles) {
      v.parent?.remove(v)
      v.geometry.dispose()
    }
    this.vesicles = []
    const nVes = Math.max(4, Math.round(this.vesiclePool / 12))
    for (let i = 0; i < nVes; i++) {
      const v = new THREE.Mesh(
        new THREE.SphereGeometry(1.5, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xe3c34d, transparent: true, opacity: 0.85 }),
      )
      const x = -16 + (i % 8) * 4.4
      const row = Math.floor(i / 8)
      v.position.set(x, 3.4 - row * 3, 3 - row * 1.2)
      this.vesicles.push(v)
      this.object3d.add(v)
    }
    for (const r of this.receptors) r.dispose()
    this.receptors = []
    const nRec = Math.max(3, Math.round(this.receptorDensity / 14))
    for (let i = 0; i < nRec; i++) {
      const m = new Marker(1.5, 0x62d0c8, 0.9)
      m.mesh.position.set(-16 + (i * 32) / Math.max(1, nRec - 1), -9.4, 0)
      this.receptors.push(m)
      this.object3d.add(m.mesh)
    }
    for (let i = 0; i < this.cleft.count; i++) this.beadLife[i] = 0
  }

  update(dt: number, t: number) {
    const syn = { caInflux: this.caInflux, vesiclePool: this.vesiclePool, receptorDensity: this.receptorDensity, achE: this.achE }
    // the lab's own quantal model drives the release size and the cleft
    // clearance half-time (curves.ts: quantalContent → eppAmplitude, AChE)
    const epp = eppAmplitude(syn)
    // the quantal content (vesicles × Ca⁴) sets how many packets one AP frees
    const releaseFrac = clamp01(quantalContent(syn) / Math.max(1, this.vesiclePool))
    const halfMs = clearanceHalfMs(syn)
    // AP arrivals at the honest driving rate
    this.sinceAp += dt * 1000
    const isi = 1000 / this.stimHz
    if (this.sinceAp >= isi) {
      this.sinceAp = 0
      const rel = VesicleRelease(this.stimHz, this.prob, this.reserve)
      // fire the released packets across the cleft (bounded by the train's
      // own bead capacity)
      const bursts = Math.min(this.cleft.count, Math.max(2, Math.round(2 + releaseFrac * 12)))
      for (let b = 0; b < bursts; b++) {
        this.beadLife[b] = Math.min(halfMs, 260) / 1000 + 0.25
        const rec = this.receptors[b % this.receptors.length]!
        this.beadTargets[b] = rec.mesh.position.clone().add(V(0, 2.6, 0))
      }
      // vesicle depletion: fired vesicles fade until the pool recovers
      const depl = rel.depleted ? 0.35 : 1
      for (let i = 0; i < this.vesicles.length; i++) {
        const m = this.vesicles[i]!.material as THREE.MeshBasicMaterial
        m.opacity = 0.35 + 0.5 * depl
      }
      if (rel.depleted) this.gate.fire(this.mgr, "sciatic-nerve", 500, 3000)
    }
    // the transmitter beads fly the cleft and clear with the AChE half-time
    const color = new THREE.Color(C.secreted)
    for (let i = 0; i < this.cleft.count; i++) {
      const life = this.beadLife[i] ?? 0
      if (life > 0) {
        this.beadLife[i] = life - dt
        const k = clamp01(1 - this.beadLife[i] / 0.5)
        const target = this.beadTargets[i] ?? V(0, -9, 0)
        const x = -14 + (i / this.cleft.count) * 28
        this.cleft.setBead(
          i,
          x + (target.x - x) * k,
          3 + (-13 - 3) * k,
          target.z * k,
          color,
        )
      } else {
        this.cleft.setBead(i, 0, -999, 0, color)
      }
    }
    this.cleft.flush()
    // receptors glow with the standing EPP the current params produce
    for (let i = 0; i < this.receptors.length; i++) {
      const rec = this.receptors[i]!
      const hot = clamp01(epp / 60)
      const flicker = this.reduceMotion ? 0.7 : 0.4 + 0.6 * Math.abs(Math.sin(t * this.stimHz * Math.PI + i))
      rec.glow(hot * flicker, 0x62d0c8)
    }
  }

  dispose() {
    this.cleft.dispose()
    for (const v of this.vesicles) v.geometry.dispose()
    for (const r of this.receptors) r.dispose()
  }
}

/* ============================================================
 * 8 — Thermoregulation heat-map (topic thermoregulation)
 * ============================================================ */

class ThermoOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private shell: THREE.Mesh
  private shellMat: THREE.MeshBasicMaterial
  private extremities: Marker[] = []
  private coreTemp = 37
  private skinFlow = 0.5

  constructor(ctx: LabOverlayContext) {
    const real = ctx.realSpace === true
    // a body-shaped translucent envelope over the torso — the heat surface
    const center = mapPoint(V(0, 330, 4), real)
    this.shellMat = new THREE.MeshBasicMaterial({
      color: 0x47a08a,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    })
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 20), this.shellMat)
    this.shell.position.copy(center)
    this.shell.scale.set(58 * (real ? 3.68 : 1), 96 * (real ? 3.68 : 1), 42 * (real ? 3.68 : 1))
    this.shell.renderOrder = 995
    this.object3d.add(this.shell)
    // extremity markers — the vasomotor valve read-out (constriction pings)
    for (const p of [V(44, 240, 14), V(-44, 240, 14), V(17, 60, 8), V(-17, 60, 8), V(44, 300, 16), V(-44, 300, 16)]) {
      const m = new Marker(real ? 4 : 1.2, C.hot, 0.85)
      m.mesh.position.copy(mapPoint(p, real))
      this.extremities.push(m)
      this.object3d.add(m.mesh)
    }
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    // the lab's own thermoSim model supplies the defended core temperature
    const sim = thermoSim(
      {
        metabolic: val(values, "metabolic", 1),
        envTemp: val(values, "env-temp", 22),
        sweat: val(values, "sweat", 1),
      },
      90,
      0.25,
    )
    this.coreTemp = sim.final
    // vasomotor state: dilated when hot (skin flow up), constricted when cold
    this.skinFlow = clamp01((this.coreTemp - 36.8) / 1.8)
  }

  update(dt: number, t: number) {
    void dt
    const tint = HeatTint(this.coreTemp, this.skinFlow)
    this.shellMat.color.setRGB(tint.r, tint.g, tint.b)
    this.shellMat.opacity = 0.13 + 0.1 * clamp01(this.skinFlow)
    // vasoconstriction pings at the extremities when the shell runs cold
    const constricted = this.skinFlow < 0.25
    for (const m of this.extremities) {
      if (constricted) m.glow(0.35 + 0.5 * Math.abs(Math.sin(t * 2.2)), C.cool)
      else m.glow(this.skinFlow, C.hot)
    }
  }

  dispose() {
    this.shell.geometry.dispose()
    this.shellMat.dispose()
    for (const m of this.extremities) m.dispose()
  }
}

/* ============================================================
 * 9 — Pharmacokinetics heat-map (topic ans-pharmacology)
 * ============================================================ */

class PkOverlay implements LabOverlay {
  readonly object3d = new THREE.Group()
  private beads: BeadSet
  private organMarkers: { sid: string; marker: Marker; isKidney: boolean }[] = []
  private curve: THREE.CatmullRomCurve3
  private mgr: SceneManager
  private gate = new PulseGate()
  private clockH = 0
  private dose = 40
  private ka = 1.2
  private ke = 0.35
  /** the live interaction verdict: "none" | "inhibited" | "induced" — the
   *  liver marker tints toward amber while an inhibitor holds the enzyme and
   *  toward teal while an inducer speeds clearance. */
  private interaction: "none" | "inhibited" | "induced" = "none"

  constructor(ctx: LabOverlayContext) {
    this.mgr = ctx.mgr
    const real = ctx.realSpace === true
    // PARAM MAPPING (honest note): the ans-pharmacology lab carries no
    // dose/elimination sliders. The closest real parameters are the
    // synaptic norepinephrine level (ne-reuptake — the "dose" the synapse
    // sees) and the AChE activity (ache-activity — the elimination route):
    // dose = 40·ne-reuptake mg-equivalent, ke = 0.35·ache-activity per hour
    // (an inhibited AChE clears transmitter slower), ka fixed at 1.2/h.
    // The overlay's clock runs at 240× so a full 24 h profile plays in 6 min.
    // plasma beads ride the systemic loop — the LIVE aorta path when the
    // scene carries one, else the heart-anchored procedural loop
    const live = ctx.mgr.buildFlowCurves("systemic")
    if (live && live.length > 0) {
      this.curve = live[0]!
    } else {
      const pts = [
        V(4, 360, 14), V(8, 374, 10), V(-2, 374, 0), V(-4, 340, -6), V(-6, 300, -8),
        V(-14, 246, 16), V(-19, 200, 12), V(-17, 60, 2), V(-10, 44, 22), V(8, 150, 16),
        V(10, 240, 18), V(8, 300, -8), V(10, 356, 16),
      ].map((p) => mapPoint(p, real))
      this.curve = new THREE.CatmullRomCurve3(pts)
    }
    const span = this.curve.getLength()
    this.beads = new BeadSet(34, Math.max(4.5, span * 0.012))
    this.object3d.add(this.beads.object3d)
    // tissue-compartment markers: liver + brain tint, kidney eliminates
    for (const [p, sid, isKidney] of [
      [V(-31, 324, 13), "liver", false],
      [V(0, 428, 4), "cerebrum", false],
      [V(14, 282, -14), "kidney", true],
      [V(-14, 282, -14), "kidney", true],
    ] as [THREE.Vector3, string, boolean][]) {
      const m = new Marker(real ? 4 : 1.3, C.hot, 0.85)
      m.mesh.position.copy(mapPoint(p, real))
      this.organMarkers.push({ sid, marker: m, isKidney })
      this.object3d.add(m.mesh)
    }
    this.applyValues(ctx.values)
    this.update(0, 0)
  }

  applyValues(values: Record<string, number>) {
    this.dose = 40 * val(values, "ne-reuptake", 1)
    // PARAM MAPPING (honest note): the AChE activity sets the BASE
    // elimination rate; the co-medication sliders then speak through the
    // drug–drug interaction math (pkInteractions.EffectiveKe — the same
    // competitive-inhibition / induction terms the concentration–time
    // figure runs), so the organ tints track the interaction live.
    const keBase = 0.35 * Math.max(0.01, val(values, "ache-activity", 1))
    const inhibitorKi = val(values, "enzyme-inhibitor-ki", 0)
    const inhibitorConc = val(values, "inhibitor-conc", 0)
    const inducerFactor = val(values, "enzyme-induction", 1)
    this.ke = EffectiveKe({ keBase, inhibitorKi, inhibitorConc, inducerFactor })
    this.interaction =
      inhibitorKi > 0 && inhibitorConc > 0 ? "inhibited" : inducerFactor > 1.001 ? "induced" : "none"
  }

  update(dt: number, t: number) {
    this.clockH = (this.clockH + dt * (240 / 3600)) % 24
    const pk = PkModel({ dose: this.dose, ka: this.ka, ke: this.ke, t: this.clockH, k12: 0.25, k21: 0.5 })
    const plasmaFrac = this.dose > 0 ? pk.plasma / this.dose : 0
    const tissueFrac = this.dose > 0 ? pk.tissue / this.dose : 0
    // the arterial beads ride the systemic loop, glowing with [drug]
    const bead = new THREE.Color(C.plasma).lerp(new THREE.Color(C.hot), clamp01(plasmaFrac * 1.4))
    const tmp = new THREE.Vector3()
    for (let i = 0; i < this.beads.count; i++) {
      const u = (i / this.beads.count + t * 0.04) % 1
      this.curve.getPointAt(u, tmp)
      this.beads.setBead(i, tmp.x, tmp.y, tmp.z, bead)
    }
    this.beads.flush()
    // organ tints: the tissue compartment drives liver/brain, the kidney
    // pings hardest while elimination flows; while a co-medication holds
    // the enzyme the liver marker leans amber (exposure building), and an
    // inducer leans it teal (clearance speeding)
    const liverTint =
      this.interaction === "inhibited"
        ? 0xc98a3a
        : this.interaction === "induced"
          ? C.cool
          : C.hot
    for (const o of this.organMarkers) {
      if (o.isKidney) {
        const elimRate = this.dose > 0 ? pk.eliminated / this.dose : 0
        o.marker.glow(clamp01(0.3 + elimRate), C.cool)
        if (elimRate > 0.2 && elimRate < 0.75) this.gate.fire(this.mgr, "kidney", 650, 2200)
      } else {
        o.marker.glow(clamp01(tissueFrac * 1.2), liverTint)
        if (tissueFrac > 0.15) this.gate.fire(this.mgr, o.sid === "liver" ? "liver" : o.sid, 700, 2600)
      }
    }
  }

  dispose() {
    this.beads.dispose()
    for (const o of this.organMarkers) o.marker.dispose()
  }
}

/* ============================================================
 * The registry — one spec per feature, first match wins
 * ============================================================ */

export const LAB_OVERLAYS: LabOverlaySpec[] = [
  {
    id: "renal-clearance",
    matchTopics: ["renal-clearance"],
    build: (ctx) => new RenalClearanceOverlay(ctx),
  },
  {
    id: "sarcomere",
    matchTopics: ["sarcomere-length-tension", "force-velocity-power", "muscle-contraction"],
    build: (ctx) => new SarcomereOverlay(ctx),
  },
  {
    id: "gi-motility",
    matchTopics: ["digestion-transit"],
    build: (ctx) => new GiMotilityOverlay(ctx),
  },
  {
    id: "endocrine-circadian",
    matchTopics: ["endocrine-feedback", "sleep-circadian"],
    build: (ctx) => new EndocrineCircadianOverlay(ctx),
  },
  {
    id: "surfactant",
    matchTopics: ["surfactant-compliance"],
    build: (ctx) => new SurfactantOverlay(ctx),
  },
  {
    id: "cardiac-electro",
    matchTopics: ["cardiac-cycle", "hemodynamics-lab"],
    build: (ctx) => new CardiacElectroOverlay(ctx),
  },
  {
    id: "synaptic",
    matchTopics: ["synaptic-transmission"],
    build: (ctx) => new SynapticOverlay(ctx),
  },
  {
    id: "thermo",
    matchTopics: ["thermoregulation"],
    build: (ctx) => new ThermoOverlay(ctx),
  },
  {
    id: "pk",
    matchTopics: ["ans-pharmacology"],
    build: (ctx) => new PkOverlay(ctx),
  },
]
