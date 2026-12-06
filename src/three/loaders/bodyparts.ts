import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { asset, SYSTEMS, type SystemId } from '@/lib/utils'
import { tissueMaterial, type TissueKey } from '../materials'
import { finishScene, type BuiltScene } from '../builders/base'
import type { Part } from '../toolkit'
import { buildDetailedEye, registerEyeParts } from '../builders/EyeModel'
import { FEMALE_SUPPLEMENT_SIDS } from '../builders/FemaleSupplement'
import { buildSystem } from '../registry'

/**
 * Real-anatomy loader — per-system GLB bundles built from BodyParts3D
 * (public/models/*.glb, meshopt-compressed; node names = structure ids).
 * Tissue / layer assignment comes from public/data/models.json (emitted by
 * the agent/models pipeline), so layers, the colorblind palette and theme
 * handling all keep working exactly as with the procedural scenes.
 */

export interface RealSystem {
  built: BuiltScene
  /** structure ids that carry real geometry in this system */
  hasMesh: Set<string>
  focusProxy: Record<string, string>
}

export interface ModelManifest {
  source: string
  systems: Record<
    string,
    {
      real: string[]
      focusProxy: Record<string, string>
      meta: Record<string, { tissue: TissueKey; layer: number }>
    }
  >
}

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

let manifestCache: Promise<ModelManifest> | null = null
export function loadModelManifest(): Promise<ModelManifest> {
  if (!manifestCache) {
    manifestCache = fetch(asset('data/models.json')).then((r) => r.json())
    manifestCache.catch(() => {
      manifestCache = null
    })
  }
  return manifestCache
}

/**
 * Warm the whole-body real-mesh pipeline: fetch the manifest and start
 * streaming every system GLB into the shared caches. The atlas page calls
 * this the moment it mounts, so the ~2.3 MB of body meshes download IN
 * PARALLEL with the anatomy content JSONs — the viewer's own loadRealBody
 * call then joins the same cached promise instead of starting a fresh
 * serial fetch after the content resolves (the old chain stacked
 * content-then-models end to end, doubling the perceived wait).
 */
export function prefetchRealBody(systems: readonly string[]): void {
  try {
    void loadModelManifest().catch(() => {})
    void loadRealBody([...systems]).catch(() => {})
  } catch {
    /* offline / warmup failure — the viewer's own load path surfaces it */
  }
}

/** Source-geometry fixups keyed by sid: some BodyParts3D meshes ship
 *  broader than their true anatomy — measured against the real skin mesh
 *  with a ray-parity audit, the forearm flexor
 *  mass, the extensor hood at the ankle, the palm groups, the wrist
 *  palmaris and the sternocleidomastoid all poke through the body surface
 *  (the platysma is the classic 293 mm sheet). Each fixup scales the mesh
 *  about its own geometry center so it stays anchored where it belongs.
 *
 *  The bilateral hand/forearm muscle groups (the final revision) ship as
 *  ONE merged mesh carrying BOTH sides, and the source arms hang slightly
 *  ABDUCTED — measured live against the skin, every distal hand muscle
 *  rides medial of the arm's corridor (the hypothenar pad sat wholly in
 *  the thumb-web gap, zero ray crossings in ±z/±y), and the gradient
 *  grows with distance from the elbow. Two facts make the plain fixups
 *  actively harmful there: an `sx` about the MIDLINE drags the medial
 *  lobes further medial (the pad moved 26 mm the wrong way), and a flat
 *  push breaks the elbow fit. These meshes therefore take a per-LOBE
 *  reseat instead:
 *    - `lobeSx` — the lateral narrowing about each lobe's OWN center (the
 *      elbow overshoot folds in without dragging the medial edge),
 *    - `swingTan` — an outward swing per vertex, `tan·(pivotY − y)` clamped
 *      to `swingMax`, pivoted at the elbow (`swingPivotY`): the abducted
 *      arm's gradient, zero at the elbow, full at the fingertips. */
const MESH_FIXUPS: Record<
  string,
  {
    sx?: number
    sy?: number
    sz?: number
    lobeSx?: number
    swingTan?: number
    swingPivotY?: number
    swingMax?: number
    pushOutward?: number
    pushToY?: number
    pushFromY?: number
    /** the graduated distal-tip tuck: below `y`, over `ramp` mm, the tip
     *  rides `lift` mm up and `fwd` mm forward — the wrist skin curls
     *  inward there and the straight-authored tendons poke past it. */
    tip?: { y: number; ramp?: number; lift?: number; fwd?: number }
  }
> = {
  platysma: { sx: 0.58, sy: 0.9, sz: 0.9 },
  // forearm flexor mass — authored medial of the abducted arm's corridor
  'flexor-digitorum-profundus': { sz: 0.93, lobeSx: 0.92, swingTan: 0.05, swingMax: 6, tip: { y: 760, ramp: 110, lift: 4, fwd: 2 } },
  'flexor-digitorum-superficialis': { sz: 0.93, lobeSx: 0.92, swingTan: 0.06, swingMax: 8, tip: { y: 760, ramp: 110, lift: 4, fwd: 2 } },
  // forearm extensor bundle — the widest offender at the elbow gap
  'extensor-digitorum': { sz: 0.92, lobeSx: 0.9, swingTan: 0.055, swingMax: 10, tip: { y: 790, ramp: 120, lift: 5, fwd: 4 } },
  // the long wrist tendon muscle rides proud of the forearm's ulnar edge
  'palmaris-longus': { sz: 0.9, lobeSx: 0.9, swingTan: 0.08, swingMax: 20 },
  // the palm pad groups overflow the skin between the fingers
  'thenar-group': { sx: 0.88, sz: 0.88 },
  // the hypothenar pad ships wholly in the thumb-web gap, medial of the
  // palm contour — the strongest swing of the set
  'hypothenar-group': { sz: 0.88, lobeSx: 1.0, swingTan: 0.05, swingMax: 18 },
  // the ankle extensor hood stands proud of the foot's dorsum
  'extensor-digitorum-longus': { sz: 0.82 },
  // the arm's front belly bulges through the upper-arm skin
  'biceps-brachii': { sz: 0.94 },
  // the mastoid end of the neck strap pierces the skin behind the jaw
  'sternocleidomastoid': { sx: 0.84, sz: 0.84 },
  // the xiphoid tip rides ~3 mm proud of the epigastric skin at full
  // inhalation pose — tucked in so the chest read stays clean
  'xiphoid-process': { sz: 0.93 },
  // the shin vessels ride proud of the inner calf skin below the knee
  'tibial-artery': { sx: 0.9, sz: 0.88 },
  // the forearm pulse vessels at the wrist: the thicker regenerated caliber
  // rides proud of the wrist's inner curve — a graduated distal tuck pulls
  // the last stretch back under the skin (the same wrist-curl contract the
  // forearm muscle fixups follow), with a slight narrowing of the ring
  'radial-artery': { sz: 0.92, tip: { y: 835, ramp: 120, lift: 14, fwd: 8 } },
  'ulnar-artery': { sz: 0.92, tip: { y: 835, ramp: 120, lift: 14, fwd: 8 } },
}

/** Apply a source-geometry fixup about the mesh's geometry center. */
function applyMeshFixup(
  mesh: THREE.Mesh,
  fixup: {
    sx?: number
    sy?: number
    sz?: number
    lobeSx?: number
    swingTan?: number
    swingPivotY?: number
    swingMax?: number
    tip?: { y: number; ramp?: number; lift?: number; fwd?: number }
  },
): void {
  // fixups must be idempotent: the GLB mesh caches survive scene swaps, and
  // re-entering a system page used to compound the scale on every visit.
  if (mesh.userData.fixupApplied) return
  mesh.userData.fixupApplied = true
  // the bilateral hand/forearm groups reseat per LOBE — the midline sx is
  // deliberately bypassed for them (scaling a merged bilateral mesh about
  // the midline drags each medial lobe FURTHER medial, the exact defect
  // the reseat removes)
  const bilateral = fixup.lobeSx != null || fixup.swingTan != null
  // every axis defaults to 1 — a partial fixup (sz only, say) must never
  // poison the re-anchor math with undefined/NaN.
  const sx = bilateral ? 1 : fixup.sx ?? 1
  const sy = fixup.sy ?? 1
  const sz = fixup.sz ?? 1
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  const bb = mesh.geometry.boundingBox
  if (!bb) return
  const cx = (bb.min.x + bb.max.x) / 2
  const cy = (bb.min.y + bb.max.y) / 2
  const cz = (bb.min.z + bb.max.z) / 2
  // keep any authored scale, multiply in the fixup factors
  mesh.scale.x *= sx
  mesh.scale.y *= sy
  mesh.scale.z *= sz
  // re-anchor so the geometry center stays fixed under the new scale
  mesh.position.x += cx * (1 - sx) * (mesh.scale.x / sx || 1)
  mesh.position.y += cy * (1 - sy) * (mesh.scale.y / sy || 1)
  mesh.position.z += cz * (1 - sz) * (mesh.scale.z / sz || 1)
  mesh.updateMatrixWorld(true)
  // ——— the per-lobe reseat (bilateral hand/forearm muscle groups) ———
  // Each lobe narrows about its OWN center (lobeSx) and swings outward on
  // the abducted-arm gradient (swingTan · distance below the elbow pivot,
  // clamped to swingMax). The meshopt transport packs the GLB attributes
  // into INTERLEAVED buffers shared across meshes, so the reseat rebuilds
  // the positions into a FRESH plain geometry — the same contract
  // trimHairToScalp and the skin underlay follow; writing through the
  // interleaved attribute lands on neighbouring meshes' slots and silently
  // corrupts them (caught live: a setX pass on the hypothenar dragged the
  // ulna 46 mm off its seat). Clones of the cached mesh share the swapped
  // geometry and inherit the reseat.
  if (bilateral) {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined
    if (pos && pos.count > 0) {
      const e = mesh.matrixWorld.elements
      const scaleX = Math.abs(e[0]) || 1
      const lobeSx = fixup.lobeSx ?? 1
      const swingTan = fixup.swingTan ?? 0
      const pivotY = fixup.swingPivotY ?? 1070
      const swingMax = fixup.swingMax ?? 42
      // pass 1: each lobe's own world-x center (the narrowing anchor)
      let lobeSum = 0
      let lobeN = 0
      let rLobeSum = 0
      let rLobeN = 0
      for (let i = 0; i < pos.count; i++) {
        const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
        if (wx < 0) {
          lobeSum += wx
          lobeN++
        } else if (wx > 0) {
          rLobeSum += wx
          rLobeN++
        }
      }
      const lobeCx = lobeN > 0 ? lobeSum / lobeN : 0
      const rLobeCx = rLobeN > 0 ? rLobeSum / rLobeN : 0
      // the distal-tip tuck: below tip.y, over `ramp` mm, the tip lifts
      // `lift` mm up and rides `fwd` mm forward — the wrist skin curls
      // inward at the distal end and the straight-authored tendon tips poke
      // past it (measured: the residual poke vertices sat 4–8 mm below and
      // behind the nearest skin point at the wrist crease).
      const tipY = fixup.tip?.y ?? Infinity
      const tipRamp = fixup.tip?.ramp ?? 80
      const tipLift = fixup.tip?.lift ?? 0
      const tipFwd = fixup.tip?.fwd ?? 0
      const scaleY = Math.abs(e[5]) || 1
      const scaleZ = Math.abs(e[10]) || 1
      // pass 2: the reseat — per-lobe narrowing + the height-graded swing
      // + the graduated distal-tip tuck
      const next = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) {
        const lx = pos.getX(i)
        const ly = pos.getY(i)
        const lz = pos.getZ(i)
        const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12]
        const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13]
        if (wx === 0) {
          next[i * 3] = lx
          next[i * 3 + 1] = ly
          next[i * 3 + 2] = lz
          continue
        }
        const side = Math.sign(wx)
        const center = side < 0 ? lobeCx : rLobeCx
        // the narrowing about the lobe's own center (world mm)
        let worldX = center + (wx - center) * lobeSx
        // the abducted-arm swing: zero at the elbow pivot, growing distal
        const drop = pivotY - wy
        if (drop > 0 && swingTan > 0) {
          worldX += side * Math.min(swingTan * drop, swingMax)
        }
        // the tip tuck's ramped factor, 0 above tipY and 1 at the far end
        let worldY = wy
        let worldZ = e[2] * lx + e[6] * ly + e[10] * lz + e[14]
        if (wy < tipY && (tipLift > 0 || tipFwd > 0)) {
          const f = Math.min(1, (tipY - wy) / tipRamp)
          worldY += f * tipLift
          worldZ += f * tipFwd
        }
        // back into the mesh's local frame through the diagonal node scale
        next[i * 3] = lx + (worldX - wx) / scaleX
        next[i * 3 + 1] = ly + (worldY - wy) / scaleY
        next[i * 3 + 2] = lz + (worldZ - (e[2] * lx + e[6] * ly + e[10] * lz + e[14])) / scaleZ
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(next, 3))
      // the index may also ride an interleaved buffer — rebuild it flat
      const srcIndex = mesh.geometry.index
      if (srcIndex) {
        const flat = new Uint32Array(srcIndex.count)
        for (let i = 0; i < srcIndex.count; i++) flat[i] = srcIndex.getX(i)
        geo.setIndex(new THREE.BufferAttribute(flat, 1))
      }
      geo.computeVertexNormals()
      const old = mesh.geometry
      mesh.geometry = geo
      old.dispose()
    }
  }
}

/** Parts whose meshes measured poking past the closed skin in the whole-body
 *  merge (the skin-mesh audit's zero-tolerance sweep): the surface vein's
 *  ankle / foot course floats in the inter-leg gap (217 vertices, up to
 *  18 mm clear — measured live), and four muscle tendon edges stand clear
 *  at the knee, the calf and the neck (the sartorius's medial knee slip, the
 *  gastrocnemius's low medial fibers, single strays in the adductor sheet
 *  and the platysma). The snap pulls each outside vertex back to the skin —
 *  surface parts ride 2 mm PROUD of it (a subcutaneous vein reads as a
 *  raised cord on the surface, exactly its anatomy), deep parts land
 *  2.5 mm INSIDE it. Parts that sit outside the closed skin BY DESIGN (the
 *  eye assembly through the palpebral fissure, the nasal cavity's nostril
 *  openings, the genitalia) are simply absent from this table. */
const SNAP_PARTS = new Set([
  'great-saphenous-vein',
  'sartorius',
  'gastrocnemius',
  'adductor-group',
  'platysma',
])

