import * as THREE from 'three'

/**
 * Particle flows for physiology sims — particles ride landmark-based splines.
 * Oxygenation is color-coded with teaching hues: crimson = oxygenated arterial
 * blood, deep cobalt = deoxygenated venous blood, and pulmonary-flow
 * particles flip hue as they pass the lungs (the oxygen pick-up beat).
 *
 * Cardiovascular flows are PULSATILE: while a cardiac rhythm is armed
 * (setCardiac), the along-curve speed rides the cardiac cycle — a systolic
 * ejection burst followed by a diastolic lull — so the particle train visibly
 * speeds up with each beat, exactly the way pressure waves travel.
 *
 * Enzyme flows (pancreatic labs) model zymogen secretion: particles leave the
 * pancreas as inactive zymogen gold and activate — hue flipping to active
 * teal — through the duodenal window, gated by the live pH-dependent
 * activation level (setActivation) the lab's pH curve computes.
 */

export type FlowColor = 'arterial' | 'venous' | 'mixed' | 'filtrate' | 'air' | 'impulse' | 'enzyme'

export type FlowKind = 'venous-to-heart' | 'pulmonary' | 'systemic' | 'filtrate' | 'air' | 'chyme' | 'impulse' | 'enzyme'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

interface PathSpec {
  kind: FlowKind
}

/** One stop of a live-scene flow route: the structure id to thread, with an
 *  optional LATERALITY hint — ±1 keeps only the left/right half of a paired
 *  mesh (femoral arteries, arm vessels…) so the particle train rides ONE
 *  limb instead of the merged midline. */
export interface FlowRouteStop {
  sid: string
  side?: -1 | 1
}

/** Live-scene flow routes: for every flow kind, the ordered structures the
 *  particle train threads, per curve variant. The routes are resolved
 *  against the LIVE scene's own meshes (SceneManager.buildFlowCurves) so the
 *  particles ride the real BodyParts3D vessels at their true coordinates —
 *  the hardcoded procedural paths below are only the offline fallback. */
