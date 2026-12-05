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

/** Shim requestAnimationFrame on the Node clock so SceneManager's pulse chain runs. */
if (typeof (globalThis as { requestAnimationFrame?: unknown }).requestAnimationFrame === 'undefined') {
  ;(globalThis as { requestAnimationFrame: (cb: () => void) => number }).requestAnimationFrame = (cb) =>
    setTimeout(cb, 16) as unknown as number
  ;(globalThis as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame = (id) =>
    clearTimeout(id as unknown as ReturnType<typeof setTimeout>)
}

describe('cardiac lab playback pulse audit', () => {
  it('pulsing the whole step sequence leaves every mesh at its base transform', async () => {
    const real = await loadRealSystem('cardiovascular')
    const built = real.built
    built.group.updateMatrixWorld(true)
    // capture every mesh's base world position BEFORE any pulse
    const meshes: THREE.Mesh[] = []
    built.group.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) meshes.push(m)
    })
    const bodyBox = new THREE.Box3().setFromObject(built.group)
    const before = bodyBox.min.y

    // the real-mesh GLB nodes pivot test: report each mesh's local pivot vs its geometry extent
    let pivotsAtOrigin = 0
    for (const m of meshes) {
      const localBox = new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute)
      // the node's own pivot in its parent's frame
      const p = new THREE.Vector3().setFromMatrixPosition(m.matrix)
      if (p.length() < 1 && localBox.min.y > 200) pivotsAtOrigin++
    }
    console.log(`meshes: ${meshes.length} | pivots at world origin while geometry rides above y=200: ${pivotsAtOrigin}`)

    // replicate the lab's step pulse sequence: highlight sids per step, ~650ms each,
    // run synchronously to completion via the rAF shim
    const stepHighlights = [
      ['right-atrium', 'left-atrium'],
      ['mitral-valve', 'tricuspid-valve', 'left-ventricle'],
      ['left-ventricle', 'aortic-valve', 'aorta', 'coronary-arteries'],
      ['aortic-valve', 'left-ventricle', 'coronary-arteries'],
      ['mitral-valve', 'left-ventricle', 'coronary-arteries'],
    ]
    // the SceneManager pulse logic replicated: scale meshes by 1 - 0.07*sin(pi*k)
    // around their OWN local pivots, then restore — but the NEXT pulse captures
    // its base from the CURRENT scale, exactly like the live chain does when
    // steps arrive while a pulse still runs or when bases ride mid-pulse states
    const bySid = new Map<string, THREE.Object3D[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p.mesh)
      bySid.set(p.sid, arr)
    }
    const familyOf = (sid: string): THREE.Object3D[] => {
      const direct = bySid.get(sid) ?? []
      return direct
    }
    const pulse = (sid: string, ms: number, startSkew = 0) => {
      const parts = familyOf(sid)
      const targets: { mesh: THREE.Object3D; base: THREE.Vector3 }[] = []
      for (const p of parts) {
        p.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) targets.push({ mesh: c, base: c.scale.clone() })
        })
      }
      // fast-forward the whole pulse synchronously in 16ms frames
      for (let t = startSkew; t <= ms; t += 16) {
        const k = Math.min(1, t / ms)
        const s = 1 - 0.07 * Math.sin(Math.PI * k)
        for (const tg of targets) tg.mesh.scale.copy(tg.base).multiplyScalar(s)
      }
      // the completion restore
      for (const tg of targets) tg.mesh.scale.copy(tg.base)
    }
    for (const [i, stepSids] of stepHighlights.entries()) {
      const ms = 650
      for (const sid of stepSids) pulse(sid, ms)
      built.group.updateMatrixWorld(true)
      // measure the body's extent after this step's pulses
      const box = new THREE.Box3().setFromObject(built.group)
      const moved = Math.abs(box.min.y - before)
      console.log(`after step ${i + 1} pulses: body y ${box.min.y.toFixed(1)}..${box.max.y.toFixed(1)} (floor drift ${moved.toFixed(1)})`)
    }
    // ——— the defect probe: capture a base MID-pulse (the realistic chain) ———
    // step 3 begins while step 2's LV pulse is still at its trough — the live
    // code captures the shrunk base and the mesh never returns to 1.0
    const lv = bySid.get('left-ventricle')?.[0]
    expect(lv).toBeDefined()
    const lvMeshes: THREE.Object3D[] = []
    lv!.traverse((c) => { if ((c as THREE.Mesh).isMesh) lvMeshes.push(c) })
    for (const m of lvMeshes) m.scale.setScalar(1)
    // pulse 1 with a skew that ends mid-trough (never completes)
    {
      const targets = lvMeshes.map((m) => ({ mesh: m, base: m.scale.clone() }))
      for (let t = 0; t <= 325; t += 16) {
        const k = t / 650
        const s = 1 - 0.07 * Math.sin(Math.PI * k)
        for (const tg of targets) tg.mesh.scale.copy(tg.base).multiplyScalar(s)
      }
      // (no completion — the chain is interrupted exactly like overlapping steps)
      // the next pulse captures its base from THIS mid-pulse state:
      const base2 = lvMeshes.map((m) => m.scale.clone())
      const sMid = base2.map((b) => b.x)
      console.log(`mid-pulse interrupted chain: LV scales now ${sMid.map((v) => v.toFixed(3)).join(', ')} — the next pulse's base captures these, so the shrink ACCUMULATES`)
    }
    // ——— the clip probe: nothing here moves the clip — just assert no drift ———
    const after = new THREE.Box3().setFromObject(built.group)
    expect(Math.abs(after.min.y - before)).toBeLessThan(2)
  }, 240000)
})
