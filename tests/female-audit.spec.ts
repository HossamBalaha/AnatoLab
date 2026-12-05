import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { readFileSync } from 'node:fs'
import { loadRealBody } from '@/three/loaders/bodyparts'
import { loadFemaleRealSupplement, type FemaleSupplementBuild } from '@/three/loaders/femaleReal'
import { buildFemaleSupplement } from '@/three/builders/FemaleSupplement'
import { femaleizeBodyClone, femaleWarpRefsOf, isWholeBodyScene, NIPPLE_LINE_STERNUM_FRACTION } from '@/three/builders/FemaleBody'
import { fitFemaleSupplement } from '@/three/builders/FemaleSupplement'
import type { Part } from '@/three/toolkit'
import type { BuiltScene } from '@/three/builders/base'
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

describe('female placement audit', () => {
  it('measures the full female-body pipeline end to end', async () => {
    // ——— the real whole-body scene ———
    const real: RealSystem = await loadRealBody(SYSTEMS)
    const built: BuiltScene = real.built
    built.group.updateMatrixWorld(true)
    const bySid = new Map<string, Part[]>()
    for (const p of built.parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const bounds = new THREE.Box3().setFromObject(built.group)
    console.log(`BODY bounds: y ${bounds.min.y.toFixed(0)}..${bounds.max.y.toFixed(0)} (h=${(bounds.max.y - bounds.min.y).toFixed(0)}) x ${bounds.min.x.toFixed(0)}..${bounds.max.x.toFixed(0)} z ${bounds.min.z.toFixed(0)}..${bounds.max.z.toFixed(0)}`)

    // ——— the female supplement (real bundle, procedural fallback) ———
    let supp: FemaleSupplementBuild | null = await loadFemaleRealSupplement()
    if (!supp) {
      console.log('REAL female bundle unavailable — procedural fallback')
      const proc = buildFemaleSupplement()
      supp = proc
    } else {
      console.log('REAL female bundle loaded (HRA organs + procedural canal/vulva/detail)')
    }

    // ——— setFemaleSupplement: first fit against the MALE anchor boxes ———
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
    const bladderBox = widest!
    {
      const c = bladderBox.getCenter(new THREE.Vector3())
      const s = bladderBox.getSize(new THREE.Vector3())
      console.log(`BLADDER anchor box: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
    }
    // the male chest/sternum reference boxes (whole-body gate)
    const HEAD_SIDS = ['frontal', 'parietal', 'mandible', 'maxilla', 'occipital']
    const hasHead = HEAD_SIDS.some((sid) => bySid.has(sid))
    expect(hasHead).toBe(true)
    const maleChestBox = new THREE.Box3()
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      for (const a of bySid.get(sid) ?? []) maleChestBox.expandByObject(a.mesh)
    }
    const maleSternumBox = new THREE.Box3()
    for (const p of built.parts) {
      if (p.sid !== 'sternum' && p.sid !== 'manubrium' && p.sid !== 'xiphoid-process') continue
      maleSternumBox.expandByObject(p.mesh)
    }
    {
      const s = maleSternumBox.getSize(new THREE.Vector3())
      console.log(`MALE sternum: y ${maleSternumBox.min.y.toFixed(0)}..${maleSternumBox.max.y.toFixed(0)} (h=${s.y.toFixed(0)}) z max ${maleSternumBox.max.z.toFixed(0)}`)
    }
    // the MALE pelvic landmarks (replicates SceneManager.femalePelvicRefs(false))
    const maleBoxOf = (sid: string): THREE.Box3 | null => {
      const box = new THREE.Box3()
      let any = false
      for (const a of bySid.get(sid) ?? []) {
        box.expandByObject(a.mesh)
        any = true
      }
      return any ? box : null
    }
    const malePelvic = { rectumBox: maleBoxOf('rectum'), urethraBox: maleBoxOf('urethra') }
    console.log(`MALE pelvic refs: rectum ${malePelvic.rectumBox ? `y ${malePelvic.rectumBox.min.y.toFixed(0)}..${malePelvic.rectumBox.max.y.toFixed(0)} (anus y=${malePelvic.rectumBox.min.y.toFixed(0)}) z ${malePelvic.rectumBox.min.z.toFixed(0)}..${malePelvic.rectumBox.max.z.toFixed(0)}` : 'absent'} | urethra ${malePelvic.urethraBox ? `y ${malePelvic.urethraBox.min.y.toFixed(0)}..${malePelvic.urethraBox.max.y.toFixed(0)} z max ${malePelvic.urethraBox.max.z.toFixed(0)}` : 'absent'}`)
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
    console.log(`MALE pubic symphysis: y=${pubicY?.toFixed(0) ?? 'unmeasured'} (hip box y ${hipBox.min.y.toFixed(0)}..${hipBox.max.y.toFixed(0)})`)
    // the FIRST fit (male frame) — what the supplement lands on before the refit
    fitFemaleSupplement(supp.group, bladderBox, maleChestBox, maleSternumBox, malePelvic)

    // ——— ensureFemaleBody: clone + warp ———
    expect(isWholeBodyScene(bounds, (s) => bySid.has(s))).toBe(true)
    const clone = built.group.clone(true)
    const refs = femaleWarpRefsOf(bounds, maleChestBox, maleSternumBox, (s) => bySid.has(s), pubicY)
    femaleizeBodyClone(clone, refs)
    // single 'female' mode parks her at x = 0 (her own single-figure view)
    clone.position.x = 0
    clone.updateMatrixWorld(true)

    // her parts — the SceneManager zips source/clone meshes by traversal order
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
    const herBySid = new Map<string, Part[]>()
    for (const p of herParts) {
      const arr = herBySid.get(p.sid) ?? []
      arr.push(p)
      herBySid.set(p.sid, arr)
    }
    const herBounds = new THREE.Box3().setFromObject(clone)
    {
      const s = herBounds.getSize(new THREE.Vector3())
      console.log(`HER bounds (warped, x=0): y ${herBounds.min.y.toFixed(0)}..${herBounds.max.y.toFixed(0)} (h=${s.y.toFixed(0)}) z ${herBounds.min.z.toFixed(0)}..${herBounds.max.z.toFixed(0)}`)
    }

    // her own anchor boxes for the refit
    const herBladderBox = new THREE.Box3()
    for (const p of herParts) {
      if (p.sid === 'urinary-bladder') herBladderBox.expandByObject(p.mesh)
    }
    const herSternumBox = new THREE.Box3()
    for (const p of herParts) {
      if (p.sid === 'sternum' || p.sid === 'manubrium' || p.sid === 'xiphoid-process') herSternumBox.expandByObject(p.mesh)
    }
    const herChestBox = new THREE.Box3()
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      for (const p of herBySid.get(sid) ?? []) herChestBox.expandByObject(p.mesh)
    }
    const herRibsBox = new THREE.Box3()
    for (const p of herParts) {
      if (p.sid === 'ribs') herRibsBox.expandByObject(p.mesh)
    }
    {
      const s = herSternumBox.getSize(new THREE.Vector3())
      const r = herRibsBox.getSize(new THREE.Vector3())
      console.log(`HER sternum: y ${herSternumBox.min.y.toFixed(0)}..${herSternumBox.max.y.toFixed(0)} (h=${s.y.toFixed(0)}) z max ${herSternumBox.max.z.toFixed(0)}`)
      console.log(`HER ribs: x ${herRibsBox.min.x.toFixed(0)}..${herRibsBox.max.x.toFixed(0)} (w=${r.x.toFixed(0)}) z max ${herRibsBox.max.z.toFixed(0)} y ${herRibsBox.min.y.toFixed(0)}..${herRibsBox.max.y.toFixed(0)}`)
    }

    // her own box-of-sid helper (used by the refit's pelvic refs below)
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

    // ——— refitFemaleSupplementToFemaleBody ———
    // HER pelvic landmarks (replicates femalePelvicRefs(true): her rectum's
    // lower end anchors the introitus ~22 mm above the anus)
    const herPelvic = { rectumBox: herBoxOf('rectum'), urethraBox: herBoxOf('urethra') }
    fitFemaleSupplement(supp.group, herBladderBox, herChestBox, herSternumBox, herPelvic)
    supp.group.updateMatrixWorld(true)

    // ——— surfaceFemaleAnatomy replication ———
    const skinParts = herParts.filter((p) => p.sid === 'skin')
    expect(skinParts.length).toBeGreaterThan(0)
    const skinFrontZIn = (yMin: number, yMax: number, xMax: number): number => {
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
            if (Math.abs(wx) > xMax) continue
            if (wz > maxZ) maxZ = wz
          }
        })
      }
      return maxZ
    }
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
    const midX = clone.position.x
    const sternumH = herSternumBox.max.y - herSternumBox.min.y
    const nippleY = herSternumBox.max.y - sternumH * NIPPLE_LINE_STERNUM_FRACTION
    const ribsHalf = (herRibsBox.max.x - herRibsBox.min.x) / 2
    const ax = THREE.MathUtils.clamp(ribsHalf * 0.76, 85, 112)
    const wallZ = herRibsBox.max.z + 28
    console.log(`>> nipple line y=${nippleY.toFixed(0)} | areola spacing ±ax=${ax.toFixed(0)} | chest wall z=${wallZ.toFixed(0)}`)

    // 1) the gland pair — PER-BREAST seats (replicates surfaceFemaleAnatomy)
    const chest = supp.group.children.find((c) => c.userData?.femaleChest === true)
    expect(chest).toBeDefined()
    const breastHalves: THREE.Mesh[] = []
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
        breastHalves.push(m)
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
          slideByWorld(m, midX + side * ax - cx, nippleY + 12 - cy, targetZ - box.max.z)
        }
      }
    }
    // 2) the surface detail units
    const detail = supp.group.children.find((c) => c.userData?.femaleSurfaceDetail === true)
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
        slideByWorld(unit, midX + side * ax - cx, nippleY - cy, targetZ - (box.min.z + 3))
      }
    }
    // 3) the vulva
    const vulva = supp.group.children.find((c) => c.userData?.femaleVulva === true)
    expect(vulva).toBeDefined()
    if (vulva && vulva.visible) {
      vulva.updateWorldMatrix(true, true)
      const box = new THREE.Box3().setFromObject(vulva)
      if (!box.isEmpty()) {
        const surfaceZ = skinFrontZIn(box.min.y - 12, box.max.y + 12, 32)
        const origin = new THREE.Vector3()
        vulva.getWorldPosition(origin)
        if (Number.isFinite(surfaceZ)) {
          slideByWorld(vulva, 0, 0, surfaceZ - 12 - origin.z)
        }
      }
    }
    supp.group.updateMatrixWorld(true)

    // ——— MEASUREMENTS ———
    const reportBox = (name: string, obj: THREE.Object3D) => {
      const box = new THREE.Box3().setFromObject(obj)
      if (box.isEmpty()) {
        console.log(`${name}: EMPTY`)
        return
      }
      const c = box.getCenter(new THREE.Vector3())
      const s = box.getSize(new THREE.Vector3())
      console.log(`${name}: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
    }
    console.log('=== FINAL PLACEMENTS ===')
    reportBox('GLAND pair (chest)', chest!)
    reportBox('AREOLA+R unit L', detail!.children.find((u) => u.userData?.detailSide === -1)!)
    reportBox('AREOLA+R unit R', detail!.children.find((u) => u.userData?.detailSide === 1)!)
    reportBox('VULVA', vulva!)
    for (const sid of ['uterus', 'ovaries', 'falopian-tubes', 'fallopian-tubes', 'vagina', 'mammary-glands']) {
      for (const p of supp.parts) {
        if (p.sid !== sid) continue
        const box = new THREE.Box3().setFromObject(p.mesh)
        if (box.isEmpty()) continue
        const c = box.getCenter(new THREE.Vector3())
        const s = box.getSize(new THREE.Vector3())
        console.log(`SUPP ${sid}: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
      }
    }
    // the canal sub-group (unit length, stretched) — where does its far end land?
    const canal = supp.group.children.find((c) => c.userData?.femaleCanal === true)
    if (canal) {
      const box = new THREE.Box3().setFromObject(canal)
      const c = box.getCenter(new THREE.Vector3())
      console.log(`CANAL: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) box y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} z ${box.min.z.toFixed(0)}..${box.max.z.toFixed(0)}`)
    }
    // the skin front z at the perineum band (the vulva target plane)
    const vulvaBox = new THREE.Box3().setFromObject(vulva!)
    const vC = vulvaBox.getCenter(new THREE.Vector3())
    const periZ = skinFrontZIn(vulvaBox.min.y - 12, vulvaBox.max.y + 12, 32)
    console.log(`SKIN front z at perineum band (|x|<=32, y ${vulvaBox.min.y.toFixed(0)}..${vulvaBox.max.y.toFixed(0)}): ${periZ.toFixed(0)}`)
    // the dome apices the areolae are meant to sit on
    for (const side of [-1, 1]) {
      const domeZ = skinFrontZAt(midX + side * ax, nippleY, 24)
      const bandZ = skinFrontZIn(nippleY - 60, nippleY + 60, ax + 45)
      console.log(`SKIN dome apex side ${side}: at (x=${(midX + side * ax).toFixed(0)}, y=${nippleY.toFixed(0)}): z=${domeZ.toFixed(0)} | band max z (|x|<=${(ax + 45).toFixed(0)}): ${bandZ.toFixed(0)}`)
    }
    // the chest wall for the gland pair
    console.log(`HER ribs front z=${herRibsBox.max.z.toFixed(0)} (wall target ${wallZ.toFixed(0)})`)

    // ——— VERDICTS (printed for the human/agent to judge) ———
    const domeL = skinFrontZAt(midX - ax, nippleY, 24)
    const domeR = skinFrontZAt(midX + ax, nippleY, 24)
    const unitL = detail!.children.find((u) => u.userData?.detailSide === -1)!
    const unitR = detail!.children.find((u) => u.userData?.detailSide === 1)!
    const uL = new THREE.Box3().setFromObject(unitL)
    const uR = new THREE.Box3().setFromObject(unitR)
    console.log(`VERDICT areola-on-dome L: unit z ${uL.min.z.toFixed(0)}..${uL.max.z.toFixed(0)} vs dome ${domeL.toFixed(0)} | R: ${uR.min.z.toFixed(0)}..${uR.max.z.toFixed(0)} vs ${domeR.toFixed(0)}`)
    console.log(`VERDICT areola y L ${uL.min.y.toFixed(0)}..${uL.max.y.toFixed(0)} vs line ${nippleY.toFixed(0)}`)
    // per-breast gland verdicts: each half centred on its dome line, front
    // just inside the apex, far off the midline (the uniboob fix, EXP-19)
    for (const side of [-1, 1] as const) {
      const halfBox = new THREE.Box3()
      for (const m of breastHalves) {
        const s = (m.userData?.breastSide as number | undefined) ?? (m.position.x >= 0 ? 1 : -1)
        if (s !== side) continue
        halfBox.expandByObject(m)
      }
      if (halfBox.isEmpty()) continue
      const c = halfBox.getCenter(new THREE.Vector3())
      const domeZ = side === -1 ? domeL : domeR
      console.log(`VERDICT gland half ${side === -1 ? 'L' : 'R'}: centre x=${c.x.toFixed(0)} (target ${midX + side * ax}) y=${c.y.toFixed(0)} (line ${nippleY.toFixed(0)}) | front z max ${halfBox.max.z.toFixed(0)} vs dome apex ${domeZ.toFixed(0)} (target ~${(domeZ - 10).toFixed(0)})`)
    }
    const chestBox = new THREE.Box3().setFromObject(chest!)
    console.log(`VERDICT gland pair: front z max ${chestBox.max.z.toFixed(0)} vs dome apices L/R ${domeL.toFixed(0)}/${domeR.toFixed(0)} (pair must sit BEHIND the domes) | sternum gap: per-half inner edges ${chestBox.min.x.toFixed(0)}..${chestBox.max.x.toFixed(0)}`)
    console.log(`VERDICT vulva: center y ${vC.y.toFixed(0)} z ${vC.z.toFixed(0)} vs skin front ${periZ.toFixed(0)}`)

    // ——— pelvic landmarks (her frame) ———
    for (const sid of ['hip-bone', 'sacrum', 'rectum', 'urethra', 'penis']) {
      const box = herBoxOf(sid)
      if (!box || box.isEmpty()) {
        console.log(`HER ${sid}: absent`)
        continue
      }
      const c = box.getCenter(new THREE.Vector3())
      const s = box.getSize(new THREE.Vector3())
      console.log(`HER ${sid}: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)}) [y ${box.min.y.toFixed(0)}..${box.max.y.toFixed(0)} z ${box.min.z.toFixed(0)}..${box.max.z.toFixed(0)}]`)
    }
    // the pubic-symphysis region: the hip-bone's front-lower midline corner
    const hip = herBoxOf('hip-bone')
    if (hip && !hip.isEmpty()) {
      // probe the skin + hip front z inside narrow y bands through the crotch
      for (let y0 = 620; y0 <= 860; y0 += 30) {
        const z = skinFrontZIn(y0, y0 + 30, 34)
        console.log(`SKIN profile y ${y0}..${y0 + 30} (|x|<=34): front z ${Number.isFinite(z) ? z.toFixed(0) : 'none'}`)
      }
      // where the hip bone front-most vertex sits in the low band
      let hipFront = -Infinity
      let hipFrontY = 0
      for (const p of herParts) {
        if (p.sid !== 'hip-bone') continue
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
            if (Math.abs(wx) > 40) continue
            if (wy < 690 || wy > 800) continue
            if (wz > hipFront) {
              hipFront = wz
              hipFrontY = wy
            }
          }
        })
      }
      console.log(`HER pubic-front (|x|<=40, y 690..800): z=${hipFront.toFixed(0)} at y=${hipFrontY.toFixed(0)}`)
    }
    // the vulva elements' world boxes (mons pad / majora / minora / clitoris / fourchette)
    if (vulva) {
      vulva.updateWorldMatrix(true, true)
      for (const child of vulva.children) {
        const box = new THREE.Box3().setFromObject(child)
        if (box.isEmpty()) continue
        const c = box.getCenter(new THREE.Vector3())
        const s = box.getSize(new THREE.Vector3())
        const tag = child.userData?.sid ?? ''
        console.log(`VULVA element [${tag}]: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
      }
    }
    // the HRA chest sub-group node layout (what rides inside the chest pair)
    if (chest) {
      for (const child of chest.children) {
        const box = new THREE.Box3().setFromObject(child)
        if (box.isEmpty()) continue
        const c = box.getCenter(new THREE.Vector3())
        const s = box.getSize(new THREE.Vector3())
        const side = (child.userData?.breastSide as number | undefined) ?? 'unmarked'
        console.log(`CHEST node [${child.name}] side=${side}: c=(${c.x.toFixed(0)},${c.y.toFixed(0)},${c.z.toFixed(0)}) s=(${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)})`)
      }
    }
    expect(true).toBe(true)
  }, 300000)
})
