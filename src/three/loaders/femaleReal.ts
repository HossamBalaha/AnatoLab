import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js"
import { asset } from "@/lib/utils"
import { tissueMaterial, type TissueKey } from "../materials"
import type { Part } from "../toolkit"
import { canonicalLayerOf } from "../layers"
import { buildCanalVulva, buildSurfaceDetail } from "../builders/FemaleSupplement"

/**
 * femaleReal.ts — the REAL female reproductive geometry. The whole-body
 * real-mesh bundles (BodyParts3D) ship male anatomy only, so the female
 * model used to ride a fully procedural supplement. This loader upgrades
 * the organs that HAVE openly-licensed real geometry — the uterus, the
 * fallopian tubes, the ovaries and the mammary glands, from the Human
 * Reference Atlas / Visible Human female (via NIH 3D, CC-BY; see
 * ATTRIBUTION.md) — canonicalized at build time into the procedural
 * supplement's own frame contract (cervix origin, 1.8-unit uterus, chest
 * sub-group), so SceneManager's existing anchor fitting lands them on the
 * female body unchanged.
 *
 * The vaginal canal and the vulva stay procedural (built by the SAME shared
 * helper the procedural supplement uses) — no real geometry exists for them
 * in any of the app's open sources.
 */

/** The supplement build contract shared with the procedural builder. */
export interface FemaleSupplementBuild {
  group: THREE.Group
  parts: Part[]
  chest: THREE.Group
  surfaceDetail: THREE.Group
}

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** Tissue role of each node name in female-real.glb (sid or sid#role). */
function tissueOfNode(nodeName: string): TissueKey {
  if (nodeName.startsWith("mammary-glands#")) {
    const role = nodeName.split("#")[1]
    if (role === "skin" || role === "gland" || role === "soft") return role
    return "gland"
  }
  switch (nodeName) {
    case "uterus":
      return "organ"
    case "fallopian-tubes":
      return "soft"
    case "ovaries":
      return "gland"
    default:
      return "organ"
  }
}

/** The layer of each node: the mammary pair rides the SURFACE layer 1 with
 *  the subcutaneous soft tissue — the breast is body-surface anatomy, its
 *  fat node carries the same 'skin' tissue material (the blend dome
 *  feathers the junction), and the areola/nipple detail at the apex must
 *  stay visible over the skin; the pelvic organs ride the visceral layer 4.
 *  Every value passes through the canonical taxonomy resolver so the tree
 *  and the toolbar chips always agree with the canvas. */
function layerOfNode(nodeName: string): number {
  const sid = nodeName.split("#")[0] ?? nodeName
  if (sid === "mammary-glands") return canonicalLayerOf(sid, 1)
  return canonicalLayerOf(sid, 4)
}

let cache: Promise<FemaleSupplementBuild | null> | null = null

/**
 * Load and assemble the real female supplement (cached). Resolves null when
 * the bundle cannot be fetched (offline / missing file) — callers then fall
 * back to the procedural supplement.
 */
export function loadFemaleRealSupplement(): Promise<FemaleSupplementBuild | null> {
  cache ??= new Promise<FemaleSupplementBuild | null>((resolve) => {
    gltfLoader.load(
      asset("models/female-real.glb"),
      (gltf) => {
        try {
          resolve(assemble(gltf))
        } catch (err) {
          console.error("[anatolab] female real supplement assembly failed:", err)
          resolve(null)
        }
      },
      undefined,
      (err) => {
        console.error("[anatolab] female real supplement load failed:", err)
        cache = null
        resolve(null)
      },
    )
  })
  return cache
}

/** Copy a possibly-quantized (normalized / interleaved, e.g. meshopt)
 *  attribute into a plain Float32 attribute. applyMatrix4 writes values
 *  back through setXYZ, which does NOT re-quantize — transforming a
 *  normalized integer attribute in place corrupts it (reads normalized,
 *  writes raw). */
function dequantizeAttribute(
  attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
): THREE.BufferAttribute {
  const count = attr.count
  const itemSize = attr.itemSize
  const arr = new Float32Array(count * itemSize)
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < itemSize; k++) arr[i * itemSize + k] = attr.getComponent(i, k)
  }
  return new THREE.BufferAttribute(arr, itemSize)
}