/** A world-space query index over the skin's outer triangle soup: the same
 *  6-ray containment + nearest-triangle machinery the audit spec runs, kept
 *  lean for the merge-time snap. The skin ships as a thick double shell, so
 *  a vertex is OUTSIDE the body only when axis rays clear the shell pairs in
 *  several directions at once (zeroRays ≥ 2), exactly the audit's rule. */
class SkinQueryIndex {
  private tris: Float64Array
  /** per-ray-axis 2-D grids of triangle indices (the crossing queries). */
  private rayGrids: { map: Map<number, number[]>; nB: number; o0: number; o1: number; a: 0 | 1 | 2; b: 0 | 1 | 2 }[] = []
  /** triangles binned by centroid for the nearest-surface queries. */
  private centroidGrid = new Map<string, number[]>()
  private centroidCell = 36

  constructor(skinParts: Part[]) {
    // the outer meshes only — the underlay child insets 3 mm and would skew
    // every measurement the same 3 mm inward.
    const triArr: number[] = []
    for (const p of skinParts) {
      p.mesh.updateWorldMatrix(true, true)
      const m = p.mesh as THREE.Mesh
      const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined
      if (!pos) continue
      const index = m.geometry.index
      const e = m.matrixWorld.elements
      const vert = (i: number): [number, number, number] => [
        e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12],
        e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13],
        e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14],
      ]
      const triCount = index ? index.count / 3 : pos.count / 3
      for (let t = 0; t < triCount; t++) {
        const a = index ? index.getX(t * 3) : t * 3
        const b = index ? index.getX(t * 3 + 1) : t * 3 + 1
        const c = index ? index.getX(t * 3 + 2) : t * 3 + 2
        const va = vert(a)
        const vb = vert(b)
        const vc = vert(c)
        triArr.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2])
      }
    }
    this.tris = new Float64Array(triArr)
    const t = this.tris
    const cell = 40
    const bounds: [number, number][] = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]]
    for (let i = 0; i < t.length; i += 3) {
      for (let ax = 0; ax < 3; ax++) {
        if (t[i + ax] < bounds[ax][0]) bounds[ax][0] = t[i + ax]
        if (t[i + ax] > bounds[ax][1]) bounds[ax][1] = t[i + ax]
      }
    }
    // one grid per ray axis: z-rays key on (x,y), x-rays on (y,z), y-rays on (x,z).
    const axes: { a: 0 | 1 | 2; b: 0 | 1 | 2 }[] = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 0, b: 2 }]
    for (const ax of axes) {
      const map = new Map<number, number[]>()
      const minA = bounds[ax.a][0]
      const minB = bounds[ax.b][0]
      const maxB = bounds[ax.b][1]
      const nB = Math.ceil((maxB - minB) / cell) + 3
      const o0 = Math.floor(minA / cell) - 1
      const o1 = Math.floor(minB / cell) - 1
      const key = (ca: number, cb: number) => (ca - o0) * nB + (cb - o1)
      for (let ti = 0; ti < t.length / 9; ti++) {
        const i0 = ti * 9
        const va = [t[i0 + ax.a], t[i0 + 3 + ax.a], t[i0 + 6 + ax.a]]
        const vb = [t[i0 + ax.b], t[i0 + 3 + ax.b], t[i0 + 6 + ax.b]]
        for (let ca = Math.floor(Math.min(...va) / cell); ca <= Math.floor(Math.max(...va) / cell); ca++) {
          for (let cb = Math.floor(Math.min(...vb) / cell); cb <= Math.floor(Math.max(...vb) / cell); cb++) {
            const k = key(ca, cb)
            const arr = map.get(k)
            if (arr) arr.push(ti)
            else map.set(k, [ti])
          }
        }
      }
      this.rayGrids.push({ map, nB, o0, o1, a: ax.a, b: ax.b })
    }
    for (let ti = 0; ti < t.length / 9; ti++) {
      const i0 = ti * 9
      const cx = (t[i0] + t[i0 + 3] + t[i0 + 6]) / 3
      const cy = (t[i0 + 1] + t[i0 + 4] + t[i0 + 7]) / 3
      const cz = (t[i0 + 2] + t[i0 + 5] + t[i0 + 8]) / 3
      const k = `${Math.floor(cx / this.centroidCell)},${Math.floor(cy / this.centroidCell)},${Math.floor(cz / this.centroidCell)}`
      const arr = this.centroidGrid.get(k)
      if (arr) arr.push(ti)
      else this.centroidGrid.set(k, [ti])
    }
  }

  /** crossings of the axis-ray from a point along one direction. */
  private crossings(gridIdx: number, p: THREE.Vector3, dir: 1 | -1): number {
    const g = this.rayGrids[gridIdx]
    const t = this.tris
    const co = [p.x, p.y, p.z]
    const ca = Math.floor(co[g.a] / 40)
    const cb = Math.floor(co[g.b] / 40)
    const list = g.map.get((ca - g.o0) * g.nB + (cb - g.o1))
    if (!list) return 0
    const axis = g.a === 0 ? (g.b === 1 ? 2 : 1) : g.a === 1 ? (g.b === 2 ? 0 : 2) : 0
    let count = 0
    for (const ti of list) {
      const o = ti * 9
      const aa = [t[o], t[o + 1], t[o + 2]]
      const bb = [t[o + 3], t[o + 4], t[o + 5]]
      const cc = [t[o + 6], t[o + 7], t[o + 8]]
      const d1a = bb[g.a] - aa[g.a]
      const d1b = bb[g.b] - aa[g.b]
      const d2a = cc[g.a] - aa[g.a]
      const d2b = cc[g.b] - aa[g.b]
      const denom = d1a * d2b - d2a * d1b
      if (Math.abs(denom) < 1e-9) continue
      const pa = co[g.a] - aa[g.a]
      const pb = co[g.b] - aa[g.b]
      const u = (pa * d2b - d2a * pb) / denom
      const v = (d1a * pb - pa * d1b) / denom
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
      const hit = aa[axis] + u * (bb[axis] - aa[axis]) + v * (cc[axis] - aa[axis])
      if (dir === 1 ? hit > co[axis] + 1e-6 : hit < co[axis] - 1e-6) count++
    }
    return count
  }

  /** how many of the 6 axis-rays clear the shell pairs entirely. */
  zeroRays(p: THREE.Vector3): number {
    let zeros = 0
    for (let g = 0; g < 3; g++) {
      if (this.crossings(g, p, 1) === 0) zeros++
      if (this.crossings(g, p, -1) === 0) zeros++
    }
    return zeros
  }

  /** the nearest point on the skin surface (barycentric-clamped) and its
   *  distance, or null when no triangle is in reach. The search starts in
   *  the 3x3x3 centroid-cell neighborhood and widens a ring at a time
   *  whenever the best hit still exceeds a cell's span — the skin's long
   *  thin triangles can carry their centroid a cell away from the edge a
   *  point actually approaches. */
  nearestSurface(p: THREE.Vector3): { q: THREE.Vector3; d: number } | null {
    const t = this.tris
    const gx = Math.floor(p.x / this.centroidCell)
    const gy = Math.floor(p.y / this.centroidCell)
    const gz = Math.floor(p.z / this.centroidCell)
    let bestD = Infinity
    let bestQ: THREE.Vector3 | null = null
    for (let ring = 1; ring <= 3; ring++) {
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy++) {
          for (let dz = -ring; dz <= ring; dz++) {
            // only the new shell of cells — the inner rings are already done.
            if (Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) !== ring) continue
            const arr = this.centroidGrid.get(`${gx + dx},${gy + dy},${gz + dz}`)
            if (!arr) continue
            for (const ti of arr) {
              const o = ti * 9
              const a = new THREE.Vector3(t[o], t[o + 1], t[o + 2])
              const b = new THREE.Vector3(t[o + 3], t[o + 4], t[o + 5])
              const c = new THREE.Vector3(t[o + 6], t[o + 7], t[o + 8])
              const ab = b.clone().sub(a)
              const ac = c.clone().sub(a)
              const ap = p.clone().sub(a)
              const d1 = ab.dot(ab)
              const d2 = ab.dot(ac)
              const d3 = ac.dot(ac)
              const vp = ap.dot(ab)
              const vq = ap.dot(ac)
              let u = d1 * vp - d2 * vq
              let w = d3 * vq - d2 * vp
              let vv = 1 - u - w
              if (u < 0 && w < 0) { u = 0; w = 0; vv = 1 }
              else if (u < 0 && vv < 0) { u = 0; vv = 0; w = 1 }
              else if (w < 0 && vv < 0) { w = 0; vv = 0; u = 1 }
              const q = a.clone().addScaledVector(ab, u).addScaledVector(ac, w)
              const d = q.distanceTo(p)
              if (d < bestD) { bestD = d; bestQ = q }
            }
          }
        }
      }
      // a hit closer than one cell's span cannot be beaten by a triangle
      // whose centroid sits a full ring further out — stop widening.
      if (bestD <= this.centroidCell * ring) break
    }
    return bestQ ? { q: bestQ, d: bestD } : null
  }
}

/** Pull every SNAP_PARTS vertex that sits outside the closed skin back onto
 *  the surface. Runs once per whole-body merge over fresh clones of the
 *  cached system meshes, so the pass is deterministic and never compounds —
 *  and it only fires when the skin itself is in the scene (fragment scenes
 *  carry no skin, so their own views keep the authored geometry). */
function snapPartsOntoSkin(built: BuiltScene): void {
  const skinParts = built.parts.filter((p) => p.sid === 'skin')
  if (skinParts.length === 0) return
  const candidates = built.parts.filter((p) => SNAP_PARTS.has(p.sid) && p.mesh.userData?.surfaceSnapped !== true)
  if (candidates.length === 0) return
  const index = new SkinQueryIndex(skinParts)
  const v = new THREE.Vector3()
  for (const part of candidates) {
    part.mesh.userData.surfaceSnapped = true
    const mesh = part.mesh as THREE.Mesh
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute | undefined
    if (!pos || pos.count === 0) continue
    mesh.updateWorldMatrix(true, true)
    const e = mesh.matrixWorld.elements
    const scaleX = Math.abs(e[0]) || 1
    const scaleY = Math.abs(e[5]) || 1
    const scaleZ = Math.abs(e[10]) || 1
    // surface parts ride 2 mm proud; deep parts land 2.5 mm inside.
    const proud = part.layer <= 1 ? 2 : -2.5
    const next = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i)
      const ly = pos.getY(i)
      const lz = pos.getZ(i)
      const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12]
      const wy = e[1] * lx + e[5] * ly + e[9] * lz + e[13]
      const wz = e[2] * lx + e[6] * ly + e[10] * lz + e[14]
      v.set(wx, wy, wz)
      if (index.zeroRays(v) < 2) {
        next[i * 3] = lx
        next[i * 3 + 1] = ly
        next[i * 3 + 2] = lz
        continue
      }
      const near = index.nearestSurface(v)
      // an outside vertex with no surface in reach (an empty neighborhood)
      // keeps its authored position — never invent geometry.
      if (!near || near.d <= 3.5) {
        next[i * 3] = lx
        next[i * 3 + 1] = ly
        next[i * 3 + 2] = lz
        continue
      }
      // pull toward the surface point: land `proud` mm short of it (a
      // surface part) or overshoot it 2.5 mm into the body (a deep part).
      const pull = near.d - proud
      const dir = near.q.clone().sub(v).normalize()
      const target = v.clone().addScaledVector(dir, pull)
      next[i * 3] = lx + (target.x - wx) / scaleX
      next[i * 3 + 1] = ly + (target.y - wy) / scaleY
      next[i * 3 + 2] = lz + (target.z - wz) / scaleZ
    }
    // the meshopt transport packs attributes into INTERLEAVED buffers —
    // the snap rebuilds the positions into a fresh plain geometry (the
    // same contract the per-lobe reseat and the hair trim follow).
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(next, 3))
    const srcIndex = mesh.geometry.index
    if (srcIndex) {
      const flat = new Uint32Array(srcIndex.count)
      for (let i = 0; i < srcIndex.count; i++) flat[i] = srcIndex.getX(i)
      geo.setIndex(new THREE.BufferAttribute(flat, 1))
    }
    geo.computeVertexNormals()
    const old = mesh.geometry
    mesh.geometry = geo
    old.dispose()
  }
}

/** Curated REAL-SPACE seats for supplement structures whose own system's
 *  real bundle is a fragment scene — the endocrine bundle ships only the
 *  adrenals, the pineal and the pituitary, the lymphatic only the spleen
 *  and the thymus, so the median body fit EXTRAPOLATES every neck / throat /
 *  abdominal gland from an anchor span that does not contain it, and the
 *  procedural head itself is proportioned taller than the real one (the
 *  same measured defect the muscular head-cluster fit exists to fix).
 *  The final revision's live audit caught each one riding clear of its
 *  anatomy: the thyroid butterfly (and its isthmus and the four parathyroids)
 *  rode 85 mm high inside the mandible — behind the tongue, at the floor of
 *  the mouth — the pancreatic islets rode 250 mm into the lower neck, and
 *  the tonsils dropped onto the sternal notch. Each seat below is measured
 *  against the real body frame (mm, the same fixed GLB world the audit
 *  reads): the authored supplement geometry is mapped box-to-box onto the
 *  target, so the part keeps its authored shape while sitting exactly where
 *  its anatomy sits. The thoracic duct's seat carries the full course —
 *  the cisterna chyli at the aortic bifurcation, the ascent along the
 *  right-hand side of the vertebral column, and the terminal arch across
 *  the midline to the LEFT venous angle where the duct truly drains (the
 *  authored curve crosses left at the top; its fragment-fit placement never
 *  reached the venous angle at all). */
