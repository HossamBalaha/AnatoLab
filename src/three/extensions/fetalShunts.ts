import * as THREE from 'three'
import { ParticleFlow } from '../../physiology-engine/flows'
import { registerClipMaterial, tissueMaterial } from '../materials'
import { tube } from '../toolkit'
import { detachFromScene, disposeGeometries, type AtlasExtension } from './atlasExtensions'
import type { SceneManager } from '../scene/SceneManager'

/**
 * fetalShunts.ts — FETAL-3D, the fetal-circulation shunt animator.
 *
 * Two bead trains ride hand-authored routes through the fetal heart at the
 * body-space seats the cardiovascular builder authors against (see
 * builders/cardiovascular.ts): the LEFT stream (crimson — the oxygenated
 * placental blood crossing the foramen ovale to the left heart) and the
 * RIGHT stream (cobalt — the right-sided share sliding through the ductus
 * arteriosus past the high-resistance lungs, then home through the umbilical
 * arteries). The three shunt structures themselves pulse on every arm so
 * the foramen ovale, the ductus arteriosus and the ductus venosus read even
 * before the beads arrive.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/* ── the heart and great-vessel anchors (the cardiovascular frame) ────── */
const RA_C = V3(-13, 362, 14) // right atrium center
const LA_C = V3(14, 363, 10) // left atrium center
const AV_RING = V3(2, 361, 23) // aortic valve — the LVOT root
const PV_RING = V3(7, 363, 25) // pulmonary valve — the RVOT root
const ARCH_APEX = V3(1, 381, 4) // the aortic arch's top
const AORTA_BIFURC = V3(0, 246, -8) // the aorta's L4 bifurcation
const PLACENTA = V3(0, 232, 58) // the teaching placenta seat, front of the womb
const UMBILICUS = V3(0, 256, 30) // the navel — the cord's insertion
const DESC_AORTA = V3(4, 340, -7) // the descending aorta at the DA's landing

/** The LEFT stream — the oxygenated route: placenta → umbilical vein →
 *  ductus venosus → IVC → right atrium → foramen ovale → left atrium →
 *  left ventricle → ascending aorta toward the brain. */
function leftStreamCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    PLACENTA,
    V3(0, 244, 42),
    UMBILICUS,
    V3(-2, 268, 24),
    V3(-7, 286, 20),
    V3(-12, 302, 18),
    // the ductus venosus — the liver bypass
    V3(-10, 316, 10),
    V3(-9, 332, 4),
    // the IVC ascent
    V3(-10, 346, 2),
    V3(-11, 357, 11),
    // the right atrium, then across the atrial septum
    RA_C,
    V3(0, 362, 15),
    LA_C,
    // the left heart
    V3(6, 356, 20),
    V3(4, 348, 21),
    AV_RING,
    V3(2, 372, 14),
    ARCH_APEX,
    V3(3, 374, -4),
  ])
}

/** The RIGHT stream — the right-sided share: right atrium → right
 *  ventricle → pulmonary trunk → ductus arteriosus → descending aorta →
 *  the iliac turn → the umbilical arteries home to the placenta. */
function rightStreamCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    RA_C,
    V3(-4, 356, 23),
    V3(2, 348, 23),
    V3(4, 356, 25),
    // the RVOT and the pulmonary trunk
    PV_RING,
    V3(5, 372, 19),
    V3(2, 376, 12),
    // the ductus arteriosus — the slide past the lungs
    V3(6, 372, 5),
    V3(5, 356, -4),
    DESC_AORTA,
    V3(4, 300, -8),
    V3(3, 262, -8),
    AORTA_BIFURC,
    // the iliac turn and the umbilical arteries
    V3(6, 236, -2),
    V3(10, 228, 3),
    V3(8, 226, 14),
    V3(4, 230, 34),
    PLACENTA,
  ])
}

/** Translucent guide materials for the shunt anatomy — vein blue and
 *  artery red at glass opacity so the routes read even while the trains
 *  are paused under reduced motion. */
let veinGuide: THREE.MeshStandardMaterial | null = null
let arteryGuide: THREE.MeshStandardMaterial | null = null
function veinGuideMaterial(): THREE.MeshStandardMaterial {
  if (veinGuide) return veinGuide
  const mat = tissueMaterial('vein').clone()
  mat.transparent = true
  mat.opacity = 0.5
  registerClipMaterial(mat)
  veinGuide = mat
  return mat
}
function arteryGuideMaterial(): THREE.MeshStandardMaterial {
  if (arteryGuide) return arteryGuide
  const mat = tissueMaterial('artery').clone()
  mat.transparent = true
  mat.opacity = 0.5
  registerClipMaterial(mat)
  arteryGuide = mat
  return mat
}

