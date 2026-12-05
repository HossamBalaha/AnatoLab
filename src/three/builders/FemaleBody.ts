import * as THREE from 'three'

/**
 * FemaleBody.ts — turns the male real-mesh body clone into a
 * female-proportioned body (Task 9 round 3).
 *
 * The BodyParts3D bundles ship male geometry only, so the previous "female
 * model" was the male body duplicated verbatim with the female organs stuck
 * on — externally it read as a male figure. This module applies the classic
 * sexual-dimorphism warp to the clone's own deep-copied geometry (the male
 * body's geometry stays untouched):
 *
 *  - overall height × 0.945 (avg female/male stature ratio),
 *  - a y-banded horizontal scale profile (world space, calibrated against
 *    the real whole-body mesh): narrower shoulders and waist, wider hips
 *    and thighs, slimmer neck, slightly smaller skull and feet,
 *  - a breast dome pushed out along the vertex normals on the skin mesh
 *    (front-facing vertices near the nipple line only),
 *  - a mild gluteal bulge on the skin for the side profile.
 *
 * Every cloned mesh gets the same banded warp so bones, muscles and organs
 * stay consistent with the new silhouette (nothing pokes through the skin).
 * Normals are recomputed after the warp. The warp only runs on whole-body
 * scenes (bounds height ≥ 1200 in the mm BodyParts3D space); fragment scenes
 * keep the plain clone.
 */

/** Control points of the lateral (x) scale as a function of t = height
 * fraction from the feet. Recalibrated against LIVE band measurements of
 * the warped mesh (scripts/Measure.js): the female silhouette must read
 * gynoid at a glance — shoulders ~14% narrower than the male, the waist
 * tucked in harder, the hips the widest torso band (the first cut's
 * near-equal waist/hip scales left a tubular figure the audit read as
 * male).
 */
const X_BANDS: [number, number][] = [
  [0.0, 0.96],
  [0.1, 0.95],
  [0.18, 0.92],
  [0.27, 0.945],
  [0.34, 0.99],
  [0.42, 1.02],
  [0.48, 1.05],
  [0.55, 1.065],
  [0.6, 1.09],
  [0.635, 0.85],
  [0.68, 0.87],
  [0.73, 0.92],
  [0.765, 0.92],
  [0.815, 0.83],
  [0.86, 0.89],
  [0.9, 0.95],
  [0.955, 0.93],
  [1.0, 0.93],
]

/** Anterior–posterior (z) scale profile — same idea, gentler. */
const Z_BANDS: [number, number][] = [
  [0.0, 0.97],
  [0.18, 0.95],
  [0.27, 0.96],
  [0.34, 0.99],
  [0.48, 1.0],
  [0.55, 1.01],
  [0.6, 1.02],
  [0.635, 0.91],
  [0.68, 0.945],
  [0.765, 0.95],
  [0.815, 0.92],
  [0.86, 0.92],
  [0.9, 0.945],
  [0.955, 0.94],
  [1.0, 0.94],
]

/** Female/male stature ratio. */
const HEIGHT_SCALE = 0.945

/** Genital-region flattening for the skin mesh: the male body's modeled
 *  genital mass (penis root z→201, scrotal bulk hanging to y≈560) must never
 *  survive on the female clone — the figure would read as a male body
 *  wearing female organs, exactly the "misplaced genitalia" defect.
 *  Front-facing skin vertices in the crotch band blend back toward the
 *  flattened perineum plane; the procedural vulva supplement then provides
 *  the external hint. The band is deliberately GENEROUS — the first cut
 *  (y 620–830, |x|≤55) left the low-hanging scrotal mass and the lateral
 *  shoulder of the bulge (|x| 55–60) untouched, and the squaring of an
 *  unclamped triangular weight OVERSHOT the band edges instead of fading
 *  (wy² > 1 outside |wy| ≤ 1), so the perineum read as crumpled cloth.
 *  Every weight below is a smoothstep that truly tapers to 0 at the band
 *  boundary, and the whole effect is clamped to w ≤ 1. */
const CROTCH_Y_MIN = 618
const CROTCH_Y_MAX = 900
const CROTCH_X_MAX = 58
/** The perineum plane the crotch flatten lands on (EXP-21): the old 140 sat
 *  the midline 20+ mm BEHIND the inner-thigh fronts (measured at 173–177 on
 *  the warped mesh), so the whole vulva region read sunken between the
 *  thighs — the "genital is not in the correct place" defect. 152 keeps the
 *  pudendal plane a touch behind the thigh line (the natural cleft depth)
 *  without digging a trench.
 *  REVISION (the final mesh audit): 152 still dug the trench — the measured
 *  warped-mesh midline ran 166–183 against 198–206 on the mons dome above,
 *  a 30 mm ledge the cleft could never blend into (the vulva read as a
 *  pasted fragment hanging under the mound). 172 rides the pudendal plane
 *  LEVEL with the inner-thigh fronts (173–177 warped) — the cleft's own
 *  depth now comes from the vulva supplement's labia (which crest proud of
 *  the surface in SceneManager's seat), not from a sunken skin trench. */