const REAL_SEATS: Record<string, { min: [number, number, number]; max: [number, number, number] }> = {
  // ——— the measured vessel-chain bridges (the connection audit's gaps) ———
  // Every box below is measured against the fixed real frame: the iliac
  // chain spans the aorta's measured L4 bifurcation (bottom vertex
  // (10, 949, 122)) down to the femoral mesh's groin origin (y 830,
  // x ±43..55) — the audit's 124 mm hole; the axillary spans the
  // subclavian's lateral end (±85, 1332, 100) to the brachial's humeral
  // origin (±144, 1273, 83); the popliteal spans the femoral's
  // adductor-hiatus end (y 470) to the tibial's origin (y 290) behind the
  // knee — the 184 mm hole; the brachiocephalic veins bridge the jugular /
  // subclavian unions (y 1337 / 1325..1340) down to the SVC's measured top
  // (y 1310, x −27..−4); the azygos rides the right para-spinal corridor
  // up into the SVC's posterior wall.
  'common-iliac-artery': { min: [-55, 875, 112], max: [55, 949, 147] },
  'external-iliac-artery': { min: [-55, 820, 100], max: [55, 885, 140] },
  // the venous twin: the femoral vein's measured groin origin (y 804,
  // x ±40..71) ascending up-medially to the IVC's measured lower union
  // (y 951, x −26..−2) — the audit's venous half of the iliac hole
  'common-iliac-vein': { min: [-55, 800, 95], max: [55, 953, 130] },
  // the inner end rises to overlap the subclavian's lateral reach (y up
  // to ~1356): the bridge must READ continuous at the shoulder, not park
  // beside it with a visible seam. The lateral end (x ±168, z from 74) now
  // lands ON the brachial's tucked shoulder end — the brachial's upper
  // medial band rides the arm's own medial wall (the GLB vessel surgery),
  // so the seat meets it there
  'axillary-artery': { min: [-168, 1268, 74], max: [168, 1348, 105] },
  'popliteal-artery': { min: [-82, 240, 45], max: [82, 475, 112] },
  'brachiocephalic-veins': { min: [-30, 1310, 104], max: [30, 1345, 125] },
  'azygos-vein': { min: [-26, 940, 45], max: [-6, 1315, 110] },
  // the thyroid butterfly flanking the 2nd–4th tracheal rings, its upper
  // poles against the thyroid cartilage's lower half (trachea y 1285..1395,
  // cartilage y 1391..1431, measured) — not the mandible floor it landed on
  thyroid: { min: [-25, 1366, 86], max: [25, 1404, 120] },
  // the isthmus bridging the trachea's front just below the cricoid, riding
  // ~8 mm proud of the trachea's anterior surface (z max 110, measured) so
  // the butterfly actually READS bridged at the midline
  'thyroid-isthmus': { min: [-9, 1366, 104], max: [9, 1378, 118] },
  // the four parathyroids on the POSTERIOR surfaces of the thyroid lobes
  'parathyroid-glands': { min: [-20, 1368, 76], max: [20, 1392, 88] },
  // the islets stud the real pancreas's course head→tail (pancreas measured
  // x −57..73, y 1004..1078, z 95..146) — riding the gland's FRONT surface as
  // visible teaching bumps (the builder's own “stud the ghost's course”
  // intent, and the nephron-overlay visibility precedent: a microscopic
  // structure rendered fully inside an opaque organ could never be seen or
  // highlighted), not the lower neck the fragment fit once flew them to
  'pancreatic-islets': { min: [-40, 1014, 134], max: [52, 1064, 150] },
  // the palatine tonsils in the lateral oropharyngeal walls beside the
  // tongue base (pharynx y 1409..1438, tongue y 1431..1467, measured)
  tonsils: { min: [-21, 1414, 110], max: [21, 1438, 132] },
  // the thoracic duct: cisterna chyli at the aortic bifurcation (aorta
  // bottom y 949), the right para-vertebral ascent, the arch over to the
  // LEFT venous angle (left IJV x 18..31, left subclavian vein x 19..94,
  // measured) — y 940..1338
  'thoracic-duct': { min: [-14, 940, 40], max: [30, 1338, 118] },
  // ——— the seated lymphatic + neural stations ———
  // the lymph-node stations' own span: the cervical chain along the jugular
  // sheath (y up to ~1400), the axillary cluster laterally (x ±90) and the
  // inguinal cluster at the groin (y ~780, the femoral vein band y 770..804)
  // — the three chains the manifest's spleen proxy once stood in for
  'lymph-nodes': { min: [-90, 780, 70], max: [90, 1400, 150] },
  // the cisterna chyli: the dilation at the duct's own origin, anterior to
  // L1–L2 (the lumbar vertebrae measure y 905..1072), just below the duct
  // seat's own start (y 940) — the card the duct proxy once stood in for
  'cisterna-chyli': { min: [-14, 900, 35], max: [2, 948, 58] },
  // the sympathetic trunk: anterolateral to the vertebral bodies (the
  // thoracic vertebrae measure x ±37, y 1050..1377, z 11..101) the whole
  // span the spinal-cord proxy once stood in for
  'sympathetic-chain': { min: [-24, 890, 60], max: [24, 1400, 95] },
  // ——— the hypothalamo-hypophyseal mini-assembly ———
  // the real pituitary measures x −7..6, y 1523..1536, z 101..111 — the
  // hypothalamic nuclei sit in the third ventricle's floor directly above
  // it (the pituitary proxy once stood in for both) and the infundibulum is
  // the stalk bridging the two
  'hypothalamic-nuclei': { min: [-14, 1538, 95], max: [14, 1562, 112] },
  infundibulum: { min: [-5, 1530, 98], max: [5, 1544, 108] },
  // ——— the thyroid arteries ———
  // the superior pair from the carotid bifurcation (the carotid's upper
  // reach measures y 1374) down onto the seated butterfly's upper poles
  // (seat top y 1404); the inferior pair from the subclavian's course
  // (y 1307..1356) curving up to the lower poles (seat bottom y 1366)
  'superior-thyroid-arteries': { min: [-23, 1360, 90], max: [23, 1410, 120] },
  'inferior-thyroid-arteries': { min: [-60, 1300, 80], max: [60, 1375, 120] },
}

/** Seat a supplement mesh onto its curated real-frame box: the mesh keeps
 *  its authored geometry (the local box the builder authored), and takes a
 *  per-axis scale plus a re-anchor so that box lands exactly on the seat's
 *  target. Per-axis is deliberate — a gland's authored depth and the real
 *  depth differ, and blobs tolerate the anisotropy — and the transform is
 *  idempotent by construction (applied once per fresh build, never on the
 *  cached supplement group's re-attach). */
function applyRealSeat(
  mesh: THREE.Object3D,
  seat: { min: [number, number, number]; max: [number, number, number] },
): void {
  // the authored local transform — a part may be a bare mesh carrying its
  // own position + scale (the isthmus nub), not just an identity group, and
  // the seat must COMPOSE with it, not overwrite it
  const p0 = mesh.position.clone()
  const s0 = mesh.scale.clone()
  // the authored local box — the caller seats the mesh under an
  // identity-transform group, so the object-local box is the proc body box
  const local = new THREE.Box3().setFromObject(mesh)
  if (local.isEmpty()) return
  const c = local.getCenter(new THREE.Vector3())
  const s = local.getSize(new THREE.Vector3())
  // the target box center and size
  const tc = new THREE.Vector3(
    (seat.min[0] + seat.max[0]) / 2,
    (seat.min[1] + seat.max[1]) / 2,
    (seat.min[2] + seat.max[2]) / 2,
  )
  const ts = new THREE.Vector3(
    seat.max[0] - seat.min[0],
    seat.max[1] - seat.min[1],
    seat.max[2] - seat.min[2],
  )
  // the per-axis scale, guarded against degenerate authored dimensions
  const kx = THREE.MathUtils.clamp(ts.x / Math.max(s.x, 1e-3), 0.05, 20)
  const ky = THREE.MathUtils.clamp(ts.y / Math.max(s.y, 1e-3), 0.05, 20)
  const kz = THREE.MathUtils.clamp(ts.z / Math.max(s.z, 1e-3), 0.05, 20)
  // scale the authored transform, then re-anchor so the world box center
  // lands on the seat's center: q = tc − k·c + k·p0 keeps a bare mesh's
  // authored position in the composition (position + k·scale · geometry)
  mesh.scale.set(s0.x * kx, s0.y * ky, s0.z * kz)
  mesh.position.set(
    tc.x - kx * c.x + kx * p0.x,
    tc.y - ky * c.y + ky * p0.y,
    tc.z - kz * c.z + kz * p0.z,
  )
  mesh.updateMatrixWorld(true)
}

/** Union the seated supplements' world boxes into the scene bounds so the
 *  system page's camera frames them (the endocrine page must show the
 *  thyroid at the neck and the islets at the pancreas, not crop them). */
function expandBoundsBySeatedParts(seated: Part[], built: BuiltScene): void {
  if (seated.length === 0) return
  const box = new THREE.Box3()
  for (const p of seated) box.expandByObject(p.mesh)
  if (!box.isEmpty()) built.bounds.union(box)
}

/** Attach the skin's seam-underlay (EXP-18): the real skin ships with open
 *  seams — the anatomical openings (mouth, nostrils, nail beds, the genital
 *  aperture) plus hairline cracks along the forearms, the neck and the
 *  shins — and through those slits the red muscle and vessel layers showed
 *  as streaks on the surface (the audit's live boundary scan: 459 open
 *  edges, ~87% with counterparts within 3 mm). The underlay is a copy of
 *  the skin inset ~3 mm along the vertex normals and rendered in the SAME
 *  skin material just behind the outer surface, so a seam now looks
 *  through to skin-toned geometry instead of the deep layers — the cracks
 *  close visually without touching the source topology. It rides the skin
 *  mesh as a child (so layer visibility, highlights, X-ray and the female
 *  warp all gate it with the skin) and never steals the pick. */
function attachSkinUnderlay(mesh: THREE.Mesh) {
  // idempotent: a cached GLB re-registering must not stack underlays
  if (mesh.userData.skinUnderlayAttached === true) return
  const pos = mesh.geometry.attributes.position
  const nor = mesh.geometry.attributes.normal
  if (!pos || !nor) return
  const count = pos.count
  // plain Float32 copies — the meshopt transport packs attributes into
  // INTERLEAVED buffers whose clone() shares the same backing array, so
  // writing through a cloned attribute would silently rewrite the skin's
  // own positions. Reading via getX/getY/getZ and writing a fresh array
  // keeps the two meshes fully independent.
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  // the GLB nodes carry the mm→unit scale — the inset pull is specified in
  // WORLD mm, so convert through the mesh's live world scale
  mesh.updateMatrixWorld(true)
  const ws = mesh.getWorldScale(new THREE.Vector3())
  const worldScale = Math.max(Math.abs(ws.x), Math.abs(ws.y), Math.abs(ws.z), 1e-6)
  const pull = -3.0 / worldScale
  for (let i = 0; i < count; i++) {
    // pull INWARD along the vertex normal — behind the outer surface
    positions[i * 3] = pos.getX(i) + nor.getX(i) * pull
    positions[i * 3 + 1] = pos.getY(i) + nor.getY(i) * pull
    positions[i * 3 + 2] = pos.getZ(i) + nor.getZ(i) * pull
    normals[i * 3] = nor.getX(i)
    normals[i * 3 + 1] = nor.getY(i)
    normals[i * 3 + 2] = nor.getZ(i)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3))
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3))
  // the index may also ride an interleaved buffer — rebuild it flat
  const srcIndex = mesh.geometry.index
  if (srcIndex) {
    const flat = new Uint32Array(srcIndex.count)
    for (let i = 0; i < srcIndex.count; i++) flat[i] = srcIndex.getX(i)
    geo.setIndex(new THREE.BufferAttribute(flat, 1))
  }
  const underlay = new THREE.Mesh(geo, mesh.material)
  underlay.userData = { ...underlay.userData, sid: "skin", layer: 0, origTissue: "skin" }
  // never steal the pick — the outer surface owns the raycast
  underlay.raycast = () => {}
  // Object3D.add() never marks the child's world matrix dirty — the
  // underlay would keep its constructor IDENTITY matrixWorld (the GLB
  // nodes carry the mm→unit scale, so an unparented-transform child
  // rendered ~9× oversized: the "giant blob" regression). Dirty the flag
  // AND force the subtree update so every later pass sees the true pose.
  underlay.matrixWorldNeedsUpdate = true
  mesh.add(underlay)
  mesh.updateMatrixWorld(true)
  mesh.userData.skinUnderlayAttached = true
}

/** Trim the source hair mesh to the scalp (the final mesh revision): the
 *  BodyParts3D 'hair' node ships the scalp PLUS a coarse pubic tuft, and
 *  the tuft's jagged strand geometry rendered as a dark, torn-looking void
 *  over the genital base at study distance (it read as a hole in the body
 *  to every reviewer). Every other region of the surface-study figure is
 *  intentionally clean skin, so the tuft goes: triangles whose corners
 *  ride below the neck line leave the geometry and the scalp stays exactly
 *  as authored. Idempotent — the cached GLB mesh re-registers safely. */
function trimHairToScalp(mesh: THREE.Mesh): void {
  // the cached mesh must never be re-trimmed (a second pass would find the
  // geometry already local-only and re-run harmlessly, but the stamp keeps
  // the intent explicit and skips the work)
  if (mesh.userData.hairTrimmed === true) return
  mesh.userData.hairTrimmed = true
  mesh.updateWorldMatrix(true, false)
  const geo = mesh.geometry
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined
  if (!pos) return
  const index = geo.index
  const triCount = index ? index.count / 3 : pos.count / 3
  if (triCount < 1) return
  // the world-y of one vertex through the mesh's own transform — the GLB
  // nodes carry their TRS, and the pubic tuft (~y 750–850) sits far below
  // the scalp (~y 1400–1650) with nothing in between
  const e = mesh.matrixWorld.elements
  const worldY = (i: number) => e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
  const outPos: number[] = []
  const outIdx: number[] = []
  const seen = new Map<number, number>()
  const emit = (vi: number) => {
    let dst = seen.get(vi)
    if (dst == null) {
      dst = outPos.length / 3
      outPos.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
      seen.set(vi, dst)
    }
    return dst
  }
  for (let t = 0; t < triCount; t++) {
    const a = index ? index.getX(t * 3) : t * 3
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2
    // keep a triangle only when EVERY corner rides at the scalp (y ≥ 1100
    // — the neck line, comfortably inside the 550-unit gap between the
    // tuft and the scalp)
    if (worldY(a) < 1100 || worldY(b) < 1100 || worldY(c) < 1100) continue
    outIdx.push(emit(a), emit(b), emit(c))
  }
  if (outIdx.length === 0) return
  // plain Float32 attributes — the meshopt transport's interleaved buffers
  // cannot back a re-indexed geometry
  const next = new THREE.BufferGeometry()
  next.setAttribute("position", new THREE.Float32BufferAttribute(outPos, 3))
  next.setIndex(outIdx)
  next.computeVertexNormals()
  const old = mesh.geometry
  mesh.geometry = next
  old.dispose()
}

