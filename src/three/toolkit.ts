import * as THREE from 'three'
import { tissueMaterial, type TissueKey } from './materials'
import { canonicalLayerOf } from './layers'

/**
 * AnatoLab geometry toolkit — parametric teaching-model geometry.
 * Everything is generated from code: no meshes are imported, traced or copied.
 */

export interface Part {
  mesh: THREE.Mesh
  sid: string
  layer: number
}

const SID = (sid: string, layer: number) => ({ sid, layer })

/** Capsule belly between two points — the standard muscle representation. */
export function belly(
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  tissue: TissueKey,
  opts: { flat?: number; taper?: number; zOff?: number } = {},
): THREE.Mesh {
  const a = from.clone()
  const b = to.clone()
  if (opts.zOff) {
    a.z += opts.zOff
    b.z += opts.zOff
  }
  const mid = a.clone().add(b).multiplyScalar(0.5)
  const len = a.distanceTo(b)
  const geo = new THREE.CapsuleGeometry(radius, Math.max(len - radius * 0.6, radius * 0.8), 8, 14)
  const mesh = new THREE.Mesh(geo, tissueMaterial(tissue))
  mesh.position.copy(mid)
  mesh.lookAt(b)
  mesh.rotateX(Math.PI / 2)
  if (opts.flat) mesh.scale.set(1, 1 / opts.flat, opts.flat)
  if (opts.taper) mesh.scale.multiplyScalar(1)
  return mesh
}

/** Flat quad sheet between four points (trapezius, pec, lats…). */
export function sheet(pts: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3], tissue: TissueKey): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  const [p1, p2, p3, p4] = pts
  const pos = new Float32Array([
    p1.x, p1.y, p1.z, p2.x, p2.y, p2.z, p3.x, p3.y, p3.z,
    p1.x, p1.y, p1.z, p3.x, p3.y, p3.z, p4.x, p4.y, p4.z,
  ])
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, tissueMaterial(tissue))
}

/** Tube along a spline with a radius profile — vessels, nerves, ribs, ureters.
 *  Both ends are CAPPED with a center-vertex fan: an open tube's end reads
 *  as a dark elliptical hole wherever it terminates in free air (the real-frame
 *  seated bridges next to the real meshes), and capped ends cost six triangles. */
export function tube(
  pts: THREE.Vector3[],
  radius: number | number[],
  tissue: TissueKey,
  opts: { closed?: boolean; tubular?: number; radial?: number } = {},
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts, opts.closed ?? false, 'catmullrom', 0.35)
  const radii = Array.isArray(radius) ? radius : null
  const geo = tubeWithProfile(curve, radii ?? [radius as number], opts.radial ?? 10, opts.tubular ?? 64, opts.closed ?? false)
  return new THREE.Mesh(geo, tissueMaterial(tissue))
}

