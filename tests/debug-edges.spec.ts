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

describe('edge diagnostic', () => {
  it('measures skin medial/lateral edges per band vs offender lobes', async () => {
    const real: RealSystem = await loadRealBody(SYSTEMS)
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of real.built.parts) { const arr = bySid.get(p.sid) ?? []; arr.push(p); bySid.set(p.sid, arr) }
    // skin per-band x edges, right side only (|x| > 150 to exclude the torso)
    const skinParts = bySid.get('skin') ?? []
    const bands = [600, 650, 700, 750, 800, 850, 900, 950, 1000, 1050, 1100]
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
    console.log('RIGHT-side skin x edges per y band (x>150):')
    for (let bi = 0; bi < bands.length - 1; bi++) {
      let minX = Infinity, maxX = -Infinity
      for (let i = 0; i < skinPts.length / 3; i++) {
        if (skinPts[i * 3 + 1] >= bands[bi] && skinPts[i * 3 + 1] < bands[bi + 1]) {
          if (skinPts[i * 3] < minX) minX = skinPts[i * 3]
          if (skinPts[i * 3] > maxX) maxX = skinPts[i * 3]
        }
      }
      if (Number.isFinite(minX)) console.log(`  y ${bands[bi]}-${bands[bi + 1]}: x ${minX.toFixed(0)}..${maxX.toFixed(0)}`)
    }

    // probe: any skin vertices in the hypothenar columns?
    {
      let count = 0
      const zs: number[] = []
      for (let i = 0; i < skinPts.length / 3; i++) {
        const x = skinPts[i * 3], y = skinPts[i * 3 + 1], z = skinPts[i * 3 + 2]
        if (x >= 190 && x <= 225 && y >= 720 && y <= 800) { count++; zs.push(z) }
      }
      console.log(`skin verts in hypothenar column x 190-225 y 720-800: ${count}, z ${zs.length ? Math.min(...zs).toFixed(0) + '..' + Math.max(...zs).toFixed(0) : 'none'}`)
      // where is the hand skin medial edge at the palm z-band (z 100-160)?
      let minX = Infinity
      for (let i = 0; i < skinPts.length / 3; i++) {
        const x = skinPts[i * 3], y = skinPts[i * 3 + 1], z = skinPts[i * 3 + 2]
        if (y >= 700 && y <= 800 && z >= 90 && z <= 170 && x < minX) minX = x
      }
      console.log(`hand skin medial edge (y 700-800, z 90-170): x=${minX === Infinity ? 'none' : minX.toFixed(0)}`)
      let minX2 = Infinity
      for (let i = 0; i < skinPts.length / 3; i++) {
        const x = skinPts[i * 3], y = skinPts[i * 3 + 1]
        if (y >= 700 && y <= 800 && x < minX2) minX2 = x
      }
      console.log(`hand skin medial edge (y 700-800, any z): x=${minX2 === Infinity ? 'none' : minX2.toFixed(0)}`)
      // sample what the x 150-199 vertices at y 700-800 are (z + y distribution)
      const probes: string[] = []
      for (let i = 0; i < skinPts.length / 3 && probes.length < 8; i++) {
        const x = skinPts[i * 3], y = skinPts[i * 3 + 1], z = skinPts[i * 3 + 2]
        if (x >= 148 && x <= 200 && y >= 700 && y <= 800) probes.push(`(${x.toFixed(0)},${y.toFixed(0)},${z.toFixed(0)})`)
      }
      console.log(`samples of medial skin y 700-800: ${probes.join(' ')}`)
    }


    // ASCII map of the right hand: skin density vs hypothenar/thenar pads
    {
      const cell = 10
      const x0 = 140, x1 = 340, y0 = 630, y1 = 830
      const nx = Math.ceil((x1 - x0) / cell), ny = Math.ceil((y1 - y0) / cell)
      const skin = new Int16Array(nx * ny)
      const pads = new Int16Array(nx * ny)
      for (let i = 0; i < skinPts.length / 3; i++) {
        const x = skinPts[i * 3], y = skinPts[i * 3 + 1]
        if (x < x0 || x >= x1 || y < y0 || y >= y1) continue
        skin[Math.floor((y - y0) / cell) * nx + Math.floor((x - x0) / cell)]++
      }
      const hypo = (bySid.get('hypothenar-group') ?? [])
      const collect = (parts: Part[], arr: Int16Array) => {
        for (const p of parts) {
          p.mesh.updateWorldMatrix(true, true)
          p.mesh.traverse((c) => {
            const m = c as THREE.Mesh
            if (!m.isMesh) return
            const pos = m.geometry.attributes.position as THREE.BufferAttribute
            const e = m.matrixWorld.elements
            for (let i = 0; i < pos.count; i++) {
              const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
              const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
              if (wx < x0 || wx >= x1 || wy < y0 || wy >= y1) continue
              arr[Math.floor((wy - y0) / cell) * nx + Math.floor((wx - x0) / cell)]++
            }
          })
        }
      }
      collect(hypo, pads)
      console.log('right hand map (rows = y 830->630, cols = x 140->340); # = skin, H = hypothenar pad, T = thenar pad, * = both')
      for (let ry = ny - 1; ry >= 0; ry--) {
        let line = ''
        for (let rx = 0; rx < nx; rx++) {
          const s = skin[ry * nx + rx]
          const pd = pads[ry * nx + rx]
          const isThen = rx * cell + x0 >= 225
          if (s > 0 && pd > 0) line += '*'
          else if (pd > 0) line += isThen ? 'T' : 'H'
          else if (s > 0) line += s > 8 ? '#' : '+'
          else line += '.'
        }
        console.log(`y ${y0 + ry * cell}: ${line}`)
      }
    }
    // ground truth: three Raycaster from the flagged hypothenar points
    {
      const skinMeshes = skinParts.map((p) => p.mesh as THREE.Mesh)
      for (const probe of [new THREE.Vector3(204, 763, 131), new THREE.Vector3(213, 789, 132), new THREE.Vector3(199, 772, 135)]) {
        for (const dir of [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0)]) {
          const ray = new THREE.Raycaster(probe.clone().addScaledVector(dir, 0.5), dir, 0, 4000)
          const hits = ray.intersectObjects(skinMeshes, true)
          console.log(`ray from (${probe.x},${probe.y},${probe.z}) dir (${dir.x},${dir.y},${dir.z}): ${hits.length} hits at z/y ${hits.slice(0, 6).map((h) => dir.z !== 0 ? h.point.z.toFixed(0) : h.point.y.toFixed(0)).join(', ')}`)
        }
      }
    }
    // offender right lobes (x > 0)
    for (const sid of ['hypothenar-group', 'thenar-group', 'palmaris-longus', 'extensor-digitorum', 'flexor-digitorum-superficialis', 'flexor-digitorum-profundus']) {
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
      const right = []
      for (let i = 0; i < verts.length / 3; i++) if (verts[i * 3] > 0) right.push([verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2]])
      right.sort((a, b) => a[0] - b[0])
      const med = right.map((r) => r[0]).reduce((a, b) => a + b, 0) / right.length
      console.log(`${sid}: right lobe x ${right[0][0].toFixed(0)}..${right[right.length - 1][0].toFixed(0)} (mean ${med.toFixed(0)}), y ${Math.min(...right.map((r) => r[1])).toFixed(0)}..${Math.max(...right.map((r) => r[1])).toFixed(0)}, n=${right.length}`)
    }
  }, 300000)
})