/** Close a real mesh's small open boundary loops with flat centroid-fan
 *  caps. BodyParts3D ships vessels as open tubes cut from a full-body tree —
 *  each free end reads as a dark hole wherever it terminates in free air.
 *  Loops up to 96 edges (vessel-mouth sized after decimation) are capped;
 *  larger cut sheets (organs opened by the source) stay as authored. The cap
 *  carries its own outward normal so the existing shading is untouched. */
export function capBoundaryLoops(mesh: THREE.Mesh, maxLoopEdges = 160): void {
  const geo = mesh.geometry
  const idx = geo.index
  if (idx == null) return
  const pos = geo.attributes.position
  const nor = geo.attributes.normal as THREE.BufferAttribute | undefined
  if (pos == null || nor == null) return
  const count = idx.count
  // an edge used by exactly one triangle is a boundary edge
  const edgeCount = new Map<number, number>()
  const edgeOf = (a: number, b: number) => (a < b ? a * 0x400000 + b : b * 0x400000 + a)
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx.getX(t + k)
      const b = idx.getX(t + ((k + 1) % 3))
      const key = edgeOf(a, b)
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1)
    }
  }
  // the directed boundary pairs (a→b as the single triangle winds them),
  // indexed by their tail vertex — a forked vertex (two mouths sharing one
  // vertex) carries several outgoing pairs, which a plain tail→head map
  // would silently collapse
  const pairs: Array<[number, number]> = []
  const outAt = new Map<number, number[]>()
  for (let t = 0; t < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx.getX(t + k)
      const b = idx.getX(t + ((k + 1) % 3))
      if ((edgeCount.get(edgeOf(a, b)) ?? 0) !== 1) continue
      outAt.set(a, [...(outAt.get(a) ?? []), pairs.length])
      pairs.push([a, b])
    }
  }
  if (pairs.length === 0) return
  // walk the pairs into closed loops (an unresolvable walk stays as the
  // source authored it — never invent geometry around a torn edge)
  const loops: number[][] = []
  const used = new Uint8Array(pairs.length)
  for (let seed = 0; seed < pairs.length; seed++) {
    if (used[seed] === 1) continue
    const loop: number[] = []
    let [tail, head] = pairs[seed]
    let cur = seed
    for (let guard = 0; guard <= pairs.length; guard++) {
      used[cur] = 1
      loop.push(tail)
      if (head === pairs[seed][0]) break
      const outs = outAt.get(head) ?? []
      cur = -1
      for (const o of outs) {
        if (used[o] === 0) {
          cur = o
          break
        }
      }
      if (cur < 0) break
      ;[tail, head] = pairs[cur]
    }
    if (loop.length >= 3 && head === pairs[seed][0]) loops.push(loop)
  }
  const capped = loops.filter((l) => l.length <= maxLoopEdges)
  if (capped.length === 0) return
  // rebuild plain float32 attributes with the cap fans appended (getX-based
  // copy — the source attributes may be interleaved or quantized)
  const total = pos.count + capped.length
  const posArr = new Float32Array(total * 3)
  const norArr = new Float32Array(total * 3)
  for (let i = 0; i < pos.count; i++) {
    posArr[i * 3] = pos.getX(i)
    posArr[i * 3 + 1] = pos.getY(i)
    posArr[i * 3 + 2] = pos.getZ(i)
    norArr[i * 3] = nor.getX(i)
    norArr[i * 3 + 1] = nor.getY(i)
    norArr[i * 3 + 2] = nor.getZ(i)
  }
  const newIdx: number[] = []
  const v = new THREE.Vector3()
  const centroid = new THREE.Vector3()
  const meshCenter = new THREE.Vector3()
  const n = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  // the mesh's own centroid — each cap's normal points AWAY from it
  for (let i = 0; i < pos.count; i++) meshCenter.add(v.fromBufferAttribute(pos, i))
  meshCenter.multiplyScalar(1 / pos.count)
  let nextIdx = pos.count
  for (const loop of capped) {
    centroid.set(0, 0, 0)
    for (const vi of loop) centroid.add(v.fromBufferAttribute(pos, vi))
    centroid.multiplyScalar(1 / loop.length)
    // Newell's plane normal for the loop, oriented away from the mesh center
    n.set(0, 0, 0)
    for (let i = 0; i < loop.length; i++) {
      e1.fromBufferAttribute(pos, loop[i])
      e2.fromBufferAttribute(pos, loop[(i + 1) % loop.length])
      n.x += (e1.y - e2.y) * (e1.z + e2.z)
      n.y += (e1.z - e2.z) * (e1.x + e2.x)
      n.z += (e1.x - e2.x) * (e1.y + e2.y)
    }
    if (n.lengthSq() < 1e-10) {
      // a shuffled or zigzag walk can zero Newell's sum — fall back to the
      // mouth's own outward axis (the centroid away from the mesh's center)
      n.copy(centroid).sub(meshCenter)
      if (n.lengthSq() < 1e-10) continue
    }
    n.normalize()
    if (n.dot(e1.copy(centroid).sub(meshCenter)) < 0) n.negate()
    const cIdx = nextIdx++
    posArr[cIdx * 3] = centroid.x
    posArr[cIdx * 3 + 1] = centroid.y
    posArr[cIdx * 3 + 2] = centroid.z
    norArr[cIdx * 3] = n.x
    norArr[cIdx * 3 + 1] = n.y
    norArr[cIdx * 3 + 2] = n.z
    // the fan's winding must agree with the outward normal: check the first
    // fan triangle and flip the whole fan if it disagrees
    e1.fromBufferAttribute(pos, loop[0]).sub(centroid)
    e2.fromBufferAttribute(pos, loop[1]).sub(centroid)
    const ccw = e2.clone().cross(e1).dot(n) > 0
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i]
      const b = loop[(i + 1) % loop.length]
      if (ccw) newIdx.push(cIdx, b, a)
      else newIdx.push(cIdx, a, b)
    }
  }
  if (newIdx.length === 0) return
  const merged = new Uint32Array(idx.count + newIdx.length)
  for (let i = 0; i < idx.count; i++) merged[i] = idx.getX(i)
  merged.set(newIdx, idx.count)
  const fixed = new THREE.BufferGeometry()
  fixed.setAttribute('position', new THREE.BufferAttribute(posArr, 3))
  fixed.setAttribute('normal', new THREE.BufferAttribute(norArr, 3))
  if (geo.attributes.uv) fixed.setAttribute('uv', geo.attributes.uv)
  if (geo.attributes.color) fixed.setAttribute('color', geo.attributes.color)
  fixed.setIndex(new THREE.BufferAttribute(merged, 1))
  fixed.computeBoundingSphere()
  fixed.computeBoundingBox()
  mesh.geometry = fixed
  geo.dispose()
}

/** Convert the loaded GLTF group into a BuiltScene using manifest meta. */
function toBuiltScene(
  root: THREE.Group,
  meta: Record<string, { tissue: TissueKey; layer: number }>,
): { built: BuiltScene; hasMesh: Set<string> } {
  const parts: Part[] = []
  const hasMesh = new Set<string>()
  // GLB nodes we don't have meta for would render unpickable and unfiltered —
  // remove them so every visible mesh is a registered, pickable part.
  const keep: THREE.Object3D[] = []
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    const sid = mesh.name
    const m = meta[sid]
    if (!m) return
    // BodyParts3D meshes ship position-only. A MeshStandardMaterial without
    // normals lights with a zero vector — i.e. everything renders black.
    // The geometry is indexed with unique vertices, so this yields smooth
    // shading; works on interleaved (meshopt) attributes too.
    if (!mesh.geometry.attributes.normal) {
      mesh.geometry.computeVertexNormals()
    }
    // source-geometry fixups (over-broad sheets) run before registration so
    // every later measurement — picking, labels, framing — sees the fixed box
    const fixup = MESH_FIXUPS[sid]
    if (fixup) applyMeshFixup(mesh, fixup)
    // close the vessel mouths: BodyParts3D ships vessels as open tubes cut
    // from a full-body tree, and wherever such an end terminates in free air
    // the open ring reads as a dark hole (the aorta's bifurcation end, the
    // carotids' tops, the arm and leg vessels' ends). Small boundary loops
    // (vessel-mouth sized) get a flat centroid-fan cap with its own outward
    // normal; larger cut sheets stay as the source authored them.
    capBoundaryLoops(mesh)
    mesh.material = tissueMaterial(m.tissue)
    mesh.userData.sid = sid
    mesh.userData.layer = m.layer
    // the skin carries its seam-underlay from the moment it registers
    if (sid === "skin") attachSkinUnderlay(mesh)
    // the hair keeps its scalp only — the coarse pubic tuft is trimmed
    if (sid === "hair") trimHairToScalp(mesh)
    parts.push({ mesh, sid, layer: m.layer })
    hasMesh.add(sid)
    keep.push(mesh)
  })
  const group = new THREE.Group()
  for (const k of keep) group.add(k)
  // swap the blob eye nodes for the detailed eye assembly (cornea, iris,
  // lens, coats, ciliary body, optic nerve, extraocular muscles…)
  replaceEyeBlobs(group, parts, hasMesh, meta)
  const builtScene = finishScene(group, parts)
  return { built: builtScene, hasMesh }
}

/** One globe detected inside a GLB eye mesh. */
interface EyeGlobe {
  center: THREE.Vector3
  radius: number
  mirror: boolean
}

/** Split an eye mesh's world vertices into globe clusters along x — the
 *  paired globes ship merged in one node separated by the nose bridge. */
function splitEyeGlobes(mesh: THREE.Mesh): { globes: EyeGlobe[]; axisCenterX: number } {
  const pos = mesh.geometry.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const pts: THREE.Vector3[] = []
  for (let i = 0; i < pos.count; i++) {
    // clone each transformed vertex — reusing one vector would collapse the
    // whole cluster onto the final vertex
    pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).clone())
  }
  // 1-D largest-gap split: a merged pair shows a wide x gap at the midline
  const xs = pts.map((p) => p.x).sort((a, b) => a - b)
  const extent = xs[xs.length - 1] - xs[0] || 1
  let splitValue = NaN
  let bestGap = 0
  for (let i = 1; i < xs.length; i++) {
    const gap = xs[i] - xs[i - 1]
    if (gap > bestGap) {
      bestGap = gap
      splitValue = (xs[i] + xs[i - 1]) / 2
    }
  }
  const clusters: THREE.Vector3[][] = []
  if (bestGap > extent * 0.22) {
    clusters.push(pts.filter((p) => p.x < splitValue))
    clusters.push(pts.filter((p) => p.x >= splitValue))
  } else {
    clusters.push(pts)
  }
  const axisCenterX = (xs[0] + xs[xs.length - 1]) / 2
  const globes: EyeGlobe[] = []
  for (const cluster of clusters) {
    if (cluster.length < 8) continue
    const box = new THREE.Box3()
    for (const p of cluster) box.expandByPoint(p)
    const center = box.getCenter(new THREE.Vector3())
    let radius = 0
    for (const p of cluster) radius = Math.max(radius, p.distanceTo(center))
    globes.push({ center, radius, mirror: center.x < axisCenterX })
  }
  return { globes, axisCenterX }
}

/** Replace every GLB 'eye' blob with the detailed eye assembly, scaled to
 *  the blob's own globe diameter and placed at its world center facing the
 *  body's anterior (+z). The real cornea / iris / lens / optic-nerve meshes
 *  sit in the same volume, so they are retired with the blob. */
function replaceEyeBlobs(
  group: THREE.Group,
  parts: Part[],
  hasMesh: Set<string>,
  meta: Record<string, { tissue: TissueKey; layer: number }>,
): void {
  const eyeMeshes = parts.filter((p) => p.sid === 'eye').map((p) => p.mesh as THREE.Mesh)
  if (eyeMeshes.length === 0) return
  const layerOf = (sid: string) => meta[sid]?.layer ?? 3
  // the detailed assembly provides its own cornea, iris, lens and nerve
  const superseded = new Set<string>(['eye', 'cornea', 'iris', 'lens', 'optic-nerve'])
  for (let i = parts.length - 1; i >= 0; i--) {
    if (!superseded.has(parts[i].sid)) continue
    group.remove(parts[i].mesh)
    hasMesh.delete(parts[i].sid)
    parts.splice(i, 1)
  }
  for (const eyeMesh of eyeMeshes) {
    // the mesh nodes carry their own TRS and the group sits at identity, so
    // the local matrix chain is the world placement
    eyeMesh.updateMatrixWorld(true)
    const { globes } = splitEyeGlobes(eyeMesh)
    for (const globe of globes) {
      const eye = buildDetailedEye()
      const diameter = 2 * globe.radius
      // left globes mirror scale.x so the nerve's medial curve stays symmetrical
      eye.group.scale.set(globe.mirror ? -diameter : diameter, diameter, diameter)
      eye.group.position.copy(globe.center)
      group.add(eye.group)
      registerEyeParts(eye, layerOf, parts)
      for (const def of eye.partDefs) hasMesh.add(def.sid)
    }
  }
}

/** Curated focus proxies for LISTED structures whose real bundle carries
 *  no geometry and whose name shares no stem with any meshed sibling — the
 *  automatic derivation (3D-04) cannot invent anatomical parenthood, so
 *  these pair every listed part with the meshed organ that owns or carries
 *  it (histology → its organ's specimen, regions → their parent organ,
 *  fetal/cellular items → their vessel of residence). Every target below is
 *  real-mesh or supplement geometry that exists in that system's scene, so
 *  each explorer row resolves to visible, focusable 3D anatomy — clicking
 *  it flies the camera onto the owning organ and highlights it. */
