import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody, loadModelManifest, type RealSystem } from '@/three/loaders/bodyparts'
import { buildMaleSupplement, maleAnchorsFrom, type MaleAnchors } from '@/three/builders/MaleSupplement'
import { REGIONS } from '@/features/atlas/regions'
import type { Part } from '@/three/toolkit'
import type { BuiltScene } from '@/three/builders/base'

/**
 * skin-mesh-audit.spec.ts — the final revision's whole-body measurement
 * engine. Loads the REAL whole-body atlas (every system GLB through the
 * app's own loader, fixups + underlay + hair-trim included) and audits:
 *
 *   A. manifest ↔ GLB connections (every declared sid has geometry),
 *   B. geometry sanity (no NaN / degenerate triangles),
 *   C. the skin envelope (multi-ray containment: nothing pokes through
 *      the visible outer surface — the BodyParts3D skin ships as a THICK
 *      double shell, an outer + an inner surface ~7–10 mm apart, so a
 *      single-ray parity test reads even counts everywhere; a vertex is
 *      OUTSIDE the body only when rays clear the shell pairs in several
 *      independent directions at once),
 *   D. bilateral symmetry of the paired structures,
 *   E. hard anatomical relations (heart between lungs, liver vs spleen…),
 *   F. the male genital seats (scrotum / penis / aperture plug),
 *   G. the hair trim (scalp only),
 *   H. the atlas region cards cover every structure's region tag,
 *   I. the seated gland placements (the thyroid complex at the trachea, the
 *      islets inside the pancreas, the tonsils at the pharyngeal wall, the
 *      thoracic duct's course and its LEFT venous-angle terminus).
 *
 * Everything prints its measurements so a regression reads as a diff.
 */

/** Polyfill a minimal DOM (canvas 2D) for Node so the detailed eye assembly
 *  (whose painted iris texture needs a canvas) builds outside a browser —
 *  without it the WHOLE nervous system silently fails to merge and its
 *  structures read as "missing". The stub never renders; three only stores
 *  the canvas reference on the texture. */
if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const ctxStub = new Proxy({}, {
    get: (_t, prop) => {
      if (prop === 'createRadialGradient' || prop === 'createLinearGradient') {
        return () => ({ addColorStop: () => {} })
      }
      return () => {}
    },
    set: () => true,
  })
  const canvasStub = () => ({
    width: 0,
    height: 0,
    getContext: () => ctxStub,
    addEventListener: () => {},
  })
  ;(globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => (tag === 'canvas' ? canvasStub() : { style: {}, appendChild: () => {} }),
    createElementNS: () => canvasStub(),
    addEventListener: () => {},
  }
  ;(globalThis as { window?: unknown }).window = {
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
    addEventListener: () => {},
    devicePixelRatio: 1,
  }
}

/** Polyfill ProgressEvent for Node because three.js FileLoader emits it on progress ticks. */
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === 'undefined') {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class ProgressEvent extends Event {
    public readonly lengthComputable: boolean
    public readonly loaded: number
    public readonly total: number
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) {
      super(type)
      this.lengthComputable = Boolean(init.lengthComputable)
      this.loaded = init.loaded ?? 0
      this.total = init.total ?? 0
    }
  }
}

/** Polyfill fetch for Node so GLTFLoader can read public/models from disk. */
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) {
    const u = String(url)
    try {
      super(u, init)
    } catch {
      super(`http://localhost/${u.replace(/^\/+/, '')}`, init)
    }
  }
}
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith('/') || url.includes('data/models.json') || url.includes('localhost/')) {
    const path = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, '')
    const clean = path.split('?')[0]
    try {
      const buf = readFileSync(clean.startsWith('public/') ? clean : `public/${clean}`)
      return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200, headers: { 'content-type': 'application/octet-stream' } })
    } catch {
      return new Response('not found', { status: 404 })
    }
  }
  return realFetch(input, init)
}

const SYSTEMS = [
  'cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic',
  'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary',
]

/** Structures legitimately OUTSIDE the closed skin surface (open apertures,
 *  surface-layer furniture, the detailed eye that peers through the lids). */
const OUTSIDE_ALLOW = new Set([
  'skin', 'hair', 'nails', 'eye', 'cornea', 'iris', 'lens', 'optic-nerve',
  'sclera', 'retina', 'choroid', 'ciliary-body', 'vitreous-body', 'teeth',
  'tongue', 'penis', 'testes', 'epididymis', 'scrotum', 'vas-deferens',
  'ejaculatory-duct', 'bulbourethral-glands', 'prostate', 'seminal-vesicles',
  'urethra', 'lips',
  // the detailed eye assembly's chambers peer through the open palpebral
  // fissure — their 4 mm crest past the lid skin is the globe's own pose
  'anterior-chamber', 'posterior-chamber', 'aqueous-humor', 'pupil',
  'zonule-fibers', 'ciliary-muscle', 'vitreous-humor', 'optic-disc',
  'macula', 'fovea', 'extraocular-muscles', 'lacrimal-gland',
])

/** A world-space skin triangle soup plus its containment machinery. */
class SkinSurface {
  private tris: Float64Array
  /** 2-D grids over the two coordinates ORTHOGONAL to each ray axis */
  private grids: { map: Map<number, number[]>; cell: number; n2: number; o0: number; o1: number; a: 0 | 1 | 2; b: 0 | 1 | 2 }[] = []
  /** 3-D grid of triangles for exact point-triangle distance queries */
  private distGrid = new Map<string, number[]>()
  private distCell = 36