/** Fold a node's own transform into its geometry (the GLB nodes carry
 *  their canonicalizing matrices — baked, the vertex coordinates live in
 *  the supplement's own frame and the node itself rides identity, so
 *  geometry surgery (splitting, re-seating) acts on exact coordinates).
 *  GLTF nodes may declare their transform as a raw matrix (matrixAutoUpdate
 *  stays false and the TRS components are never populated) — updateMatrix()
 *  would reset it to identity, so the WORLD matrix is baked instead: it
 *  composes the node's own transform through the anonymous root. The
 *  quantized position/normal attributes are de-quantized first (see
 *  dequantizeAttribute). */
function bakeNodeTransform(node: THREE.Mesh): void {
  node.updateWorldMatrix(true, false)
  const geo = node.geometry as THREE.BufferGeometry
  const pos = geo.getAttribute("position") as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  if (pos && (pos.normalized || pos instanceof THREE.InterleavedBufferAttribute)) {
    geo.setAttribute("position", dequantizeAttribute(pos))
  }
  const nrm = geo.getAttribute("normal") as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined
  if (nrm && (nrm.normalized || nrm instanceof THREE.InterleavedBufferAttribute)) {
    geo.setAttribute("normal", dequantizeAttribute(nrm))
  }
  geo.applyMatrix4(node.matrixWorld)
  node.position.set(0, 0, 0)
  node.quaternion.identity()
  node.scale.set(1, 1, 1)
  node.matrix.identity()
  node.matrixWorld.identity()
  node.matrixWorldNeedsUpdate = true
}

/** Split a merged left+right node into its two lobes — triangles are
 *  classified by centroid x sign in the node's baked frame (call
 *  bakeNodeTransform first). Each lobe keeps the node's material and
 *  userData (side markers / overrides up to the caller). Nodes that land
 *  entirely on one side emit themselves unchanged. */
function splitNodeIntoLobes(node: THREE.Mesh): THREE.Mesh[] {
  const src = node.geometry as THREE.BufferGeometry
  const pos = src.attributes.position as THREE.BufferAttribute | undefined
  if (!pos || pos.count < 3) return [node]
  const normals = src.attributes.normal as THREE.BufferAttribute | undefined
  // per-side vertex/index builders with source-vertex dedup
  const build = (): { p: number[]; n: number[]; idx: number[]; map: Map<number, number> } => ({
    p: [], n: [], idx: [], map: new Map(),
  })
  const halves: Record<'-1' | '1', ReturnType<typeof build>> = {
    '-1': build(), '1': build(),
  }
  const emit = (sideKey: '-1' | '1', vi: number) => {
    const h = halves[sideKey]
    let dst = h.map.get(vi)
    if (dst == null) {
      dst = h.p.length / 3
      h.p.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
      if (normals) h.n.push(normals.getX(vi), normals.getY(vi), normals.getZ(vi))
      h.map.set(vi, dst)
    }
    h.idx.push(dst)
  }
  const index = src.index
  const triCount = index ? index.count / 3 : pos.count / 3
  for (let t = 0; t < triCount; t++) {
    const a = index ? index.getX(t * 3) : t * 3
    const b = index ? index.getX(t * 3 + 1) : t * 3 + 1
    const c = index ? index.getX(t * 3 + 2) : t * 3 + 2
    const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3
    const sideKey: '-1' | '1' = cx >= 0 ? '1' : '-1'
    emit(sideKey, a)
    emit(sideKey, b)
    emit(sideKey, c)
  }
  const out: THREE.Mesh[] = []
  for (const sideKey of ['-1', '1'] as const) {
    const h = halves[sideKey]
    if (h.idx.length === 0) continue
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(h.p, 3))
    if (h.n.length > 0) geo.setAttribute('normal', new THREE.Float32BufferAttribute(h.n, 3))
    else geo.computeVertexNormals()
    geo.setIndex(h.idx)
    const lobe = new THREE.Mesh(geo, node.material)
    lobe.userData = { ...node.userData }
    out.push(lobe)
  }
  // a lone lobe (all triangles on one side): the baked node itself stands in
  return out.length > 0 ? out : [node]
}

/** Split a merged left+right mammary node into its two per-breast halves
 *  (EXP-19: the HRA pair ships as single meshes whose lobes kiss the
 *  sternum — per-breast centres ≈ ±34 mm in the fitted frame while the
 *  sculpted domes and the seated areolae ride ±ax — the surfacing pass
 *  seats each HALF under its own dome, so per-breast meshes are required).
 *  Each half carries userData.breastSide = ±1 so the surfacing pass can
 *  classify it. */