const CONTENT_FOCUS_PROXIES: Record<string, Record<string, string>> = {
  skeletal: {
    "coronal-suture": "frontal",
    fontanelles: "frontal",
    "pubic-symphysis": "hip-bone",
    "annulus-fibrosus": "lumbar-vertebrae",
    "intervertebral-foramen": "lumbar-vertebrae",
    "nucleus-pulposus": "lumbar-vertebrae",
    periosteum: "femur",
    "articular-cartilage": "femur",
    "compact-bone": "femur",
    "joint-capsule": "femur",
    "synovial-fluid": "femur",
    "synovial-membrane": "femur",
    canaliculi: "femur",
    "central-canal": "femur",
    endosteum: "femur",
    "epiphyseal-line": "femur",
    "growth-plate": "femur",
    lacunae: "femur",
    "medullary-cavity": "femur",
    osteoblasts: "femur",
    osteoclasts: "femur",
    osteocytes: "femur",
    osteon: "femur",
    "red-bone-marrow": "femur",
    "spongy-bone": "femur",
    "yellow-bone-marrow": "femur",
  },
  muscular: {
    "deep-fascia": "gluteus-maximus",
    aponeurosis: "external-oblique",
    "acetylcholine-receptor": "biceps-brachii",
    "actin-myofilaments": "biceps-brachii",
    "creatine-phosphate-system": "biceps-brachii",
    dystrophin: "biceps-brachii",
    endomysium: "biceps-brachii",
    epimysium: "biceps-brachii",
    "golgi-tendon-organ": "biceps-brachii",
    "motor-end-plate": "biceps-brachii",
    "motor-unit": "biceps-brachii",
    "muscle-spindle": "biceps-brachii",
    myofibrils: "biceps-brachii",
    myosin: "biceps-brachii",
    "neuromuscular-junction": "biceps-brachii",
    perimysium: "biceps-brachii",
    sarcolemma: "biceps-brachii",
    sarcomere: "biceps-brachii",
    "sarcoplasmic-reticulum": "biceps-brachii",
    "synaptic-vesicles": "biceps-brachii",
    titin: "biceps-brachii",
    "transverse-tubules": "biceps-brachii",
    tropomyosin: "biceps-brachii",
    "troponin-complex": "biceps-brachii",
    "type-i-fibers": "biceps-brachii",
    "type-ii-fibers": "biceps-brachii",
  },
  cardiovascular: {
    "anterior-cardiac-veins": "right-atrium",
    "bundle-of-his": "left-ventricle",
    "cardiac-conduction-system": "right-atrium",
    "chordae-tendineae": "mitral-valve",
    "coronary-sinus": "coronary-arteries",
    "ductus-arteriosus": "pulmonary-trunk",
    endocardium: "left-ventricle",
    epicardium: "left-ventricle",
    "fibrous-pericardium": "left-ventricle",
    "foramen-ovale": "right-atrium",
    "fossa-ovalis": "right-atrium",
    "great-cardiac-vein": "coronary-arteries",
    "left-anterior-descending-artery": "coronary-arteries",
    "left-bundle-branch": "left-ventricle",
    "circumflex-artery": "coronary-arteries",
    "left-coronary-artery": "coronary-arteries",
    "middle-cardiac-vein": "coronary-arteries",
    "moderator-band": "right-ventricle",
    myocardium: "left-ventricle",
    "papillary-muscles": "left-ventricle",
    "pericardial-cavity": "left-ventricle",
    "purkinje-fibers": "left-ventricle",
    "right-bundle-branch": "right-ventricle",
    "right-coronary-artery": "coronary-arteries",
    "serous-pericardium": "left-ventricle",
    "ductus-venosus": "inferior-vena-cava",
    "umbilical-arteries": "aorta",
    "umbilical-vein": "inferior-vena-cava",
    arterioles: "radial-artery",
    "venous-valves": "great-saphenous-vein",
    venules: "superficial-arm-veins",
    anastomosis: "radial-artery",
    plasma: "aorta",
    capillaries: "radial-artery",
    endothelium: "aorta",
    erythrocytes: "aorta",
    hemoglobin: "aorta",
    leukocytes: "aorta",
    metarteriole: "radial-artery",
    platelets: "aorta",
    "precapillary-sphincter": "radial-artery",
    "tunica-adventitia": "aorta",
    "tunica-intima": "aorta",
    "tunica-media": "aorta",
    "vasa-vasorum": "aorta",
    "basilar-artery": "common-carotid-artery",
    "dural-venous-sinuses": "internal-jugular-vein",
  },
  urinary: {
    "arcuate-arteries": "kidney",
    "arcuate-veins": "kidney",
    "fenestrated-endothelium": "nephron",
    "filtration-slit-diaphragm": "nephron",
    "glomerular-basement-membrane": "nephron",
    "interlobar-arteries": "kidney",
    "interlobular-arteries": "kidney",
    "interlobular-veins": "kidney",
    "juxtaglomerular-apparatus": "nephron",
    "juxtaglomerular-cells": "nephron",
    "juxtamedullary-nephrons": "nephron",
    "macula-densa": "nephron",
    "medullary-ray": "kidney",
    "mesangial-cells": "nephron",
    "papillary-ducts": "kidney",
    "perirenal-fat": "kidney",
    podocytes: "nephron",
    "renal-capsule": "kidney",
    "renal-columns": "kidney",
    "renal-cortex": "kidney",
    "renal-fascia": "kidney",
    "renal-hilum": "kidney",
    "renal-medulla": "kidney",
    "renal-papilla": "kidney",
    "renal-sinus": "kidney",
    "stellate-veins": "kidney",
    "external-urethral-sphincter": "urethra",
    "internal-urethral-sphincter": "urethra",
  },
  respiratory: {
    "nasal-conchae": "nasal-cavity",
    "nasal-septum": "nasal-cavity",
    "nasal-vestibule": "nasal-cavity",
    "olfactory-epithelium": "nasal-cavity",
    "paranasal-sinuses": "nasal-cavity",
    "pharyngeal-tonsil": "pharynx",
    "olfactory-bulb": "nasal-cavity",
    "arytenoid-cartilage": "larynx",
    "cricothyroid-membrane": "cricoid-cartilage",
    glottis: "larynx",
    "intrinsic-laryngeal-muscles": "larynx",
    "vocal-folds": "larynx",
    "parietal-pleura": "lungs",
    "visceral-pleura": "lungs",
    "left-lower-lobe": "lungs",
    "left-upper-lobe": "lungs",
    "pleural-cavity": "lungs",
    "right-lower-lobe": "lungs",
    "right-middle-lobe": "lungs",
    "right-upper-lobe": "lungs",
    "alveolar-duct": "lungs",
    "alveolar-macrophages": "lungs",
    "alveolar-pore": "lungs",
    "alveolar-sac": "lungs",
    bronchioles: "bronchi",
    "cardiac-notch": "lungs",
    carina: "trachea",
    "costodiaphragmatic-recess": "diaphragm",
    "lobar-bronchi": "bronchi",
    "pulmonary-arteries": "lungs",
    "pulmonary-capillaries": "lungs",
    "pulmonary-hilum": "lungs",
    surfactant: "lungs",
    "pulmonary-veins": "lungs",
    "respiratory-bronchioles": "bronchi",
    "respiratory-membrane": "lungs",
    "segmental-bronchi": "bronchi",
    "terminal-bronchioles": "bronchi",
    "type-i-pneumocytes": "lungs",
    "type-ii-pneumocytes": "lungs",
  },
  nervous: {
    "cn-vi-abducens": "brainstem",
    "cn-xi-accessory": "brainstem",
    "cn-vii-facial": "brainstem",
    "cn-ix-glossopharyngeal": "brainstem",
    "cn-xii-hypoglossal": "brainstem",
    "cn-iii-oculomotor": "brainstem",
    "cn-i-olfactory": "cerebrum",
    "cn-ii-optic": "optic-nerve",
    "cn-v-trigeminal": "brainstem",
    "cn-iv-trochlear": "brainstem",
    "cn-x-vagus": "brainstem",
    "cn-viii-vestibulocochlear": "brainstem",
    "inner-ear": "brainstem",
    "substantia-nigra": "midbrain",
    "cauda-equina": "spinal-cord",
    "corticospinal-tract": "spinal-cord",
    "dorsal-column-tract": "spinal-cord",
    "dorsal-root": "spinal-cord",
    "dorsal-root-ganglia": "spinal-cord",
    "spinal-nerve": "spinal-cord",
    "spinothalamic-tract": "spinal-cord",
    "ventral-root": "spinal-cord",
    "median-nerve": "spinal-cord",
    "radial-nerve": "spinal-cord",
    "ulnar-nerve": "spinal-cord",
    "femoral-nerve": "spinal-cord",
    "sciatic-nerve": "spinal-cord",
    "arachnoid-granulations": "cerebrum",
    "arachnoid-mater": "cerebrum",
    "dura-mater": "cerebrum",
    "epidural-space": "spinal-cord",
    "falx-cerebri": "cerebrum",
    meninges: "cerebrum",
    "pia-mater": "cerebrum",
    "subarachnoid-space": "cerebrum",
    "tentorium-cerebelli": "cerebellum",
    "basal-nuclei": "thalamus",
    "brain-ventricles": "cerebrum",
    "broca-area": "cerebrum",
    "caudate-nucleus": "thalamus",
    "cerebrospinal-fluid": "cerebrum",
    "choroid-plexus": "cerebrum",
    "circle-of-willis": "brainstem",
    "frontal-lobe": "cerebrum",
    "gray-matter": "spinal-cord",
    "internal-capsule": "thalamus",
    "limbic-system": "hippocampus",
    "occipital-lobe": "cerebrum",
    "parietal-lobe": "cerebrum",
    "postcentral-gyrus": "cerebrum",
    "precentral-gyrus": "cerebrum",
    "primary-motor-cortex": "cerebrum",
    "somatosensory-cortex": "cerebrum",
    putamen: "thalamus",
    "reticular-formation": "brainstem",
    "temporal-lobe": "cerebrum",
    "wernicke-area": "cerebrum",
    "white-matter": "spinal-cord",
  },
  digestive: {
    fauces: "tongue",
    gingiva: "teeth",
    "lingual-papillae": "tongue",
    "parotid-duct": "salivary-glands",
    "sublingual-glands": "salivary-glands",
    "submandibular-duct": "salivary-glands",
    "taste-buds": "tongue",
    "periodontal-ligament": "teeth",
    "tooth-dentin": "teeth",
    "tooth-enamel": "teeth",
    "tooth-pulp": "teeth",
    "lower-esophageal-sphincter": "esophagus",
    "brunner-glands": "duodenum",
    "chief-cells": "stomach",
    enterocytes: "small-intestine",
    "g-cells": "stomach",
    "gastric-antrum": "stomach",
    "gastric-body": "stomach",
    "gastric-fundus": "stomach",
    "gastric-pits": "stomach",
    rugae: "stomach",
    "goblet-cells": "small-intestine",
    "greater-omentum": "stomach",
    haustra: "large-intestine",
    "hepatic-lobules": "liver",
    "hepatic-sinusoids": "liver",
    "intestinal-crypts": "small-intestine",
    "intestinal-villi": "small-intestine",
    jejunum: "small-intestine",
    "kupffer-cells": "liver",
    mesentery: "small-intestine",
    mesoappendix: "appendix",
    "pancreatic-acini": "pancreas",
    "pancreatic-duct": "pancreas",
    "parietal-cells": "stomach",
    "plicae-circulares": "small-intestine",
    "portal-triad": "liver",
    pylorus: "stomach",
    "taeniae-coli": "large-intestine",
    "anal-columns": "rectum",
    "anal-transition-zone": "rectum",
    "external-anal-sphincter": "rectum",
    "internal-anal-sphincter": "rectum",
    "sigmoid-colon": "descending-colon",
    "hard-palate": "teeth",
    "oral-cavity": "tongue",
    "oral-vestibule": "teeth",
    "soft-palate": "tongue",
    "ileocecal-valve": "large-intestine",
    ileum: "small-intestine",
  },
  endocrine: {
    "adrenal-cortex": "adrenal-glands",
    "adrenal-medulla": "adrenal-glands",
    "chromaffin-cells": "adrenal-glands",
    "pancreatic-alpha-cells": "pancreatic-islets",
    "pancreatic-beta-cells": "pancreatic-islets",
    "zona-fasciculata": "adrenal-glands",
    "zona-glomerulosa": "adrenal-glands",
    "zona-reticularis": "adrenal-glands",
    "adipose-tissue": "adrenal-glands",
    "anterior-pituitary": "pituitary",
    chromophobes: "pituitary",
    corticotropes: "pituitary",
    gonadotropes: "pituitary",
    "hypophyseal-portal-system": "pituitary",
    "hypothalamo-hypophyseal-tract": "pituitary",
    lactotropes: "pituitary",
    "paraventricular-nucleus": "pituitary",
    pituicytes: "pituitary",
    "posterior-pituitary": "pituitary",
    somatotropes: "pituitary",
    "supraoptic-nucleus": "pituitary",
    thyrotropes: "pituitary",
    "oxyphil-cells": "parathyroid-glands",
    "parafollicular-cells": "thyroid",
    "parathyroid-chief-cells": "parathyroid-glands",
    "thyroid-colloid": "thyroid",
    "thyroid-follicles": "thyroid",
    "thyroid-isthmus": "thyroid",
  },
  lymphatic: {
    "marginal-zone": "spleen",
    "peyer-patches": "lymph-nodes",
    "red-pulp": "spleen",
    "splenic-cords": "spleen",
    "splenic-trabeculae": "spleen",
    "white-pulp": "spleen",
    "right-lymphatic-duct": "thoracic-duct",
    "thymic-cortex": "thymus",
    "thymic-medulla": "thymus",
    "germinal-center": "lymph-nodes",
    "high-endothelial-venules": "lymph-nodes",
    "medullary-cords": "lymph-nodes",
    paracortex: "lymph-nodes",
    "subcapsular-sinus": "lymph-nodes",
    "afferent-lymphatics": "lymph-nodes",
    "efferent-lymphatics": "lymph-nodes",
    "lymphatic-capillaries": "lymphatic-vessels",
    "bone-marrow": "thymus",
    antibodies: "lymph-nodes",
    "b-lymphocytes": "lymph-nodes",
    "complement-proteins": "lymph-nodes",
    "dendritic-cells": "lymph-nodes",
    lymph: "lymphatic-vessels",
    "memory-lymphocytes": "lymph-nodes",
    "mucosa-associated-lymphoid-tissue": "tonsils",
    "natural-killer-cells": "lymph-nodes",
    "plasma-cells": "lymph-nodes",
    "t-lymphocytes": "lymph-nodes",
  },
  integumentary: {
    epidermis: "skin",
    "hair-shaft": "hair",
    hypodermis: "skin",
    keratinocytes: "skin",
    "langerhans-cells": "skin",
    melanocytes: "skin",
    "merkel-cells": "skin",
    "stratum-basale": "skin",
    "stratum-corneum": "skin",
    "stratum-granulosum": "skin",
    "stratum-spinosum": "skin",
    "sweat-pore": "skin",
    "arrector-pili": "hair",
    "dermal-papillae": "skin",
    dermis: "skin",
    "eccrine-glands": "skin",
    "free-nerve-endings": "skin",
    "papillary-dermis": "skin",
    "reticular-dermis": "skin",
    "dermal-root-sheath": "hair",
    "hair-bulb": "hair",
    "hair-follicle": "hair",
    "hair-root-plexus": "hair",
    "pacinian-corpuscles": "skin",
    eponychium: "skin",
    hyponychium: "skin",
    "nail-bed": "skin",
    "nail-matrix": "skin",
    "nail-root": "skin",
    nails: "skin",
    "stratum-lucidum": "skin",
    "apocrine-glands": "skin",
    "meissner-corpuscles": "skin",
  },
  reproductive: {
    "spermatic-cord": "vas-deferens",
    "bartholin-glands": "vulva",
    "round-ligament-of-uterus": "uterus",
    "blood-testis-barrier": "testes",
    "broad-ligament": "uterus",
    "bulbourethral-glands": "prostate",
    "cervical-mucus": "uterus",
    "cervical-os": "uterus",
    "cervix-structure": "uterus",
    "corpus-albicans": "ovaries",
    "corpus-luteum": "ovaries",
    "ejaculatory-duct": "vas-deferens",
    endometrium: "uterus",
    fimbriae: "fallopian-tubes",
    "granulosa-cells": "ovaries",
    "leydig-cells": "testes",
    myometrium: "uterus",
    "ovarian-follicle": "ovaries",
    perimetrium: "uterus",
    placenta: "uterus",
    "prostatic-urethra": "prostate",
    "rectouterine-pouch": "uterus",
    "seminiferous-tubules": "testes",
    "sertoli-cells": "testes",
    spermatogonia: "testes",
    spermatozoon: "epididymis",
    "spiral-arteries": "uterus",
    "theca-cells": "ovaries",
    "umbilical-cord": "uterus",
    "zona-pellucida": "ovaries",
  },
}

