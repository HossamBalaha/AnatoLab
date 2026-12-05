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

describe('matrix diagnostic', () => {
  it('prints the offender meshes local+world matrices', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    for (const sid of ['hypothenar-group', 'palmaris-longus', 'flexor-digitorum-profundus']) {
      for (const p of bySid.get(sid) ?? []) {
        const m = p.mesh as THREE.Mesh
        console.log(`--- ${sid} ---`)
        console.log('local pos:', m.position.toArray().map((v) => v.toFixed(3)).join(', '))
        console.log('local scale:', m.scale.toArray().map((v) => v.toFixed(3)).join(', '))
        console.log('local quat:', m.quaternion.toArray().map((v) => v.toFixed(3)).join(', '))
        console.log('matrixWorld:', m.matrixWorld.elements.map((v) => v.toFixed(3)).join(', '))
        const pos = m.geometry.attributes.position as THREE.BufferAttribute
        console.log('pos count:', pos.count, 'interleaved:', (pos as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute === true)
        // sample a few local verts and their world x
        const e = m.matrixWorld.elements
        for (const i of [0, 100, 500]) {
          const lx = pos.getX(i), ly = pos.getY(i), lz = pos.getZ(i)
          const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12]
          console.log(`  vert[${i}] local=(${lx.toFixed(2)},${ly.toFixed(2)},${lz.toFixed(2)}) worldX=${wx.toFixed(1)}`)
        }
      }
    }
  })
})