function splitMammaryNode(node: THREE.Mesh): { side: number; mesh: THREE.Mesh }[] {
  bakeNodeTransform(node)
  const lobes = splitNodeIntoLobes(node)
  if (lobes.length === 1 && lobes[0] === node) return [{ side: 0, mesh: node }]
  return lobes.map((lobe) => {
    const geo = lobe.geometry as THREE.BufferGeometry
    geo.computeBoundingBox()
    const side = geo.boundingBox!.max.x <= 0 ? -1 : geo.boundingBox!.min.x >= 0 ? 1 : 0
    lobe.userData = { ...lobe.userData, breastSide: side }
    return { side, mesh: lobe }
  })
}

/** Re-canonicalize the HRA pelvic organ set onto the procedural
 *  supplement's contract (EXP-19). The bundle's per-node unit-cube
 *  canonicalization mis-shaped the set: the uterus landed ~2.4x the
 *  procedural footprint (fundus ±1.0 local vs the contract's ±0.42) and
 *  the wide pair organs were HEIGHT-normalized — the tubes/ovaries spread
 *  to ±2.2 local while the anatomical ovarian line rides ±1.04 — so the
 *  fitted assembly rendered the ovaries ~50 mm outside the pelvic walls
 *  (the female pelvis measures ±37–44 mm at the ovarian band). The fix,
 *  applied in the supplement's own frame (cervix at the origin):
 *   1. every pelvic node's transform bakes into its geometry;
 *   2. a uniform k about the cervix scales the whole set so the uterus'
 *      full corpus span matches the contract's 1.8 units;
 *   3. the ovary pair splits into lobes re-centred on ±1.04 (the ovarian
 *      line); each tube lobe squashes onto the cornu(±0.3)→fimbria(±1.05)
 *      span so its intramural end buries in the fundus and the fimbriae
 *      fan over the re-seated ovaries;
 *   4. the uterus keeps its real shape and place otherwise.
 *  Returns the meshes to register (the ovary/tube lobes, the uterus
 *  node itself). */
function reCanonicalizePelvicSet(
  nodes: THREE.Mesh[],
): Map<THREE.Mesh, THREE.Mesh[]> {
  // sid → the node (name 'sid' or 'sid#role')
  const bySid = new Map<string, THREE.Mesh>()
  for (const node of nodes) {
    bySid.set(node.name.split('#')[0] ?? node.name, node)
  }
  const out = new Map<THREE.Mesh, THREE.Mesh[]>()
  const uterusNode = bySid.get('uterus')
  if (!uterusNode) return out
  // 1) bake every pelvic node's transform
  const pelvic = ['uterus', 'fallopian-tubes', 'ovaries']
    .map((sid) => bySid.get(sid))
    .filter((n): n is THREE.Mesh => n != null)
  for (const node of pelvic) bakeNodeTransform(node)
  // 2) the uniform contract scale, measured off the uterus' own corpus span
  const uterGeo = uterusNode.geometry as THREE.BufferGeometry
  uterGeo.computeBoundingBox()
  const uterH = Math.max(1e-3, uterGeo.boundingBox!.max.y - uterGeo.boundingBox!.min.y)
  const k = 1.8 / uterH
  for (const node of pelvic) {
    ;(node.geometry as THREE.BufferGeometry).applyMatrix4(new THREE.Matrix4().makeScale(k, k, k))
  }
  // 3) the pair re-seats
  const reseatPair = (sid: string, seatLobe: (lobe: THREE.Mesh, side: number) => void) => {
    const node = bySid.get(sid)
    if (!node) return
    const lobes = splitNodeIntoLobes(node)
    if (lobes.length === 1 && lobes[0] === node) {
      // a lone lobe: seat the whole node as one side by its bbox
      const geo = node.geometry as THREE.BufferGeometry
      geo.computeBoundingBox()
      const side = geo.boundingBox!.max.x <= 0 ? -1 : 1
      seatLobe(node, side)
      out.set(node, [node])
      return
    }
    for (const lobe of lobes) {
      const geo = lobe.geometry as THREE.BufferGeometry
      geo.computeBoundingBox()
      const side = geo.boundingBox!.max.x <= 0 ? -1 : 1
      seatLobe(lobe, side)
    }
    out.set(node, lobes)
  }
  // the ovaries: lobe centres → ±1.04 (the ovarian line)
  reseatPair('ovaries', (lobe, side) => {
    const geo = lobe.geometry as THREE.BufferGeometry
    geo.computeBoundingBox()
    const b = geo.boundingBox!
    const cx = (b.min.x + b.max.x) / 2
    lobe.position.x += side * 1.04 - cx
  })
  // the tubes: each lobe squashes about the midline so its fimbrial
  // (lateral) extreme lands on ±1.05 — the intramural end then buries
  // into the fundus and the fimbriae fan over the ovaries (never stretch:
  // a lobe already inside the line keeps its own squash)
  reseatPair('fallopian-tubes', (lobe, side) => {
    const geo = lobe.geometry as THREE.BufferGeometry
    geo.computeBoundingBox()
    const b = geo.boundingBox!
    const outer = Math.abs(side < 0 ? b.min.x : b.max.x)
    lobe.scale.x = Math.min(1, 1.05 / Math.max(1e-3, outer))
  })
  // the uterus rides as-is (the uniform k handled it)
  out.set(uterusNode, [uterusNode])
  return out
}