export const FLOW_ROUTES: Record<FlowKind, FlowRouteStop[][]> = {
  systemic: [
    // the left-leg loop: LV → aorta → left femoral/tibial arteries → the
    // left saphenous/femoral veins → the IVC → the right atrium
    [
      { sid: 'left-ventricle' },
      { sid: 'aortic-valve' },
      { sid: 'aorta' },
      { sid: 'femoral-artery', side: -1 },
      { sid: 'tibial-artery', side: -1 },
      { sid: 'great-saphenous-vein', side: -1 },
      { sid: 'femoral-vein', side: -1 },
      { sid: 'inferior-vena-cava' },
      { sid: 'right-atrium' },
    ],
    // the right-arm loop: LV → aorta → the right subclavian/brachial/radial →
    // the right superficial veins → the subclavian vein → the SVC → the RA
    [
      { sid: 'left-ventricle' },
      { sid: 'aortic-valve' },
      { sid: 'aorta' },
      { sid: 'subclavian-artery', side: 1 },
      { sid: 'brachial-artery', side: 1 },
      { sid: 'radial-artery', side: 1 },
      { sid: 'superficial-arm-veins', side: 1 },
      { sid: 'subclavian-vein', side: 1 },
      { sid: 'superior-vena-cava' },
      { sid: 'right-atrium' },
    ],
  ],
  'venous-to-heart': [
    // the left leg: the great saphenous → the femoral vein → the IVC → the RA
    [
      { sid: 'great-saphenous-vein', side: -1 },
      { sid: 'femoral-vein', side: -1 },
      { sid: 'inferior-vena-cava' },
      { sid: 'right-atrium' },
    ],
    // the right arm: the superficial veins → the subclavian → the SVC → the RA
    [
      { sid: 'superficial-arm-veins', side: 1 },
      { sid: 'subclavian-vein', side: 1 },
      { sid: 'superior-vena-cava' },
      { sid: 'right-atrium' },
    ],
  ],
  pulmonary: [
    // RV → the pulmonary valve/trunk → the lung arc (no lung mesh rides the
    // cardiovascular bundle — the arc is synthesized) → the LA
    [
      { sid: 'right-ventricle' },
      { sid: 'pulmonary-valve' },
      { sid: 'pulmonary-trunk' },
      { sid: 'left-atrium' },
    ],
    [
      { sid: 'right-ventricle' },
      { sid: 'pulmonary-valve' },
      { sid: 'pulmonary-trunk' },
      { sid: 'left-atrium' },
    ],
  ],
  filtrate: [
    // the macro nephron overlay: glomerulus → PCT → loop → DCT → the duct
    [
      { sid: 'glomerulus' },
      { sid: 'bowman-capsule' },
      { sid: 'proximal-tubule' },
      { sid: 'loop-of-henle' },
      { sid: 'distal-tubule' },
      { sid: 'collecting-duct' },
    ],
  ],
  air: [
    // the left airway: nose → pharynx → larynx → trachea → the left lung
    [
      { sid: 'nasal-cavity' },
      { sid: 'pharynx' },
      { sid: 'larynx' },
      { sid: 'trachea' },
      { sid: 'bronchi', side: -1 },
      { sid: 'lungs', side: -1 },
    ],
    [
      { sid: 'nasal-cavity' },
      { sid: 'pharynx' },
      { sid: 'larynx' },
      { sid: 'trachea' },
      { sid: 'bronchi', side: 1 },
      { sid: 'lungs', side: 1 },
    ],
  ],
  chyme: [
    // stomach → duodenum → small bowel → the colon frame → rectum
    [
      { sid: 'stomach' },
      { sid: 'duodenum' },
      { sid: 'small-intestine' },
      { sid: 'ascending-colon' },
      { sid: 'transverse-colon' },
      { sid: 'descending-colon' },
      { sid: 'rectum' },
    ],
  ],
  impulse: [
    // down the cord then out the left sciatic
    [
      { sid: 'spinal-cord' },
      { sid: 'sciatic-nerve', side: -1 },
    ],
    // down the cord then out the right arm's median nerve
    [
      { sid: 'spinal-cord' },
      { sid: 'brachial-plexus', side: 1 },
      { sid: 'median-nerve', side: 1 },
    ],
  ],
  enzyme: [
    // pancreas → duodenum → the proximal jejunum (the activation window)
    [
      { sid: 'pancreas' },
      { sid: 'duodenum' },
      { sid: 'small-intestine' },
    ],
  ],
}

