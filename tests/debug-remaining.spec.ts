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

describe('remaining pokes', () => {
  it('prints the flagged vertex distribution', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    // hand map AFTER the push: skin vs pads
    const skinParts = bySid.get('skin') ?? []
    const skinPts: number[] = []
    for (const p of skinParts) {
      p.mesh.updateWorldMatrix(true, true)
      const m = p.mesh as THREE.Mesh
      const pos = m.geometry.attributes.position as THREE.BufferAttribute
      const e = m.matrixWorld.elements
      for (let i = 0; i < pos.count; i++) {
        const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
        const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
        const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
        if (wx > 150) skinPts.push(wx, wy, wz)
      }
    }
    for (const sid of ['hypothenar-group', 'palmaris-longus']) {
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
      // bucket by y band (right side only)
      const bands = new Map<number, { n: number; minx: number; maxx: number }>()
      for (let i = 0; i < verts.length / 3; i++) {
        if (verts[i * 3] <= 0) continue
        const b = Math.floor(verts[i * 3 + 1] / 25) * 25
        const e2 = bands.get(b) ?? { n: 0, minx: Infinity, maxx: -Infinity }
        e2.n++
        if (verts[i * 3] < e2.minx) e2.minx = verts[i * 3]
        if (verts[i * 3] > e2.maxx) e2.maxx = verts[i * 3]
        bands.set(b, e2)
      }
      console.log(`--- ${sid} right-lobe per-y-band x extents ---`)
      for (const [b, e2] of [...bands.entries()].sort((a, b2) => b2[0] - a[0])) {
        // skin edge at that band (x>150)
        let skinMin = Infinity
        for (let i = 0; i < skinPts.length / 3; i++) {
          if (skinPts[i * 3 + 1] >= b && skinPts[i * 3 + 1] < b + 25 && skinPts[i * 3] < skinMin) skinMin = skinPts[i * 3]
        }
        console.log(`y ${b}-${b + 25}: lobe x ${e2.minx.toFixed(0)}..${e2.maxx.toFixed(0)} (n=${e2.n}) | skin minX ${skinMin === Infinity ? '?' : skinMin.toFixed(0)}`)
      }
    }


    // both-side arm skin corridors per y band (arm only: |x|>150, z<220, plus the palm z bands)
    {
      const all: number[] = []
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        const m = p.mesh as THREE.Mesh
        const pos = m.geometry.attributes.position as THREE.BufferAttribute
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
          const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
          const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
          if (Math.abs(wx) > 150) all.push(wx, wy, wz)
        }
      }
      console.log('band | RIGHT arm skin x-range | LEFT arm skin x-range (negated to compare)')
      for (let b = 650; b < 1100; b += 50) {
        let rMin = Infinity, rMax = -Infinity, lMin = Infinity, lMax = -Infinity
        for (let i = 0; i < all.length / 3; i++) {
          const y = all[i * 3 + 1]
          if (y < b || y >= b + 50) continue
          const x = all[i * 3]
          if (x > 0) { if (x < rMin) rMin = x; if (x > rMax) rMax = x }
          else { if (x < lMin) lMin = x; if (x > lMax) lMax = x }
        }
        console.log(`y ${b}-${b + 50}: R x ${rMin === Infinity ? '?' : rMin.toFixed(0)}..${rMax === -Infinity ? '?' : rMax.toFixed(0)} | L x ${lMin === Infinity ? '?' : (-lMin).toFixed(0)}..${lMax === -Infinity ? '?' : (-lMax).toFixed(0)}`)
      }
    }
    // print the actual still-outside vertices for hypothenar via THREE raycaster (6 dirs, zeros>=2)
    {
      const skinMeshes = skinParts.map((p) => p.mesh as THREE.Mesh)
      const rays = [new THREE.Vector3(0,0,1), new THREE.Vector3(0,0,-1), new THREE.Vector3(1,0,0), new THREE.Vector3(-1,0,0), new THREE.Vector3(0,1,0), new THREE.Vector3(0,-1,0)]
      for (const sid of ['hypothenar-group', 'palmaris-longus', 'extensor-digitorum', 'flexor-digitorum-superficialis']) {
        const parts = bySid.get(sid) ?? []
        const out: string[] = []
        for (const p of parts) {
          p.mesh.updateWorldMatrix(true, true)
          p.mesh.traverse((c) => {
            const m = c as THREE.Mesh
            if (!m.isMesh) return
            const pos = m.geometry.attributes.position as THREE.BufferAttribute
            const e = m.matrixWorld.elements
            const stride = Math.max(1, Math.floor(pos.count / 500))
            for (let i = 0; i < pos.count; i += stride) {
              const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i)
              const wp = new THREE.Vector3(e[0]*vx+e[4]*vy+e[8]*vz+e[12], e[1]*vx+e[5]*vy+e[9]*vz+e[13], e[2]*vx+e[6]*vy+e[10]*vz+e[14])
              let zeros = 0
              for (const dir of rays) {
                const ray = new THREE.Raycaster(wp.clone().addScaledVector(dir, 0.5), dir, 0, 4000)
                if (ray.intersectObjects(skinMeshes, true).length === 0) zeros++
              }
              if (zeros >= 2) out.push(`(${wp.x.toFixed(0)},${wp.y.toFixed(0)},${wp.z.toFixed(0)})z${zeros}`)
            }
          })
        }
        console.log(`${sid}: ${out.length} outside: ${out.slice(0, 24).join(' ')}`)
      }
    }
  }, 300000)
})