function tubeWithProfile(
  curve: THREE.Curve<THREE.Vector3>,
  radii: number[],
  radial: number,
  tubular: number,
  closed = false,
): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const ring: THREE.Vector3[] = []
  const normal = new THREE.Vector3()
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular
    const p = curve.getPointAt(t)
    const tan = curve.getTangentAt(t)
    normal.set(0, 1, 0).cross(tan).normalize()
    if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0)
    const binormal = new THREE.Vector3().crossVectors(tan, normal).normalize()
    const r = profileAt(radii, t)
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2
      ring[j] = new THREE.Vector3()
        .copy(p)
        .addScaledVector(normal, Math.cos(a) * r)
        .addScaledVector(binormal, Math.sin(a) * r)
    }
    for (let j = 0; j < radial; j++) positions.push(ring[j].x, ring[j].y, ring[j].z)
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j
      const b = i * radial + ((j + 1) % radial)
      const c = (i + 1) * radial + ((j + 1) % radial)
      const d = (i + 1) * radial + j
      indices.push(a, b, c, a, c, d)
    }
  }
  // the two end caps: a center vertex fanned against the first/last ring.
  // (closed curves get none — the tube loops back on itself)
  if (!closed) {
    for (const t of [0, 1]) {
      const i = t === 0 ? 0 : tubular
      const p = curve.getPointAt(t)
      const cIdx = positions.length / 3
      positions.push(p.x, p.y, p.z)
      for (let j = 0; j < radial; j++) {
        const a = i * radial + j
        const b = i * radial + ((j + 1) % radial)
        // winding: the start cap faces back along the curve, the end cap forward
        if (t === 0) indices.push(cIdx, b, a)
        else indices.push(cIdx, a, b)
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function profileAt(radii: number[], t: number): number {
  // a single radius is CONSTANT along the tube — the old formula floor'd
  // into i = -1 (radii.length - 2 = -1) and multiplied radii[-1] = undefined
  // into NaN, silently degenerating every single-number-radius tube (the
  // small intestine coil was the live case: a fully NaN position buffer)
  if (radii.length <= 1) return radii[0] ?? 0
  const f = t * (radii.length - 1)
  const i = Math.min(Math.floor(f), radii.length - 2)
  const k = f - i
  return radii[i]! * (1 - k) + radii[i + 1]! * k
}

/** Blob: organic closed surface through control points (organs, chambers).
 *  The control points are the intended SURFACE sites: the mesh is built from
 *  a direction-weighted average of the control points' distance from their
 *  centroid, and the mesh itself is then PLACED at the centroid — so the
 *  authored absolute coordinates (the stomach at y≈330, the uterus at the
 *  cervix anchor, the torso ring at y≈230-400) all land where they were
 *  written. Before this placement the geometry collapsed to the world origin
 *  and every blobMesh organ piled up around the feet. */
export function blobMesh(pts: THREE.Vector3[], tissue: TissueKey, scale = 1): THREE.Mesh {
  const n = pts.length
  const ctr = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n)
  const geo = new THREE.SphereGeometry(1, 28, 20)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const dir = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    dir.copy(v).normalize()
    // radius of influence: nearest control distance blend (smooth by harmonic mean)
    let wSum = 0
    let rSum = 0
    for (const p of pts) {
      const toP = p.clone().sub(ctr)
      const align = Math.max(0, dir.dot(toP.clone().normalize())) + 0.28
      const dist = toP.length()
      const w = align / (dist * dist + 8)
      wSum += w
      rSum += w * dist
    }
    const r = (wSum > 0 ? rSum / wSum : 30) * scale
    v.multiplyScalar(r)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, tissueMaterial(tissue))
  // place the shaped blob at its control-point centroid — the authored
  // absolute surface sites, not the world origin.
  mesh.position.copy(ctr)
  return mesh
}

/** Lathe profile revolved around Y at a position — symmetric bones, domes. */
export function latheAt(profile: [number, number][], at: THREE.Vector3, tissue: TissueKey, segments = 24): THREE.Mesh {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.01), y))
  const geo = new THREE.LatheGeometry(pts, segments)
  const mesh = new THREE.Mesh(geo, tissueMaterial(tissue))
  mesh.position.copy(at)
  return mesh
}

/** One directional bulge riding a lobeSweep's base circle. */
export interface SweepLobe {
  /** the bulge's world-space direction (projected into the section plane). */
  dir: THREE.Vector3
  /** the relative amplitude at the base (0..~0.5 — beyond 0.5 the waist inverts). */
  gain: number
  /** how fast the lobe fades along the axis: 1 = gone at t=0.5, 0 = never fades. */
  fade?: number
}

/** A swept organic solid: a base circle that TAPERS to a point along a
 *  curved axis, carrying optional directional lobes (a "peanut" radius
 *  function) that fade toward the tip — the heart's ventricular mass (a
 *  dominant LV cone with an RV crescent bulge that fades before the apex),
 *  and any other asymmetric-but-smooth organ body. One continuous smooth
 *  surface — no ball-on-tube seams.
 *
 *  The section basis is built per ring from the axis tangent and a fixed
 *  reference direction (default world +z, the body's anterior): e1 ≈ the
 *  patient-left axis, e2 ≈ the anterior axis, so lobe directions author in
 *  the same left/right/anterior/posterior terms as the rest of the body
 *  space and cannot swing along the curve the way Frenet frames can. */