const CROTCH_Z_FLAT = 172

/** The smooth 0..1 core weight of the crotch band. CALIBRATED against the
 *  measured male mesh: the genital mass is a strictly MIDLINE blob
 *  (|x| ≲ 32 mm, y ≈ 655–862, proud to z ≈ 208) while the surrounding
 *  inner-thigh and groin-crease skin (|x| ≈ 45–90) already sits at
 *  z ≈ 160–175 — so the flatten is midline-only and lands a touch behind the
 *  thigh fronts (CROTCH_Z_FLAT), exactly where the female vulva rides. The
 *  first cut reached |x| ≤ 80 and targeted z ≈ 102: it dragged the
 *  inner-thigh skin ~60 mm back over adductor tips that stayed put, which
 *  re-exposed the red muscles through the groin (the very defect it was
 *  meant to remove) and dug a trench between the thighs. */
function crotchBandWeight(x: number, y: number): number {
  // vertical profile: flat 1.0 over [655, 862], smoothstep ramps of ~37 mm
  const yLo = 655
  const yHi = 862
  const ramp = 37
  let wy: number
  if (y < yLo - ramp || y > yHi + ramp) return 0
  if (y < yLo) {
    const u = (y - (yLo - ramp)) / ramp
    wy = u * u * (3 - 2 * u)
  } else if (y > yHi) {
    const u = ((yHi + ramp) - y) / ramp
    wy = u * u * (3 - 2 * u)
  } else {
    wy = 1
  }
  // lateral profile: flat 1.0 across the midline mass, ramp to the thighs
  const ax = Math.abs(x)
  const xFull = 34
  let wx: number
  if (ax <= xFull) wx = 1
  else if (ax >= CROTCH_X_MAX) return 0
  else {
    const u = (CROTCH_X_MAX - ax) / (CROTCH_X_MAX - xFull)
    wx = u * u * (3 - 2 * u)
  }
  return Math.min(1, wy * wx)
}

/** Flatten the male genital bulge on a vertex (male world frame, applied
 *  BEFORE the banded warp). Returns the adjusted z. Only geometry PROUD of
 *  the target plane moves — deeper structures (the pelvic floor, the
 *  bladder, the rectum) keep their anatomical depth. */
function flattenCrotch(x: number, y: number, z: number): number {
  if (y < CROTCH_Y_MIN || y > CROTCH_Y_MAX) return z
  if (Math.abs(x) > CROTCH_X_MAX) return z
  // only the mass proud of the perineum plane flattens; anything deeper
  // (pelvic organs, pelvic-floor muscles) must never be pulled FORWARD to
  // the plane — the old z ≥ 48 gate dragged deep geometry out through the
  // skin when the flatten was extended past the skin mesh
  if (z <= CROTCH_Z_FLAT) return z
  // depth profile: the proud mass flattens fully, with a short soft ramp
  // just above the plane so the blend into the surrounding skin stays smooth
  const wz = Math.min(1, (z - CROTCH_Z_FLAT) / 35)
  const w = crotchBandWeight(x, y) * Math.max(0, wz)
  return z - (z - CROTCH_Z_FLAT) * w
}

/** Abdominal tuck for the female silhouette: the male source body carries
 *  a prominent belly (skin z ≈ 208–227 across y ≈ 950–1230, while the
 *  chest wall rides at z ≈ 130–190) — left as-is, the female read as an
 *  overweight male torso with the breast domes lost in the belly mass.
 *  The tuck pulls the proud abdomen back toward a flatter feminine waist
 *  line (z ≈ 188), mirroring the crotch flatten: applied to EVERY mesh
 *  (depth-gated) so the underlying abdominal muscles move back with the
 *  skin and nothing pokes through. */
const BELLY_Y_MIN = 940
const BELLY_Y_MAX = 1170
const BELLY_X_MAX = 130
const BELLY_Z_FLAT = 192

/** Flatten the belly on a vertex (male world frame, BEFORE the banded
 *  warp). Only geometry proud of the waist plane moves. */
