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

describe('hand region poke diagnostic', () => {
  it('prints every part with geometry in the right hand zone that rides outside the skin', async () => {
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
    const nearestDist = (p: THREE.Vector3): number => {
      let bestD = Infinity
      for (let t = 0; t < T.length / 9; t++) {
        const o = t * 9
        const c = new THREE.Vector3((T[o] + T[o + 3] + T[o + 6]) / 3, (T[o + 1] + T[o + 4] + T[o + 7]) / 3, (T[o + 2] + T[o + 5] + T[o + 8]) / 3)
        if (c.distanceTo(p) > bestD + 80) continue
        const a = new THREE.Vector3(T[o], T[o + 1], T[o + 2]), b = new THREE.Vector3(T[o + 3], T[o + 4], T[o + 5]), c2 = new THREE.Vector3(T[o + 6], T[o + 7], T[o + 8])
        const ab = b.clone().sub(a), ac = c2.clone().sub(a), ap = p.clone().sub(a)
        const d1 = ab.dot(ab), d2 = ab.dot(ac), d3 = ac.dot(ac)
        const vp = ap.dot(ab), vq = ap.dot(ac)
        let u = d1 * vp - d2 * vq, w2 = d3 * vq - d2 * vp
        let v2 = 1 - u - w2
        if (u < 0 && w2 < 0) { u = 0; w2 = 0; v2 = 1 }
        else if (u < 0 && v2 < 0) { u = 0; v2 = 0; w2 = 1 }
        else if (w2 < 0 && v2 < 0) { w2 = 0; v2 = 0; u = 1 }
        const q = a.clone().addScaledVector(ab, u).addScaledVector(ac, w2)
        const d = q.distanceTo(p)
        if (d < bestD) bestD = d
      }
      return bestD
    }
    // the leg offenders' cluster analysis: where exactly do they poke,
    // and what correction vector brings them back to the skin surface.
    const TARGETS = new Set(['great-saphenous-vein', 'sartorius', 'gastrocnemius', 'adductor-group', 'platysma'])
    const ZONE = { xLo: -Infinity, xHi: Infinity, yLo: -Infinity, yHi: Infinity }
    console.log('leg offender cluster analysis')
    const v = new THREE.Vector3()
    for (const p of real.built.parts) {
      if (!TARGETS.has(p.sid)) continue
      const verts: number[] = []
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry.attributes.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i)
          verts.push(e[0] * vx + e[4] * vy + e[8] * vz + e[12], e[1] * vx + e[5] * vy + e[9] * vz + e[13], e[2] * vx + e[6] * vy + e[10] * vz + e[14])
        }
      })
      const total = verts.length / 3
      if (total === 0) continue
      const stride = Math.max(1, Math.floor(total / 3000))
      let outside = 0
      let maxD = 0
      const samples: { x: number; y: number; z: number; d: number }[] = []
      for (let i = 0; i < total; i += stride) {
        const x = verts[i * 3], y = verts[i * 3 + 1]
        if (x < ZONE.xLo || x > ZONE.xHi || y < ZONE.yLo || y > ZONE.yHi) continue
        v.set(x, y, verts[i * 3 + 2])
        if (zeroRayCount(v) >= 2) {
          const d = nearestDist(v)
          if (d > 3.5) {
            outside++
            if (d > maxD) maxD = d
            if (samples.length < 250) samples.push({ x, y, z: verts[i * 3 + 2], d })
          }
        }
      }
      if (outside > 0) {
        console.log(`${p.sid} (layer ${p.layer}): ${outside} vertices outside, max ${maxD.toFixed(1)} mm clear`)
        // full geometry box for context.
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
        for (let i = 0; i < verts.length / 3; i++) {
          const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2]
          if (x < minX) minX = x; if (x > maxX) maxX = x
          if (y < minY) minY = y; if (y > maxY) maxY = y
          if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
        }
        console.log(`  box: x ${minX.toFixed(0)}..${maxX.toFixed(0)} y ${minY.toFixed(0)}..${maxY.toFixed(0)} z ${minZ.toFixed(0)}..${maxZ.toFixed(0)}`)
        // per-side y-band clusters with mean correction toward the surface.
        const all: { x: number; y: number; z: number; d: number }[] = []
        for (const s of samples) all.push(s)
        // cluster the collected samples by side and 100mm y band.
        const clusters = new Map<string, { n: number; sx: number; sy: number; sz: number; sd: number }>()
        for (const s of all) {
          const k = `${s.x < 0 ? 'L' : 'R'}|y${Math.floor(s.y / 100) * 100}`
          let c = clusters.get(k)
          if (!c) { c = { n: 0, sx: 0, sy: 0, sz: 0, sd: 0 }; clusters.set(k, c) }
          c.n++; c.sx += s.x; c.sy += s.y; c.sz += s.z; c.sd += s.d
        }
        for (const [k, c] of clusters) console.log(`  ${k}: n=${c.n} mean(${(c.sx / c.n).toFixed(0)},${(c.sy / c.n).toFixed(0)},${(c.sz / c.n).toFixed(0)}) d=${(c.sd / c.n).toFixed(1)}`)
      }
    }
    // ASCII cross-sections: skin 's' vs vein 'm' at the poke bands.
    const skinVerts: number[] = []
    for (const sp of skinParts) {
      sp.mesh.updateWorldMatrix(true, true)
      const sm = sp.mesh as THREE.Mesh
      const spos = sm.geometry.attributes.position as THREE.BufferAttribute
      const se = sm.matrixWorld.elements
      for (let i = 0; i < spos.count; i++) {
        const vx = spos.getX(i), vy = spos.getY(i), vz = spos.getZ(i)
        skinVerts.push(se[0] * vx + se[4] * vy + se[8] * vz + se[12], se[1] * vx + se[5] * vy + se[9] * vz + se[13], se[2] * vx + se[6] * vy + se[10] * vz + se[14])
      }
    }
    const veinVerts: number[] = []
    for (const p of real.built.parts) {
      if (p.sid !== 'great-saphenous-vein') continue
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry.attributes.position as THREE.BufferAttribute
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i)
          veinVerts.push(e[0] * vx + e[4] * vy + e[8] * vz + e[12], e[1] * vx + e[5] * vy + e[9] * vz + e[13], e[2] * vx + e[6] * vy + e[10] * vz + e[14])
        }
      })
    }
    const slice = (yLo: number, yHi: number) => {
      const xLo = -70, xHi = 70, zLo = 20, zHi = 200, step = 4
      const rows = Math.floor((zHi - zLo) / step), cols = Math.floor((xHi - xLo) / step)
      const grid = new Array(rows * cols).fill(0)
      const mark = (verts: number[], bit: number) => {
        for (let i = 0; i < verts.length / 3; i++) {
          const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2]
          if (y < yLo || y > yHi) continue
          const c = Math.floor((x - xLo) / step), r = Math.floor((zHi - z) / step)
          if (r < 0 || r >= rows || c < 0 || c >= cols) continue
          grid[r * cols + c] |= bit
        }
      }
      mark(skinVerts, 1)
      mark(veinVerts, 2)
      const lines: string[] = [`slice y [${yLo},${yHi}] x ${xLo}..${xHi} (4mm/col) z top=${zHi}`]
      for (let r = 0; r < rows; r++) {
        let line = `z${(zHi - r * step).toFixed(0).padStart(3)} |`
        for (let c = 0; c < cols; c++) {
          const v = grid[r * cols + c]
          line += v === 3 ? 'B' : v === 1 ? 's' : v === 2 ? 'm' : '.'
        }
        lines.push(line)
      }
      console.log(lines.join('\n'))
    }
    slice(150, 200)
    slice(470, 520)
    console.log('sweep complete')
  }, 600000)
})
