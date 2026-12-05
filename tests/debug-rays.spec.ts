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

describe('ray diagnostic', () => {
  it('prints per-direction crossing counts for sampled offender vertices', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    const skinParts = bySid.get('skin') ?? []
    // brute crossing counter along an axis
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
    const countAxis = (p: THREE.Vector3, axis: 0 | 1 | 2, dir: 1 | -1): number => {
      // orthogonal axes
      const oa = axis === 0 ? 1 : 0
      const ob = axis === 2 ? 1 : 2
      const co = [p.x, p.y, p.z]
      let count = 0
      for (let t = 0; t < T.length / 9; t++) {
        const o = t * 9
        const d1a = T[o + 3 + oa] - T[o + oa], d1b = T[o + 3 + ob] - T[o + ob]
        const d2a = T[o + 6 + oa] - T[o + oa], d2b = T[o + 6 + ob] - T[o + ob]
        const denom = d1a * d2b - d2a * d1b
        if (Math.abs(denom) < 1e-9) continue
        const pa = co[oa] - T[o + oa], pb = co[ob] - T[o + ob]
        const u = (pa * d2b - d2a * pb) / denom
        const v = (d1a * pb - pa * d1b) / denom
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
        const hit = T[o + axis] + u * (T[o + 3 + axis] - T[o + axis]) + v * (T[o + 6 + axis] - T[o + axis])
        if (dir === 1 ? hit > co[axis] + 1e-6 : hit < co[axis] - 1e-6) count++
      }
      return count
    }
    for (const sid of ['hypothenar-group', 'palmaris-longus', 'extensor-digitorum']) {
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
      console.log(`--- ${sid} (${verts.length / 3} verts) ---`)
      for (const frac of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const i = Math.floor((verts.length / 3) * frac)
        const v = new THREE.Vector3(verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2])
        const counts = [
          countAxis(v, 2, 1), countAxis(v, 2, -1),
          countAxis(v, 0, 1), countAxis(v, 0, -1),
          countAxis(v, 1, 1), countAxis(v, 1, -1),
        ]
        console.log(`v(${v.x.toFixed(0)},${v.y.toFixed(0)},${v.z.toFixed(0)}): +z ${counts[0]} -z ${counts[1]} +x ${counts[2]} -x ${counts[3]} +y ${counts[4]} -y ${counts[5]}`)
      }
    }
  }, 300000)
})