/** A thin guide tube over one of the shunt routes. */
function guide(pts: THREE.Vector3[], radius: number, mat: THREE.Material): THREE.Mesh {
  const mesh = tube(pts, radius, 'vein', { tubular: 36 })
  mesh.material = mat
  return mesh
}

/** The three fetal shunts — pulsed whenever the animator (re)arms. */
const SHUNT_SIDS = ['foramen-ovale', 'ductus-arteriosus', 'ductus-venosus'] as const

/* ── FETAL-FLOW: the per-segment hemodynamic calibration ────────────────
 * The bead trains' speeds are CALIBRATED TO CALIBER CLASSES, not to any
 * measured fetal Doppler trace: the ductus arteriosus is the widest shunt
 * (~1 cm at term) so its train rides a high-flow comfortable pace, the
 * foramen ovale's ~0.5 cm orifice carries a moderate share, and the narrow
 * ductus venosus produces the FASTEST linear velocity in the circuit. The
 * multipliers are honest relative speeds; every m/s readout the panel
 * shows is an illustrative teaching figure, plainly labelled as such. */
export interface FetalFlowSegment {
  /** the fetal-circuit segment id (also the i18n key stem below) */
  segment: string
  /** the documented caliber class in millimetres at term */
  caliberMm: number
  /** the relative bead-speed multiplier the class earns */
  speedMult: number
  /** the illustrative linear-velocity readout in m/s the panel shows */
  readoutMps: number
  /** the i18n key of the honest one-line class note */
  noteKey: string
}

/** The per-segment flow calibration — the caliber classes every speed and
 *  readout derives from (documented term-fetus dimensions). */
export const FETAL_FLOW_CALIBRATION: Record<string, FetalFlowSegment> = {
  'ductus-venosus': {
    segment: 'ductus-venosus',
    // the narrowest channel of the circuit — the fastest linear velocity
    caliberMm: 2,
    speedMult: 1.35,
    readoutMps: 0.65,
    noteKey: 'atlas.fetalFlow.ductus-venosus',
  },
  'foramen-ovale': {
    segment: 'foramen-ovale',
    // the atrial septal flap valve — a moderate orifice near ~0.5 cm
    caliberMm: 5,
    speedMult: 1.2,
    readoutMps: 0.45,
    noteKey: 'atlas.fetalFlow.foramen-ovale',
  },
  'ductus-arteriosus': {
    segment: 'ductus-arteriosus',
    // the widest shunt (~1 cm at term) — the high-flow bypass
    caliberMm: 10,
    speedMult: 1.0,
    readoutMps: 0.9,
    noteKey: 'atlas.fetalFlow.ductus-arteriosus',
  },
  'umbilical-vein': {
    segment: 'umbilical-vein',
    // the large low-resistance placental inflow — a slow, steady drift
    caliberMm: 6,
    speedMult: 0.85,
    readoutMps: 0.2,
    noteKey: 'atlas.fetalFlow.umbilical-vein',
  },
}

/** One fetal-circuit stream the validation reads. */
export interface FetalFlowStream {
  /** the stream id — its signature segment key in the calibration */
  id: string
  /** the bead count riding the stream */
  count: number
  /** the stream's live speed in loops per second */
  speed: number
}

/** One per-segment flow readout — the bead rate and the honest illustrative
 *  linear-velocity figure the panel shows. */
export interface FetalFlowReadout {
  segment: string
  /** how many beads pass a fixed point per second (count × loops/second) */
  beadsPerSecond: number
  /** the i18n key the panel renders (carries the honest class note) */
  readout: string
  /** the illustrative m/s figure interpolated into the readout */
  readoutMps: number
}

/** Validate the fetal flow: map the live streams onto their signature
 *  segments and derive each segment's bead rate and readout — a pure pass
 *  with no three.js state, so the tests exercise it directly. */
export function ValidateFetalFlow(streams: FetalFlowStream[]): FetalFlowReadout[] {
  const out: FetalFlowReadout[] = []
  for (const stream of streams) {
    const segment = FETAL_FLOW_CALIBRATION[stream.id]
    if (!segment) continue
    out.push({
      segment: segment.segment,
      beadsPerSecond: stream.count * stream.speed,
      readout: segment.noteKey,
      readoutMps: segment.readoutMps,
    })
  }
  return out
}