/** Cached fetch of a system's LISTED structure ids (public/data/anatomy/
 *  <system>.json) — the pool the fallback proxy derivation draws from beyond
 *  the procedural builders' own sids, so every listed explorer row stays
 *  reachable even when no builder ever modeled it. Resolves [] offline. */
const listedSidsCache = new Map<string, Promise<string[]>>()
function loadListedSids(system: string): Promise<string[]> {
  let p = listedSidsCache.get(system)
  if (!p) {
    p = fetch(asset(`data/anatomy/${system}.json`))
      .then((r) => r.json() as Promise<{ structures: { id: string }[] }>)
      .then((d) => d.structures.map((s) => s.id))
      .catch(() => [] as string[])
    listedSidsCache.set(system, p)
  }
  return p
}

const realCache = new Map<string, Promise<RealSystem>>()

/** Normalize a browser progress event into a 0..1 fraction (0 when unknowable). */
function progressFraction(evt: ProgressEvent): number {
  // A total of 0 (chunked transfer) means the fraction cannot be known yet.
  if (!evt.lengthComputable || evt.total <= 0) {
    return 0
  }
  return Math.min(1, evt.loaded / evt.total)
}

/** Median of a numeric sample — robust to outliers like pose-mismatched limbs. */
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

/** Robust similarity fit (uniform scale + translation) mapping the
 *  procedural body space onto the real-mesh space, derived from structures
 *  present in both scenes. Pooled per-axis size ratios give the scale;
 *  per-axis medians of the center residuals give the offset. */
function fitProceduralToReal(
  built: BuiltScene,
  proc: BuiltScene,
): { scale: number; offset: THREE.Vector3 } | null {
  const realBySid = new Map<string, Part[]>()
  for (const p of built.parts) {
    const arr = realBySid.get(p.sid) ?? []
    arr.push(p)
    realBySid.set(p.sid, arr)
  }
  const procBySid = new Map<string, Part[]>()
  for (const p of proc.parts) {
    const arr = procBySid.get(p.sid) ?? []
    arr.push(p)
    procBySid.set(p.sid, arr)
  }
  const anchors: { realBox: THREE.Box3; procBox: THREE.Box3 }[] = []
  const boxOf = (ps: Part[]) => {
    const box = new THREE.Box3()
    for (const p of ps) box.expandByObject(p.mesh)
    return box
  }
  for (const [sid, realParts] of realBySid) {
    const procParts = procBySid.get(sid)
    if (!procParts) continue
    anchors.push({ realBox: boxOf(realParts), procBox: boxOf(procParts) })
  }
  if (anchors.length < 2) return null
  const ratios: number[] = []
  const realSize = new THREE.Vector3()
  const procSize = new THREE.Vector3()
  for (const a of anchors) {
    a.realBox.getSize(realSize)
    a.procBox.getSize(procSize)
    const realMax = Math.max(realSize.x, realSize.y, realSize.z)
    const procMax = Math.max(procSize.x, procSize.y, procSize.z)
    // thin dimensions (a sheet's thickness) carry no reliable scale signal
    for (const k of [0, 1, 2] as const) {
      if (realSize.getComponent(k) < realMax * 0.25) continue
      if (procSize.getComponent(k) < procMax * 0.25) continue
      ratios.push(realSize.getComponent(k) / Math.max(procSize.getComponent(k), 1e-3))
    }
  }
  if (ratios.length < 3) return null
  const scale = THREE.MathUtils.clamp(medianOf(ratios), 0.2, 8)
  const offsets: number[][] = [[], [], []]
  const realCenter = new THREE.Vector3()
  const procCenter = new THREE.Vector3()
  for (const a of anchors) {
    a.realBox.getCenter(realCenter)
    a.procBox.getCenter(procCenter)
    for (const k of [0, 1, 2] as const) {
      offsets[k].push(realCenter.getComponent(k) - scale * procCenter.getComponent(k))
    }
  }
  return {
    scale,
    offset: new THREE.Vector3(medianOf(offsets[0]), medianOf(offsets[1]), medianOf(offsets[2])),
  }
}

/** Follow the focus-proxy chain like the scene manager does: a structure is
 *  reachable when its own sid or any proxy target (up to four hops) carries
 *  real geometry in this system. */
function proxyChainResolves(sid: string, proxy: Record<string, string>, hasMesh: Set<string>): boolean {
  let cur = sid
  for (let hop = 0; hop < 4; hop++) {
    if (hasMesh.has(cur)) return true
    const next = proxy[cur]
    if (!next) return false
    cur = next
  }
  return hasMesh.has(cur)
}

/** Longest shared leading-character count between two strings. */
function commonPrefixLength(a: string, b: string): number {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a[i] === b[i]) i += 1
  return i
}

/** Derive fallback focus proxies (3D-04): every procedural structure whose
 *  real bundle has no geometry AND whose focus-proxy chain resolves to
 *  nothing maps to its closest meshed sibling — first by hyphen-prefix walk
 *  (longest proper prefix first), then by the first token, then by the
 *  first token's stem ("hypothalamic-nuclei" → "hypothalamus"). Structures
 *  with no sibling at all are left unmapped. */
function deriveFallbackProxies(
  procSids: Set<string>,
  hasMesh: Set<string>,
  proxy: Record<string, string>,
): Record<string, string> {
  const derived: Record<string, string> = {}
  // sorted once so "the first match" is deterministic across loads
  const meshed = [...hasMesh].sort()
  for (const sid of procSids) {
    // geometry or a resolving authored chain already makes the sid reachable
    if (hasMesh.has(sid) || proxyChainResolves(sid, proxy, hasMesh)) continue
    const tokens = sid.split("-")
    let target: string | null = null
    // hyphen-prefix walk: longest proper prefix first
    for (let i = tokens.length - 1; i > 0 && !target; i -= 1) {
      const prefix = tokens.slice(0, i).join("-")
      target = meshed.find((m) => m.startsWith(prefix)) ?? null
    }
    // the first token alone still narrows to a sibling
    if (!target) {
      target = meshed.find((m) => m.startsWith(tokens[0])) ?? null
    }
    // the first token's stem — "hypothalamic" and "hypothalamus" share it
    if (!target) {
      let bestStem = ""
      for (const m of meshed) {
        const shared = commonPrefixLength(tokens[0], m.split("-")[0])
        if (shared > bestStem.length) {
          bestStem = tokens[0].slice(0, shared)
          target = m
        }
      }
      // a meaningful stem only: at least 4 chars and within 2 of the token
      if (target && bestStem.length < Math.max(4, tokens[0].length - 2)) {
        target = null
      }
    }
    if (target) {
      derived[sid] = target
    }
  }
  return derived
}

/** Dispose every mesh geometry under a group — the builder scenes are
 *  throwaway once their supplement meshes were re-parented out; the shared
 *  cached materials stay alive (3D-02). */
function disposeGroupGeometry(group: THREE.Object3D): void {
  group.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh) {
      mesh.geometry.dispose()
    }
  })
}

/** Per-system cache of the fitted procedural supplement (3D-02): the meshes
 *  were re-parented out of their builder scene once; later loads of the same
 *  system re-attach the very same group instead of rebuilding it. */
const supplementCache = new Map<string, {
  group: THREE.Group
  parts: Part[]
  sids: string[]
  proxy: Record<string, string>
}>()

/** Skull-context structure ids — the procedural skeletal head (cranium,
 *  facial bones, mandible, hyoid) that joins a system's fitted head cluster
 *  as non-pickable background geometry, so face structures read against the
 *  bones they move instead of floating over empty space. */
const HEAD_CONTEXT_SIDS = new Set([
  'frontal', 'parietal', 'temporal', 'zygomatic', 'maxilla', 'nasal',
  'lacrimal', 'palatine', 'inferior-nasal-concha', 'occipital', 'sphenoid',
  'ethmoid', 'vomer', 'mandible', 'hyoid',
])

/** The object name marking the fitted head cluster inside a supplement root
 *  — a plain string (never an Object3D userData reference), so the
 *  whole-body clone's JSON round-trip of userData stays safe. */
const HEAD_CLUSTER_NAME = 'al-head-cluster'

/** Fit the procedural skull into a fitted head cluster as NON-PICKABLE
 *  context geometry: the skull meshes ride the SAME head-fit transform as
 *  the muscle cluster (both builders share one body space), but never join
 *  built.parts — no picking, no labels, no tree listing; pure visual context
 *  behind the face muscles. The leftover skeletal geometry is released. */
function attachHeadContext(headGroup: THREE.Group): void {
  const skel = buildSystem('skeletal')
  for (const p of skel.parts) {
    if (!HEAD_CONTEXT_SIDS.has(p.sid)) continue
    headGroup.add(p.mesh)
  }
  // release the leftover skeletal geometry the context did not adopt
  disposeGroupGeometry(skel.group)
}

/** Union the fitted head cluster's world box into the real scene bounds:
 *  the camera framing and the cross-section ceiling both read built.bounds,
 *  which used to stop at the neck — the head cluster (and now its skull
 *  context) rendered above the framed window and clipped away, so the head
 *  never showed correctly on the muscular view. Only the head cluster
 *  re-frames the scene; the body supplements stay secondary geometry. */
function expandBoundsByHeadCluster(suppRoot: THREE.Group, built: BuiltScene): void {
  const headCluster = suppRoot.getObjectByName(HEAD_CLUSTER_NAME)
  if (!headCluster) return
  const headBox = new THREE.Box3().setFromObject(headCluster)
  if (!headBox.isEmpty()) built.bounds.union(headBox)
}

/** Real-mesh neck anchors used to locally fit head-region supplement
 *  clusters: the whole-body median fit maps the procedural body onto the
 *  real body, but procedural head proportions differ enough that head-area
 *  muscles (masseter, temporalis…) land oversized and detached from the
 *  face. Anchoring the cluster against the real neck muscles (which sit
 *  directly below the head) restores a locally correct placement. */
const NECK_ANCHOR_SIDS = new Set(['sternocleidomastoid', 'platysma'])

/** The head region of the real body, estimated from the neck-anchor boxes:
 *  the skull spans from just below the neck's top to ~0.65 neck-heights
 *  above it, and is ~1.25× the neck PILLAR half-width (the
 *  sternocleidomastoid columns — the platysma sheet is far wider than the
 *  neck itself and must not inflate the estimate). */
function estimateRealHeadBox(realNeckBySid: Map<string, THREE.Box3>): {
  box: THREE.Box3
  pillarHalfWidth: number
} | null {
  if (realNeckBySid.size === 0) return null
  const neckBox = new THREE.Box3()
  for (const b of realNeckBySid.values()) neckBox.union(b)
  const neckHeight = neckBox.max.y - neckBox.min.y
  const neckDepth = neckBox.max.z - neckBox.min.z
  const pillarHalfWidth = Math.min(
    ...[...realNeckBySid.values()].map((b) => Math.max(Math.abs(b.min.x), Math.abs(b.max.x))),
  )
  const headBottomY = neckBox.max.y - neckHeight * 0.25
  const headTopY = neckBox.max.y + neckHeight * 0.65
  const box = new THREE.Box3(
    new THREE.Vector3(-pillarHalfWidth * 1.25, headBottomY, neckBox.min.z - neckDepth * 0.3),
    new THREE.Vector3(pillarHalfWidth * 1.25, headTopY, neckBox.max.z + neckDepth * 0.15),
  )
  return { box, pillarHalfWidth }
}

/** Hybrid scene assembly: structures whose real bundle lacks geometry AND
 *  whose focus-proxy chain resolves to nothing (buccinator, masseter… keep
 *  nothing selectable at all) receive their procedural builder's meshes as
 *  supplementary pickable parts under their own sid, fitted onto the real
 *  body frame. Fragment scenes whose real mesh covers only a small body
 *  region share no common frame with the procedural layout and are skipped.
 *  Head-region gaps (superior to the neck anchors) are fitted as their own
 *  cluster against the real neck muscles, and every supplement part is
 *  finally clamped into the real scene bounds so scattered procedural parts
 *  can never render far outside the visible scene (tonsils floating above
 *  the head, nail blobs below the feet). The fitted supplement group is
 *  cached per system and reused on later loads (3D-02); structures the
 *  bundle still lacks get derived fallback focus proxies (3D-04). Returns
 *  the focus-proxy map pruned of the now-covered entries. */
