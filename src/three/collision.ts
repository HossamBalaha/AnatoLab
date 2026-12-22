import * as THREE from "three"
import { ancestorSidsOf, familySidsOf } from "./partGroups"

/**
 * collision.ts — real-time mesh interpenetration detection (3D-INT).
 *
 * Pure geometry: no SceneManager, no renderer, no DOM. The manager builds
 * one lightweight collider per registered part from its meshes' geometry
 * (bounding sphere broadphase + oriented-AABB SAT narrowphase) and feeds
 * them through DetectInterpenetrations for the collision report surface
 * (procedural supplements vs real meshes, the DevEx inspector). Per-geometry
 * local bounds cache in a WeakMap so a cached GLB mesh never rescans its
 * vertices for a second detection run.
 */

/** The minimum a caller must hand over for one collidable structure. */
export interface PartLike {
  sid: string
  mesh: THREE.Object3D
}

/** One interpenetration between two structures. depth is the overlap along
 *  the minimal separating axis in local scene units; point is the midpoint
 *  between the two colliders' centers (the debug overlay's marker spot). */
export interface CollisionHit {
  aSid: string
  bSid: string
  depth: number
  point: THREE.Vector3
}

/** Pair filtering for a detection pass. */
export interface CollisionOptions {
  /** skip pairs whose sids share a part-of family (a composite parent and
   *  its own constituent parts interpenetrate by design — the covering-shell
   *  highlight depends on it — so the report reads as noise without this) */
  skipSameFamily?: boolean
  /** only consider structures whose sid rides this set (a focused audit of
   *  the procedural supplements, for instance) */
  filterSids?: Set<string> | null
}

/** The local-space collider of one geometry — cached per BufferGeometry. */
interface LocalBounds {
  /** center of the position attribute's bounding box (local space) */
  center: THREE.Vector3
  /** half extents of the position attribute's bounding box (local space) */
  half: THREE.Vector3
  /** bounding-sphere radius from the box center (local space) */
  radius: number
}

/** Per-geometry cache — a real-mesh GLB part asked for a second report must
 *  not rescan its (possibly 100k-vertex) position attribute again. */
const localBoundsCache = new WeakMap<THREE.BufferGeometry, LocalBounds>()

/** Read (or derive and cache) a geometry's local bounds — the position
 *  attribute's min/max box plus the bounding sphere that box implies. */
function localBoundsOf(geometry: THREE.BufferGeometry): LocalBounds | null {
  const cached = localBoundsCache.get(geometry)
  if (cached) return cached
  const position = geometry.getAttribute("position") as THREE.BufferAttribute | undefined
  if (position == null || position.count === 0) return null
  const min = new THREE.Vector3(Infinity, Infinity, Infinity)
  const max = new THREE.Vector3(-Infinity, -Infinity, -Infinity)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    if (x < min.x) min.x = x
    if (y < min.y) min.y = y
    if (z < min.z) min.z = z
    if (x > max.x) max.x = x
    if (y > max.y) max.y = y
    if (z > max.z) max.z = z
  }
  const center = new THREE.Vector3().addVectors(min, max).multiplyScalar(0.5)
  const half = new THREE.Vector3().subVectors(max, center)
  const bounds: LocalBounds = { center, half, radius: half.length() }
  localBoundsCache.set(geometry, bounds)
  return bounds
}

/** One mesh's world-space collider: the local box carried through the mesh's
 *  matrixWorld (an oriented AABB — three's Object3D transforms never shear
 *  under the app's builders, so the three axis columns ARE the box axes). */
interface WorldBox {
  sid: string
  center: THREE.Vector3
  /** the three orthonormal box axes in world space (matrixWorld columns) */
  axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3]
  /** the half extents along the respective axes */
  half: THREE.Vector3
  /** the bounding-sphere radius in world scale (broadphase) */
  radius: number
}

/** Collect one part's world-space colliders: every visible mesh leaf with a
 *  position attribute. Raycast-disabled blobs (pathology lesions, decorative
 *  overlays) never collide — they ride surfaces by design, and the x-ray
 *  edge outlines are line objects (not meshes) anyway. */
function worldBoxesOf(part: PartLike, out: WorldBox[]): void {
  part.mesh.updateWorldMatrix(true, false)
  part.mesh.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    if (mesh.visible === false) return
    // pathology plaques and other teaching blobs opt out via raycast = () => {}
    if (mesh.userData?.pathology != null) return
    const geometry = mesh.geometry as THREE.BufferGeometry | undefined
    if (!geometry) return
    const local = localBoundsOf(geometry)
    if (!local) return
    const e = mesh.matrixWorld.elements
    const axis0 = new THREE.Vector3(e[0], e[1], e[2])
    const axis1 = new THREE.Vector3(e[4], e[5], e[6])
    const axis2 = new THREE.Vector3(e[8], e[9], e[10])
    const center = local.center.clone().applyMatrix4(mesh.matrixWorld)
    const sx = axis0.length()
    const sy = axis1.length()
    const sz = axis2.length()
    out.push({
      sid: part.sid,
      center,
      axes: [axis0.normalize(), axis1.normalize(), axis2.normalize()],
      half: new THREE.Vector3(
        local.half.x * sx,
        local.half.y * sy,
        local.half.z * sz,
      ),
      radius: local.radius * Math.max(sx, sy, sz),
    })
  })
}