function flattenBelly(x: number, y: number, z: number): number {
  if (y < BELLY_Y_MIN || y > BELLY_Y_MAX) return z
  if (Math.abs(x) > BELLY_X_MAX) return z
  if (z <= BELLY_Z_FLAT) return z
  // smoothstep ramps: full over the belly core, fading into the chest above
  // and the hips below, and out to the flank. The upper bound stops BELOW
  // the breast band (EXP-17): the first cut ran the core to y 1200 and the
  // ramp to 1240, which pulled the lower STERNUM back ~20 mm and carved a
  // vertical crease where the flattened central strip met the un-flattened
  // flanks — the medial chest read empty and the domes sat on it like
  // discs. The belly proper (y 940–1140 male) keeps its tuck; the chest
  // wall under the breasts keeps its natural depth.
  const yCore0 = 990
  const yCore1 = 1100
  const yr = 40
  let wy: number
  if (y < yCore0 - yr || y > yCore1 + yr) return z
  if (y < yCore0) {
    const u = (y - (yCore0 - yr)) / yr
    wy = u * u * (3 - 2 * u)
  } else if (y > yCore1) {
    const u = ((yCore1 + yr) - y) / yr
    wy = u * u * (3 - 2 * u)
  } else {
    wy = 1
  }
  const ax2 = Math.abs(x)
  const xFull = 60
  let wx: number
  if (ax2 <= xFull) wx = 1
  else if (ax2 >= BELLY_X_MAX) return z
  else {
    const u = (BELLY_X_MAX - ax2) / (BELLY_X_MAX - xFull)
    wx = u * u * (3 - 2 * u)
  }
  const wz = Math.min(1, (z - BELLY_Z_FLAT) / 45)
  const w = Math.min(1, wy * wx) * Math.max(0, wz)
  return z - (z - BELLY_Z_FLAT) * w
}

/** Piecewise smoothstep interpolation through a band table. */
function bandAt(bands: [number, number][], t: number): number {
  if (t <= bands[0][0]) return bands[0][1]
  const last = bands[bands.length - 1]
  if (t >= last[0]) return last[1]
  for (let i = 1; i < bands.length; i++) {
    const [t0, v0] = bands[i - 1]
    const [t1, v1] = bands[i]
    if (t <= t1) {
      const u = (t - t0) / (t1 - t0)
      const s = u * u * (3 - 2 * u)
      return v0 + (v1 - v0) * s
    }
  }
  return last[1]
}

/** References the warp is calibrated against — all in the MALE body's world
 * space (the clone shares that space before it is re-positioned). */
export interface FemaleWarpRefs {
  /** whole-body bounds of the host scene (feet..crown) */
  bounds: THREE.Box3
  /** sternum / rib-cage / clavicle box of the host — breast anchor source */
  chestBox: THREE.Box3 | null
  /** sternum-only box — the true nipple line (4th–5th rib) sits at its
   *  lower third; the rib-cage box's bottom reaches down to the floating
   *  ribs, which once parked the breast domes at the navel (belly read) */
  sternumBox: THREE.Box3 | null
  /** true for whole-body scenes — fragment scenes skip the warp */
  wholeBody: boolean
  /** the MONS PUBIS anchor height (male frame): the pubic-symphysis line —
   *  the front-lower hip-bone vertex cluster. The mons dome must centre
   *  HERE, not on a stature fraction, which parked the mound ~40 mm low on
   *  the perineum, below the vulva cleft itself (EXP-18). Absent on hosts
   *  without hip bones → the legacy stature-fraction fallback. */
  monsY?: number
}

/** True when a scene is a whole-body layout worth sex-splitting. Two scales
 *  qualify:
 *   - real-mesh space (BodyParts3D millimetres): height ≥ 1200, or
 *   - procedural space (~470 units tall): height ≥ 330 AND the scene
 *     structurally spans the whole body — femur + tibia + skull (frontal)
 *     all present. The structural half is what the procedural hero
 *     composite needs: it stands ~436 units tall, so the pure height gate
 *     read it as a "fragment" and the dual-figure / female body model
 *     never built for it — the whole-body atlas showed ONE (male) figure
 *     while "Both"/"Female" was selected, right up until the real mesh
 *     landed (and forever, whenever the GLB stream failed and the hero
 *     stayed as the fallback). Torso/limb fragments never carry the full
 *     femur + tibia + skull triple, so they still gate out. */
export function isWholeBodyScene(
  bounds: THREE.Box3,
  hasSid?: (sid: string) => boolean,
): boolean {
  const height = bounds.max.y - bounds.min.y
  if (height >= 1200) return true
  if (height >= 330 && hasSid != null) {
    return hasSid('femur') && hasSid('tibia') && hasSid('frontal')
  }
  return false
}

