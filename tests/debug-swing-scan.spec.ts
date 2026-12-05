import { describe, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody, type RealSystem } from '@/three/loaders/bodyparts'
import type { Part } from '@/three/toolkit'

if (typeof (globalThis as { document?: unknown }).document === 'undefined') {
  const ctxStub = new Proxy({}, { get: (_t, prop) => (prop === 'createRadialGradient' || prop === 'createLinearGradient' ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true })
  const canvasStub = () => ({ width: 0, height: 0, getContext: () => ctxStub, addEventListener: () => {} })
  ;(globalThis as { document?: unknown }).document = { createElement: (tag: string) => (tag === 'canvas' ? canvasStub() : { style: {}, appendChild: () => {} }), createElementNS: () => canvasStub(), addEventListener: () => {} }
  ;(globalThis as { window?: unknown }).window = { requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0), addEventListener: () => {}, devicePixelRatio: 1 }
}
if (typeof (globalThis as { ProgressEvent?: unknown }).ProgressEvent === 'undefined') {
  ;(globalThis as { ProgressEvent: unknown }).ProgressEvent = class ProgressEvent extends Event {
    public readonly lengthComputable: boolean; public readonly loaded: number; public readonly total: number
    constructor(type: string, init: { lengthComputable?: boolean; loaded?: number; total?: number } = {}) { super(type); this.lengthComputable = Boolean(init.lengthComputable); this.loaded = init.loaded ?? 0; this.total = init.total ?? 0 }
  }
}
const realFetch = globalThis.fetch
const OrigRequest = globalThis.Request
;(globalThis as { Request: typeof Request }).Request = class extends OrigRequest {
  constructor(url: string | URL | Request, init?: RequestInit) { const u = String(url); try { super(u, init) } catch { super(`http://localhost/${u.replace(/^\/+/, '')}`, init) } }
}
;(globalThis as { fetch: typeof fetch }).fetch = async (input: URL | RequestInfo, init?: RequestInit) => {
  const url = String(input instanceof OrigRequest ? input.url : input)
  if (url.startsWith('/') || url.includes('data/models.json') || url.includes('localhost/')) {
    const path = url.replace(/^https?:\/\/[^/]+\//, '').replace(/^\/+/, ''); const clean = path.split('?')[0]
    try { const buf = readFileSync(clean.startsWith('public/') ? clean : `public/${clean}`); return new Response(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { status: 200, headers: { 'content-type': 'application/octet-stream' } }) } catch { return new Response('not found', { status: 404 }) }
  }
  return realFetch(input, init)
}
const SYSTEMS = ['cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic', 'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary']

describe('swing reseat scan', () => {
  it('scans candidate swing/narrowing params for the two offenders and reports the outside ratio', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    const skinParts = bySid.get('skin') ?? []
    const tris: number[] = []
    for (const p of skinParts) {
      p.mesh.updateWorldMatrix(true, true)
      const m = p.mesh as THREE.Mesh
      const pos = m.geometry.attributes.position as THREE.BufferAttribute
      const index = m.geometry.index
      const e = m.matrixWorld.elements
      const vert = (i: number): [number, number, number] => [e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12], e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13], e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]]
      const triCount = index ? index.count / 3 : pos.count / 3
      for (let t = 0; t < triCount; t++) {
        const a = index ? index.getX(t * 3) : t * 3, b = index ? index.getX(t * 3 + 1) : t * 3 + 1, c2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
        const va = vert(a), vb = vert(b), vc = vert(c2)
        tris.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2])
      }
    }
    const T = new Float64Array(tris)
    const cell = 40
    const grids: { map: Map<number, number[]>; n2: number; o0: number; o1: number; a: 0 | 1 | 2; b: 0 | 1 | 2 }[] = []
    const bounds = [[Infinity, -Infinity], [Infinity, -Infinity], [Infinity, -Infinity]]
    for (let i = 0; i < T.length; i += 3) for (let ax = 0; ax < 3; ax++) { if (T[i + ax] < bounds[ax][0]) bounds[ax][0] = T[i + ax]; if (T[i + ax] > bounds[ax][1]) bounds[ax][1] = T[i + ax] }
    const axes: { a: 0 | 1 | 2; b: 0 | 1 | 2 }[] = [{ a: 0, b: 1 }, { a: 1, b: 2 }, { a: 0, b: 2 }]
    for (const ax of axes) {
      const map = new Map<number, number[]>()
      const minA = bounds[ax.a][0], minB = bounds[ax.b][0], maxB = bounds[ax.b][1]
      const nB = Math.ceil((maxB - minB) / cell) + 3
      const o0 = Math.floor(minA / cell) - 1, o1 = Math.floor(minB / cell) - 1
      const key = (ca: number, cb: number) => (ca - o0) * nB + (cb - o1)
      for (let t = 0; t < T.length / 9; t++) {
        const i0 = t * 9
        const va = [T[i0 + ax.a], T[i0 + 3 + ax.a], T[i0 + 6 + ax.a]]
        const vb = [T[i0 + ax.b], T[i0 + 3 + ax.b], T[i0 + 6 + ax.b]]
        for (let ca = Math.floor(Math.min(...va) / cell); ca <= Math.floor(Math.max(...va) / cell); ca++) {
          for (let cb = Math.floor(Math.min(...vb) / cell); cb <= Math.floor(Math.max(...vb) / cell); cb++) {
            const k = key(ca, cb)
            const arr = map.get(k); if (arr) arr.push(t); else map.set(k, [t])
          }
        }
      }
      grids.push({ map, n2: nB, o0, o1, a: ax.a, b: ax.b })
    }
    const crossings = (gridIdx: number, p: THREE.Vector3, dir: 1 | -1): number => {
      const g = grids[gridIdx]
      const co = [p.x, p.y, p.z]
      const ca = Math.floor(co[g.a] / cell), cb = Math.floor(co[g.b] / cell)
      const list = g.map.get((ca - g.o0) * g.n2 + (cb - g.o1))
      if (!list) return 0
      const axis = g.a === 0 ? (g.b === 1 ? 2 : 1) : g.a === 1 ? (g.b === 2 ? 0 : 2) : 0
      let count = 0
      for (const ti of list) {
        const o = ti * 9
        const aa = [T[o], T[o + 1], T[o + 2]], bb = [T[o + 3], T[o + 4], T[o + 5]], cc = [T[o + 6], T[o + 7], T[o + 8]]
        const d1a = bb[g.a] - aa[g.a], d1b = bb[g.b] - aa[g.b], d2a = cc[g.a] - aa[g.a], d2b = cc[g.b] - aa[g.b]
        const denom = d1a * d2b - d2a * d1b
        if (Math.abs(denom) < 1e-9) continue
        const pa = co[g.a] - aa[g.a], pb = co[g.b] - aa[g.b]
        const u = (pa * d2b - d2a * pb) / denom, v = (d1a * pb - pa * d1b) / denom
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
        const hit = aa[axis] + u * (bb[axis] - aa[axis]) + v * (cc[axis] - aa[axis])
        if (dir === 1 ? hit > co[axis] + 1e-6 : hit < co[axis] - 1e-6) count++
      }
      return count
    }
    const zeroRayCount = (p: THREE.Vector3): number => {
      let zeros = 0
      for (let g = 0; g < 3; g++) { if (crossings(g, p, 1) === 0) zeros++; if (crossings(g, p, -1) === 0) zeros++ }
      return zeros
    }
    const nearestDist = (p: THREE.Vector3): { d: number; q: THREE.Vector3 } => {
      let best = Infinity
      let bestQ = new THREE.Vector3()
      for (let t = 0; t < T.length / 9; t++) {
        const o = t * 9
        const a = new THREE.Vector3(T[o], T[o + 1], T[o + 2])
        const c = new THREE.Vector3((T[o] + T[o + 3] + T[o + 6]) / 3, (T[o + 1] + T[o + 4] + T[o + 7]) / 3, (T[o + 2] + T[o + 5] + T[o + 8]) / 3)
        if (c.distanceTo(p) > best + 100) continue
        const b = new THREE.Vector3(T[o + 3], T[o + 4], T[o + 5])
        const c2 = new THREE.Vector3(T[o + 6], T[o + 7], T[o + 8])
        const ab = b.clone().sub(a), ac = c2.clone().sub(a), ap = p.clone().sub(a)
        const d1 = ab.dot(ab), d2 = ab.dot(ac), d3 = ac.dot(ac)
        const vp = ap.dot(ab), vq = ap.dot(ac)
        let u = d1 * vp - d2 * vq, w = d3 * vq - d2 * vp
        let v = 1 - u - w
        if (u < 0 && w < 0) { u = 0; w = 0; v = 1 }
        else if (u < 0 && v < 0) { u = 0; v = 0; w = 1 }
        else if (w < 0 && v < 0) { w = 0; v = 0; u = 1 }
        const q = a.clone().addScaledVector(ab, u).addScaledVector(ac, w)
        const d = q.distanceTo(p)
        if (d < best) { best = d; bestQ = q }
      }
      return { d: best, q: bestQ }
    }
    // the loader's current reseat params for the two offenders (bodyparts.ts)
    const pivotY = 1070
    const CURRENT: Record<string, { lobeSx: number; swingTan: number; swingMax: number }> = {
      'extensor-digitorum': { lobeSx: 0.9, swingTan: 0.055, swingMax: 16 },
      'flexor-digitorum-profundus': { lobeSx: 0.92, swingTan: 0.05, swingMax: 14 },
    }
    const CANDIDATES: Record<string, { lobeSx: number; swingTan: number; swingMax: number; distalSx?: number; distalFromY?: number; zTuck?: number; zTuckFromY?: number; distalShrink?: number; shrinkFromY?: number }[]> = {
      'extensor-digitorum': [
        { lobeSx: 0.9, swingTan: 0.055, swingMax: 16 }, // baseline (current)
        { lobeSx: 0.87, swingTan: 0.04, swingMax: 9, distalSx: 0.93, distalFromY: 800, distalShrink: 0.94, shrinkFromY: 730 },
        { lobeSx: 0.87, swingTan: 0.04, swingMax: 9, distalSx: 0.93, distalFromY: 800, distalShrink: 0.92, shrinkFromY: 730 },
        { lobeSx: 0.87, swingTan: 0.04, swingMax: 9, distalSx: 0.90, distalFromY: 800, distalShrink: 0.93, shrinkFromY: 730 },
        { lobeSx: 0.87, swingTan: 0.04, swingMax: 9, distalSx: 0.93, distalFromY: 800, distalShrink: 0.95, shrinkFromY: 750 },
      ],
      'flexor-digitorum-profundus': [
        { lobeSx: 0.92, swingTan: 0.05, swingMax: 14 }, // baseline (current)
        { lobeSx: 0.89, swingTan: 0.038, swingMax: 9, zTuck: 2, zTuckFromY: 750 }, // winner
      ],
    }
    for (const sid of Object.keys(CURRENT)) {
      const parts = bySid.get(sid) ?? []
      const verts: number[] = []
      for (const p of parts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry.attributes.position as THREE.BufferAttribute
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i)
            verts.push(e[0] * vx + e[4] * vy + e[8] * vz + e[12], e[1] * vx + e[5] * vy + e[9] * vz + e[13], e[2] * vx + e[6] * vy + e[10] * vz + e[14])
          }
        })
      }
      const total = verts.length / 3
      const cur = CURRENT[sid]
      // the distal-band centroids per side (for the isotropic distal shrink)
      const shrinkCands = CANDIDATES[sid].filter((c) => c.distalShrink != null)
      const distalCentroids = new Map<number, THREE.Vector3>()
      for (const cand of shrinkCands) {
        const fromY = cand.shrinkFromY ?? 730
        for (const s of [-1, 1]) {
          let sx = 0, sy = 0, sz = 0, n = 0
          for (let i = 0; i < total; i++) {
            if (Math.sign(verts[i * 3]) !== s) continue
            if (verts[i * 3 + 1] >= fromY) continue
            sx += verts[i * 3]; sy += verts[i * 3 + 1]; sz += verts[i * 3 + 2]; n++
          }
          if (n > 0) distalCentroids.set(s, new THREE.Vector3(sx / n, sy / n, sz / n))
        }
        void fromY
      }
      // the current baked swing per vertex: swingCur = min(swingTan*drop, swingMax), applied OUTWARD
      // candidate worldX = lobeCx + (wxCur - lobeCx) * (candSx/curSx) + side * (swingCand - swingCur)
      // (narrowing about the CURRENT lobe centers; the swing DELTA about the baked value)
      let lSum = 0, lN = 0, rSum = 0, rN = 0
      for (let i = 0; i < total; i++) {
        if (verts[i * 3] < 0) { lSum += verts[i * 3]; lN++ } else if (verts[i * 3] > 0) { rSum += verts[i * 3]; rN++ }
      }
      const lCx = lN ? lSum / lN : 0, rCx = rN ? rSum / rN : 0
      console.log(`=== ${sid}: ${total} verts; current lobe centers L ${lCx.toFixed(0)} R ${rCx.toFixed(0)}`)
      for (const cand of CANDIDATES[sid]) {
        let outside = 0
        let worst = 0
        let corrX = 0
        const stride = Math.max(1, Math.floor(total / 3000))
        let sampled = 0
        for (let i = 0; i < total; i += stride) {
          const wx = verts[i * 3], wy = verts[i * 3 + 1], wz = verts[i * 3 + 2]
          const drop = Math.max(0, pivotY - wy)
          const swingCur = Math.min(cur.swingTan * drop, cur.swingMax)
          const swingCand = Math.min(cand.swingTan * drop, cand.swingMax)
          const side = wx < 0 ? -1 : 1
          const center = wx < 0 ? lCx : rCx
          let nx = center + (wx - center) * (cand.lobeSx / cur.lobeSx) + side * (swingCand - swingCur)
          if (cand.distalSx != null && cand.distalFromY != null && wy < cand.distalFromY) {
            nx = center + (nx - center) * cand.distalSx
          }
          let nz = wz
          if (cand.zTuck != null && cand.zTuckFromY != null && wy < cand.zTuckFromY) {
            nz = wz - cand.zTuck * Math.min(1, (cand.zTuckFromY - wy) / 50)
          }
          let ny = wy
          if (cand.distalShrink != null && cand.shrinkFromY != null && wy < cand.shrinkFromY) {
            const cent = distalCentroids.get(Math.sign(wx)) ?? new THREE.Vector3(center, 720, wz)
            const ramp = Math.min(1, (cand.shrinkFromY - wy) / 40)
            const f = 1 - (1 - cand.distalShrink) * ramp
            nx = cent.x + (nx - cent.x) * f
            ny = cent.y + (wy - cent.y) * f
            nz = cent.z + (nz - cent.z) * f
          }
          const p = new THREE.Vector3(nx, ny, nz)
          sampled++
          if (zeroRayCount(p) >= 2) {
            const { d } = nearestDist(p)
            if (d > 3.5) { outside++; corrX += -side; if (d > worst) worst = d }
          }
        }
        const tag = cand === CANDIDATES[sid][0] ? 'BASE' : 'cand'
        console.log(`${tag} lobeSx=${cand.lobeSx} tan=${cand.swingTan} max=${cand.swingMax}${cand.distalSx ? ` distalSx=${cand.distalSx}` : ''}: outside ${outside}/${sampled} (${((100 * outside) / sampled).toFixed(1)}%), worst ${worst.toFixed(1)}mm, sideBias ${(corrX / Math.max(1, outside)).toFixed(2)}`)
        // for the chosen winner, print the remaining offender details
        const isWinner =
          (sid === 'extensor-digitorum' && cand.distalShrink === 0.93) ||
          (sid === 'flexor-digitorum-profundus' && cand.zTuck === 2)
        if (isWinner) {
          for (let i = 0; i < total; i += stride) {
            const wx = verts[i * 3], wy = verts[i * 3 + 1], wz = verts[i * 3 + 2]
            const drop = Math.max(0, pivotY - wy)
            const swingCur = Math.min(cur.swingTan * drop, cur.swingMax)
            const swingCand = Math.min(cand.swingTan * drop, cand.swingMax)
            const side = wx < 0 ? -1 : 1
            const center = wx < 0 ? lCx : rCx
            let nx = center + (wx - center) * (cand.lobeSx / cur.lobeSx) + side * (swingCand - swingCur)
            if (cand.distalSx != null && cand.distalFromY != null && wy < cand.distalFromY) {
              nx = center + (nx - center) * cand.distalSx
            }
            let nz = wz
            if (cand.zTuck != null && cand.zTuckFromY != null && wy < cand.zTuckFromY) {
              nz = wz - cand.zTuck * Math.min(1, (cand.zTuckFromY - wy) / 50)
            }
            let ny = wy
            if (cand.distalShrink != null && cand.shrinkFromY != null && wy < cand.shrinkFromY) {
              const cent = distalCentroids.get(Math.sign(wx)) ?? new THREE.Vector3(center, 720, wz)
              const ramp = Math.min(1, (cand.shrinkFromY - wy) / 40)
              const f = 1 - (1 - cand.distalShrink) * ramp
              nx = cent.x + (nx - cent.x) * f
              ny = cent.y + (wy - cent.y) * f
              nz = cent.z + (nz - cent.z) * f
            }
            const p = new THREE.Vector3(nx, ny, nz)
            if (zeroRayCount(p) >= 2) {
              const { d, q } = nearestDist(p)
              if (d > 3.5) {
                const corr = q.clone().sub(p)
                console.log(`  REMAIN ${sid} side=${side < 0 ? 'L' : 'R'} (${nx.toFixed(0)},${ny.toFixed(0)},${nz.toFixed(0)}) d=${d.toFixed(1)}mm corr(dx=${corr.x.toFixed(1)},dy=${corr.y.toFixed(1)},dz=${corr.z.toFixed(1)})`)
              }
            }
          }
        }
      }
    }
  }, 600000)
})