function buildPaths(kind: PathSpec['kind']): THREE.CatmullRomCurve3[] {
  switch (kind) {
    case 'systemic': // heart -> aorta -> body (legs+arms) and back is venous
      return [
        new THREE.CatmullRomCurve3([
          V(4, 360, 14), V(8, 374, 10), V(-2, 374, 0), V(-4, 340, -6), V(-6, 300, -8), V(-4, 262, -8),
          V(-14, 246, 16), V(-19, 200, 12), V(-18, 160, 10), V(-17, 60, 2), V(-10, 44, 22), V(8, 150, 16),
          V(10, 240, 18), V(8, 300, -8), V(10, 356, 16),
        ]),
        new THREE.CatmullRomCurve3([
          V(4, 360, 14), V(8, 374, 10), V(-4, 352, -6), V(-6, 262, -8),
          V(14, 246, 16), V(45, 330, 8), V(47, 262, 13), V(46, 230, 13),
          V(46, 290, 13), V(44, 356, 8), V(34, 378, 12), V(10, 384, 16), V(-22, 372, 16), V(-8, 392, 14), V(10, 356, 16),
        ]),
      ]
    case 'pulmonary': // RV -> lungs -> LA
      return [
        new THREE.CatmullRomCurve3([
          V(-12, 350, 24), V(-10, 376, 14), V(-2, 380, 10), V(-14, 378, 12),
          V(-30, 370, 10), V(-36, 352, 8), V(-26, 330, 8), V(-14, 340, 14), V(6, 352, 22), V(16, 342, 21),
        ]),
        new THREE.CatmullRomCurve3([
          V(-12, 350, 24), V(-10, 376, 14), V(4, 380, 8), V(14, 378, 12),
          V(30, 370, 10), V(36, 352, 8), V(26, 330, 8), V(14, 340, 14), V(6, 352, 22), V(16, 342, 21),
        ]),
      ]
    case 'venous-to-heart': // body -> SVC/IVC -> RA
      return [
        new THREE.CatmullRomCurve3([
          V(-17, 60, 4), V(-18, 160, 12), V(-19, 200, 12), V(-14, 244, 16),
          V(8, 280, -8), V(8, 320, -10), V(10, 350, 16), V(-16, 360, 20), V(-20, 372, 16),
        ]),
        new THREE.CatmullRomCurve3([
          V(46, 230, 14), V(47, 290, 13), V(45, 356, 8), V(20, 380, 14),
          V(-8, 384, 14), V(-22, 372, 16), V(-16, 360, 20), V(-20, 372, 16),
        ]),
      ]
    case 'filtrate': // glomerulus -> PCT -> loop -> DCT -> CD -> out (beside kidney)
      // coordinates track the macro nephron built in three/builders/urinary.ts
      // (base −40,300,6: PCT to −22,297,11 · loop bottom −13,272,8 · DCT back
      // to −28,305,10 · collecting duct rising to its tip at −32,326,6)
      return [
        new THREE.CatmullRomCurve3([
          V(-42, 301, 7), V(-34, 297, 9), V(-24, 296, 10), V(-18, 295, 10),
          V(-15, 276, 9), V(-13, 272, 8), V(-15, 276, 6), V(-16, 297, 8),
          V(-20, 301, 9), V(-28, 304, 10), V(-30, 313, 8), V(-31, 320, 7), V(-32, 326, 6),
        ]),
      ]
    case 'air': // nose -> trachea -> bronchi -> alveoli (both lungs)
      return [
        new THREE.CatmullRomCurve3([
          V(0, 428, 30), V(0, 416, 24), V(0, 400, 22), V(0, 376, 20), V(0, 352, 14),
          V(-10, 344, 10), V(-22, 342, 10), V(-30, 340, 14),
        ]),
        new THREE.CatmullRomCurve3([
          V(0, 428, 30), V(0, 416, 24), V(0, 400, 22), V(0, 376, 20), V(0, 352, 14),
          V(10, 344, 10), V(22, 342, 10), V(30, 340, 14),
        ]),
      ]
    case 'chyme': // stomach -> duodenum -> jejunum coil -> colon frame -> rectum
      return [
        new THREE.CatmullRomCurve3([
          V(6, 330, 24), V(16, 320, 22), V(8, 308, 22),
          V(14, 296, 24), V(-8, 292, 24), V(10, 284, 24), V(-12, 280, 24), V(8, 272, 24),
          V(-36, 292, 20), V(-38, 310, 20), V(-20, 322, 24), V(20, 322, 24), V(38, 310, 20),
          V(36, 288, 20), V(20, 264, 20), V(0, 240, 18), V(0, 214, 16),
        ]),
      ]
    case 'impulse': // down the spinal cord then out the sciatic + median
      return [
        new THREE.CatmullRomCurve3([
          V(0, 416, -6), V(0, 390, -20), V(0, 352, -26), V(0, 310, -27), V(0, 230, -20),
          V(-12, 232, -18), V(-17, 200, -16), V(-19, 160, -14), V(-18, 134, -10),
        ]),
        new THREE.CatmullRomCurve3([
          V(0, 416, -6), V(0, 390, -20), V(38, 380, 8), V(46, 320, 10), V(46, 262, 13),
        ]),
      ]
    case 'enzyme': // pancreas head -> duodenal C-loop window -> proximal jejunum
      // (zymogen granules ride the secretory path; activation happens in the
      // duodenal window where bicarbonate lifts the pH off gastric acid)
      return [
        new THREE.CatmullRomCurve3([
          V(-2, 322, 16), V(6, 318, 22), V(14, 306, 24), V(8, 300, 22), V(16, 300, 24),
          V(-6, 296, 24), V(10, 290, 24), V(-10, 286, 24), V(8, 278, 24), V(-4, 272, 22),
        ]),
      ]
  }
}