export function femaleWarpRefsOf(
  bounds: THREE.Box3,
  chestBox: THREE.Box3 | null,
  sternumBox: THREE.Box3 | null = null,
  hasSid?: (sid: string) => boolean,
  monsY?: number,
): FemaleWarpRefs {
  return {
    bounds,
    chestBox,
    sternumBox,
    wholeBody: isWholeBodyScene(bounds, hasSid) && chestBox != null,
    monsY,
  }
}

/** A single breast / mons dome anchor point (world space, male frame —
 *  the anchors ride the banded warp together with the vertices they shape).
 */
interface BreastAnchor {
  x: number
  y: number
  z: number
  sigma: number
  amp: number
}

/** The full surface-anchor set of the female chest, mons and back. */
interface SurfaceAnchors {
  /** the broad dome pushes: the breast pair (anterior), the mons pubis
   *  (anterior midline) and the mild gluteal pair (posterior) — applied
   *  one-per-facing so a pair never stacks into a midline ridge */
  domes: BreastAnchor[]
  /** the tight nipple hints riding the dome apices (anterior only) */
  nipples: BreastAnchor[]
}

/** The nipple line as a fraction of the sternum height, measured DOWN from
 *  the manubrium top. The 4th–5th intercostal space (where the adult nipple
 *  rides) sits just below the sternal angle: measured on the real mesh the
 *  female sternum spans y 1095–1248 with the angle at ~1205, putting the
 *  true line at y ≈ 1165–1175 — 55% of the sternal height down from the
 *  top. The first cut's 12% parked the domes on the manubrium (y ≈ 1234,
 *  high-chest strapping) while the supplement's own 58%-of-ribcage line put
 *  ITS pair 88 mm lower at y ≈ 1147 — two breast positions at once, the
 *  exact "pasted-on" incoherence the EXP-17 redesign removes: ONE line,
 *  shared by the warp, the gland fit and the areola detail. */
export const NIPPLE_LINE_STERNUM_FRACTION = 0.55

/** Build the breast-dome + mons + nipple + glute anchor set from the
 *  male-frame boxes (the EXP-17 redesign). The breast geometry is calibrated
 *  against LIVE measurements of the warped mesh: a natural adult B/C-cup
 *  protrudes ~65–80 mm past the chest wall (the first cut's 38–52 mm domes
 *  read flat-chested once the fitted pair was tucked behind them), the
 *  nipple pair rides ≈ 190–210 mm apart, and each mound's visible radius is
 *  ≈ 100 mm — a σ of ~62 mm keeps the medial slope full (a soft cleavage
 *  valley, not the wide flat slab the old 81–90 σ painted) while the
 *  lateral skirt feathers into the axillary line.
 *
 *  EXP-21 apex compensation: the dome push displaces vertices ALONG z only —
 *  it never pulls them toward the anchor in x/y — so the sculpted apex lands
 *  where the male chest's own pectoral bulge plus the Gaussian SUMMATED.
 *  Measured on the warped real mesh: anchors at (±ax, ay) crowned at
 *  (±0.81·ax, ay − 23) — the mounds read ~20 mm close-set and low, and the
 *  areolae seated at the theoretical line rode the upper-outer SLOPE of
 *  the mounds (the "breast is not in the correct place" defect). The dome
 *  and nipple-hint anchors are therefore PRE-COMPENSATED outward (+24% on
 *  the lateral offset) and upward (+23 mm) so the sculpted apex lands on the
 *  intended line; the surfacing pass additionally seats the areolae on the
 *  MEASURED crown wherever it actually peaked (SceneManager), so the two
 *  belts hold even if the base slope drifts. */