  constructor(tris: Float64Array) {
    this.tris = tris
    // bounds
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    for (let i = 0; i < tris.length; i += 3) {
      if (tris[i] < minX) minX = tris[i]
      if (tris[i] > maxX) maxX = tris[i]
      if (tris[i + 1] < minY) minY = tris[i + 1]
      if (tris[i + 1] > maxY) maxY = tris[i + 1]
      if (tris[i + 2] < minZ) minZ = tris[i + 2]
      if (tris[i + 2] > maxZ) maxZ = tris[i + 2]
    }
    const cell = 40
    // one grid per ray axis: z-rays key on (x,y); x-rays key on (y,z); y-rays key on (x,z)
    const axes: { a: 0 | 1 | 2; b: 0 | 1 | 2; c: 0 | 1 | 2; min: number; max: number }[] = [
      { a: 0, b: 1, c: 2, min: minY, max: maxY },
      { a: 1, b: 2, c: 0, min: minZ, max: maxZ },
      { a: 0, b: 2, c: 1, min: minZ, max: maxZ },
    ]
    for (const ax of axes) {
      const map = new Map<number, number[]>()
      const minA = ax.a === 0 ? minX : ax.a === 1 ? minY : minZ
      const minB = ax.b === 0 ? minX : ax.b === 1 ? minY : minZ
      const maxB = ax.b === 0 ? maxX : ax.b === 1 ? maxY : maxZ
      const nB = Math.ceil((maxB - minB) / cell) + 3
      const o0 = Math.floor(minA / cell) - 1
      const o1 = Math.floor(minB / cell) - 1
      const key = (ca: number, cb: number) => (ca - o0) * nB + (cb - o1)
      const triCount = tris.length / 9
      for (let t = 0; t < triCount; t++) {
        const i0 = t * 9
        const va = [tris[i0 + ax.a], tris[i0 + 3 + ax.a], tris[i0 + 6 + ax.a]]
        const vb = [tris[i0 + ax.b], tris[i0 + 3 + ax.b], tris[i0 + 6 + ax.b]]
        const ca0 = Math.floor(Math.min(...va) / cell)
        const ca1 = Math.floor(Math.max(...va) / cell)
        const cb0 = Math.floor(Math.min(...vb) / cell)
        const cb1 = Math.floor(Math.max(...vb) / cell)
        for (let ca = ca0; ca <= ca1; ca++) {
          for (let cb = cb0; cb <= cb1; cb++) {
            const k = key(ca, cb)
            const arr = map.get(k)
            if (arr) arr.push(t)
            else map.set(k, [t])
          }
        }
      }
      this.grids.push({ map, cell, n2: nB, o0, o1, a: ax.a, b: ax.b })
    }
    // the distance grid — triangles binned by centroid, 3x3x3 lookup
    const triCount = tris.length / 9
    for (let t = 0; t < triCount; t++) {
      const i0 = t * 9
      const cx = (tris[i0] + tris[i0 + 3] + tris[i0 + 6]) / 3
      const cy = (tris[i0 + 1] + tris[i0 + 4] + tris[i0 + 7]) / 3
      const cz = (tris[i0 + 2] + tris[i0 + 5] + tris[i0 + 8]) / 3
      const k = `${Math.floor(cx / this.distCell)},${Math.floor(cy / this.distCell)},${Math.floor(cz / this.distCell)}`
      const arr = this.distGrid.get(k)
      if (arr) arr.push(t)
      else this.distGrid.set(k, [t])
    }
  }

  /** crossings of the axis-ray beyond the point along ±axis; grid index 0
   *  serves ±z (keys x,y), 1 serves ±x (keys y,z), 2 serves ±y (keys x,z) */
  axisCrossings(gridIdx: number, p: THREE.Vector3, dir: 1 | -1): number {
    const g = this.grids[gridIdx]
    const co = [p.x, p.y, p.z]
    const ca = Math.floor(co[g.a] / g.cell)
    const cb = Math.floor(co[g.b] / g.cell)
    const list = g.map.get((ca - g.o0) * g.n2 + (cb - g.o1))
    if (!list) return 0
    const axis = g.a === 0 ? (g.b === 1 ? 2 : 1) : g.a === 1 ? (g.b === 2 ? 0 : 2) : 0
    // ^ grid 0: a=x,b=y -> ray axis z; grid 1: a=y,b=z -> ray axis x; grid 2: a=x,b=z -> ray axis y
    let count = 0
    const t = this.tris
    for (const ti of list) {
      const o = ti * 9
      const aa = [t[o], t[o + 1], t[o + 2]]
      const bb = [t[o + 3], t[o + 4], t[o + 5]]
      const cc = [t[o + 6], t[o + 7], t[o + 8]]
      const d1a = bb[g.a] - aa[g.a], d1b = bb[g.b] - aa[g.b]
      const d2a = cc[g.a] - aa[g.a], d2b = cc[g.b] - aa[g.b]
      const denom = d1a * d2b - d2a * d1b
      if (Math.abs(denom) < 1e-9) continue
      const pa = co[g.a] - aa[g.a], pb = co[g.b] - aa[g.b]
      const u = (pa * d2b - d2a * pb) / denom
      const v = (d1a * pb - pa * d1b) / denom
      if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
      // the hit's coordinate along the ray axis (barycentric preserved)
      const hit = aa[axis] + u * (bb[axis] - aa[axis]) + v * (cc[axis] - aa[axis])
      if (dir === 1 ? hit > co[axis] + 1e-6 : hit < co[axis] - 1e-6) count++
    }
    return count
  }

  /** how many of the 6 axis-rays clear the shell pairs entirely — inside
   *  body geometry sees ≥2 crossings in every direction, so ≥2 zero-count
   *  directions means the point sits outside the visible outer surface */
  zeroRayCount(p: THREE.Vector3): number {
    let zeros = 0
    if (this.axisCrossings(0, p, 1) === 0) zeros++
    if (this.axisCrossings(0, p, -1) === 0) zeros++
    if (this.axisCrossings(1, p, 1) === 0) zeros++
    if (this.axisCrossings(1, p, -1) === 0) zeros++
    if (this.axisCrossings(2, p, 1) === 0) zeros++
    if (this.axisCrossings(2, p, -1) === 0) zeros++
    return zeros
  }

  /** exact distance from a point to the nearest skin triangle */
  distanceToSurface(p: THREE.Vector3): number {
    let best = Infinity
    const gx = Math.floor(p.x / this.distCell)
    const gy = Math.floor(p.y / this.distCell)
    const gz = Math.floor(p.z / this.distCell)
    const t = this.tris
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = this.distGrid.get(`${gx + dx},${gy + dy},${gz + dz}`)
          if (!arr) continue
          for (const ti of arr) {
            const o = ti * 9
            const a = new THREE.Vector3(t[o], t[o + 1], t[o + 2])
            const b = new THREE.Vector3(t[o + 3], t[o + 4], t[o + 5])
            const c = new THREE.Vector3(t[o + 6], t[o + 7], t[o + 8])
            const ab = b.clone().sub(a)
            const ac = c.clone().sub(a)
            const ap = p.clone().sub(a)
            // barycentric clamp
            const d1 = ab.dot(ab), d2 = ab.dot(ac), d3 = ac.dot(ac)
            const vp = ap.dot(ab), vq = ap.dot(ac)
            let u = d1 * vp - d2 * vq
            let v = d3 * vq - d2 * vp
            let w = 1 - u - v
            if (u < 0 && v < 0) { u = 0; v = 0; w = 1 }
            else if (u < 0 && w < 0) { u = 0; w = 0; v = 1 }
            else if (v < 0 && w < 0) { v = 0; w = 0; u = 1 }
            const q = a.clone().addScaledVector(ab, u).addScaledVector(ac, v)
            const d = q.distanceTo(p)
            if (d < best) best = d
          }
        }
      }
    }
    return best
  }
}

