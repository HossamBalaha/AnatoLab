import { describe, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody, type RealSystem } from '@/three/loaders/bodyparts'
import type { Part } from '@/three/toolkit'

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
  const canvasStub = () => ({ width: 0, height: 0, getContext: () => ctxStub, addEventListener: () => {} })
  ;(globalThis as { document?: unknown }).document = {
    createElement: (tag: string) => (tag === 'canvas' ? canvasStub() : { style: {}, appendChild: () => {} }),
    createElementNS: () => canvasStub(),
    addEventListener: () => {},
  }
  ;(globalThis as { window?: unknown }).window = { requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0), addEventListener: () => {}, devicePixelRatio: 1 }
}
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

describe('poke diagnostic', () => {
  it('locates the poking vertices of the five offenders', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const targets = ['hypothenar-group', 'palmaris-longus', 'extensor-digitorum', 'flexor-digitorum-superficialis', 'flexor-digitorum-profundus', 'thenar-group']
    for (const sid of targets) {
      const parts = bySid.get(sid) ?? []
      if (parts.length === 0) { console.log(`${sid}: NOT LOADED`); continue }
      for (const p of parts) {
        p.mesh.updateWorldMatrix(true, true)
        const box = new THREE.Box3().setFromObject(p.mesh)
        const c = box.getCenter(new THREE.Vector3())
        console.log(`${sid} [${p.mesh.name}] box: x ${box.min.x.toFixed(0)}..${box.max.x.toFixed(0)} y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} z ${box.min.z.toFixed(0)}..${box.max.z.toFixed(0)} c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)})`)
      }
    }
    // the skin over the hand/wrist bands (both sides)
    const skinParts = bySid.get('skin') ?? []
    const handBand = (xSign: number): void => {
      let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity, minX = Infinity, maxX = -Infinity
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        const m = p.mesh as THREE.Mesh
        const pos = m.geometry.attributes.position as THREE.BufferAttribute
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
          const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
          const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
          if (Math.sign(wx) !== xSign) continue
          if (wy < 450 || wy > 900) continue
          if (Math.abs(wx) < 180) continue
          if (wx < minX) minX = wx
          if (wx > maxX) maxX = wx
          if (wy < minY) minY = wy
          if (wy > maxY) maxY = wy
          if (wz < minZ) minZ = wz
          if (wz > maxZ) maxZ = wz
        }
      }
      console.log(`hand skin band xSign=${xSign}: x ${minX.toFixed(0)}..${maxX.toFixed(0)} y ${minY.toFixed(0)}..${maxY.toFixed(0)} z ${minZ.toFixed(0)}..${maxZ.toFixed(0)}`)
    }
    handBand(-1)
    handBand(1)
  })
})