/** The flow readouts for the animator's own two streams — the panel calls
 *  this while the overlay is armed (or before it mounts); the speeds are
 *  the same calibrated values the ParticleFlow trains ride. */
export function GetFetalFlowInfo(): FetalFlowReadout[] {
  return ValidateFetalFlow(
    Object.values(FETAL_FLOW_CALIBRATION).map((segment) => ({
      id: segment.segment,
      count: 34,
      speed: BASE_FLOW_SPEED * segment.speedMult,
    })),
  )
}

/** The resting bead pace — the calibration multipliers scale it. */
const BASE_FLOW_SPEED = 0.12

/** The fetal-shunt overlay extension: two ParticleFlow trains over the
 *  authored routes plus translucent guide anatomy (the cord, the shunts and
 *  a small placenta seat). Under reduced motion the trains hold still
 *  (speed 0) while the guides keep the route legible. */
export class FetalShuntsExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  private readonly left: ParticleFlow
  private readonly right: ParticleFlow
  /** the calibrated per-stream bead speeds (caliber-class multipliers over
   *  the resting pace — see FETAL_FLOW_CALIBRATION) */
  private readonly leftSpeed = BASE_FLOW_SPEED * FETAL_FLOW_CALIBRATION['ductus-venosus']!.speedMult
  private readonly rightSpeed = BASE_FLOW_SPEED * FETAL_FLOW_CALIBRATION['ductus-arteriosus']!.speedMult

  constructor() {
    this.object3d.name = 'al-fetal-shunts'
    // the oxygenated left stream — crimson arterial beads riding the narrow
    // ductus venosus, the circuit's fastest linear-velocity class
    this.left = new ParticleFlow({
      kind: 'systemic',
      color: 'arterial',
      count: 34,
      speed: this.leftSpeed,
      curves: [leftStreamCurve()],
    })
    // the right-sided share — deep cobalt venous beads riding the wide
    // ductus arteriosus, the high-flow class
    this.right = new ParticleFlow({
      kind: 'systemic',
      color: 'venous',
      count: 34,
      speed: this.rightSpeed,
      curves: [rightStreamCurve()],
    })
    this.object3d.add(this.left.object3d, this.right.object3d)
    // the guide anatomy: the cord, the ductus venosus and the ductus
    // arteriosus, and the placenta seat at the end of the circuit
    this.object3d.add(
      guide(
        [PLACENTA, V3(0, 244, 42), UMBILICUS, V3(-2, 268, 24), V3(-7, 286, 20), V3(-12, 302, 18)],
        2.6,
        veinGuideMaterial(),
      ),
    )
    this.object3d.add(
      guide([V3(-12, 302, 18), V3(-10, 316, 10), V3(-9, 332, 4), V3(-10, 346, 2), V3(-11, 357, 11)], 2.2, veinGuideMaterial()),
    )
    this.object3d.add(
      guide([V3(2, 376, 12), V3(6, 372, 5), V3(5, 356, -4), DESC_AORTA], 2, arteryGuideMaterial()),
    )
    this.object3d.add(
      guide([AORTA_BIFURC, V3(6, 236, -2), V3(10, 228, 3), V3(8, 226, 14), V3(4, 230, 34), PLACENTA], 1.8, arteryGuideMaterial()),
    )
    // the placenta seat — a flat disc the trains start and end at
    const placenta = new THREE.Mesh(new THREE.SphereGeometry(10, 20, 14), veinGuideMaterial())
    placenta.scale.set(1.25, 1, 0.38)
    placenta.position.copy(PLACENTA).add(V3(0, 0, 3))
    this.object3d.add(placenta)
  }

  /** Hold or resume the bead trains (reduced motion parks them in place). */
  setStatic(park: boolean): void {
    this.left.setSpeed(park ? 0 : this.leftSpeed)
    this.right.setSpeed(park ? 0 : this.rightSpeed)
  }

  update(dt: number): void {
    this.left.update(dt)
    this.right.update(dt)
  }

  rearm(mgr: SceneManager | null): void {
    // the three shunt structures carry a long teaching pulse — the fetal
    // bypasses must read before any bead arrives
    for (const sid of SHUNT_SIDS) mgr?.pulse(sid, 2400)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
  }
}