function breastAnchorsOf(refs: FemaleWarpRefs): SurfaceAnchors {
  if (!refs.chestBox) return { domes: [], nipples: [] }
  const chest = refs.chestBox
  const w = chest.max.x - chest.min.x
  const depth = chest.max.z - chest.min.z
  const height = refs.bounds.max.y - refs.bounds.min.y
  // nipple pair spacing: ~190–220 mm on a real chest. The ratio ax/σ ≈ 1.7
  // sets the cleavage depth (the summed midline weight lands ≈ 46% of the
  // apex — a soft valley, never the uniboob a closer pair would paint)
  const ax = THREE.MathUtils.clamp(w * 0.34, 96, 112)
  // the nipple line: 55% of the sternal height below the manubrium top —
  // the ONE shared line (see NIPPLE_LINE_STERNUM_FRACTION above)
  const sternum = refs.sternumBox ?? chest
  const sternumH = sternum.max.y - sternum.min.y
  const ay = sternum.max.y - sternumH * NIPPLE_LINE_STERNUM_FRACTION
  // EXP-21: the pre-compensated dome centres — the apex drifts ~19% medial
  // and ~23 mm low of its anchor, so the anchors ride that far out/up to
  // land the visible apex on the anatomical line
  const domeAx = ax * 1.24
  const domeAy = ay + 23
  // the dome centre rides just proud of the chest wall at that line (the
  // sternum's own front face plus the pectoral cover)
  const az = sternum.max.z + 6
  // protrusion: a real B/C-cup apex rides ~70–80 mm past the anchor plane —
  // the push travels along the vertex normals (|n.z| ≈ 0.85), so the amp
  // slightly overdrives to land the apex on target
  const amp = THREE.MathUtils.clamp(depth * 0.52, 72, 88)
  // mound radius: σ ≈ 58 gives each base ≈ 90–95 mm in radius — the
  // natural teardrop footprint with the medial slope the cleavage needs
  const sigma = THREE.MathUtils.clamp(w * 0.2, 54, 62)
  const domes: BreastAnchor[] = [
    { x: -domeAx, y: domeAy, z: az, sigma, amp },
    { x: domeAx, y: domeAy, z: az, sigma, amp },
    // the mons pubis: the soft anterior fat pad over the pubic symphysis —
    // centred ON the measured pubic-symphysis line plus a small rise, so
    // the mound covers the arch and crests above it while the vulva cleft's
    // labia descend from its lower face (the old stature-fraction anchor
    // parked the dome ~40 mm low — ON the perineum behind the fourchette,
    // reading as a mound BELOW the cleft: EXP-18). EXP-21: amp 13 left the
    // mound nearly flat once the crotch flatten took its 12 mm back — the
    // pad now rises ~22 mm past the perineum plane so the mons reads as
    // the forward-most feature of the groin, roughly flush with the
    // inner-thigh fronts
    {
      x: 0,
      y: monsAnchorY(refs),
      z: 156,
      sigma: 62,
      amp: 22,
    },
    // mild gluteal projection on the back for the side profile — the back
    // of the hips rides near the body's posterior extreme
    { x: -0.35 * ax, y: refs.bounds.min.y + height * 0.5, z: refs.bounds.min.z + 18, sigma: sigma * 0.85, amp: amp * 0.3 },
    { x: 0.35 * ax, y: refs.bounds.min.y + height * 0.5, z: refs.bounds.min.z + 18, sigma: sigma * 0.85, amp: amp * 0.3 },
  ]
  // the nipple hint: a soft areola-scale rise with the tighter nipple bump
  // riding its crown — the fitted areola/nipple detail of the supplement
  // carries the visible finish; this hint only reliefs the dome apex so the
  // detail never sits in a dimple. The hints ride the SAME pre-compensated
  // centres as the domes (EXP-21) so the relieved apex is the sculpted one
  const nipples: BreastAnchor[] = [
    { x: -domeAx, y: domeAy, z: az, sigma: 26, amp: 11 },
    { x: domeAx, y: domeAy, z: az, sigma: 26, amp: 11 },
  ]
  return { domes, nipples }
}

/** The mons anchor height in the MALE frame: the measured pubic-symphysis
 *  line plus a small rise when the host carries hip bones, otherwise the
 *  legacy stature fraction (t ≈ 0.485). The pad centres ~10 mm above the
 *  symphysis so σ ≈ 58 covers the arch itself and ~50 mm of rise above
 *  it, the natural mons extent. */
function monsAnchorY(refs: FemaleWarpRefs): number {
  const height = refs.bounds.max.y - refs.bounds.min.y
  const fallback = refs.bounds.min.y + height * 0.485
  if (refs.monsY == null || !Number.isFinite(refs.monsY)) return fallback
  return refs.monsY + 10
}

/**
 * One schedulable unit of the female warp: a single mesh whose geometry
 * still has to be deep-copied and warped. The planning pass pre-computes
 * everything the hot vertex loop needs (the mesh's world/local frames,
 * the normal matrix, the skin flag), so the chunk runner does pure number
 * crunching — no scene graph work between slices.
 */
export interface FemaleWarpTask {
  mesh: THREE.Mesh
  src: THREE.BufferGeometry
  pos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
  srcNormal: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  isSkin: boolean
  toWorld: THREE.Matrix4
  toLocal: THREE.Matrix4
  normalMat: THREE.Matrix3
}

/** The planned female warp: the per-mesh task queue plus the shared
 *  calibration state (bands, domes, nipples) every task reads. */