/** Teaching palette — crimson arterial blood, deep cobalt venous blood. */
const COLORS: Record<FlowColor, number> = {
  arterial: 0xb03038,
  venous: 0x2c4b7c,
  mixed: 0x8a6fae,
  filtrate: 0xe3c34d,
  air: 0x9fd8d2,
  impulse: 0xe3c34d,
  enzyme: 0xd9a441,
}

/** The shared soft round sprite — particles render as luminous beads instead
 *  of flat squares (generated once, cached on the module). */
let spriteTexture: THREE.Texture | null = null
function makeSpriteTexture(): THREE.Texture {
  if (spriteTexture) return spriteTexture
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.4, 'rgba(255,255,255,0.95)')
  grad.addColorStop(0.75, 'rgba(255,255,255,0.28)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  spriteTexture = new THREE.CanvasTexture(canvas)
  spriteTexture.colorSpace = THREE.SRGBColorSpace
  return spriteTexture
}

/** The systolic ejection profile — one beat's normalized flow wave: a fast
 *  ejection bump through the first ~35% of the cycle (systole), decaying
 *  into the diastolic near-lull for the rest of the beat. */
function systolicBurst(phase: number): number {
  if (phase >= 0.35) return 0
  // raised-cosine ejection, peaking at ~12% into the beat
  const t = phase / 0.35
  const bump = 0.5 * (1 - Math.cos(Math.PI * Math.min(1, t * 1.6)))
  return bump * (1 - Math.max(0, (phase - 0.12) / 0.23) * 0.35)
}

/** The diagonal span of a curve set — the anatomy scale the beads must
 *  render at (see ParticleFlow.fitBeadSize, WIG-02). */
function flowSpanOf(curves: THREE.CatmullRomCurve3[]): number {
  const box = new THREE.Box3()
  const v = new THREE.Vector3()
  for (const c of curves) {
    for (let i = 0; i <= 8; i++) box.expandByPoint(c.getPointAt(i / 8, v))
  }
  return box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length()
}

export interface FlowOptions {
  kind: FlowKind
  color: FlowColor
  count?: number
  size?: number
  speed?: number // loops per second
  /** externally built curves — the LIVE scene's own vessels (see
   *  SceneManager.buildFlowCurves). Absent → the procedural fallback paths. */
  curves?: THREE.CatmullRomCurve3[]
  /** live re-arming: called at most twice a second during update(); when it
   *  returns non-null curves the riding set swaps — the flow re-targets the
   *  live vessels whenever the scene swaps (procedural → real mesh) without
   *  any page-level wiring. */
  curveProvider?: () => THREE.CatmullRomCurve3[] | null
}

/**
 * A set of particles riding one flow kind. Attach via SceneManager.attach().
 */
export class ParticleFlow {
  readonly object3d: THREE.Points
  private curves: THREE.CatmullRomCurve3[]
  private offsets: number[]
  private n: number
  private speed: number
  private t = 0
  private active = true
  /** cardiac rhythm (bpm) — null disarms the pulsatile modulation. */
  private bpm: number | null = null
  /** ejection strength (stroke-volume factor, ~0.6..1.6). */
  private beatStrength = 1
  /** phase 0..1 through the CURRENT beat. */
  private beatPhase = 0
  /** oxygenation flip window along the curve (null = constant hue). */
  private oxygenates = false
  /** enzyme activation gate — 0..1, the pH-dependent activation level. */
  private activation = 1
  private readonly enzyme: boolean
  private colAttr: THREE.BufferAttribute | null = null
  /** live re-arming (see FlowOptions.curveProvider) — checked at most twice a second */
  private curveProvider: (() => THREE.CatmullRomCurve3[] | null) | null = null
  private nextCurveCheck = 0
  /** a pinned bead size (FlowOptions.size) — null lets fitBeadSize adapt it. */
  private fixedSize: number | null = null

