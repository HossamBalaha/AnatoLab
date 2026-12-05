import { describe, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody, type RealSystem } from '@/three/loaders/bodyparts'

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

describe('lung asymmetry', () => {
  it('prints signed L/R lung centers', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const parts = real.built.parts.filter((p) => p.sid === 'lungs')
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
    // split at x=0 (+x = anatomical LEFT side in this model)
    const neg = { x: 0, y: 0, z: 0, n: 0, minY: Infinity, maxY: -Infinity }
    const pos = { x: 0, y: 0, z: 0, n: 0, minY: Infinity, maxY: -Infinity }
    for (let i = 0; i < verts.length / 3; i++) {
      const t = verts[i * 3] < 0 ? neg : pos
      t.x += verts[i * 3]; t.y += verts[i * 3 + 1]; t.z += verts[i * 3 + 2]; t.n++
      if (verts[i * 3 + 1] < t.minY) t.minY = verts[i * 3 + 1]
      if (verts[i * 3 + 1] > t.maxY) t.maxY = verts[i * 3 + 1]
    }
    console.log(`x<0 (anatomical RIGHT lung): c=(${(neg.x / neg.n).toFixed(0)},${(neg.y / neg.n).toFixed(0)},${(neg.z / neg.n).toFixed(0)}) y ${neg.minY.toFixed(0)}..${neg.maxY.toFixed(0)} n=${neg.n}`)
    console.log(`x>0 (anatomical LEFT lung):  c=(${(pos.x / pos.n).toFixed(0)},${(pos.y / pos.n).toFixed(0)},${(pos.z / pos.n).toFixed(0)}) y ${pos.minY.toFixed(0)}..${pos.maxY.toFixed(0)} n=${pos.n}`)
    const liver = real.built.parts.filter((p) => p.sid === 'liver')
    const lb = new THREE.Box3()
    for (const p of liver) lb.expandByObject(p.mesh)
    console.log(`liver: y ${lb.min.y.toFixed(0)}..${lb.max.y.toFixed(0)} x ${lb.min.x.toFixed(0)}..${lb.max.x.toFixed(0)}`)
  })
})