export interface FemaleWarpPlan {
  tasks: FemaleWarpTask[]
  /** index of the next un-run task (tasks before it are finished) */
  next: number
  wholeBody: boolean
  minY: number
  height: number
  domes: BreastAnchor[]
  nipples: BreastAnchor[]
}

/** Run warp tasks until the time budget is spent. Cooperative by design:
 *  the female body build used to run as ONE synchronous pass — two ~6 s
 *  long tasks froze the whole tab for ~13 s, starved the compositor, and
 *  on memory-tight machines the following geometry-upload burst killed
 *  the WebGL context (a permanently black 3D pane until a refresh). The
 *  SceneManager now drives this runner from idle ticks instead, so the
 *  page stays interactive while she builds. Returns true when every task
 *  has run (the plan is complete). */
export function runFemaleWarpChunk(plan: FemaleWarpPlan, budgetMs = 10): boolean {
  const now = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now()
  const start = now()
  while (plan.next < plan.tasks.length) {
    warpOneMesh(plan, plan.tasks[plan.next])
    plan.next += 1
    if (now() - start >= budgetMs) break
  }
  return plan.next >= plan.tasks.length
}

/** The whole-body warp task of ONE mesh — the deep-copied, warped
 *  replacement geometry takes its place (the male original stays intact). */