/** Assemble the loaded GLB into the supplement contract. */
function assemble(gltf: { scene: THREE.Group }): FemaleSupplementBuild {
  const group = new THREE.Group()
  const parts: Part[] = []
  const chest = new THREE.Group()
  chest.userData.femaleChest = true

  // the procedural canal + vulva join the real assembly — same shared organs
  // the fully procedural supplement carries (no real source exists). The
  // vulva rides the group ROOT (a sibling of the canal) so the canal fit's
  // non-uniform stretch never distorts it (EXP-17).
  const { canal, vulva, parts: canalParts } = buildCanalVulva()
  group.add(canal)
  group.add(vulva)
  parts.push(...canalParts)

  // the breast surface detail (areola + nipple pair) — the pigmented-skin
  // finish the real HRA bundle does not carry; the surfacing pass seats it
  // on the sculpted skin domes (EXP-17, the "breast is not real skin"
  // defect: the pair used to render as bare mounds with no surface finish)
  const { detail, parts: detailParts } = buildSurfaceDetail()
  group.add(detail)
  parts.push(...detailParts)

  // collect every NAMED mesh node in the tree (the exporter wraps the
  // geometries under an anonymous "world" root — a flat children scan would
  // miss them all)
  const nodes: THREE.Object3D[] = []
  gltf.scene.traverse((c) => {
    if (c !== gltf.scene && c.name && (c as THREE.Mesh).isMesh) nodes.push(c)
  })

  // EXP-19: re-canonicalize the HRA pelvic set (uterus / tubes / ovaries)
  // onto the procedural contract BEFORE registration — the reseat bakes
  // transforms and splits pairs, so the loop below must register the
  // RESULTING meshes (the lobes / the rescaled node), not the raw nodes
  const pelvicMeshes = reCanonicalizePelvicSet(nodes as THREE.Mesh[])

  // every GLB node joins the group under its sid ('sid#role' names split);
  // the mammary nodes ride the chest sub-group instead.
  for (const node of nodes) {
    const nodeName = node.name || ""
    const sid = nodeName.split("#")[0]!
    const tissue = tissueOfNode(nodeName)
    const layer = layerOfNode(nodeName)
    node.userData = { ...node.userData, sid, layer, female: true }
    // the transport GLB carries POSITION only — recompute smooth vertex
    // normals on load (a normal-less mesh renders black under the studio
    // lights; the same contract the BodyParts3D bundles follow)
    const geo = (node as THREE.Mesh).geometry
    if (geo != null && geo.getAttribute("normal") == null) geo.computeVertexNormals()
    // tissue materials replace the transport materials: the atlas palette,
    // theming and the colorblind modes all key off them
    const tissueMat = tissueMaterial(tissue)
    ;(node as THREE.Mesh).material = tissueMat
    if (sid === "mammary-glands") {
      // EXP-19: split the merged left+right lobe into per-breast halves so
      // the surfacing pass can seat each breast under its own sculpted dome
      // (the merged pair kissed the sternum — the "uniboob" defect)
      for (const { mesh: half } of splitMammaryNode(node as THREE.Mesh)) {
        chest.add(half)
        parts.push({ mesh: half as unknown as THREE.Mesh, sid, layer })
      }
    } else if (pelvicMeshes.has(node as THREE.Mesh)) {
      // the re-canonicalized pelvic set: the ovary/tube lobes (and the
      // rescaled uterus node itself) join the group under their node's sid
      for (const mesh of pelvicMeshes.get(node as THREE.Mesh)!) {
        mesh.userData = { ...mesh.userData, sid, layer, female: true }
        mesh.material = tissueMat
        group.add(mesh)
        parts.push({ mesh: mesh as unknown as THREE.Mesh, sid, layer })
      }
    } else {
      group.add(node)
      parts.push({ mesh: node as unknown as THREE.Mesh, sid, layer })
    }
  }
  group.add(chest)
  return { group, parts, chest, surfaceDetail: detail }
}