/** collect a part's world-space vertices (the mesh itself, no underlay child) */
function worldVerticesOf(mesh: THREE.Object3D, out: number[]): void {
  mesh.updateWorldMatrix(true, true)
  mesh.traverse((c) => {
    const m = c as THREE.Mesh
    if (!m.isMesh) return
    if (m !== mesh && (m.userData as Record<string, unknown>)?.sid === 'skin') return
    const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
    if (!pos) return
    const e = m.matrixWorld.elements
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i)
      const vy = pos.getY(i)
      const vz = pos.getZ(i)
      out.push(
        e[0] * vx + e[4] * vy + e[8] * vz + e[12],
        e[1] * vx + e[5] * vy + e[9] * vz + e[13],
        e[2] * vx + e[6] * vy + e[10] * vz + e[14],
      )
    }
  })
}

describe('atlas skin-mesh final revision audit', () => {
  it('A — manifest ↔ GLB connections: every declared sid has real geometry', async () => {
    const manifest = await loadModelManifest()
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const missing: string[] = []
    for (const [system, entry] of Object.entries(manifest.systems)) {
      for (const sid of entry.real) {
        if (!bySid.has(sid)) missing.push(`${system}/${sid}`)
      }
    }
    console.log(`[A] manifest declares ${Object.values(manifest.systems).reduce((n, s) => n + s.real.length, 0)} sids; loaded ${bySid.size} distinct sids`)
    expect(missing, `declared sids without geometry: ${missing.join(', ')}`).toEqual([])
  })

  it('B — geometry sanity: no NaN vertices', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    let bad = 0
    const badSids = new Set<string>()
    for (const p of real.built.parts) {
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        for (let i = 0; i < pos.count; i++) {
          if (!Number.isFinite(pos.getX(i)) || !Number.isFinite(pos.getY(i)) || !Number.isFinite(pos.getZ(i))) {
            bad++
            badSids.add(p.sid)
          }
        }
      })
    }
    console.log(`[B] NaN vertices: ${bad} (in ${[...badSids].join(', ') || 'none'})`)
    expect(bad).toBe(0)
  })

  it('C — skin envelope: nothing pokes through the visible outer surface', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    // the skin triangle soup — the OUTER meshes only (no underlay children)
    const skinParts = bySid.get('skin') ?? []
    expect(skinParts.length).toBeGreaterThan(0)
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
        const c2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
        const va = vert(a)
        const vb = vert(b)
        const vc = vert(c2)
        triArr.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2])
      }
    }
    const surface = new SkinSurface(new Float64Array(triArr))
    console.log(`[C] skin: ${triArr.length / 9} triangles (thick double shell); probing every part vertex with 6-ray containment`)
    const v = new THREE.Vector3()
    const offenders: { sid: string; outside: number; total: number; maxBeyond: number }[] = []
    for (const p of built.parts) {
      if (OUTSIDE_ALLOW.has(p.sid)) continue
      if (p.layer <= 1) continue // surface furniture rides the skin by design
      const verts: number[] = []
      worldVerticesOf(p.mesh, verts)
      const total = verts.length / 3
      if (total === 0) continue
      const stride = Math.max(1, Math.floor(total / 3000))
      let outside = 0
      let maxBeyond = 0
      let sampled = 0
      for (let i = 0; i < total; i += stride) {
        sampled++
        v.set(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2])
        if (surface.zeroRayCount(v) >= 2) {
          // clear of the shell pairs in ≥2 directions — only a true offender
          // when it also stands clear of the surface itself
          const d = surface.distanceToSurface(v)
          if (d > 3.5) {
            outside++
            if (d > maxBeyond) maxBeyond = d
          }
        }
      }
      if (outside / sampled > 0.015) offenders.push({ sid: p.sid, outside, total: sampled, maxBeyond })
    }
    offenders.sort((a, b) => b.outside / b.total - a.outside / a.total)
    for (const o of offenders) {
      console.log(`[C] POKE ${o.sid}: ${o.outside}/${o.total} sampled vertices outside the skin, up to ${o.maxBeyond.toFixed(0)} mm clear`)
    }
    if (offenders.length === 0) console.log('[C] every part sits inside the visible skin envelope')
    expect(offenders.map((o) => o.sid)).toEqual([])
  }, 300000)

  it('D — bilateral symmetry of the paired structures', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const centerOf = (sid: string): { cx: number; cy: number; cz: number } | null => {
      const parts = built.parts.filter((p) => p.sid === sid)
      if (parts.length === 0) return null
      const box = new THREE.Box3()
      for (const p of parts) box.expandByObject(p.mesh)
      if (box.isEmpty()) return null
      const c = box.getCenter(new THREE.Vector3())
      return { cx: c.x, cy: c.y, cz: c.z }
    }
    // merged midline structures whose LEFT/RIGHT halves must balance |x|
    const mergedPairs = ['lungs', 'kidney', 'ovaries', 'testes', 'ureter']
    for (const sid of mergedPairs) {
      const parts = built.parts.filter((p) => p.sid === sid)
      if (parts.length === 0) continue
      const xs: number[] = []
      for (const p of parts) {
        const v: number[] = []
        worldVerticesOf(p.mesh, v)
        for (let i = 0; i < v.length / 3; i += Math.max(1, Math.floor(v.length / 3 / 800))) xs.push(v[i * 3])
      }
      xs.sort((a, b) => a - b)
      let split = NaN
      let bestGap = 0
      for (let i = 1; i < xs.length; i++) {
        const gap = xs[i] - xs[i - 1]
        if (gap > bestGap) {
          bestGap = gap
          split = (xs[i] + xs[i - 1]) / 2
        }
      }
      if (bestGap < 8) continue // a single midline organ — no pair audit
      const leftBox = new THREE.Box3()
      const rightBox = new THREE.Box3()
      const v: number[] = []
      for (const p of parts) worldVerticesOf(p.mesh, v)
      for (let i = 0; i < v.length / 3; i++) {
        const pt = new THREE.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2])
        if (v[i * 3] < split) leftBox.expandByPoint(pt)
        else rightBox.expandByPoint(pt)
      }
      const lc = leftBox.getCenter(new THREE.Vector3())
      const rc = rightBox.getCenter(new THREE.Vector3())
      const skew = Math.abs(lc.x + rc.x)
      const dY = Math.abs(lc.y - rc.y)
      console.log(`[D] ${sid}: L c.x=${lc.x.toFixed(1)} R c.x=${rc.x.toFixed(1)} midline skew=${skew.toFixed(1)} mm, dy=${dY.toFixed(1)} mm`)
      if (sid === 'lungs') {
        // the lungs are asymmetric BY ANATOMY (measured live: the left lung
        // centroid rides ~17 mm more lateral — the cardiac notch removes its
        // medial base — and the pair's heights differ ~58 mm with the right
        // lung carrying the larger geometry, three lobes to two), so the
        // tight pair bound only applies to the truly mirrored organs
        expect(skew, 'lung halves skew off the midline').toBeLessThan(20)
        expect(dY, 'lung heights differ').toBeLessThan(70)
      } else if (sid === 'kidney') {
        // the kidneys ride asymmetrically too — the right kidney sits
        // lower under the liver (measured live: ~18 mm, x<0 = anatomical
        // right in this frame); the bound encodes the direction
        expect(skew, 'kidney halves skew off the midline').toBeLessThan(12)
        expect(dY, 'kidney heights differ').toBeLessThan(25)
        expect(lc.y, 'the right kidney must ride lower under the liver').toBeLessThan(rc.y)
      } else {
        expect(skew, `${sid} halves skew ${skew.toFixed(1)} mm off the midline`).toBeLessThan(12)
        expect(dY, `${sid} halves ride ${dY.toFixed(1)} mm apart in height`).toBeLessThan(15)
      }
    }
    // the lungs' lobe asymmetry: the anatomical right lung (x<0 here —
    // +x is the body's left, verified by the spleen/liver seats) carries
    // the bigger share of the merged mesh's geometry (three lobes vs two)
    {
      const parts = built.parts.filter((p) => p.sid === 'lungs')
      const v: number[] = []
      for (const p of parts) worldVerticesOf(p.mesh, v)
      let rightSide = 0
      let leftSide = 0
      for (let i = 0; i < v.length / 3; i++) {
        if (v[i * 3] < 0) rightSide++
        else leftSide++
      }
      console.log(`[D] lungs vertex share: right ${rightSide} vs left ${leftSide}`)
      expect(rightSide, 'the right lung carries the three-lobe share').toBeGreaterThan(leftSide)
    }
    for (const sid of ['heart', 'stomach', 'urinary-bladder', 'rectum', 'spinal-cord', 'trachea', 'esophagus', 'uterus']) {
      const c = centerOf(sid)
      if (!c) continue
      console.log(`[D] ${sid}: centre x=${c.cx.toFixed(1)} y=${c.cy.toFixed(0)} z=${c.cz.toFixed(0)}`)
    }
    const heart = centerOf('heart')
    if (heart) expect(Math.abs(heart.cx)).toBeLessThan(45)
    const bladder = centerOf('urinary-bladder')
    if (bladder) expect(Math.abs(bladder.cx)).toBeLessThan(20)
  }, 120000)

  it('E — hard anatomical relations', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const boxOf = (sid: string): THREE.Box3 | null => {
      const parts = built.parts.filter((p) => p.sid === sid)
      if (parts.length === 0) return null
      const box = new THREE.Box3()
      for (const p of parts) box.expandByObject(p.mesh)
      return box.isEmpty() ? null : box
    }
    const lungs = boxOf('lungs')
    const heartChambers = boxOf('left-ventricle')
    const liver = boxOf('liver')
    const spleen = boxOf('spleen')
    const stomach = boxOf('stomach')
    const kidneys = boxOf('kidney')
    const bladder = boxOf('urinary-bladder')
    const hips = boxOf('hip-bone')
    const skin = boxOf('skin')
    const brain = boxOf('brain')
    const skull = boxOf('frontal')
    const sternum = boxOf('sternum')
    expect(skin).not.toBeNull()
    console.log(`[E] skin box: y ${skin!.min.y.toFixed(0)}..${skin!.max.y.toFixed(0)} x ${skin!.min.x.toFixed(0)}..${skin!.max.x.toFixed(0)} z ${skin!.min.z.toFixed(0)}..${skin!.max.z.toFixed(0)}`)
    if (heartChambers && lungs) {
      const insideX = heartChambers.min.x > lungs.min.x - 10 && heartChambers.max.x < lungs.max.x + 10
      const overlapY = heartChambers.min.y < lungs.max.y && heartChambers.max.y > lungs.min.y
      console.log(`[E] LV x ${heartChambers.min.x.toFixed(0)}..${heartChambers.max.x.toFixed(0)} y ${heartChambers.min.y.toFixed(0)}..${heartChambers.max.y.toFixed(0)} | lungs x ${lungs.min.x.toFixed(0)}..${lungs.max.x.toFixed(0)} y ${lungs.min.y.toFixed(0)}..${lungs.max.y.toFixed(0)}`)
      expect(insideX, 'heart must sit between the lungs in x').toBe(true)
      expect(overlapY, 'heart must overlap the lungs in height').toBe(true)
    }
    if (liver && spleen) {
      const liverSide = Math.sign((liver.min.x + liver.max.x) / 2)
      const spleenSide = Math.sign((spleen.min.x + spleen.max.x) / 2)
      console.log(`[E] liver centre x=${((liver.min.x + liver.max.x) / 2).toFixed(0)}, spleen centre x=${((spleen.min.x + spleen.max.x) / 2).toFixed(0)}`)
      expect(liverSide * spleenSide, 'liver and spleen must sit on opposite sides').toBeLessThan(0)
    }
    if (spleen && stomach) {
      const spleenSide = Math.sign((spleen.min.x + spleen.max.x) / 2)
      const stomachSide = Math.sign((stomach.min.x + stomach.max.x) / 2)
      expect(spleenSide * stomachSide, 'spleen and stomach share the left side').toBeGreaterThan(0)
    }
    if (kidneys && lungs) {
      console.log(`[E] kidneys y ${kidneys.min.y.toFixed(0)}..${kidneys.max.y.toFixed(0)}, lungs bottom ${lungs.min.y.toFixed(0)}, hips top ${hips?.max.y.toFixed(0)}`)
      expect(kidneys.max.y).toBeLessThan(lungs.min.y + 260)
      if (hips) expect(kidneys.min.y).toBeGreaterThan(hips.max.y - 60)
    }
    if (bladder && hips) {
      const bladderMid = (bladder.min.y + bladder.max.y) / 2
      console.log(`[E] bladder y ${bladder.min.y.toFixed(0)}..${bladder.max.y.toFixed(0)} (mid ${bladderMid.toFixed(0)})`)
      expect(bladderMid).toBeGreaterThan(hips.min.y)
      expect(bladderMid).toBeLessThan(hips.max.y - 40)
    }
    if (brain && skull) {
      const brainC = brain.getCenter(new THREE.Vector3())
      const skullC = skull.getCenter(new THREE.Vector3())
      console.log(`[E] brain centre (${brainC.x.toFixed(0)},${brainC.y.toFixed(0)},${brainC.z.toFixed(0)}) vs frontal centre (${skullC.x.toFixed(0)},${skullC.y.toFixed(0)},${skullC.z.toFixed(0)})`)
      expect(Math.abs(brainC.y - skullC.y)).toBeLessThan(60)
    }
    if (sternum && skin) {
      expect(sternum.max.z).toBeGreaterThan(skin.min.z + (skin.max.z - skin.min.z) * 0.5)
    }
  }, 120000)

  it('F — the male genital seats against the genital skin plane', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const anchors: MaleAnchors | null = maleAnchorsFrom(bySid)
    expect(anchors).not.toBeNull()
    const skinParts = bySid.get('skin') ?? []
    expect(skinParts.length).toBeGreaterThan(0)
    const testes = anchors!.testes
    let front = -Infinity
    for (const p of skinParts) {
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
          const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
          if (Math.abs(wx) > 45) continue
          if (wy < testes.min.y - 25 || wy > testes.max.y + 70) continue
          const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
          if (wz > front) front = wz
        }
      })
    }
    expect(Number.isFinite(front)).toBe(true)
    const planeZ = front
    console.log(`[F] genital skin plane z=${planeZ.toFixed(0)} | testes y ${testes.min.y.toFixed(0)}..${testes.max.y.toFixed(0)}`)
    const withPlane: MaleAnchors = { ...anchors!, genitalSkinZ: planeZ }
    const { group, parts } = buildMaleSupplement(withPlane, new Set())
    group.updateMatrixWorld(true)
    const suppBySid = new Map<string, Part[]>()
    for (const p of parts) {
      const arr = suppBySid.get(p.sid) ?? []
      arr.push(p)
      suppBySid.set(p.sid, arr)
    }
    const boxOfSid = (sid: string): THREE.Box3 | null => {
      const list = suppBySid.get(sid)
      if (!list || list.length === 0) return null
      const box = new THREE.Box3()
      for (const p of list) box.expandByObject(p.mesh)
      return box.isEmpty() ? null : box
    }
    const scrotum = boxOfSid('scrotum')
    expect(scrotum).not.toBeNull()
    console.log(`[F] scrotum: y ${scrotum!.min.y.toFixed(0)}..${scrotum!.max.y.toFixed(0)} z ${scrotum!.min.z.toFixed(0)}..${scrotum!.max.z.toFixed(0)} (front ${(scrotum!.max.z - planeZ).toFixed(0)} mm proud of plane)`)
    expect(scrotum!.max.z).toBeGreaterThan(planeZ + 6)
    expect(scrotum!.min.y).toBeLessThan(testes.getCenter(new THREE.Vector3()).y)
    const plug = boxOfSid('penis')
    expect(plug).not.toBeNull()
    console.log(`[F] plug: y ${plug!.min.y.toFixed(0)}..${plug!.max.y.toFixed(0)} z ${plug!.min.z.toFixed(0)}..${plug!.max.z.toFixed(0)}`)
    expect(Math.abs(plug!.max.z - planeZ)).toBeLessThanOrEqual(3.5)
    expect(plug!.max.z).toBeGreaterThan(planeZ)
    expect(plug!.min.z).toBeLessThan(planeZ - 1)
    const vas = boxOfSid('vas-deferens')
    if (vas) {
      console.log(`[F] vas deferens: y ${vas.min.y.toFixed(0)}..${vas.max.y.toFixed(0)} x ${vas.min.x.toFixed(0)}..${vas.max.x.toFixed(0)}`)
      expect(vas.min.y).toBeGreaterThan(testes.min.y - 5)
      expect(vas.max.y).toBeLessThan(anchors!.seminal.max.y + 60)
    }
  })

  it('G — the hair trim: scalp only, nothing below the neck line', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const hair = real.built.parts.filter((p) => p.sid === 'hair')
    expect(hair.length).toBeGreaterThan(0)
    const box = new THREE.Box3()
    for (const p of hair) box.expandByObject(p.mesh)
    console.log(`[G] hair bounds: y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} x ${box.min.x.toFixed(0)}..${box.max.x.toFixed(0)} z ${box.min.z.toFixed(0)}..${box.max.z.toFixed(0)}`)
    expect(box.min.y).toBeGreaterThan(1100)
    const head = new THREE.Box3()
    for (const p of real.built.parts) {
      if (['frontal', 'parietal', 'occipital', 'temporal-bone'].includes(p.sid)) head.expandByObject(p.mesh)
    }
    if (!head.isEmpty()) {
      console.log(`[G] skull caps band: y ${head.min.y.toFixed(0)}..${head.max.y.toFixed(0)}`)
      expect(box.min.y).toBeGreaterThan(head.min.y - 40)
    }
  })

  it('H — atlas region cards cover every structure region tag', async () => {
    const known = new Set(REGIONS.flatMap((r) => r.includes))
    const uncovered: string[] = []
    let total = 0
    for (const sys of SYSTEMS) {
      const raw = JSON.parse(readFileSync(`public/data/anatomy/${sys}.json`, 'utf8')) as {
        structures?: { region?: string }[]
      }
      for (const s of raw.structures ?? []) {
        if (typeof s.region === 'string' && s.region.length > 0) {
          total++
          if (!known.has(s.region)) uncovered.push(`${sys}:${s.region}`)
        }
      }
    }
    console.log(`[H] ${total} tagged structures; uncovered region tags: ${uncovered.length === 0 ? 'none' : uncovered.join(', ')}`)
    expect(uncovered).toEqual([])
  })

  it('I — the seated gland placements: thyroid complex, islets, tonsils, duct', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    const boxOf = (sid: string): THREE.Box3 => {
      const box = new THREE.Box3()
      for (const p of bySid.get(sid) ?? []) box.expandByObject(p.mesh)
      return box
    }
    const fmtBox = (b: THREE.Box3) =>
      `x ${b.min.x.toFixed(0)}..${b.max.x.toFixed(0)} y ${b.min.y.toFixed(0)}..${b.max.y.toFixed(0)} z ${b.min.z.toFixed(0)}..${b.max.z.toFixed(0)}`

    // the seated supplements must all ride their measured real-frame seats —
    // the fragment fit once extrapolated them: the thyroid rode the jaw
    // (~85 mm high), the islets the lower neck, the tonsils the sternal notch
    for (const sid of ['thyroid', 'thyroid-isthmus', 'parathyroid-glands', 'pancreatic-islets', 'tonsils', 'thoracic-duct']) {
      expect(bySid.has(sid), `${sid} must carry seated supplement geometry`).toBe(true)
    }

    // the thyroid butterfly at the 2nd–4th tracheal rings: flanking the
    // trachea (measured y 1285..1395, cartilage y 1391..1431), upper poles
    // against the cartilage's lower half — never inside the mandible (y ≥ 1422)
    const trachea = boxOf('trachea')
    const cartilage = boxOf('thyroid-cartilage')
    const mandible = boxOf('mandible')
    const thyroid = boxOf('thyroid')
    console.log(`[I] thyroid: ${fmtBox(thyroid)} | trachea y ${trachea.min.y.toFixed(0)}..${trachea.max.y.toFixed(0)}, cartilage y ${cartilage.min.y.toFixed(0)}..${cartilage.max.y.toFixed(0)}`)
    expect(thyroid.max.y, 'thyroid upper poles must reach the thyroid cartilage').toBeLessThan(cartilage.max.y)
    expect(thyroid.max.y, 'thyroid upper poles must reach the cartilage zone').toBeGreaterThan(cartilage.min.y - 10)
    expect(thyroid.min.y, 'thyroid lobes must descend onto the tracheal rings').toBeGreaterThan(trachea.min.y)
    expect(thyroid.max.y, 'the thyroid must never ride inside the mandible').toBeLessThan(mandible.min.y + 5)
    expect(Math.max(Math.abs(thyroid.min.x), Math.abs(thyroid.max.x)), 'thyroid lobes flank the trachea laterally').toBeGreaterThan(15)

    // the isthmus bridges the trachea's front below the cricoid, not behind it
    const isthmus = boxOf('thyroid-isthmus')
    console.log(`[I] thyroid-isthmus: ${fmtBox(isthmus)}`)
    expect(isthmus.max.y).toBeLessThan(cartilage.min.y + 20)
    expect(isthmus.max.z, 'the isthmus rides the trachea front (anterior)').toBeGreaterThan(trachea.max.z - 12)

    // the parathyroids ride the POSTERIOR thyroid lobe surfaces
    const parathyroids = boxOf('parathyroid-glands')
    console.log(`[I] parathyroids: ${fmtBox(parathyroids)}`)
    expect(parathyroids.max.z, 'parathyroids sit posterior to the thyroid lobes').toBeLessThan(thyroid.min.z + 6)
    expect(parathyroids.min.y).toBeGreaterThan(trachea.min.y)

    // the islets stud the real pancreas course (measured pancreas box)
    const pancreas = boxOf('pancreas')
    const islets = boxOf('pancreatic-islets')
    console.log(`[I] islets: ${fmtBox(islets)} inside pancreas ${fmtBox(pancreas)}`)
    expect(islets.min.x, 'islets inside the pancreas x').toBeGreaterThan(pancreas.min.x - 10)
    expect(islets.max.x).toBeLessThan(pancreas.max.x + 10)
    expect(islets.min.y, 'islets inside the pancreas y').toBeGreaterThan(pancreas.min.y - 10)
    expect(islets.max.y).toBeLessThan(pancreas.max.y + 10)
    expect(islets.min.z, 'islets ride the pancreas depth (front-stud seat allowed)').toBeGreaterThan(pancreas.min.z - 10)
    expect(islets.max.z, 'islets stud at most ~10 mm proud of the pancreas front').toBeLessThan(pancreas.max.z + 10)

    // the tonsils ride the lateral oropharyngeal walls beside the tongue base
    // — the pharynx itself now focuses through its larynx proxy (the manifest
    // once rendered a byte-identical duplicate of the epiglottis mesh under
    // the pharynx name, removed by the final mesh audit), so the throat band
    // the tonsil seat was measured against reads from the epiglottis — the
    // surviving mesh of that same measured band (y 1409..1438)
    const throat = boxOf('epiglottis')
    const tonsils = boxOf('tonsils')
    console.log(`[I] tonsils: ${fmtBox(tonsils)} | epiglottis y ${throat.min.y.toFixed(0)}..${throat.max.y.toFixed(0)}`)
    expect(tonsils.min.y, 'tonsils at the oropharyngeal wall height').toBeGreaterThan(throat.min.y - 8)
    expect(tonsils.max.y).toBeLessThan(throat.max.y + 12)
    expect(tonsils.min.y, 'the tonsils never sag to the sternal notch').toBeGreaterThan(1400)

    // the thoracic duct: cisterna chyli at the aortic bifurcation, the
    // terminal arch draining into the LEFT venous angle (x > 0 — the left
    // internal jugular vein rides x 18..31), never the right side of the neck
    const duct = boxOf('thoracic-duct')
    const aorta = boxOf('aorta')
    const ijv = boxOf('internal-jugular-vein')
    console.log(`[I] thoracic duct: ${fmtBox(duct)} | aorta bottom y ${aorta.min.y.toFixed(0)}, IJV y ${ijv.min.y.toFixed(0)}..${ijv.max.y.toFixed(0)}`)
    expect(duct.min.y, 'the cisterna chyli starts at the aortic bifurcation level').toBeLessThan(aorta.min.y + 60)
    expect(duct.max.y, 'the duct must climb into the neck').toBeGreaterThan(ijv.min.y - 25)
    // the terminal arch must cross the midline to the patient LEFT: the
    // duct's top 40 mm band of vertices must average x > 0
    const ductVerts: number[] = []
    for (const p of bySid.get('thoracic-duct') ?? []) worldVerticesOf(p.mesh, ductVerts)
    let topSum = 0
    let topN = 0
    let lowSum = 0
    let lowN = 0
    for (let i = 0; i < ductVerts.length / 3; i++) {
      const y = ductVerts[i * 3 + 1]
      if (y > duct.max.y - 40) { topSum += ductVerts[i * 3]; topN++ }
      if (y < duct.min.y + 40) { lowSum += ductVerts[i * 3]; lowN++ }
    }
    const topX = topN > 0 ? topSum / topN : NaN
    const lowX = lowN > 0 ? lowSum / lowN : NaN
    console.log(`[I] duct terminal arch mean x = ${topX.toFixed(1)} (patient LEFT), ascending course mean x = ${lowX.toFixed(1)} (patient right)`)
    expect(topX, 'the terminal arch must cross to the LEFT venous angle').toBeGreaterThan(0)
    expect(lowX, 'the ascending course must hug the right of the vertebral column').toBeLessThan(0)
    // the connection: the duct's nearest vertex to the left IJV must close
    const ijvVerts: number[] = []
    for (const p of bySid.get('internal-jugular-vein') ?? []) worldVerticesOf(p.mesh, ijvVerts)
    const leftIjv: number[] = []
    for (let i = 0; i < ijvVerts.length / 3; i++) {
      if (ijvVerts[i * 3] > 4) leftIjv.push(ijvVerts[i * 3], ijvVerts[i * 3 + 1], ijvVerts[i * 3 + 2])
    }
    let nearest = Infinity
    for (let i = 0; i < ductVerts.length / 3; i++) {
      for (let j = 0; j < leftIjv.length / 3; j++) {
        const d = Math.hypot(
          ductVerts[i * 3] - leftIjv[j * 3],
          ductVerts[i * 3 + 1] - leftIjv[j * 3 + 1],
          ductVerts[i * 3 + 2] - leftIjv[j * 3 + 2],
        )
        if (d < nearest) nearest = d
      }
    }
    console.log(`[I] duct -> left IJV nearest ${nearest.toFixed(1)} mm`)
    expect(nearest, 'the duct terminus must reach the left venous angle').toBeLessThan(25)
  }, 120000)

  it('J — the circuit-pass seats: vessel-chain bridges, lymph stations, the autonomic trunk', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    const boxOf = (sid: string): THREE.Box3 => {
      const box = new THREE.Box3()
      for (const p of bySid.get(sid) ?? []) box.expandByObject(p.mesh)
      return box
    }
    const vertsOf = (sid: string): number[] => {
      const out: number[] = []
      for (const p of bySid.get(sid) ?? []) worldVerticesOf(p.mesh, out)
      return out
    }
    /** nearest-vertex distance between two sids (the measured adjacency) */
    const nearest = (a: string, b: string): number => {
      const A = vertsOf(a)
      const B = vertsOf(b)
      if (A.length === 0 || B.length === 0) return NaN
      let best = Infinity
      for (let i = 0; i < A.length / 3; i++) {
        const ax = A[i * 3], ay = A[i * 3 + 1], az = A[i * 3 + 2]
        for (let j = 0; j < B.length / 3; j++) {
          const d = Math.hypot(ax - B[j * 3], ay - B[j * 3 + 1], az - B[j * 3 + 2])
          if (d < best) best = d
        }
      }
      return best
    }
    const fmtBox = (b: THREE.Box3) =>
      `x ${b.min.x.toFixed(0)}..${b.max.x.toFixed(0)} y ${b.min.y.toFixed(0)}..${b.max.y.toFixed(0)} z ${b.min.z.toFixed(0)}..${b.max.z.toFixed(0)}`

    // ——— every new seated structure carries its geometry ———
    for (const sid of [
      'common-iliac-artery', 'external-iliac-artery', 'axillary-artery', 'popliteal-artery',
      'brachiocephalic-veins', 'azygos-vein', 'lymph-nodes', 'cisterna-chyli',
      'sympathetic-chain', 'hypothalamic-nuclei', 'infundibulum',
      'superior-thyroid-arteries', 'inferior-thyroid-arteries',
    ]) {
      expect(bySid.has(sid), `${sid} must carry seated supplement geometry`).toBe(true)
    }

    // ——— the measured vessel-chain adjacency: every bridge welds ———
    // the connection audit's measured gaps (124 / 85 / 184 mm) are now closed
    // by seated bridge parts; each junction must sit within 12 mm
    for (const [a, b] of [
      ['aorta', 'common-iliac-artery'],
      ['common-iliac-artery', 'external-iliac-artery'],
      ['external-iliac-artery', 'femoral-artery'],
      ['subclavian-artery', 'axillary-artery'],
      ['axillary-artery', 'brachial-artery'],
      ['femoral-artery', 'popliteal-artery'],
      ['popliteal-artery', 'tibial-artery'],
      ['internal-jugular-vein', 'brachiocephalic-veins'],
      ['subclavian-vein', 'brachiocephalic-veins'],
      ['brachiocephalic-veins', 'superior-vena-cava'],
      ['azygos-vein', 'superior-vena-cava'],
      ['common-carotid-artery', 'superior-thyroid-arteries'],
      ['superior-thyroid-arteries', 'thyroid'],
      ['subclavian-artery', 'inferior-thyroid-arteries'],
      ['inferior-thyroid-arteries', 'thyroid'],
      ['thoracic-duct', 'cisterna-chyli'],
      ['thoracic-duct', 'azygos-vein'],
      ['pituitary', 'infundibulum'],
      ['infundibulum', 'hypothalamic-nuclei'],
      ['lymph-nodes', 'internal-jugular-vein'],
      ['lymph-nodes', 'femoral-vein'],
      ['sympathetic-chain', 'thoracic-vertebrae'],
    ] as [string, string][]) {
      const d = nearest(a, b)
      console.log(`[J] ${a} -> ${b}: ${Number.isFinite(d) ? d.toFixed(1) : 'n/a'} mm`)
      expect(Number.isFinite(d), `${a} -> ${b} must both carry geometry`).toBe(true)
      expect(d, `${a} -> ${b} must weld within 12 mm`).toBeLessThan(12)
    }

    // ——— the iliac chain descends between the aortic bifurcation and groin ———
    const iliac = boxOf('common-iliac-artery')
    const aorta = boxOf('aorta')
    const femoral = boxOf('femoral-artery')
    console.log(`[J] common iliac ${fmtBox(iliac)} | aorta bottom y ${aorta.min.y.toFixed(0)}, femoral top y ${femoral.max.y.toFixed(0)}`)
    expect(iliac.max.y, 'the common iliac must reach the aortic bifurcation').toBeGreaterThan(aorta.min.y - 8)
    expect(iliac.min.y, 'the common iliac must descend toward the groin').toBeLessThan(900)
    const external = boxOf('external-iliac-artery')
    expect(external.min.y, 'the external iliac must reach the femoral origin band').toBeLessThan(femoral.max.y - 0)

    // ——— the popliteal bridge runs posterior to the knee ———
    const popliteal = boxOf('popliteal-artery')
    const tibial = boxOf('tibial-artery')
    console.log(`[J] popliteal ${fmtBox(popliteal)} | tibial top y ${tibial.max.y.toFixed(0)}`)
    expect(popliteal.min.z, 'the popliteal bridge must pass behind the knee joint').toBeLessThan(60)
    expect(popliteal.max.y, 'the popliteal must reach the femoral hiatus').toBeGreaterThan(450)
    expect(popliteal.min.y, 'the popliteal must reach the tibial origin').toBeLessThan(tibial.max.y)

    // ——— the azygos ascends the patient-RIGHT side of the spine ———
    const azygos = boxOf('azygos-vein')
    const svc = boxOf('superior-vena-cava')
    console.log(`[J] azygos ${fmtBox(azygos)} | SVC ${fmtBox(svc)}`)
    expect(azygos.max.x, 'the azygos must stay right of the midline (x < 0)').toBeLessThan(0)
    expect(azygos.max.y, 'the azygos arch must reach the SVC junction band').toBeGreaterThan(svc.min.y - 20)

    // ——— the brachiocephalic veins bridge the jugular/subclavian unions to the SVC ———
    const bcvs = boxOf('brachiocephalic-veins')
    const ijv = boxOf('internal-jugular-vein')
    console.log(`[J] brachiocephalic ${fmtBox(bcvs)} | IJV bottom y ${ijv.min.y.toFixed(0)}`)
    expect(bcvs.max.y, 'the brachiocephalics must reach the jugular bottoms').toBeGreaterThan(ijv.min.y - 10)
    expect(bcvs.min.y, 'the brachiocephalics must descend to the SVC top').toBeLessThan(svc.max.y + 10)
    expect(bcvs.min.x, 'the left brachiocephalic must cross the midline').toBeLessThan(-20)

    // ——— the lymph-node stations land on their three real anatomical planes ———
    const nodes = vertsOf('lymph-nodes')
    // per-side clusters: cervical (y > 1330), axillary (|x| > 50), inguinal (y < 860)
    let cervical = 0, axillary = 0, inguinal = 0
    let cervicalXSum = 0, inguinalYSum = 0
    for (let i = 0; i < nodes.length / 3; i++) {
      const x = nodes[i * 3], y = nodes[i * 3 + 1]
      if (y > 1330) { cervical++; cervicalXSum += Math.abs(x) }
      else if (Math.abs(x) > 50) { axillary++ }
      else if (y < 860) { inguinal++; inguinalYSum += y }
    }
    console.log(`[J] lymph node clusters: cervical ${cervical}, axillary ${axillary}, inguinal ${inguinal}`)
    expect(cervical, 'the cervical chain must seat in the neck').toBeGreaterThan(40)
    expect(axillary, 'the axillary cluster must seat laterally').toBeGreaterThan(40)
    expect(inguinal, 'the inguinal cluster must seat at the groin').toBeGreaterThan(40)
    if (cervical > 0) {
      const meanCervicalX = cervicalXSum / cervical
      console.log(`[J] cervical chain mean |x| = ${meanCervicalX.toFixed(1)} mm`)
      expect(meanCervicalX, 'the cervical nodes must flank the jugular sheath (not the shoulders)').toBeLessThan(40)
    }
    if (inguinal > 0) {
      const meanInguinalY = inguinalYSum / inguinal
      console.log(`[J] inguinal cluster mean y = ${meanInguinalY.toFixed(1)} mm`)
      expect(meanInguinalY, 'the inguinal nodes must ride the groin crease band').toBeGreaterThan(760)
      expect(meanInguinalY).toBeLessThan(860)
    }

    // ——— the cisterna chyli sits at the duct's L1–L2 origin ———
    const cisterna = boxOf('cisterna-chyli')
    const duct = boxOf('thoracic-duct')
    const lumbar = boxOf('lumbar-vertebrae')
    console.log(`[J] cisterna ${fmtBox(cisterna)} | duct bottom y ${duct.min.y.toFixed(0)}, lumbar y ${lumbar.min.y.toFixed(0)}..${lumbar.max.y.toFixed(0)}`)
    expect(cisterna.max.y, 'the cisterna must reach the duct origin').toBeGreaterThan(duct.min.y - 12)
    expect(cisterna.min.y, 'the cisterna must sit at the L1-L2 level').toBeGreaterThan(lumbar.min.y - 30)
    expect(cisterna.min.y).toBeLessThan(lumbar.min.y + 60)

    // ——— the hypothalamo-hypophyseal mini-assembly stacks above the gland ———
    const pituitary = boxOf('pituitary')
    const nuclei = boxOf('hypothalamic-nuclei')
    const infund = boxOf('infundibulum')
    console.log(`[J] nuclei ${fmtBox(nuclei)} | stalk ${fmtBox(infund)} | pituitary ${fmtBox(pituitary)}`)
    expect(nuclei.min.y, 'the nuclei must sit above the pituitary').toBeGreaterThan(pituitary.max.y - 6)
    expect(infund.min.y, 'the stalk must bridge the gland to the nuclei').toBeLessThan(pituitary.max.y + 4)
    expect(infund.max.y).toBeGreaterThan(nuclei.min.y - 4)

    // ——— the sympathetic trunk hugs the vertebral bodies ———
    const chain = boxOf('sympathetic-chain')
    const tvert = boxOf('thoracic-vertebrae')
    console.log(`[J] sympathetic trunk ${fmtBox(chain)} | thoracic vertebrae ${fmtBox(tvert)}`)
    expect(chain.min.y, 'the trunk must span the lumbar region').toBeLessThan(tvert.min.y + 10)
    expect(chain.max.y, 'the trunk must climb the neck').toBeGreaterThan(1380)
    expect(chain.max.x, 'the trunk must sit lateral to the midline').toBeGreaterThan(15)
    expect(chain.min.x).toBeLessThan(-15)

    // ——— the thyroid arteries root the gland to the carotid + subclavian ———
    const superior = boxOf('superior-thyroid-arteries')
    const inferior = boxOf('inferior-thyroid-arteries')
    const carotid = boxOf('common-carotid-artery')
    const thyroid = boxOf('thyroid')
    console.log(`[J] superior thyroid ${fmtBox(superior)} | inferior ${fmtBox(inferior)} | carotid top y ${carotid.max.y.toFixed(0)}`)
    expect(superior.max.y, 'the superior pair must reach the carotid bifurcation band').toBeGreaterThan(carotid.max.y - 12)
    expect(superior.min.y, 'the superior pair must descend onto the thyroid poles').toBeLessThan(thyroid.max.y)
    expect(inferior.max.y, 'the inferior pair must climb to the thyroid lower poles').toBeGreaterThan(thyroid.min.y - 10)
    expect(inferior.min.y, 'the inferior pair must root near the subclavian course').toBeLessThan(1320)
  }, 600000)
})