/** Absolute projected extent of a box onto an axis. */
function projectedExtent(box: WorldBox, axis: THREE.Vector3): number {
  return (
    Math.abs(box.half.x * box.axes[0].dot(axis)) +
    Math.abs(box.half.y * box.axes[1].dot(axis)) +
    Math.abs(box.half.z * box.axes[2].dot(axis))
  )
}

/** SAT between two oriented boxes over the 15 candidate axes (both boxes'
 *  face normals plus the nine cross products). Returns the overlap along the
 *  minimal separating axis (the interpenetration depth) or null when the
 *  boxes are separated along any candidate axis. */
function boxIntersectDepth(a: WorldBox, b: WorldBox): number | null {
  const delta = new THREE.Vector3().subVectors(b.center, a.center)
  let minOverlap = Infinity
  const consider = (candidate: THREE.Vector3) => {
    const length = candidate.length()
    if (length < 1e-10) return
    candidate.multiplyScalar(1 / length)
    const dist = Math.abs(delta.dot(candidate))
    const overlap = projectedExtent(a, candidate) + projectedExtent(b, candidate) - dist
    if (overlap <= 0) {
      minOverlap = -1
      return
    }
    if (overlap < minOverlap) minOverlap = overlap
  }
  // the six face normals — three from each box
  for (let i = 0; i < 3; i++) {
    consider(a.axes[i].clone())
    if (minOverlap === -1) return null
    consider(b.axes[i].clone())
    if (minOverlap === -1) return null
  }
  // the nine edge cross products
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      consider(new THREE.Vector3().crossVectors(a.axes[i], b.axes[j]))
      if (minOverlap === -1) return null
    }
  }
  return minOverlap === Infinity ? null : minOverlap
}

/** Detect interpenetrations across the given parts. Broadphase: per-part
 *  bounding spheres (the union of its meshes' spheres) reject most pairs in
 *  one distance test. Narrowphase: per-mesh oriented-AABB SAT gives the
 *  minimal-axis depth. Results cap at maxPairs to keep a pathological scene
 *  (a merged whole body with hundreds of adjacent meshes) from flooding the
 *  console or the overlay pool. */
export function DetectInterpenetrations(
  parts: PartLike[],
  maxPairs = 200,
  opts: CollisionOptions = {},
): CollisionHit[] {
  const skipSameFamily = opts.skipSameFamily ?? false
  const filter = opts.filterSids ?? null
  const candidates = filter ? parts.filter((p) => filter.has(p.sid)) : parts
  // per-run relation memo — AreRelatedSids walks the part-of graph, and a
  // merged whole body asks about the same sid pairs every report
  const relationMemo = new Map<string, boolean>()
  const related = (sidA: string, sidB: string): boolean => {
    const key = sidA < sidB ? `${sidA}\u0000${sidB}` : `${sidB}\u0000${sidA}`
    const cached = relationMemo.get(key)
    if (cached != null) return cached
    const verdict = AreRelatedSids(sidA, sidB)
    relationMemo.set(key, verdict)
    return verdict
  }
  const partBoxes: WorldBox[][] = []
  const partSphere: { center: THREE.Vector3; radius: number }[] = []
  for (const part of candidates) {
    const boxes: WorldBox[] = []
    worldBoxesOf(part, boxes)
    partBoxes.push(boxes)
    if (boxes.length === 0) {
      partSphere.push({ center: new THREE.Vector3(), radius: 0 })
      continue
    }
    // the union sphere around every mesh sphere — one broadphase test per part
    const center = new THREE.Vector3()
    for (const box of boxes) center.add(box.center)
    center.multiplyScalar(1 / boxes.length)
    let radius = 0
    for (const box of boxes) {
      radius = Math.max(radius, box.center.distanceTo(center) + box.radius)
    }
    partSphere.push({ center, radius })
  }
  const hits: CollisionHit[] = []
  for (let i = 0; i < candidates.length && hits.length < maxPairs; i++) {
    if (partBoxes[i].length === 0) continue
    for (let j = i + 1; j < candidates.length && hits.length < maxPairs; j++) {
      if (partBoxes[j].length === 0) continue
      const sidA = candidates[i].sid
      const sidB = candidates[j].sid
      if (sidA === sidB) continue
      if (skipSameFamily && related(sidA, sidB)) continue
      // broadphase — per-part spheres
      const sphereGap = partSphere[i].center.distanceTo(partSphere[j].center)
      if (sphereGap > partSphere[i].radius + partSphere[j].radius) continue
      // narrowphase — per-mesh oriented boxes
      for (const boxA of partBoxes[i]) {
        for (const boxB of partBoxes[j]) {
          if (boxA.center.distanceTo(boxB.center) > boxA.radius + boxB.radius) continue
          const depth = boxIntersectDepth(boxA, boxB)
          if (depth == null) continue
          hits.push({
            aSid: sidA,
            bSid: sidB,
            depth,
            point: boxA.center.clone().add(boxB.center).multiplyScalar(0.5),
          })
          if (hits.length >= maxPairs) break
        }
        if (hits.length >= maxPairs) break
      }
    }
  }
  return hits
}

/** True when two sids are part-of relatives (parent/child or the same
 *  family) — the pair filter the report surface exposes as a toggle. */
export function AreRelatedSids(a: string, b: string): boolean {
  if (a === b) return true
  if (familySidsOf(a).has(b) || familySidsOf(b).has(a)) return true
  const ancestorsA = new Set(ancestorSidsOf(a))
  for (const ancestor of ancestorSidsOf(b)) {
    if (ancestorsA.has(ancestor)) return true
  }
  return false
}