  constructor(opts: FlowOptions) {
    this.curves = opts.curves?.length ? opts.curves : buildPaths(opts.kind)
    this.curveProvider = opts.curveProvider ?? null
    this.n = opts.count ?? 26
    this.speed = opts.speed ?? 0.22
    this.enzyme = opts.kind === 'enzyme'
    // pulmonary transit flips hue in the lung capillary bed
    this.oxygenates = opts.kind === 'pulmonary'
    // auto-density on long routes (WIG-02): a train of 26 beads on a
    // whole-body route (span ~2500 mm) reads as a sparse dotted hint, not a
    // flow — densify up to 60 riders on the long circuits; the count is
    // fixed once the buffers exist, so it only adapts at construction
    const span = flowSpanOf(this.curves)
    if (opts.count == null) this.n = Math.round(THREE.MathUtils.clamp(span / 55, 26, 60))
    // the beads' own material size — opts.size pins it; otherwise it rides
    // the flow's anatomy scale (see fitBeadSize)
    this.fixedSize = opts.size ?? null
    const pos = new Float32Array(this.n * 3)
    const col = new Float32Array(this.n * 3)
    const c = new THREE.Color(COLORS[opts.color])
    for (let i = 0; i < this.n; i++) {
      col[i * 3] = c.r
      col[i * 3 + 1] = c.g
      col[i * 3 + 2] = c.b
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    this.colAttr = geo.getAttribute('color') as THREE.BufferAttribute
    const mat = new THREE.PointsMaterial({
      size: opts.size ?? 6.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      sizeAttenuation: true,
      // the beads ride the vessel CENTERLINES — inside the opaque vessel
      // tubes. With depth testing on, the vessel walls occlude every bead
      // and the flow renders but is never SEEN (the "blood flow not
      // visible / not working" defect, WIG-02): the bead train renders
      // LATE and skips the depth test so the circulation reads THROUGH the
      // body, the classic glowing-through teaching flow.
      depthTest: false,
      depthWrite: false,
      // the soft round sprite — luminous beads instead of flat squares
      map: makeSpriteTexture(),
      alphaTest: 0.08,
    })
    this.object3d = new THREE.Points(geo, mat)
    // draw the flow over the anatomy, after every opaque surface
    this.object3d.renderOrder = 999
    this.offsets = Array.from({ length: this.n }, (_, i) => (i / this.n) % 1)
    this.fitBeadSize()
    this.update(0)
  }

  /** Fit the bead size to the flow's own anatomy scale (WIG-02): the
   *  whole-body circuits (systemic, venous return) thread routes that span
   *  ~1400 mm of real-mesh space — a 6.5-unit bead at that framing distance
   *  renders ~2 px as a dim gray smudge and the blood flow is effectively
   *  INVISIBLE, which read as "the flow animation is not working". The bead
   *  diameter rides ~1.5% of the route span (≈ 20 mm on a whole-body route
   *  — a bead the width of the vessel it rides), a nephron-scale flow keeps
   *  its small beads, and the fit re-runs whenever the live re-arm swaps the
   *  curves (procedural fallback → real mesh). */
  private fitBeadSize() {
    if (this.fixedSize != null) return
    const span = flowSpanOf(this.curves)
    const mat = this.object3d.material as THREE.PointsMaterial
    mat.size = THREE.MathUtils.clamp(span * 0.015, 6.5, 24)
  }

  setActive(b: boolean) {
    this.active = b
    this.object3d.visible = b
  }

  setSpeed(loopsPerSec: number) {
    this.speed = loopsPerSec
  }

  /** Arm the pulsatile cardiac modulation — bpm null disarms it; the
   *  strength factor scales the systolic burst (couple it to stroke
   *  volume so a 40 mL hemorrhage visibly thins the pulse wave). */
  setCardiac(bpm: number | null, strength = 1) {
    this.bpm = bpm != null && bpm > 0 ? bpm : null
    this.beatStrength = Math.max(0.4, Math.min(1.8, strength))
  }

  /** Set the enzyme activation level (0..1) — the pH-dependent gate the
   *  duodenal activation curve computes; 1 keeps the full classic flip. */
  setActivation(a: number) {
    this.activation = Math.max(0, Math.min(1, a))
  }

  update(dt: number) {
    if (!this.active) return
    // the live-curve re-arm: at most twice a second, ask the provider for
    // the scene's current curves — the procedural → real-mesh upgrade swaps
    // the particle train onto the real vessels without a page-side trigger
    if (this.curveProvider && performance.now() >= this.nextCurveCheck) {
      this.nextCurveCheck = performance.now() + 500
      const fresh = this.curveProvider()
      if (fresh && fresh.length > 0 && fresh !== this.curves) {
        // riders map to curves by index modulo — a changed curve count simply
        // redistributes them; no offset re-normalization is needed
        this.curves = fresh
        // the swapped curves may live at a different anatomy scale — refit
        // the beads so they stay visible on the new route (WIG-02)
        this.fitBeadSize()
      }
    }
    // the along-curve advance: constant base speed, and while a cardiac
    // rhythm is armed the systolic ejection burst rides on top — particles
    // surge with every beat and coast through diastole
    let scale = 1
    if (this.bpm != null) {
      const beat = 60 / this.bpm
      this.beatPhase = (this.beatPhase + dt / beat) % 1
      scale = 0.55 + 1.65 * systolicBurst(this.beatPhase) * this.beatStrength
    }
    this.t += dt * this.speed * scale
    const posAttr = this.object3d.geometry.getAttribute('position') as THREE.BufferAttribute
    const colAttr = this.colAttr
    const arterial = new THREE.Color(COLORS.arterial)
    const venous = new THREE.Color(COLORS.venous)
    const enzymeBase = new THREE.Color(COLORS.enzyme)
    const enzymeActive = new THREE.Color(0x2fb3a3)
    for (let i = 0; i < this.n; i++) {
      const curve = this.curves[i % this.curves.length]
      const u = (this.offsets[i] + this.t) % 1
      const p = curve.getPointAt(u)
      posAttr.setXYZ(i, p.x, p.y, p.z)
      // per-particle hue: the oxygen pick-up flip in the lung bed, or the
      // zymogen→active-enzyme flip through the duodenal window
      if (colAttr) {
        if (this.oxygenates) {
          // cobalt until ~55% of the transit, flipping to crimson through
          // the lung capillary bed — the oxygen pick-up teaching beat
          const mix = THREE.MathUtils.smoothstep(u, 0.5, 0.68)
          const c = venous.clone().lerp(arterial, mix)
          colAttr.setXYZ(i, c.r, c.g, c.b)
        } else if (this.enzyme) {
          // zymogen gold through the duct; the duodenal window (0.35..0.6)
          // activates it — the flip's reach scales with the pH-driven
          // activation level; below it, granules ride on inactive
          const gate = this.activation
          const mix = THREE.MathUtils.smoothstep(u, 0.35, 0.35 + 0.3 * gate) * gate
          const c = enzymeBase.clone().lerp(enzymeActive, mix)
          colAttr.setXYZ(i, c.r, c.g, c.b)
        }
      }
    }
    posAttr.needsUpdate = true
    if (colAttr && (this.oxygenates || this.enzyme)) colAttr.needsUpdate = true
  }
}

/** Convenience: a small rAF driver for a set of flows. */
export class FlowClock {
  private flows: ParticleFlow[] = []
  private raf = 0
  private last = performance.now()
  private running = false

  add(f: ParticleFlow) {
    this.flows.push(f)
    return this
  }

  /** Retire one flow (a step whose flow kind changed rebuilds its train) —
   *  the rider stops ticking with this clock; its own object3d disposal is
   *  the caller's business (it may still be attached to the scene host). */
  remove(f: ParticleFlow) {
    const idx = this.flows.indexOf(f)
    if (idx >= 0) this.flows.splice(idx, 1)
    return this
  }

  start() {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    const tick = () => {
      if (!this.running) return
      const now = performance.now()
      const dt = Math.min(0.05, (now - this.last) / 1000)
      this.last = now
      for (const f of this.flows) f.update(dt)
      this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  /** hold the particle train with the timeline — Pause freezes the flow
   *  mid-beat instead of letting the beats run on wall-clock time. */
  pause() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  /** resume — the beat phase survives the hold, so playback continues
   *  smoothly from the frozen instant without a reset or flicker. */
  resume() {
    this.start()
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }
}