export function lobeSweep(
  axis: THREE.Vector3[],
  opts: {
    radius: number
    lobes?: SweepLobe[]
    /** section scales along (e1, e2) — a wider-than-deep heart base. */
    squash?: [number, number]
    /** custom taper profile along t ∈ [0,1] (default: a blunt base rounding to the tip). */
    taper?: (t: number) => number
    tubular?: number
    radial?: number
    /** close the base with a fan cap (default true — the fibrous base plane). */
    capBase?: boolean
  },
  tissue: TissueKey,
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(axis, false, 'catmullrom', 0.5)
  const tubular = opts.tubular ?? 40
  const radial = opts.radial ?? 28
  const taper = opts.taper ?? ((t: number) => Math.pow(Math.max(1 - Math.pow(t, 1.55), 0), 0.6))
  const sx = opts.squash?.[0] ?? 1
  const sz = opts.squash?.[1] ?? 1
  const front = new THREE.Vector3(0, 0, 1)
  const positions: number[] = []
  const indices: number[] = []
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  const tan = new THREE.Vector3()
  const lobeDir = new THREE.Vector3()
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular
    const p = curve.getPointAt(t)
    curve.getTangentAt(t, tan)
    // e1: horizontal, ⊥ tangent (≈ the patient-left axis for a near-vertical axis)
    e1.copy(front).cross(tan).normalize()
    if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0)
    // e2: completes the section frame (≈ the anterior axis)
    e2.copy(tan).cross(e1).normalize()
    const r0 = opts.radius * taper(t)
    // each ring vertex: the base circle * lobe bumps, in the fixed body frame
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2
      let r = r0
      for (const lobe of opts.lobes ?? []) {
        lobeDir.copy(lobe.dir).projectOnPlane(tan).normalize()
        const phi = Math.atan2(lobeDir.dot(e2), lobeDir.dot(e1))
        const fade = lobe.fade ? Math.pow(1 - t, lobe.fade) : 1
        r *= 1 + lobe.gain * fade * Math.cos(th - phi)
      }
      const cx = Math.cos(th) * r * sx
      const cz = Math.sin(th) * r * sz
      positions.push(
        p.x + e1.x * cx + e2.x * cz,
        p.y + e1.y * cx + e2.y * cz,
        p.z + e1.z * cx + e2.z * cz,
      )
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j
      const b = i * radial + ((j + 1) % radial)
      const c = (i + 1) * radial + ((j + 1) % radial)
      const d = (i + 1) * radial + j
      indices.push(a, b, c, a, c, d)
    }
  }
  // the base cap fan (the last ring collapses into the taper's tip)
  if (opts.capBase !== false) {
    const baseC = curve.getPointAt(0)
    const cIdx = positions.length / 3
    positions.push(baseC.x, baseC.y, baseC.z)
    for (let j = 0; j < radial; j++) {
      indices.push(cIdx, ((j + 1) % radial), j)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return new THREE.Mesh(geo, tissueMaterial(tissue))
}

/** Sphere blob with value-noise displacement — brain gyri, kidney surface. */
export function noisyBlob(at: THREE.Vector3, radius: number, tissue: TissueKey, amp = 0.08, freq = 5, seed = 1): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 42, 30)
  const pos = geo.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i)
    const n = noise3(v.x * freq / radius, v.y * freq / radius, v.z * freq / radius, seed)
    v.multiplyScalar(1 + amp * n)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  pos.needsUpdate = true
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, tissueMaterial(tissue))
  mesh.position.copy(at)
  return mesh
}

function hash3(x: number, y: number, z: number, seed: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 53.3) * 43758.5453
  return h - Math.floor(h)
}

function noise3(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const xf = x - xi
  const yf = y - yi
  const zf = z - zi
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz, seed) * 2 - 1
  const x1 = lerp(c(0, 0, 0), c(1, 0, 0), smooth(xf))
  const x2 = lerp(c(0, 1, 0), c(1, 1, 0), smooth(xf))
  const x3 = lerp(c(0, 0, 1), c(1, 0, 1), smooth(xf))
  const x4 = lerp(c(0, 1, 1), c(1, 1, 1), smooth(xf))
  return lerp(lerp(x1, x2, smooth(yf)), lerp(x3, x4, smooth(yf)), smooth(zf))
}

/** Small marker sphere (nodes, glands, SA/AV nodes). */
export function nub(at: THREE.Vector3, r: number, tissue: TissueKey): THREE.Mesh {
  const geo = new THREE.SphereGeometry(r, 14, 12)
  const m = new THREE.Mesh(geo, tissueMaterial(tissue))
  m.position.copy(at)
  return m
}

/** Torus at a point facing +z (rings: eyes, mouth, valve annuli). */
export function ring(at: THREE.Vector3, r: number, tubeR: number, tissue: TissueKey): THREE.Mesh {
  const geo = new THREE.TorusGeometry(r, tubeR, 12, 28)
  const m = new THREE.Mesh(geo, tissueMaterial(tissue))
  m.position.copy(at)
  return m
}

/** Register meshes under one structure id (paired structures share an id).
 *  The layer passes through the canonical taxonomy resolver so every part
 *  source (procedural, real mesh, supplement, specimen) lands in the SAME
 *  depth class the explorer tree and the toolbar chips read — a stale inline
 *  layer number in a builder can never disagree with the data again. */
export function tag(target: THREE.Object3D, sid: string, layer: number): Part {
  const canonical = canonicalLayerOf(sid, layer)
  target.userData.sid = sid
  target.userData.layer = canonical
  return { mesh: target as THREE.Mesh, sid, layer: canonical }
}

export { SID }