function attachProceduralSupplements(
  system: SystemId,
  sys: { real: string[]; focusProxy: Record<string, string> },
  built: BuiltScene,
  hasMesh: Set<string>,
  listedSids: string[],
): Record<string, string> {
  // the merge order is deliberate: the CURATED content proxies sit ABOVE the
  // manifest's authored entries — the authored map was written against the
  // whole-body merge, where cross-system targets (median-nerve →
  // brachial-artery, nails → phalanges-hand) resolve; on the SYSTEM pages
  // those targets have no mesh, so the curated per-system corrections win.
  // Both are pruned of covered sids at the end like every other entry.
  const proxy: Record<string, string> = {
    ...(sys.focusProxy ?? {}),
    ...(CONTENT_FOCUS_PROXIES[system] ?? {}),
  }
  // a later load of the same system re-attaches the cached supplement group
  // — no second buildSystem() run, no fresh geometry (3D-02)
  const cached = supplementCache.get(system)
  if (cached) {
    built.group.add(cached.group)
    cached.group.updateMatrixWorld(true)
    for (const p of cached.parts) {
      built.parts.push(p)
    }
    for (const sid of cached.sids) {
      hasMesh.add(sid)
    }
    // the cached head cluster (skull context included) re-joins the framing
    // bounds exactly as the fresh fit did — a re-visit of the system must
    // frame the head as correctly as the first visit
    expandBoundsByHeadCluster(cached.group, built)
    // the cached real-space seats re-join the framing bounds the same way
    expandBoundsBySeatedParts(
      cached.parts.filter((p) => p.mesh.userData?.realSeated === true),
      built,
    )
    // the authored + curated proxy is pruned of the covered sids again (a
    // broken authored entry for a supplemented sid must not survive the merge)
    const merged = { ...cached.proxy, ...proxy }
    for (const sid of cached.sids) {
      delete merged[sid]
    }
    return merged
  }
  const proc = buildSystem(system)
  const procSids = new Set(proc.parts.map((p) => p.sid))
  // the derivation pool: procedural sids PLUS every listed structure id
  const derivePool = new Set<string>(procSids)
  for (const sid of listedSids) derivePool.add(sid)
  let gaps: string[] = []
  for (const sid of procSids) {
    // real geometry is already present — nothing to supplement
    if (hasMesh.has(sid)) continue
    // a usable focus proxy keeps the structure reachable through its target
    if (proxyChainResolves(sid, proxy, hasMesh)) continue
    // the female reproductive assembly owns those sids already
    if (FEMALE_SUPPLEMENT_SIDS.includes(sid)) continue
    gaps.push(sid)
  }
  const suppRoot = new THREE.Group()
  let suppGroup: THREE.Group | null = null
  let headGroup: THREE.Group | null = null
  let suppParts: Part[] = []
  // the seated supplements, tracked for the gate exemption and the framing
  const seatedParts: Part[] = []
  if (gaps.length > 0) {
    // ——— the curated real-space seats (the final revision) ———
    // Every gap with a REAL_SEATS entry rides its measured real-frame box
    // DIRECTLY — not the median fit. These attach even when the fit cannot
    // run at all (the endocrine and lymphatic bundles are fragment scenes),
    // because their placement is authored anatomy rather than a fit, so the
    // thyroid, the parathyroids, the islets, the tonsils and the duct keep
    // their true seats on every view — the fragment fit once extrapolated
    // them from an anchor span that never contained them.
    const seatGroup = new THREE.Group()
    suppRoot.add(seatGroup)
    const fitGaps: string[] = []
    for (const sid of gaps) {
      const seat = REAL_SEATS[sid]
      if (!seat) {
        fitGaps.push(sid)
        continue
      }
      for (const p of proc.parts.filter((pp) => pp.sid === sid)) {
        // the real-seat marker drives the clamp + proximity-gate exemptions
        p.mesh.userData = { ...p.mesh.userData, realSeated: true }
        seatGroup.add(p.mesh)
        built.parts.push(p)
        suppParts.push(p)
        seatedParts.push(p)
        hasMesh.add(sid)
      }
    }
    if (seatedParts.length > 0) {
      // the seat group sits at identity, so the authored local boxes read
      // true here; the seats then set each part's transform for good
      seatGroup.updateMatrixWorld(true)
      for (const p of seatedParts) {
        applyRealSeat(p.mesh, REAL_SEATS[p.sid]!)
      }
    }
    // ——— the median body fit for everything else ———
    if (fitGaps.length > 0) {
      // a real scene spanning far less than the procedural body (a lone brain,
      // three glands) cannot host the body-space fit — skip silently
      const realHeight = built.bounds.max.y - built.bounds.min.y
      const procHeight = proc.bounds.max.y - proc.bounds.min.y
      if (realHeight >= procHeight * 0.55) {
        const fit = fitProceduralToReal(built, proc)
        if (fit) {
        // ——— partition the gaps into a head cluster and the body rest ———
        // a neck-anchored local fit: head-area procedural parts sit in a
        // different proportion than the median body fit implies, which once
        // plastered the masseter/temporalis blobs over the face front.
        const realNeckParts = built.parts.filter((p) => NECK_ANCHOR_SIDS.has(p.sid))
        const procNeckParts = proc.parts.filter((p) => NECK_ANCHOR_SIDS.has(p.sid))
        const headSids = new Set<string>()
        let headScale = 1
        let headOffset = new THREE.Vector3()
        if (realNeckParts.length > 0 && procNeckParts.length > 0) {
          // per-anchor boxes: the platysma is a wide sheet while the
          // sternocleidomastoid pillars track the true neck width
          const realNeckBySid = new Map<string, THREE.Box3>()
          for (const p of realNeckParts) {
            const b = realNeckBySid.get(p.sid) ?? new THREE.Box3()
            b.expandByObject(p.mesh)
            realNeckBySid.set(p.sid, b)
          }
          const realNeckBox = new THREE.Box3()
          for (const b of realNeckBySid.values()) realNeckBox.union(b)
          const procNeckBox = new THREE.Box3()
          for (const p of procNeckParts) procNeckBox.expandByObject(p.mesh)
          const realNeckCenter = realNeckBox.getCenter(new THREE.Vector3())
          const procNeckCenter = procNeckBox.getCenter(new THREE.Vector3())
          const neckHeight = realNeckBox.max.y - realNeckBox.min.y
          const procNeckHeight = procNeckBox.max.y - procNeckBox.min.y
          // every gap whose procedural cluster sits superior to the neck
          // anchors belongs to the head region
          const headGapBoxes: THREE.Box3[] = []
          for (const sid of fitGaps) {
            const sidBox = new THREE.Box3()
            for (const p of proc.parts.filter((pp) => pp.sid === sid)) sidBox.expandByObject(p.mesh)
            if (sidBox.isEmpty()) continue
            if (sidBox.getCenter(new THREE.Vector3()).y > procNeckCenter.y) {
              headSids.add(sid)
              headGapBoxes.push(sidBox)
            }
          }
          if (headSids.size > 0) {
            // the procedural head cluster's union box drives the local fit
            const procHeadBox = new THREE.Box3()
            for (const b of headGapBoxes) procHeadBox.union(b)
            const procHeadCenter = procHeadBox.getCenter(new THREE.Vector3())
            const head = estimateRealHeadBox(realNeckBySid)
            if (head) {
              // ——— scale ———
              // the neck-height ratio alone over-inflated the wide real skull
              // (the temporalis once spread to ±112 mm against the skull's
              // ±77 mm and read as red plates escaping the head) — guard it
              // with the width ratio so the muscle cluster can never spread
              // past the head silhouette. 1.05 (not 1.25): the cluster must
              // stay INSIDE the temple skin, not merely inside the skull box —
              // at 1.25 the temporalis/masseter poked through the face and
              // read as red plates over the cheeks and temples.
              const neckRatio = neckHeight / Math.max(procNeckHeight, 1e-3)
              const procHeadHalfWidth = Math.max(Math.abs(procHeadBox.min.x), Math.abs(procHeadBox.max.x))
              const widthRatio = (head.pillarHalfWidth * 1.05) / Math.max(procHeadHalfWidth, 1e-3)
              headScale = THREE.MathUtils.clamp(Math.min(neckRatio, widthRatio), 0.2, 8)
              // ——— offset ———
              // centre the cluster on the estimated head box and bring its
              // face-side parts BEHIND the face plane (a small inset back of
              // the neck's front edge) so the mouth/eye rings sit under the
              // facial skin — flush against it they poked through the surface
              // and read as exposed muscle patches over the eye sockets
              const neckDepth = realNeckBox.max.z - realNeckBox.min.z
              const headFrontZ = realNeckBox.max.z - neckDepth * 0.04
              const headCenterY = (head.box.min.y + head.box.max.y) / 2
              headOffset = new THREE.Vector3(
                realNeckCenter.x - procHeadCenter.x * headScale,
                headCenterY - procHeadCenter.y * headScale,
                headFrontZ - procHeadBox.max.z * headScale,
              )
            }
          }
        }
        suppGroup = new THREE.Group()
        suppGroup.scale.setScalar(fit.scale)
        suppGroup.position.copy(fit.offset)
        if (headSids.size > 0) {
          headGroup = new THREE.Group()
          headGroup.name = HEAD_CLUSTER_NAME
          headGroup.scale.setScalar(headScale)
          headGroup.position.copy(headOffset)
          suppRoot.add(headGroup)
          // the skull context rides the same head fit — the face muscles
          // read against the bones they move, not over empty space
          attachHeadContext(headGroup)
        }
        for (const sid of fitGaps) {
          for (const p of proc.parts.filter((pp) => pp.sid === sid)) {
            // moving the mesh re-parents it out of the procedural scene into
            // the supplement group; its own local transform is preserved
            if (headSids.has(sid) && headGroup) {
              // the head-cluster marker drives the proximity-gate exemption
              p.mesh.userData = { ...p.mesh.userData, headCluster: true }
              headGroup.add(p.mesh)
            } else {
              suppGroup.add(p.mesh)
            }
            built.parts.push(p)
            suppParts.push(p)
            hasMesh.add(sid)
          }
        }
        suppRoot.add(suppGroup)
        if (suppParts.length === 0) {
          suppGroup = null
          headGroup = null
        }
        }
      }
    }
  }
  // ——— scene-bounds clamp ———
  // fragment scenes host body-space fits whose median scale can throw
  // scattered supplement parts far outside the visible scene; every part is
  // translated back inside an expanded scene box so supplements stay glued
  // to plausible anatomy instead of reading as junk stuck onto the wrong
  // region (the tonsils once floated 620mm above the head top).
  suppRoot.updateMatrixWorld(true)
  // head-cluster parts sit intentionally ABOVE the neck anchors and seated
  // parts sit at CURATED anatomy (which may ride outside the fragment
  // scene's own bounds, like the tonsils above the lymphatic bundle) — the
  // clamp runs against the headless real bounds, so only the body
  // supplements ride it
  clampPartsIntoBounds(
    suppParts.filter((p) => p.mesh.userData?.headCluster !== true && p.mesh.userData?.realSeated !== true),
    built.bounds,
  )
  // the proximity gate: junk fits (far outside the real body hull) are
  // dropped outright — clamping only moved their centers inside an inflated
  // box, which still read as floating debris below the feet or beside the hips
  // the real-parts slice drives the silhouette envelope (supplements excluded)
  // the real-parts slice drives the silhouette envelope (supplements
  // excluded); head-cluster parts are exempt from the vertical rule — the
  // head fit intentionally places them above the neck anchors
  const realPartsSlice = built.parts.filter((p) => !suppParts.includes(p))
  const headExempt = new Set<Part>(suppParts.filter((p) => p.mesh.userData?.headCluster === true))
  // seated parts never ride the gate — their placement is measured anatomy,
  // not a fit the silhouette could judge
  const gated = dropFarSupplements(
    suppParts.filter((p) => p.mesh.userData?.realSeated !== true),
    built.bounds,
    realPartsSlice,
    headExempt,
  )
  const surviving = [...seatedParts, ...gated]
  if (surviving.length !== suppParts.length) {
    const droppedSet = new Set(suppParts.filter((p) => !surviving.includes(p)))
    // un-register the dropped parts from the scene and the sid index
    built.parts = built.parts.filter((p) => !droppedSet.has(p))
    for (const p of droppedSet) {
      hasMesh.delete(p.sid)
    }
    // only sids that still carry surviving geometry stay "covered" — a sid
    // whose every mesh was dropped returns to the proxy pool below so the
    // structure remains reachable through a meshed sibling
    const covered = new Set(surviving.map((p) => p.sid))
    gaps = [...new Set(gaps.filter((sid) => covered.has(sid)))]
  }
  suppParts = surviving
  // derived fallback focus proxies (3D-04): procedural structures that still
  // have neither geometry nor a resolving chain map to a meshed sibling. The
  // pool is the procedural sids PLUS the system's LISTED structure ids — the
  // explorer rows must all resolve even when no builder ever modeled the
  // structure (the curated map above owns the anatomical pairings; this pass
  // catches anything future content adds)
  const derived = deriveFallbackProxies(derivePool, hasMesh, proxy)
  // release the leftover procedural geometry — only the re-parented
  // supplement meshes survive this build (3D-02)
  disposeGroupGeometry(proc.group)
  const merged = { ...proxy, ...derived }
  if (suppParts.length > 0) {
    built.group.add(suppRoot)
    // compose the fitted world matrices down the supplement chain right away:
    // the first label/focus pass (setScene → applyAll → updateLabels) runs before
    // the renderer's auto-update, and Box3.expandByObject reads cached matrixWorld
    // — stale identity transforms would park selection labels and focus anchors
    // at the unfitted procedural coordinates
    suppRoot.updateMatrixWorld(true)
    // the fitted head cluster (muscles + skull context) joins the framing
    // bounds AFTER the drop gate — the camera and the cross-section ceiling
    // both read built.bounds, so the head stays inside the framed window
    expandBoundsByHeadCluster(suppRoot, built)
    // the seated supplements join the framing bounds too — they are curated
    // anatomy (the endocrine page must frame the thyroid at the neck and
    // the islets at the pancreas), not secondary geometry to crop away
    expandBoundsBySeatedParts(
      suppParts.filter((p) => p.mesh.userData?.realSeated === true),
      built,
    )
    // supplements are secondary geometry: they never re-frame the real scene
    // (the head cluster above is the one deliberate exception)
    for (const sid of gaps) {
      delete merged[sid]
    }
    supplementCache.set(system, { group: suppRoot, parts: suppParts, sids: gaps, proxy: merged })
  }
  return merged
}

/** Clamp every supplement part into the real scene bounds (expanded by 10%
 *  of the scene's per-axis size): parts whose fitted position falls outside
 *  the visible scene are translated back inside, measured on their world
 *  boxes and applied in their supplement group's local space. */