function warpOneMesh(plan: FemaleWarpPlan, task: FemaleWarpTask): void {
  const { src, pos, srcNormal, isSkin, toWorld, toLocal, normalMat } = task
  const { wholeBody, minY, height, domes: warpedDomes, nipples: warpedNipples } = plan
  const arr = new Float32Array(pos.count * 3)
  const v = new THREE.Vector3()
  const n = new THREE.Vector3()
  const tw = toWorld.elements
  const tl = toLocal.elements
  const lateralDamp = (absX: number, t: number): number => {
    if (t >= 0.7) return 1
    if (absX <= 170) return 1
    if (absX >= 280) return 0.2
    const u = (absX - 170) / 110
    const s = u * u * (3 - 2 * u)
    return 1 - 0.8 * s
  }
  const count = pos.count
  for (let i = 0; i < count; i++) {
    // the source vertex, lifted into world space through the mesh's matrix
    const sx0 = pos.getX(i)
    const sy0 = pos.getY(i)
    const sz0 = pos.getZ(i)
    let vx = tw[0] * sx0 + tw[4] * sy0 + tw[8] * sz0 + tw[12]
    let vy = tw[1] * sx0 + tw[5] * sy0 + tw[9] * sz0 + tw[13]
    let vz = tw[2] * sx0 + tw[6] * sy0 + tw[10] * sz0 + tw[14]
    // the crotch flatten and the abdominal tuck both run BEFORE the banded
    // warp (male frame) and apply to EVERY mesh, depth-gated, so the
    // surface and the anatomy beneath it move together
    if (wholeBody) {
      vz = flattenCrotch(vx, vy, vz)
      vz = flattenBelly(vx, vy, vz)
      // the banded dimorphism warp
      const t = (vy - minY) / height
      const bandX = bandAt(X_BANDS, t)
      const bandZ = bandAt(Z_BANDS, t)
      const damp = lateralDamp(Math.abs(vx), t)
      vx *= 1 + (bandX - 1) * damp
      vz *= bandZ
      vy = minY + (vy - minY) * HEIGHT_SCALE
    }
    if (isSkin && (warpedDomes.length > 0 || warpedNipples.length > 0)) {
      // breast + glute domes + nipple hints: push front/back-facing skin
      // vertices out along their own normal with a Gaussian falloff — the
      // dome pass keeps the shared Vector3 (skin meshes only, the rare
      // path) and its result flows back into the raw locals
      v.set(vx, vy, vz)
      if (srcNormal) {
        n.fromBufferAttribute(srcNormal as THREE.BufferAttribute, i)
        n.applyMatrix3(normalMat)
        const len = n.length() || 1
        n.divideScalar(len)
        const frontish = n.z
        // ——— the dome pass ———
        // ANTERIOR domes (the breast pair + the mons) SUM: a continuous
        // displacement field where every vertex moves smoothly with its
        // position. The first EXP-17 cut picked the strongest dome per
        // vertex, and at the midline — where both breasts weigh almost
        // equally — neighbouring vertices chose DIFFERENT breasts and
        // tore the skin into a wavy vertical crack (the "midline seam"
        // the chest audit caught). The ax/σ ratio keeps the summed
        // midline at ≈ 46% of the apex, the soft cleavage valley.
        // POSTERIOR domes (the glute pair) keep the strongest-only pick:
        // the glutes are separate cheeks and the discontinuity between
        // them reads as the natural gluteal cleft.
        let frontAmp = 0
        let frontCeil = -Infinity
        let bestBack: { amp: number } | null = null
        for (const a of warpedDomes) {
          // compare the WARPED vertex against the WARPED anchor — the
          // first cut mixed frames (pre-warp vertices against warped
          // anchors), which dragged every dome ~67 mm below its line and
          // left the breast placement an accident of the mismatch. The
          // falloff is ANISOTROPIC (σy = 0.9σ): the mound runs tighter
          // vertically than horizontally, so the cleavage valley fades
          // well below the clavicle instead of running the sternum's
          // full length.
          const dx = v.x - a.x
          const dy = (v.y - a.y) / 0.9
          const dz = v.z - a.z
          const d2 = dx * dx + dy * dy + dz * dz
          const s2 = a.sigma * a.sigma
          if (d2 > s2 * 9) continue
          const wgt = Math.exp(-(d2 / s2) * 0.5)
          if (wgt < 0.01) continue
          // gate on the dome's facing: breasts push anterior (+z), the
          // glute bulge pushes posterior (−z); side vertices stay put
          const anterior = a.z > 0
          if (anterior ? frontish <= 0.08 : frontish >= -0.08) continue
          // the natural teardrop: the lower pole fills fuller than the
          // upper slope (0.75 above / 1.25 below, blended SMOOTHLY across
          // ±60 mm) — a hard switch at the nipple line would carve a
          // circular crease into the dome's surface
          const poleT = Math.max(-1, Math.min(1, (a.y - v.y) / 60))
          const pole = anterior ? 1 + 0.25 * poleT : 1
          if (anterior) {
            // cap the summed anterior stack at ~1.2× one dome's amp so
            // the breast+mons overlap zone never mounds past an apex
            frontAmp = Math.min(frontAmp + a.amp * wgt * pole, a.amp * 1.2)
            const ceil = a.z + a.amp * 1.35
            if (ceil > frontCeil) frontCeil = ceil
          } else {
            const amp = a.amp * wgt * pole
            if (!bestBack || amp > bestBack.amp) bestBack = { amp }
          }
        }
        if (frontAmp > 0) {
          // the push rides the FIXED anterior axis, never the vertex
          // normal: the real skin ships as separate left/right meshes
          // whose boundary normals are recomputed one-sided, and pushing
          // along them split the shared midline vertices into the wavy
          // vertical crack the chest audit caught. A position-only
          // displacement field is continuous everywhere.
          v.z += frontAmp
          // the apex ceiling: skin already proud of the dome's apex (the
          // belly edge, rib flares) never mounds PAST it — without the
          // cap, locally-forward skin spiked ~130 mm above the dome
          if (Number.isFinite(frontCeil) && v.z > frontCeil) v.z = frontCeil
        }
        if (bestBack) {
          // the glutes push along the fixed posterior axis for the same
          // continuity guarantee
          v.z -= bestBack.amp
        }
        // ——— the nipple pass: a tight, clearly front-facing bump riding
        // ON TOP of the dome apex — applied after the domes so the areola
        // hint survives even at the dome's strongest point ———
        for (const a of warpedNipples) {
          if (frontish <= 0.3) continue
          const dx = v.x - a.x
          const dy = v.y - a.y
          const dz = v.z - a.z
          const d2 = dx * dx + dy * dy + dz * dz
          const s2 = a.sigma * a.sigma
          if (d2 > s2 * 9) continue
          const wgt = Math.exp(-(d2 / s2) * 0.5)
          if (wgt < 0.01) continue
          // fixed anterior axis — same continuity contract as the domes
          v.z += a.amp * wgt
        }
      }
      // the dome pass (when it ran) owns the final position — flow it back
      vx = v.x
      vy = v.y
      vz = v.z
    }
    // back into the mesh's local frame — the inline of applyMatrix4(toLocal)
    arr[i * 3] = tl[0] * vx + tl[4] * vy + tl[8] * vz + tl[12]
    arr[i * 3 + 1] = tl[1] * vx + tl[5] * vy + tl[9] * vz + tl[13]
    arr[i * 3 + 2] = tl[2] * vx + tl[6] * vy + tl[10] * vz + tl[14]
  }
  const next = new THREE.BufferGeometry()
  next.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  if (src.index) next.setIndex(src.index.clone())
  // carry non-interleaved auxiliary attributes (eye assembly colours…) —
  // interleaved ones cannot be cloned safely and the tissue materials do
  // not use them
  for (const name of Object.keys(src.attributes)) {
    if (name === 'position') continue
    const attr = src.attributes[name] as THREE.BufferAttribute & { isInterleavedBufferAttribute?: boolean }
    if (attr.isInterleavedBufferAttribute) continue
    if ((attr as THREE.BufferAttribute).count !== pos.count) continue
    next.setAttribute(name, attr.clone())
  }
  next.computeVertexNormals()
  // the clone owns this geometry — mark it so dispose paths release it
  next.userData = { ...next.userData, femaleClone: true }
  task.mesh.geometry = next
}

