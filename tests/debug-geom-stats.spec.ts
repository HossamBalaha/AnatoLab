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

describe('geometry integrity stats', () => {
  it('prints triangle area statistics for the touched forearm muscles', async () => {
    const real: RealSystem = await loadRealBody(['muscular'])
    real.built.group.updateMatrixWorld(true)
    for (const sid of ['extensor-digitorum', 'flexor-digitorum-profundus']) {
      const parts = real.built.parts.filter((p) => p.sid === sid)
      const areas: number[] = []
      let verts = 0
      let degenerate = 0
      let minEdge = Infinity
      for (const p of parts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry.attributes.position as THREE.BufferAttribute
          const index = m.geometry.index
          const e = m.matrixWorld.elements
          verts += pos.count
          const w = (i: number): THREE.Vector3 => new THREE.Vector3(
            e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12],
            e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13],
            e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14],
          )
          const triCount = index ? index.count / 3 : pos.count / 3
          for (let t = 0; t < triCount; t++) {
            const a = index ? index.getX(t * 3) : t * 3, b = index ? index.getX(t * 3 + 1) : t * 3 + 1, c2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
            const wa = w(a), wb = w(b), wc = w(c2)
            const area = wb.clone().sub(wa).cross(wc.clone().sub(wa)).length() / 2
            if (area < 1e-6) degenerate++
            else areas.push(area)
            const e1 = wa.distanceTo(wb), e2 = wb.distanceTo(wc), e3 = wc.distanceTo(wa)
            minEdge = Math.min(minEdge, e1, e2, e3)
          }
        })
      }
      areas.sort((a, b) => a - b)
      const median = areas[Math.floor(areas.length / 2)]
      const p999 = areas[Math.floor(areas.length * 0.999)]
      console.log(`${sid}: verts=${verts} tris=${areas.length + degenerate} degenerate=${degenerate} area min=${areas[0]?.toFixed(3)} median=${median?.toFixed(3)} max=${areas[areas.length - 1]?.toFixed(3)} p99.9=${p999?.toFixed(3)} minEdge=${minEdge === Infinity ? '-' : minEdge.toFixed(3)}`)
    }
  }, 120000)
})
