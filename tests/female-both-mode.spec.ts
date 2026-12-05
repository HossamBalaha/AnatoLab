import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody } from '@/three/loaders/bodyparts'
import { loadFemaleRealSupplement } from '@/three/loaders/femaleReal'
import {
  fitFemaleSupplement,
} from '@/three/builders/FemaleSupplement'
import {
  femaleizeBodyClone,
  femaleWarpRefsOf,
  NIPPLE_LINE_STERNUM_FRACTION,
} from '@/three/builders/FemaleBody'
import type { Part } from '@/three/toolkit'
import type { RealSystem } from '@/three/loaders/bodyparts'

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

const SYSTEMS = [
  'cardiovascular', 'digestive', 'endocrine', 'integumentary', 'lymphatic',
  'muscular', 'nervous', 'reproductive', 'respiratory', 'skeletal', 'urinary',
]

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/**
 * A faithful replication of the SceneManager's 'both' body-model flow —
 * the EXACT order of operations of syncFemaleBody + syncFemaleSupplement
 * (refit THEN ride), which the single-mode female-audit.spec.ts never
 * exercised. Guards the frame contract: the surface pass must target the
 * frame the group will occupy AFTER the side-by-side ride, so the breast
 * pair and the vulva land on the female body's own anatomy under 'both'.
 */
