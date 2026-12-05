// Probe the female pelvic cavity width at the ovarian band (y 820..890):
// the hip-bone inner walls' medial-most x at each y band — calibrates the
// HRA ovarian reseat line.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody } from '@/three/loaders/bodyparts'
import { femaleizeBodyClone, femaleWarpRefsOf } from '@/three/builders/FemaleBody'
import type { Part } from '@/three/toolkit'
import type { BuiltScene } from '@/three/builders/base'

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

describe('pelvic cavity probe', () => {
  it('measures the female pelvic walls at the ovarian band', async () => {
    const real = await loadRealBody([
      'cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic',
      'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary',
    ])
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const bounds = new THREE.Box3().setFromObject(built.group)
    const maleChestBox = new THREE.Box3()
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      for (const a of bySid.get(sid) ?? []) maleChestBox.expandByObject(a.mesh)
    }
    const clone = built.group.clone(true)
    clone.updateMatrixWorld(true)
    femaleizeBodyClone(
      clone,
      femaleWarpRefsOf(bounds, maleChestBox, null, (s) => bySid.has(s)),
    )
    clone.position.x = 0
    clone.updateMatrixWorld(true)

    // her hip-bone + sacrum meshes
    const srcMeshes: THREE.Mesh[] = []
    built.group.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) srcMeshes.push(m)
    })
    const dstMeshes: THREE.Mesh[] = []
    clone.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) dstMeshes.push(m)
    })
    const partByMesh = new Map<THREE.Object3D, Part>()
    for (const p of built.parts) partByMesh.set(p.mesh, p)
    const ownerOf = (obj: THREE.Object3D): Part | null => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        const owner = partByMesh.get(cur)
        if (owner) return owner
        cur = cur.parent
      }
      return null
    }
    const herHips: THREE.Mesh[] = []
    const herSacrum: THREE.Mesh[] = []
    const n = Math.min(srcMeshes.length, dstMeshes.length)
    for (let i = 0; i < n; i++) {
      const owner = ownerOf(srcMeshes[i]!)
      if (!owner) continue
      if (owner.sid === 'hip-bone') herHips.push(dstMeshes[i]!)
      if (owner.sid === 'sacrum') herSacrum.push(dstMeshes[i]!)
    }
    // probe bands: for each y band, the medial-most |x| of the hip walls
    // (the cavity's half-width) among vertices in the pelvic z range
    for (let y0 = 780; y0 <= 920; y0 += 20) {
      let wallX = Infinity
      let wallZ = 0
      let wallY = 0
      let any = false
      for (const mesh of herHips) {
        mesh.updateWorldMatrix(true, true)
        mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
            const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
            const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
            if (wy < y0 || wy > y0 + 20) continue
            if (wz < -20 || wz > 90) continue // the pelvic cavity z range
            if (Math.abs(wx) < 5) continue // midline (pubis/sacrum faces)
            if (Math.abs(wx) < wallX) {
              wallX = Math.abs(wx)
              wallZ = wz
              wallY = wy
              any = true
            }
          }
        })
      }
      // the sacrum's front face z at this band (the cavity's posterior wall)
      let sacZ = -Infinity
      for (const mesh of herSacrum) {
        mesh.updateWorldMatrix(true, true)
        mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
            const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
            if (wy < y0 || wy > y0 + 20) continue
            if (wz > sacZ) sacZ = wz
          }
        })
      }
      console.log(
        `band y ${y0}..${y0 + 20}: cavity half-width |x|=${any ? wallX.toFixed(0) : 'n/a'} (at z=${wallZ.toFixed(0)} y=${wallY.toFixed(0)}) | sacrum front z=${Number.isFinite(sacZ) ? sacZ.toFixed(0) : 'n/a'}`,
      )
    }
    expect(true).toBe(true)
  }, 300000)
})
