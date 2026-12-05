// Audit the assembled female-real supplement in its OWN local frame (before
// any SceneManager fit) — checks the EXP-19 re-canonicalization: the uterus
// span, the ovary lobe seats, the tube lobe spans, the mammary halves.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadFemaleRealSupplement } from '@/three/loaders/femaleReal'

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

describe('female-real supplement local audit', () => {
  it('prints every part box in the supplement local frame', async () => {
    const supp = await loadFemaleRealSupplement()
    expect(supp).not.toBeNull()
    if (!supp) return
    supp.group.updateMatrixWorld(true)
    // local boxes (through the group's identity transform — group scale 1)
    const seen = new Map<string, THREE.Box3>()
    for (const p of supp.parts) {
      const box = new THREE.Box3().setFromObject(p.mesh)
      if (box.isEmpty()) continue
      const arr = seen.get(p.sid) ?? new THREE.Box3()
      arr.union(box)
      seen.set(p.sid, arr)
    }
    for (const [sid, box] of seen) {
      const c = box.getCenter(new THREE.Vector3())
      const s = box.getSize(new THREE.Vector3())
      console.log(`SID ${sid}: c=(${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}) s=(${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) [x ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)} y ${box.min.y.toFixed(2)}..${box.max.y.toFixed(2)} z ${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}]`)
    }
    // per-lobe detail for the split pairs
    console.log('--- per-mesh detail ---')
    for (const p of supp.parts) {
      if (p.sid !== 'ovaries' && p.sid !== 'fallopian-tubes' && p.sid !== 'mammary-glands') continue
      const box = new THREE.Box3().setFromObject(p.mesh)
      if (box.isEmpty()) continue
      const c = box.getCenter(new THREE.Vector3())
      const s = box.getSize(new THREE.Vector3())
      const side = (p.mesh.userData as { breastSide?: number }).breastSide ?? 'n/a'
      console.log(`  ${p.sid} mesh: c=(${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}) s=(${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)}) breastSide=${side}`)
    }
    expect(true).toBe(true)
  }, 120000)
})