/**
 * Plan the female dimorphism warp for every mesh of a full-body clone:
 * collects the meshes (shared geometries warp exactly once — a second
 * pass would double the displacement on the shared vertices), pre-computes
 * the per-mesh world/local frames and the shared dome/nipple anchors, and
 * returns the schedulable task list. Planning is cheap (no vertex loops);
 * the SceneManager drives the tasks through runFemaleWarpChunk.
 */
export function planFemaleWarp(clone: THREE.Object3D, refs: FemaleWarpRefs): FemaleWarpPlan {
  clone.updateMatrixWorld(true)
  const surface = refs.wholeBody ? breastAnchorsOf(refs) : { domes: [], nipples: [] }
  const minY = refs.bounds.min.y
  const height = Math.max(refs.bounds.max.y - refs.bounds.min.y, 1e-3)
  // the same lateral damping the vertex warp applies (see warpOneMesh) — the
  // anchors ride the warp exactly as the original closure did, damp included
  const lateralDamp = (absX: number, t: number): number => {
    if (t >= 0.7) return 1
    if (absX <= 170) return 1
    if (absX >= 280) return 0.2
    const u = (absX - 170) / 110
    const s = u * u * (3 - 2 * u)
    return 1 - 0.8 * s
  }
  const warpAnchor = (a: BreastAnchor): BreastAnchor => {
    const p = new THREE.Vector3(a.x, a.y, a.z)
    const t = (p.y - minY) / height
    const sx = bandAt(X_BANDS, t)
    const sz = bandAt(Z_BANDS, t)
    const damp = lateralDamp(Math.abs(p.x), t)
    p.x *= 1 + (sx - 1) * damp
    p.z *= sz
    p.y = minY + (p.y - minY) * HEIGHT_SCALE
    return { ...a, x: p.x, y: p.y, z: p.z }
  }
  const domes = surface.domes.map(warpAnchor)
  const nipples = surface.nipples.map(warpAnchor)
  // geometries shared by several meshes must warp exactly once — a second
  // pass would double the displacement on the shared vertices
  const seen = new Set<THREE.BufferGeometry>()
  const toLocalCache = new Map<THREE.Object3D, THREE.Matrix4>()
  const tasks: FemaleWarpTask[] = []
  clone.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    const src = mesh.geometry
    if (seen.has(src)) return
    const pos = src.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute
    if (!pos || pos.count < 3) return
    seen.add(src)
    // position-only GLBs light black without normals; the breast/glute
    // domes also ride the vertex normals — make sure they exist before the
    // warp reads them (the real loader computes them at load time)
    if (!src.attributes.normal) src.computeVertexNormals()
    const toWorld = mesh.matrixWorld.clone()
    let toLocal = toLocalCache.get(mesh)
    if (!toLocal) {
      toLocal = new THREE.Matrix4().copy(toWorld).invert()
      toLocalCache.set(mesh, toLocal)
    }
    const normalMat = new THREE.Matrix3().getNormalMatrix(toWorld)
    tasks.push({
      mesh,
      src,
      pos,
      srcNormal: src.attributes.normal as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined,
      isSkin: mesh.userData?.sid === 'skin',
      toWorld,
      toLocal,
      normalMat,
    })
  })
  return { tasks, next: 0, wholeBody: refs.wholeBody, minY, height, domes, nipples }
}

/**
 * Apply the female dimorphism warp to every mesh of a full-body clone.
 * Each mesh's geometry is replaced with a deep copy (plain Float32
 * positions + copied index + recomputed normals), so the male body the
 * clone was taken from keeps its original geometry. The world-space warp
 * rides the mesh's own matrixWorld, so nested TRS survives.
 *
 * Synchronous by contract (the unit-test suites and the fragment-scene
 * fast paths call it directly). The whole-body SceneManager path uses
 * planFemaleWarp + runFemaleWarpChunk instead so the tab never freezes
 * (see runFemaleWarpChunk).
 */
export function femaleizeBodyClone(clone: THREE.Object3D, refs: FemaleWarpRefs): void {
  const plan = planFemaleWarp(clone, refs)
  while (!runFemaleWarpChunk(plan, Infinity));
}