describe('female both-mode placement audit', () => {
  it('lands the breast pair and the vulva on her anatomy under both', async () => {
    // ——— load the real male body + the real female supplement ———
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const supp = await loadFemaleRealSupplement()
    expect(supp).not.toBeNull()

    // ——— setFemaleSupplement: the FIRST fit against the MALE anchors ———
    const anchorCandidates = ['urinary-bladder', 'prostate', 'seminal-vesicles', 'testes']
    let widest: THREE.Box3 | null = null
    let widestSpan = 0
    for (const anchorSid of anchorCandidates) {
      const anchors = bySid.get(anchorSid) ?? []
      if (anchors.length === 0) continue
      const box = new THREE.Box3()
      for (const a of anchors) box.expandByObject(a.mesh)
      if (box.isEmpty()) continue
      const size = box.getSize(new THREE.Vector3())
      const span = Math.max(size.y, size.x)
      if (span > widestSpan) {
        widestSpan = span
        widest = box
      }
    }
    expect(widest).not.toBeNull()
    // the male chest/sternum reference boxes (replicates SceneManager)
    const HEAD_SIDS = ['frontal', 'parietal', 'mandible', 'maxilla', 'occipital']
    expect(HEAD_SIDS.some((sid) => bySid.has(sid))).toBe(true)
    const maleChestBox = new THREE.Box3()
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      for (const a of bySid.get(sid) ?? []) maleChestBox.expandByObject(a.mesh)
    }
    const maleSternumBox = new THREE.Box3()
    for (const p of built.parts) {
      if (p.sid !== 'sternum' && p.sid !== 'manubrium' && p.sid !== 'xiphoid-process') continue
      maleSternumBox.expandByObject(p.mesh)
    }
    const boxOfMale = (sid: string): THREE.Box3 | null => {
      const box = new THREE.Box3()
      let any = false
      for (const a of bySid.get(sid) ?? []) {
        box.expandByObject(a.mesh)
        any = true
      }
      return any ? box : null
    }
    const malePelvic = { rectumBox: boxOfMale('rectum'), urethraBox: boxOfMale('urethra') }
    fitFemaleSupplement(supp!.group, widest!, maleChestBox, maleSternumBox, malePelvic)
    let femaleBaseX = supp!.group.position.x

    // ——— ensureFemaleBody: clone + warp + park at the side-by-side offset ———
    const clone = built.group.clone(true)
    // the pubic-symphysis measurement (replicates SceneManager.pubicSymphysisY)
    const maleHips = bySid.get('hip-bone') ?? []
    const hipBox = new THREE.Box3()
    for (const p of maleHips) hipBox.expandByObject(p.mesh)
    let pubicY: number | undefined
    if (maleHips.length > 0 && !hipBox.isEmpty()) {
      const yMin = hipBox.min.y
      const yMax = hipBox.min.y + (hipBox.max.y - hipBox.min.y) * 0.45
      let bestZ = -Infinity
      let bestY = 0
      let any = false
      for (const p of maleHips) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
            const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
            const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
            if (Math.abs(wx) > 45) continue
            if (wy < yMin || wy > yMax) continue
            if (wz > bestZ) {
              bestZ = wz
              bestY = wy
              any = true
            }
          }
        })
      }
      if (any) pubicY = bestY
    }
    const sceneBounds = new THREE.Box3().setFromObject(built.group)
    femaleizeBodyClone(
      clone,
      femaleWarpRefsOf(sceneBounds, maleChestBox, maleSternumBox, (s) => bySid.has(s), pubicY),
    )
    // park the female body clear of the male (replicates ensureFemaleBody)
    const width = Math.max(sceneBounds.max.x - sceneBounds.min.x, 60)
    const femaleBodyOffsetX = width * 1.45 + Math.max(width * 0.05, 30)
    clone.position.x = femaleBodyOffsetX
    clone.updateMatrixWorld(true)

    // her parts (replicates ensureFemaleBody's zip + nearest-owner walk)
    const herParts: Part[] = []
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
    const n = Math.min(srcMeshes.length, dstMeshes.length)
    for (let i = 0; i < n; i++) {
      const owner = ownerOf(srcMeshes[i]!)
      if (!owner) continue
      herParts.push({ sid: owner.sid, layer: owner.layer, mesh: dstMeshes[i]! })
    }
    const herBoxOf = (sid: string): THREE.Box3 | null => {
      const box = new THREE.Box3()
      let any = false
      for (const p of herParts) {
        if (p.sid !== sid) continue
        box.expandByObject(p.mesh)
        any = true
      }
      return any ? box : null
    }
    const herSternumBox = herBoxOf('sternum')!
    const herRibsBox = herBoxOf('ribs')!
    const sternumH = herSternumBox.max.y - herSternumBox.min.y
    const nippleY = herSternumBox.max.y - sternumH * NIPPLE_LINE_STERNUM_FRACTION
    const ribsHalf = (herRibsBox.max.x - herRibsBox.min.x) / 2
    const ax = THREE.MathUtils.clamp(ribsHalf * 0.76, 85, 112)
    const midX = clone.position.x
    console.log(`BOTH-MODE frame: femaleBodyOffsetX=${femaleBodyOffsetX.toFixed(0)} | her domes at x=${(midX - ax).toFixed(0)}/${(midX + ax).toFixed(0)} y=${nippleY.toFixed(0)}`)

    // ——— syncFemaleSupplement under 'both': refit FIRST, then the ride ———
    // (the exact SceneManager order — the frame-mixing hazard this test guards)
    supp!.group.updateMatrixWorld(true)
    // ...refitFemaleSupplementToFemaleBody: shift her boxes onto her midline
    const shiftX = -clone.position.x
    let refitAnchored = false
    for (const anchorSid of anchorCandidates) {
      const anchors = herParts.filter((p) => p.sid === anchorSid)
      if (anchors.length === 0) continue
      const box = new THREE.Box3()
      for (const a of anchors) box.expandByObject(a.mesh)
      box.min.x += shiftX
      box.max.x += shiftX
      // her chest/sternum refs, shifted back onto her midline
      const herChest = new THREE.Box3()
      for (const sid of ['sternum', 'ribs', 'clavicle']) {
        for (const p of herParts) {
          if (p.sid !== sid) continue
          const b = new THREE.Box3().setFromObject(p.mesh)
          b.min.x += shiftX
          b.max.x += shiftX
          herChest.union(b)
        }
      }
      const herSternumShifted = new THREE.Box3().copy(herSternumBox)
      herSternumShifted.min.x += shiftX
      herSternumShifted.max.x += shiftX
      const herPelvic = { rectumBox: herBoxOf('rectum'), urethraBox: herBoxOf('urethra') }
      if (herPelvic.rectumBox) {
        herPelvic.rectumBox.min.x += shiftX
        herPelvic.rectumBox.max.x += shiftX
      }
      if (herPelvic.urethraBox) {
        herPelvic.urethraBox.min.x += shiftX
        herPelvic.urethraBox.max.x += shiftX
      }
      fitFemaleSupplement(supp!.group, box, herChest, herSternumShifted, herPelvic)
      refitAnchored = true
      break
    }
    expect(refitAnchored).toBe(true)

    // ...surfaceFemaleAnatomy (the pass under audit): probes on her PARKED skin
    const skinParts = herParts.filter((p) => p.sid === 'skin')
    expect(skinParts.length).toBeGreaterThan(0)
    const skinFrontZAt = (x: number, y: number, r: number): number => {
      let maxZ = -Infinity
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i)
            const vy = pos.getY(i)
            const vz = pos.getZ(i)
            const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
            const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
            const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
            if (Math.abs(wx - x) > r || Math.abs(wy - y) > r) continue
            if (wz > maxZ) maxZ = wz
          }
        })
      }
      return maxZ
    }
    const skinFrontZIn = (yMin: number, yMax: number, xMax: number, bandMidX = 0): number => {
      let maxZ = -Infinity
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i)
            const vy = pos.getY(i)
            const vz = pos.getZ(i)
            const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
            const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
            const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
            if (wy < yMin || wy > yMax) continue
            if (Math.abs(wx - bandMidX) > xMax) continue
            if (wz > maxZ) maxZ = wz
          }
        })
      }
      return maxZ
    }
    const slideByWorld = (obj: THREE.Object3D, dx: number, dy: number, dz: number) => {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(dz) < 0.5) return
      const parent = obj.parent ?? obj
      parent.updateWorldMatrix(true, false)
      const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert()
      const e = inv.elements
      obj.position.add(V(
        e[0] * dx + e[4] * dy + e[8] * dz,
        e[1] * dx + e[5] * dy + e[9] * dz,
        e[2] * dx + e[6] * dy + e[10] * dz,
      ))
      obj.updateMatrixWorld(true)
    }
    const wallZ = herRibsBox.max.z + 28
    // the pending side-by-side ride (EXP-20): the surface pass runs BEFORE
    // syncFemaleSupplement applies the ride, so every X target must land in
    // the POST-RIDE frame — midX - rideX — to compose onto her parked anatomy
    const pendingRideX = femaleBodyOffsetX
    const rideMidX = midX - pendingRideX
    // 1) the gland pair (per-breast seats)
    const chest = supp!.group.children.find((c) => c.userData?.femaleChest === true)
    expect(chest).toBeDefined()
    if (chest && chest.visible) {
      chest.updateMatrixWorld(true)
      const bySide = new Map<number, THREE.Object3D[]>()
      for (const child of chest.children) {
        const m = child as THREE.Mesh
        if (!m.isMesh) continue
        const side = (m.userData?.breastSide as number | undefined) ?? (m.position.x >= 0 ? 1 : -1)
        const arr = bySide.get(side) ?? []
        arr.push(m)
        bySide.set(side, arr)
      }
      for (const [side, meshes] of bySide) {
        const box = new THREE.Box3()
        for (const m of meshes) box.expandByObject(m)
        if (box.isEmpty()) continue
        const cx = (box.min.x + box.max.x) / 2
        const cy = (box.min.y + box.max.y) / 2
        const domeZ = skinFrontZAt(midX + side * ax, nippleY, 24)
        const targetZ = Number.isFinite(domeZ) ? domeZ - 10 : wallZ
        for (const m of meshes) {
          slideByWorld(m, rideMidX + side * ax - cx, nippleY + 12 - cy, targetZ - box.max.z)
        }
      }
    }
    // 2) the surface detail units
    const detail = supp!.group.children.find((c) => c.userData?.femaleSurfaceDetail === true)
    expect(detail).toBeDefined()
    if (detail && detail.visible) {
      for (const unit of detail.children) {
        const side = unit.userData?.detailSide
        if (side !== -1 && side !== 1) continue
        unit.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(unit)
        if (box.isEmpty()) continue
        const domeZ = skinFrontZAt(midX + side * ax, nippleY, 24)
        if (!Number.isFinite(domeZ)) continue
        const targetZ = domeZ - 2
        const cx = (box.min.x + box.max.x) / 2
        const cy = (box.min.y + box.max.y) / 2
        slideByWorld(unit, rideMidX + side * ax - cx, nippleY - cy, targetZ - (box.min.z + 3))
      }
    }
    // 3) the vulva (z-surfacing on the perineum midline)
    const vulva = supp!.group.children.find((c) => c.userData?.femaleVulva === true)
    expect(vulva).toBeDefined()
    if (vulva && vulva.visible) {
      vulva.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(vulva)
      if (!box.isEmpty()) {
        // the probe band centres on HER parked midline (EXP-20)
        const surfaceZ = skinFrontZIn(box.min.y - 12, box.max.y + 12, 32, midX)
        const origin = new THREE.Vector3()
        vulva.getWorldPosition(origin)
        if (Number.isFinite(surfaceZ)) {
          slideByWorld(vulva, 0, 0, surfaceZ - 12 - origin.z)
        }
      }
    }
    femaleBaseX = supp!.group.position.x

    // ——— the RIDE (after the refit, exactly as syncFemaleSupplement does) ———
    supp!.group.position.x = femaleBaseX + femaleBodyOffsetX
    supp!.group.updateMatrixWorld(true)

    // ——— VERDICTS: everything must sit on HER anatomy (parked frame) ———
    // the breast gland halves: centred on her dome lines ±ax of HER midline
    for (const side of [-1, 1] as const) {
      const halfBox = new THREE.Box3()
      for (const child of chest!.children) {
        const m = child as THREE.Mesh
        if (!m.isMesh) continue
        const s = (m.userData?.breastSide as number | undefined) ?? (m.position.x >= 0 ? 1 : -1)
        if (s !== side) continue
        halfBox.expandByObject(m)
      }
      expect(!halfBox.isEmpty()).toBe(true)
      const c = halfBox.getCenter(new THREE.Vector3())
      const domeZ = skinFrontZAt(midX + side * ax, nippleY, 24)
      console.log(`BOTH gland half ${side === -1 ? 'L' : 'R'}: centre x=${c.x.toFixed(0)} (target ${midX + side * ax}) | front z ${halfBox.max.z.toFixed(0)} vs dome ${domeZ.toFixed(0)} (tuck ~${(domeZ - 10).toFixed(0)})`)
      expect(Math.abs(c.x - (midX + side * ax))).toBeLessThan(20)
      expect(Math.abs(halfBox.max.z - (domeZ - 10))).toBeLessThan(14)
    }
    // the areola + nipple units: seated on her dome apices
    for (const side of [-1, 1] as const) {
      const unit = detail!.children.find((u) => u.userData?.detailSide === side)!
      const box = new THREE.Box3().setFromObject(unit)
      const c = box.getCenter(new THREE.Vector3())
      const domeZ = skinFrontZAt(midX + side * ax, nippleY, 24)
      console.log(`BOTH areola unit ${side === -1 ? 'L' : 'R'}: centre x=${c.x.toFixed(0)} (target ${midX + side * ax}) y=${c.y.toFixed(0)} (line ${nippleY.toFixed(0)}) | disc z ${box.min.z.toFixed(0)} vs dome ${domeZ.toFixed(0)}`)
      expect(Math.abs(c.x - (midX + side * ax))).toBeLessThan(20)
      expect(Math.abs(c.y - nippleY)).toBeLessThan(20)
      // the areola face rides ~1-3 mm proud of the dome apex
      expect(Math.abs(box.min.z - domeZ)).toBeLessThan(12)
    }
    // the vulva: crowned on HER perineum (visible in front of the skin)
    const vulvaBox = new THREE.Box3().setFromObject(vulva!)
    const vc = vulvaBox.getCenter(new THREE.Vector3())
    const periZ = skinFrontZIn(vc.y - 40, vc.y + 40, 32, midX)
    console.log(`BOTH vulva: centre x=${vc.x.toFixed(0)} (her midline ${midX}) y=${vc.y.toFixed(0)} | front z ${vulvaBox.max.z.toFixed(0)} vs perineum skin ${periZ.toFixed(0)}`)
    expect(Math.abs(vc.x - midX)).toBeLessThan(24)
    // the labial crest must ride proud of the perineum skin, not buried
    expect(vulvaBox.max.z).toBeGreaterThan(periZ - 6)
  }, 240000)
})
