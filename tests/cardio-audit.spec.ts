import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealSystem } from '@/three/loaders/bodyparts'

/** Polyfill ProgressEvent for Node because three.js FileLoader emits it on progress ticks. */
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

/** Polyfill fetch for Node so GLTFLoader can read public/models from disk. */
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

describe('real cardiovascular mesh audit', () => {
  it('prints the real cardiovascular parts world boxes', async () => {
    const real = await loadRealSystem('cardiovascular')
    real.built.group.updateMatrixWorld(true)
    const bySid = new Map<string, THREE.Box3>()
    for (const p of real.built.parts) {
      const box = new THREE.Box3().setFromObject(p.mesh)
      if (box.isEmpty()) continue
      const cur = bySid.get(p.sid)
      if (cur) cur.union(box)
      else bySid.set(p.sid, box)
    }
    const bounds = new THREE.Box3().setFromObject(real.built.group)
    const bs = bounds.getSize(new THREE.Vector3())
    console.log(`CARDIO scene bounds: y ${bounds.min.y.toFixed(0)}..${bounds.max.y.toFixed(0)} (h=${bs.y.toFixed(0)}) x ${bounds.min.x.toFixed(0)}..${bounds.max.x.toFixed(0)} z ${bounds.min.z.toFixed(0)}..${bounds.max.z.toFixed(0)}`)
    for (const sid of [
      'aorta', 'aortic-valve', 'pulmonary-trunk', 'pulmonary-valve',
      'superior-vena-cava', 'inferior-vena-cava',
      'right-atrium', 'right-ventricle', 'left-atrium', 'left-ventricle',
      'mitral-valve', 'tricuspid-valve', 'coronary-arteries',
      'common-carotid-artery', 'subclavian-artery', 'brachial-artery', 'radial-artery', 'ulnar-artery',
      'femoral-artery', 'tibial-artery', 'femoral-vein', 'great-saphenous-vein',
      'superficial-arm-veins', 'subclavian-vein', 'internal-jugular-vein',
      'renal-artery', 'renal-vein', 'hepatic-portal-vein',
    ]) {
      const box = bySid.get(sid)
      if (!box) {
        console.log(`${sid}: ABSENT`)
        continue
      }
      const c = box.getCenter(new THREE.Vector3())
      const s = box.getSize(new THREE.Vector3())
      console.log(`${sid}: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
    }
    expect(bySid.size).toBeGreaterThan(10)
  }, 240000)
})