function clampPartsIntoBounds(parts: Part[], sceneBox: THREE.Box3): void {
  const sceneSize = sceneBox.getSize(new THREE.Vector3())
  const allowed = sceneBox.clone()
  allowed.min.x -= sceneSize.x * 0.1
  allowed.max.x += sceneSize.x * 0.1
  allowed.min.y -= sceneSize.y * 0.1
  allowed.max.y += sceneSize.y * 0.1
  allowed.min.z -= sceneSize.z * 0.1
  allowed.max.z += sceneSize.z * 0.1
  for (const p of parts) {
    const mesh = p.mesh as THREE.Mesh
    const partBox = new THREE.Box3().setFromObject(mesh)
    if (partBox.isEmpty()) continue
    const center = partBox.getCenter(new THREE.Vector3())
    const clamped = new THREE.Vector3(
      THREE.MathUtils.clamp(center.x, allowed.min.x, allowed.max.x),
      THREE.MathUtils.clamp(center.y, allowed.min.y, allowed.max.y),
      THREE.MathUtils.clamp(center.z, allowed.min.z, allowed.max.z),
    )
    if (clamped.equals(center)) continue
    // translate in the supplement group's local space (uniform scale chain)
    const parent = mesh.parent
    if (!parent) continue
    const parentScale = parent.getWorldScale(new THREE.Vector3())
    const delta = clamped.sub(center)
    mesh.position.x += delta.x / Math.max(parentScale.x, 1e-6)
    mesh.position.y += delta.y / Math.max(parentScale.y, 1e-6)
    mesh.position.z += delta.z / Math.max(parentScale.z, 1e-6)
    parent.updateMatrixWorld(true)
  }
}

/** A per-height-band lateral/depth envelope of the REAL geometry: the body
 *  silhouette sampled into 40 vertical bands, each recording the real parts'
 *  max |x| and z extremes at that height. A bounds box alone cannot host the
 *  proximity test — the whole-body box is as wide as the shoulders, so junk
 *  parked beside the thigh (the integumentary nails at x −240, a hand's
 *  width off the leg surface) sailed through the old box test. */
interface BodyEnvelope {
  bandHeight: number
  minY: number
  bandMaxAbsX: number[]
  bandMaxZ: number[]
  bandMinZ: number[]
}

/** Sample the real parts' silhouette into vertical bands (world space). */
function bodyEnvelopeOf(realParts: Part[], realBounds: THREE.Box3, bands = 40): BodyEnvelope {
  const height = Math.max(realBounds.max.y - realBounds.min.y, 1e-3)
  const bandHeight = height / bands
  const bandMaxAbsX = new Array<number>(bands).fill(0)
  const bandMaxZ = new Array<number>(bands).fill(realBounds.min.z)
  const bandMinZ = new Array<number>(bands).fill(realBounds.max.z)
  const scratch = new THREE.Box3()
  for (const p of realParts) {
    scratch.setFromObject(p.mesh)
    if (scratch.isEmpty()) continue
    const b0 = Math.max(0, Math.min(bands - 1, Math.floor((scratch.min.y - realBounds.min.y) / bandHeight)))
    const b1 = Math.max(0, Math.min(bands - 1, Math.floor((scratch.max.y - realBounds.min.y) / bandHeight)))
    for (let b = b0; b <= b1; b++) {
      bandMaxAbsX[b] = Math.max(bandMaxAbsX[b], Math.abs(scratch.min.x), Math.abs(scratch.max.x))
      bandMaxZ[b] = Math.max(bandMaxZ[b], scratch.max.z)
      bandMinZ[b] = Math.min(bandMinZ[b], scratch.min.z)
    }
  }
  return { bandHeight, minY: realBounds.min.y, bandMaxAbsX, bandMaxZ, bandMinZ }
}

/** Proximity gate for fitted supplement parts: a supplement is junk when
 *  it escapes the body's silhouette — laterally beyond the real parts' own
 *  per-band extent plus 60 mm, or vertically past the real geometry's
 *  extremes (the integumentary nails once fitted below the feet and beside
 *  the thigh, reading as floating debris). Parts of the head-cluster fit are
 *  exempt from the vertical rule: they legitimately sit above the neck
 *  anchors (which are the highest real geometry the muscular scene owns).
 *  Dropped parts stay reachable through their derived focus proxies, so
 *  nothing becomes unselectable. Returns the survivors. */
function dropFarSupplements(parts: Part[], realBounds: THREE.Box3, realParts: Part[], exempt: Set<Part>): Part[] {
  const envelope = bodyEnvelopeOf(realParts, realBounds)
  const bands = envelope.bandMaxAbsX.length
  const scratch = new THREE.Box3()
  const keep: Part[] = []
  for (const p of parts) {
    scratch.setFromObject(p.mesh)
    if (scratch.isEmpty()) {
      keep.push(p)
      continue
    }
    const center = scratch.getCenter(new THREE.Vector3())
    const band = Math.max(0, Math.min(bands - 1, Math.floor((center.y - envelope.minY) / envelope.bandHeight)))
    // bands without any real geometry cannot judge the fit — skip them
    const bandKnown = envelope.bandMaxAbsX[band] > 0
    const lateralOut = bandKnown && Math.abs(center.x) > envelope.bandMaxAbsX[band] + 60
    const verticalOut =
      !exempt.has(p) && (center.y < realBounds.min.y - 30 || center.y > realBounds.max.y + 80)
    if (!lateralOut && !verticalOut) {
      keep.push(p)
    } else {
      console.info(
        `[anatolab] dropped far-fitted supplement "${p.sid}" (center ${center.x.toFixed(0)},${center.y.toFixed(0)},${center.z.toFixed(0)})`,
      )
      p.mesh.parent?.remove(p.mesh)
      ;(p.mesh as THREE.Mesh).geometry?.dispose()
    }
  }
  return keep
}

/**
 * Load the real-mesh scene for a system. Rejects when the bundle or the
 * manifest is unavailable — callers keep the procedural scene then.
 * `onProgress` streams the GLB download fraction for the loading skeleton.
 */
export function loadRealSystem(system: string, onProgress?: (fraction: number) => void): Promise<RealSystem> {
  const cached = realCache.get(system)
  if (cached) return cached
  const p = new Promise<RealSystem>((resolve, reject) => {
    void Promise.all([
      new Promise<{ scene: THREE.Group }>((res, rej) =>
        gltfLoader.load(
          asset(`models/${system}.glb`),
          (gltf) => res({ scene: gltf.scene as unknown as THREE.Group }),
          // Stream byte-level progress into the loading skeleton layer.
          (evt) => onProgress?.(progressFraction(evt)),
          (err) => rej(err),
        ),
      ),
      loadModelManifest(),
    ])
      .then(async ([gltf, manifest]) => {
        const sys = manifest.systems[system]
        if (!sys || !sys.meta) {
          reject(new Error(`no manifest entry for ${system}`))
          return
        }
        const { built, hasMesh } = toBuiltScene(gltf.scene, sys.meta)
        if (built.parts.length === 0) {
          reject(new Error(`no mapped structures in models/${system}.glb`))
          return
        }
        // merge procedural supplements for structures the bundle lacks — the
        // listed structure ids join the derivation pool so every explorer row
        // resolves to focusable geometry (the content JSON is tiny + cached)
        const listed = await loadListedSids(system)
        const focusProxy = attachProceduralSupplements(system as SystemId, sys, built, hasMesh, listed)
        resolve({ built, hasMesh, focusProxy })
      })
      .catch(reject)
  })
  realCache.set(system, p)
  p.catch(() => realCache.delete(system))
  return p
}

/**
 * Deep-clone a cached system BuiltScene (shared export — the whole-body
 * merge and the age-gated NIH specimen both use it).
 *
 * three.js `Object3D.add()` MOVES a node — it removes it from its previous
 * parent. Merging the per-system cached groups into the whole-body group by
 * reference (`group.add(b.group)`) therefore shares the scene-graph nodes
 * between two cached BuiltScenes, and the later `scene.add(systemGroup)` of
 * a per-system page attaches the same group BACK OUT of the whole-body
 * group — stealing that system's meshes from the body scene (its organs
 * vanish from the whole-body view, and the female-body clone misses them:
 * testes, prostate, penis… simply absent after visiting a system page).
 *
 * The clone shares geometry and materials (cheap), while every Part is
 * re-registered onto its cloned node (zip by identical traversal order), so
 * picking, highlighting and labeling keep working on the body copy.
 */
export function cloneBuiltScene(b: BuiltScene): BuiltScene {
  // THREE's Object3D.copy() JSON-round-trips userData — live references
  // (the eye assembly's authored `customMat` materials, which carry textures)
  // cannot survive it (THREE logs "Unable to serialize Texture" per hit).
  // Strip them for the copy, then transplant them onto the cloned nodes —
  // the same contract ensureFemaleBody follows for the female-body clone.
  const liveMats = new Map<THREE.Object3D, THREE.Material>()
  b.group.traverse((o) => {
    const cm = o.userData?.customMat as THREE.Material | undefined
    if (cm) {
      liveMats.set(o, cm)
      delete o.userData.customMat
    }
  })
  const clone = b.group.clone(true)
  // restore the originals' references immediately — their owners never
  // notice the strip
  for (const [o, cm] of liveMats) o.userData.customMat = cm
  const remap = new Map<THREE.Object3D, THREE.Object3D>()
  const zip = (src: THREE.Object3D, dst: THREE.Object3D) => {
    remap.set(src, dst)
    const cm = liveMats.get(src)
    if (cm) dst.userData.customMat = cm
    for (let i = 0; i < src.children.length; i++) zip(src.children[i], dst.children[i])
  }
  zip(b.group, clone)
  const parts = b.parts.map((p) => ({ ...p, mesh: (remap.get(p.mesh) ?? p.mesh) as Part['mesh'] }))
  clone.updateMatrixWorld(true)
  return { group: clone, parts, bounds: b.bounds }
}

/** Whole-body-only focus proxies: the macro nephron overlay deliberately
 *  stays OFF the merged body (parked beside the kidney it would float
 *  outside the silhouette — see attachNephronSupplement), so every nephron
 *  subpart maps to the kidney itself on the whole-body explorer. On the
 *  focused urinary page the overlay IS attached, so these entries never
 *  fire there (resolveSid finds the subpart's own mesh first). */
const WHOLE_BODY_FOCUS_PROXIES: Record<string, string> = {
  nephron: "kidney",
  "afferent-arteriole": "kidney",
  "bowman-capsule": "kidney",
  "collecting-duct": "kidney",
  "distal-tubule": "kidney",
  "efferent-arteriole": "kidney",
  glomerulus: "kidney",
  "loop-of-henle": "kidney",
  "peritubular-capillaries": "kidney",
  "proximal-tubule": "kidney",
  "vasa-recta": "kidney",
}

/**
 * Whole-body scene: merge every system's real meshes into one BuiltScene
 * (region browsing needs the complete body). Systems already visited are
 * served from cache; the whole set is ~2 MB and shared with the per-system
 * views, so loading the body costs nothing extra afterwards.
 *
 * The per-system clone step yields to the event loop between systems, so
 * the eleven synchronous Object3D.clone() passes never freeze the main
 * thread in one long block — the skeleton shimmer keeps animating and the
 * page stays responsive while the merged body assembles.
 */
let bodyCache: Promise<RealSystem> | null = null
export function loadRealBody(systems: string[], onProgress?: (fraction: number) => void): Promise<RealSystem> {
  // the merged-body cache serves only a request it FULLY covers: a system
  // route's single-bundle prefetch ("warm just the skeletal GLB") used to
  // poison the cache with a ONE-system merge, so visiting any system page
  // and then returning to the whole body / explorer rendered that single
  // system as "the whole body" — a bones-only atlas after the skeletal
  // page, and the explorer's unrelated parts never came back. Partial
  // merges now live uncached; only a sweep over the FULL system set earns
  // the cache (the per-system GLB caches still make the later full sweep
  // cheap — only the merge re-runs).
  const fullSweep = systems.length >= SYSTEMS.length && SYSTEMS.every((s) => systems.includes(s))
  if (bodyCache && fullSweep) return bodyCache
  const p = new Promise<RealSystem>((resolve, reject) => {
    // Aggregate progress: each settled system advances the bar by its share.
    let settled = 0
    const trackOne = (p: Promise<RealSystem>) =>
      p.then(
        (v) => {
          settled += 1
          onProgress?.(settled / systems.length)
          return v
        },
        () => {
          settled += 1
          onProgress?.(settled / systems.length)
          throw new Error("system failed")
        },
      )
    void Promise.allSettled(systems.map((s) => trackOne(loadRealSystem(s))))
      .then(async (results) => {
        const groups: BuiltScene[] = []
        const hasMesh = new Set<string>()
        const focusProxy: Record<string, string> = {}
        for (const r of results) {
          if (r.status !== 'fulfilled') continue
          groups.push(r.value.built)
          for (const sid of r.value.hasMesh) hasMesh.add(sid)
          Object.assign(focusProxy, r.value.focusProxy)
        }
        // the whole-body context: the nephron overlay's subparts fall back
        // to the kidney (the overlay itself stays off the merged body)
        Object.assign(focusProxy, WHOLE_BODY_FOCUS_PROXIES)
        if (groups.length === 0) {
          reject(new Error('no real systems could be loaded'))
          return
        }
        const group = new THREE.Group()
        const parts: Part[] = []
        const bounds = new THREE.Box3()
        for (const b of groups) {
          // merge a CLONE of each cached system — never the cached group
          // itself (see cloneBuiltScene: add() moves nodes, and the
          // per-system pages own their cached groups)
          const own = cloneBuiltScene(b)
          group.add(own.group)
          parts.push(...own.parts)
          bounds.union(b.bounds)
          // one macrotask breather per system: the clone pass is heavy and
          // batching all eleven froze the main thread behind the skeleton
          await new Promise<void>((yieldNow) => setTimeout(yieldNow, 0))
        }
        group.updateMatrixWorld(true)
        // the final-revision seat pass: measured pokes (the surface vein's
        // floating ankle course, four tendon edges) land back on the skin.
        snapPartsOntoSkin({ group, parts, bounds })
        resolve({ built: { group, parts, bounds }, hasMesh, focusProxy })
      })
      .catch(reject)
  })
  if (fullSweep) {
    bodyCache = p
    p.catch(() => {
      bodyCache = null
    })
  }
  return p
}
