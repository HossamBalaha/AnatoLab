import * as THREE from "three"
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js"
import { tissueMaterial, registerClipMaterial, registerGlassMaterial } from "../materials"
import { tube } from "../toolkit"
import type { Part } from "../toolkit"

/**
 * EyeModel.ts — the detailed anatomical eyeball assembly, authored at globe
 * diameter 1 (globe radius 0.5, cornea facing +Z, superior +Y, medial −X for
 * the right eye; the caller mirrors scale.x for the left eye). The whole
 * visual pathway instrument is modeled: transparent cornea and lens, textured
 * iris with pupil, sclera coat, choroid and retina linings, vitreous and
 * aqueous chambers, ciliary body with zonular fibers, the sheathed optic
 * nerve reaching back toward the chiasm, and the six extraocular muscles that
 * steer gaze. Interior structures (retina, choroid, vitreous body, the two
 * aqueous chambers, ciliary body, macula, fovea and optic disc) are marked
 * `interior` so X-ray mode reveals them, and every substructure carries its
 * own sid so each is individually pickable and documented.
 */

/** One registered sub-structure of the eye assembly. */
export interface EyePartDef {
  mesh: THREE.Mesh | THREE.Group
  sid: string
  interior?: boolean
}

/** The built eye assembly: positioned/scaled group plus pickable sub-parts. */
export interface DetailedEye {
  group: THREE.Group
  partDefs: EyePartDef[]
}

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/* ---------- authored materials (shared between both globes) ---------- */

let irisTex: THREE.CanvasTexture | null = null

/** Deterministic hash noise for the painted iris fibers (stable across loads). */
function hash01(seed: number): number {
  const h = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return h - Math.floor(h)
}

/** Paint the face-on iris texture: radial fiber spokes, collarette ring,
 *  crypts and limbal darkening in warm brown hues (512 × 512 canvas). */
function makeIrisTexture(): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement("canvas")
  canvas.width = size
  canvas.height = size
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const ctx = canvas.getContext("2d")
  if (ctx) {
    paintIris(ctx, size)
  } else {
    // a dying document (a dev-server full reload racing the GLB callback)
    // hands out a null 2D context — repaint on a fresh frame so the cached
    // texture never stays blank (a blank canvas reads as a black iris)
    window.requestAnimationFrame(() => {
      const retry = canvas.getContext("2d")
      if (retry) {
        paintIris(retry, size)
        tex.needsUpdate = true
      }
    })
  }
  return tex
}

/** Paint the iris fibers, crypts, collarette and limbal ring onto a context. */
function paintIris(ctx: CanvasRenderingContext2D, size: number): void {
  const cx = size / 2
  const cy = size / 2
  // warm brown base that darkens toward the pupillary margin
  const base = ctx.createRadialGradient(cx, cy, size * 0.1, cx, cy, size * 0.5)
  base.addColorStop(0, "#2e1a0b")
  base.addColorStop(0.28, "#5d3a1c")
  base.addColorStop(0.62, "#7a4a21")
  base.addColorStop(1, "#4a2c12")
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  // radial fiber spokes — the stromal architecture of the iris
  const spokes = 168
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 + hash01(i * 3.1) * 0.045
    const inner = size * (0.175 + hash01(i * 7.7) * 0.02)
    const outer = size * (0.45 + hash01(i * 13.3) * 0.035)
    const bright = hash01(i * 5.9) > 0.5
    ctx.strokeStyle = bright
      ? `rgba(178, 118, 62, ${0.24 + hash01(i) * 0.3})`
      : `rgba(46, 26, 11, ${0.2 + hash01(i * 2.3) * 0.3})`
    ctx.lineWidth = 0.8 + hash01(i * 11.7) * 1.6
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner)
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer)
    ctx.stroke()
  }
  // crypts of Vogt — small dark pits sprinkled over the mid periphery
  for (let i = 0; i < 46; i++) {
    const a = hash01(i * 17.3) * Math.PI * 2
    const r = size * (0.34 + hash01(i * 19.1) * 0.09)
    const dot = 1.2 + hash01(i * 23.7) * 2.2
    ctx.fillStyle = "rgba(36, 20, 8, 0.4)"
    ctx.beginPath()
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, dot, 0, Math.PI * 2)
    ctx.fill()
  }
  // collarette — the frilled ring separating pupillary and collarette zones
  ctx.lineWidth = size * 0.012
  ctx.strokeStyle = "rgba(196, 132, 74, 0.65)"
  ctx.beginPath()
  for (let step = 0; step <= 128; step++) {
    const a = (step / 128) * Math.PI * 2
    const r = size * 0.315 + Math.sin(a * 9) * size * 0.008
    const px = cx + Math.cos(a) * r
    const py = cy + Math.sin(a) * r
    if (step === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.stroke()
  // limbal ring — the darkened rim where the iris meets the sclera
  const limbal = ctx.createRadialGradient(cx, cy, size * 0.42, cx, cy, size * 0.5)
  limbal.addColorStop(0, "rgba(20, 12, 6, 0)")
  limbal.addColorStop(0.75, "rgba(20, 12, 6, 0.55)")
  limbal.addColorStop(1, "rgba(14, 8, 4, 0.9)")
  ctx.fillStyle = limbal
  ctx.fillRect(0, 0, size, size)
  // dark pupillary zone (the mesh aperture crops most of it away)
  ctx.fillStyle = "rgba(10, 6, 3, 0.96)"
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.16, 0, Math.PI * 2)
  ctx.fill()
}

/** The painted iris texture, built once and shared by both globes. */
function irisTexture(): THREE.CanvasTexture {
  if (!irisTex) irisTex = makeIrisTexture()
  return irisTex
}

let eyeMaterials: EyeMaterials | null = null

interface EyeMaterials {
  cornea: THREE.MeshPhysicalMaterial
  sclera: THREE.MeshPhysicalMaterial
  iris: THREE.MeshStandardMaterial
  pupil: THREE.MeshStandardMaterial
  lens: THREE.MeshPhysicalMaterial
  retina: THREE.MeshPhysicalMaterial
  choroid: THREE.MeshPhysicalMaterial
  vitreous: THREE.MeshPhysicalMaterial
  aqueous: THREE.MeshPhysicalMaterial
  ciliary: THREE.MeshPhysicalMaterial
  zonule: THREE.MeshStandardMaterial
  macula: THREE.MeshPhysicalMaterial
  fovea: THREE.MeshPhysicalMaterial
  opticDisc: THREE.MeshPhysicalMaterial
}

/** Authored materials for the eye — cached once, registered for clipping. */
function eyeMats(): EyeMaterials {
  if (eyeMaterials) return eyeMaterials
  const cornea = registerGlassMaterial(
    new THREE.MeshPhysicalMaterial({
      // transparent refractive dome: the cornea carries the eye's front power
      color: 0xe4f2f5,
      transmission: 0.92,
      ior: 1.377,
      roughness: 0.04,
      thickness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      specularIntensity: 1,
      transparent: true,
    }),
  ) as THREE.MeshPhysicalMaterial
  const sclera = registerGlassMaterial(
    new THREE.MeshPhysicalMaterial({
      // the protective fibrous coat — white with a whisper of translucency
      color: 0xf2f4ef,
      roughness: 0.32,
      transmission: 0.08,
      ior: 1.36,
      thickness: 0.4,
      transparent: true,
    }),
  ) as THREE.MeshPhysicalMaterial
  const iris = registerClipMaterial(
    new THREE.MeshStandardMaterial({
      map: irisTexture(),
      roughness: 0.55,
      metalness: 0.04,
    }),
  ) as THREE.MeshStandardMaterial
  const pupil = registerClipMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x050505,
      roughness: 0.25,
    }),
  ) as THREE.MeshStandardMaterial
  const lens = registerGlassMaterial(
    new THREE.MeshPhysicalMaterial({
      // the biconvex crystalline lens — nearly glass with a 1.42 index
      color: 0xe9f4f6,
      transmission: 0.95,
      ior: 1.42,
      roughness: 0.015,
      thickness: 0.12,
      clearcoat: 0.5,
      transparent: true,
    }),
  ) as THREE.MeshPhysicalMaterial
  const retina = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      // the photoreceptive lining — orange-tinged translucent shell; dense
      // enough to read clearly when X-ray mode reveals it through the coats
      color: 0xcf7a45,
      roughness: 0.6,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    }),
  ) as THREE.MeshPhysicalMaterial
  const choroid = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      // the vascular coat between sclera and retina — dark brown-red; kept
      // semi-translucent so the orange retina still glows through it in
      // X-ray mode instead of reading as an opaque barrier
      color: 0x5a2418,
      roughness: 0.55,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
    }),
  ) as THREE.MeshPhysicalMaterial
  const vitreous = registerGlassMaterial(
    new THREE.MeshPhysicalMaterial({
      // the gel filling the posterior chamber — 1.336-index humor glass;
      // transmission kept moderate so the gel mass reads as a visible body
      color: 0xdff3f6,
      transmission: 0.72,
      ior: 1.336,
      roughness: 0.06,
      thickness: 0.4,
      transparent: true,
    }),
  ) as THREE.MeshPhysicalMaterial
  const aqueous = registerGlassMaterial(
    new THREE.MeshPhysicalMaterial({
      // the anterior-chamber fluid between cornea and lens
      color: 0xe8f6f8,
      transmission: 0.9,
      ior: 1.336,
      roughness: 0.03,
      thickness: 0.08,
      transparent: true,
    }),
  ) as THREE.MeshPhysicalMaterial
  const ciliary = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      // ciliary muscle + processes ring — tissue-red tint
      color: 0xa5483f,
      roughness: 0.6,
    }),
  ) as THREE.MeshPhysicalMaterial
  const zonule = registerClipMaterial(
    new THREE.MeshStandardMaterial({
      // suspensory zonular fibers — fine whitish strands
      color: 0xd8d2c4,
      roughness: 0.5,
      transparent: true,
      opacity: 0.7,
    }),
  ) as THREE.MeshStandardMaterial
  // the macula zone on the posterior retina — a slightly darker, thicker
  // orange patch than the surrounding retina so it reads as its own region
  const macula = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xd07a30,
      roughness: 0.55,
      transparent: true,
      opacity: 0.9,
    }),
  ) as THREE.MeshPhysicalMaterial
  // the foveal depression — a tiny darker red-brown centre inside the macula
  const fovea = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0x8a4a22,
      roughness: 0.5,
      transparent: true,
      opacity: 0.95,
    }),
  ) as THREE.MeshPhysicalMaterial
  // the optic disc — the pale yellowish nerve-exit patch on the retina
  const opticDisc = registerClipMaterial(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8d9a8,
      roughness: 0.55,
      transparent: true,
      opacity: 0.85,
    }),
  ) as THREE.MeshPhysicalMaterial
  eyeMaterials = {
    cornea,
    sclera,
    iris,
    pupil,
    lens,
    retina,
    choroid,
    vitreous,
    aqueous,
    ciliary,
    zonule,
    macula,
    fovea,
    opticDisc,
  }
  return eyeMaterials
}

/** The optic nerve's backward S-curve, shared by the tube and its sheath rings. */
const NERVE_POINTS = [
  V3(0, 0, -0.4),
  V3(-0.05, 0.02, -0.72),
  V3(-0.22, 0.13, -1.02),
  V3(-0.45, 0.3, -1.3),
  V3(-0.72, 0.47, -1.52),
  V3(-1.04, 0.71, -1.7),
]

const NERVE_RADII = [0.09, 0.082, 0.078, 0.075, 0.07, 0.065]

/** Build the complete detailed eye at globe diameter 1 (see the file header). */
export function buildDetailedEye(): DetailedEye {
  const group = new THREE.Group()
  const partDefs: EyePartDef[] = []
  const mats = eyeMats()

  const add = (mesh: THREE.Mesh | THREE.Group, sid: string, interior = false) => {
    partDefs.push({ mesh, sid, interior })
    group.add(mesh)
  }

  /* cornea — aspheric prolate dome capping the globe front */
  {
    // lathe profile: apex bulges slightly beyond the scleral ellipsoid and
    // the rim meets the sclera exactly where its lathe begins; points run
    // rim → apex (ASCENDING y) so LatheGeometry aims the normals outward —
    // a descending profile flips them inward and shades the dome black
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.3, 0.418),
      new THREE.Vector2(0.283, 0.463),
      new THREE.Vector2(0.245, 0.512),
      new THREE.Vector2(0.19, 0.545),
      new THREE.Vector2(0.09, 0.561),
      new THREE.Vector2(0.001, 0.562),
    ]
    const cornea = new THREE.Mesh(new THREE.LatheGeometry(profile, 44), mats.cornea)
    cornea.geometry.rotateX(Math.PI / 2)
    add(cornea, "cornea")
  }

  /* sclera — the fibrous coat as a lathe sphere-minus-cornea with a slight
     forward bulge, joining the corneal rim without intersection */
  {
    // the meridian sweeps r = 0.3 (corneal rim) over the equator (r = 0.5)
    // to the posterior pole, with z on a 1.04-scaled sphere so the coat
    // bulges slightly forward like the living globe; points run posterior
    // pole → front rim (ASCENDING y) so the lathe normals face outward
    const profile: THREE.Vector2[] = []
    for (let step = 10; step >= 1; step--) {
      const rr = 0.5 - (0.4 * step) / 10
      profile.push(new THREE.Vector2(rr, -1.04 * Math.sqrt(Math.max(0.25 - rr * rr, 0.0001))))
    }
    for (let step = 10; step >= 0; step--) {
      const rr = 0.3 + (0.2 * step) / 10
      profile.push(new THREE.Vector2(rr, 1.04 * Math.sqrt(Math.max(0.25 - rr * rr, 0.0001))))
    }
    const sclera = new THREE.Mesh(new THREE.LatheGeometry(profile, 44), mats.sclera)
    sclera.geometry.rotateX(Math.PI / 2)
    // the fibrous coat is its own selectable structure (nervous.json "sclera")
    // instead of collapsing into the parent "eye" sid.
    add(sclera, "sclera")
  }

  /* iris — the textured diaphragm at the corneo-lens boundary */
  {
    const iris = new THREE.Mesh(new THREE.RingGeometry(0.105, 0.3, 64, 6), mats.iris)
    iris.position.z = 0.356
    add(iris, "iris")
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.106, 32), mats.pupil)
    pupil.position.z = 0.352
    add(pupil, "iris")
  }

  /* lens — transparent biconvex disc behind the iris */
  {
    // profile runs posterior pole → anterior pole (ASCENDING y) so the
    // lathe normals point outward and the lens shades as glass, not soot
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0.22),
      new THREE.Vector2(0.09, 0.226),
      new THREE.Vector2(0.15, 0.244),
      new THREE.Vector2(0.185, 0.272),
      new THREE.Vector2(0.15, 0.3),
      new THREE.Vector2(0.09, 0.318),
      new THREE.Vector2(0.001, 0.325),
    ]
    const lens = new THREE.Mesh(new THREE.LatheGeometry(profile, 44), mats.lens)
    lens.geometry.rotateX(Math.PI / 2)
    add(lens, "lens")
  }

  /* retina — the orange-tinged nervous lining of the posterior globe */
  {
    // cropped sphere: an anterior gap at the ora serrata, a posterior gap at
    // the optic disc where the nerve leaves the globe
    const retina = new THREE.Mesh(
      new THREE.SphereGeometry(0.462, 36, 18, 0, Math.PI * 2, 0.62, Math.PI - 1.24),
      mats.retina,
    )
    retina.geometry.rotateX(Math.PI / 2)
    // registered under its own sid so the sensory lining is pickable alone
    add(retina, "retina", true)
  }

  /* choroid — the dark vascular coat just inside the sclera */
  {
    const choroid = new THREE.Mesh(
      new THREE.SphereGeometry(0.478, 36, 18, 0, Math.PI * 2, 0.55, Math.PI - 1.1),
      mats.choroid,
    )
    choroid.geometry.rotateX(Math.PI / 2)
    // the vascular coat keeps its own sid for individual selection
    add(choroid, "choroid", true)
  }

  /* vitreous body — the transparent gel filling the posterior chamber */
  {
    const vitreous = new THREE.Mesh(
      new THREE.SphereGeometry(0.455, 32, 16, 0, Math.PI * 2, 0.5, Math.PI - 1.0),
      mats.vitreous,
    )
    vitreous.geometry.rotateX(Math.PI / 2)
    // the gel mass is its own pickable structure
    add(vitreous, "vitreous-body", true)
  }

  /* aqueous humor — the anterior chamber between iris and cornea */
  {
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.001, 0.35),
      new THREE.Vector2(0.1, 0.362),
      new THREE.Vector2(0.2, 0.392),
      new THREE.Vector2(0.27, 0.432),
      new THREE.Vector2(0.292, 0.462),
    ]
    const aqueous = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), mats.aqueous)
    aqueous.geometry.rotateX(Math.PI / 2)
    // the front aqueous space is selectable as the anterior chamber
    add(aqueous, "anterior-chamber", true)
  }

  /* posterior chamber — the aqueous slit behind the iris, in front of the lens */
  {
    // thin annular wedge: the roof follows the iris plane (z ~0.35), the
    // floor follows the lens front (z 0.328 near the pupil to 0.29 at the
    // equator), and the outer wall stands at the lens-equator radius
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.107, 0.352),
      new THREE.Vector2(0.183, 0.348),
      new THREE.Vector2(0.183, 0.29),
      new THREE.Vector2(0.14, 0.317),
      new THREE.Vector2(0.107, 0.328),
      new THREE.Vector2(0.107, 0.352),
    ]
    const posterior = new THREE.Mesh(new THREE.LatheGeometry(profile, 40), mats.aqueous)
    posterior.geometry.rotateX(Math.PI / 2)
    // interior so X-ray mode reveals the narrow space between iris and lens
    add(posterior, "posterior-chamber", true)
  }

  /* ciliary body — the ring producing aqueous humor + the zonular fibers */
  {
    const ciliary = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.052, 12, 28), mats.ciliary)
    ciliary.position.z = 0.335
    // the muscle/processes ring is selectable as the ciliary body
    add(ciliary, "ciliary-body", true)
    // ~22 zonule fibers strung from the ciliary ring to the lens equator
    const fibers: THREE.BufferGeometry[] = []
    const fiberCount = 22
    for (let i = 0; i < fiberCount; i++) {
      const a = (i / fiberCount) * Math.PI * 2
      const from = V3(Math.cos(a) * 0.225, Math.sin(a) * 0.225, 0.335)
      const to = V3(Math.cos(a) * 0.183, Math.sin(a) * 0.183, 0.275)
      const len = from.distanceTo(to)
      const fiber = new THREE.CylinderGeometry(0.0042, 0.0035, len, 5, 1, true)
      fiber.translate(0, len / 2, 0)
      fiber.rotateX(Math.PI / 2)
      const mid = from.clone().add(to).multiplyScalar(0.5)
      const dir = to.clone().sub(from).normalize()
      const quat = new THREE.Quaternion().setFromUnitVectors(V3(0, 0, 1), dir)
      fiber.applyQuaternion(quat)
      fiber.translate(mid.x, mid.y, mid.z)
      fibers.push(fiber)
    }
    const zonules = new THREE.Mesh(mergeGeometries(fibers, false), mats.zonule)
    // the zonular fibers belong to the ciliary-body structure
    add(zonules, "ciliary-body", true)
  }

  /* macula + fovea — the central-vision zone on the posterior retina */
  {
    // the macula: a slightly thicker orange patch on the back of the retina,
    // ~0.08 temporal to the optic disc at the posterior pole
    const macula = new THREE.Mesh(new THREE.CircleGeometry(0.06, 32), mats.macula)
    macula.position.set(0.02, 0.03, -0.45)
    add(macula, "macula", true)
    // rotate the disc to face the globe centre so X-ray reveals it inward
    macula.lookAt(0, 0, 0)
    // the fovea: a tiny darker depression at the macula's centre, nudged
    // slightly toward the globe centre so the two discs never z-fight
    const fovea = new THREE.Mesh(new THREE.CircleGeometry(0.018, 24), mats.fovea)
    const inward = macula.position.clone().negate().normalize()
    fovea.position.copy(macula.position).addScaledVector(inward, 0.004)
    fovea.quaternion.copy(macula.quaternion)
    add(fovea, "fovea", true)
  }

  /* optic disc — the pale nerve-exit patch on the posterior retina */
  {
    // the ganglion-cell exit site, slightly nasal of the macula where the
    // nerve tube leaves the globe
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.05, 32), mats.opticDisc)
    disc.position.set(-0.06, 0.03, -0.44)
    add(disc, "optic-disc", true)
    // rotate the disc to face the globe centre alongside the macula
    disc.lookAt(0, 0, 0)
  }

  /* optic nerve — the sheathed pathway back toward the chiasm */
  {
    const nerve = tube(NERVE_POINTS, NERVE_RADII, "nerve", { tubular: 48, radial: 8 })
    add(nerve, "optic-nerve")
    // dura sheath rings strung along the nerve (2–3 visible constrictions)
    const curve = new THREE.CatmullRomCurve3(NERVE_POINTS, false, "catmullrom", 0.35)
    const ringGroup = new THREE.Group()
    for (const t of [0.3, 0.55, 0.8]) {
      const pt = curve.getPointAt(t)
      const tangent = curve.getTangentAt(t)
      const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(0.096, 0.016, 8, 20), tissueMaterial("tendon"))
      ringMesh.position.copy(pt)
      ringMesh.quaternion.setFromUnitVectors(V3(0, 0, 1), tangent)
      ringGroup.add(ringMesh)
    }
    add(ringGroup, "optic-nerve")
  }

  /* extraocular muscles — six tapered strips from the globe to the apex */
  {
    const muscles = new THREE.Group()
    const apex = V3(-0.34, 0.02, -0.9)
    const rectus = (insertion: THREE.Vector3, baseR: number) => {
      const strip = tube(
        [insertion, insertion.clone().lerp(apex, 0.5).add(V3(insertion.x * 0.1, 0, 0)), apex],
        [baseR, baseR * 0.55, baseR * 0.34],
        "muscle",
        { tubular: 24, radial: 8 },
      )
      muscles.add(strip)
    }
    rectus(V3(0, 0.49, 0.12), 0.095)
    rectus(V3(0, -0.49, 0.12), 0.09)
    rectus(V3(-0.49, 0, 0.1), 0.085)
    rectus(V3(0.49, 0, 0.1), 0.1)
    // superior oblique: apex → over the crown → trochlea → lateral insertion
    muscles.add(
      tube(
        [apex, V3(-0.2, 0.42, 0.16), V3(-0.33, 0.41, 0.46)],
        [0.055, 0.05, 0.035],
        "muscle",
        { tubular: 24, radial: 7 },
      ),
    )
    muscles.add(
      tube([V3(-0.33, 0.41, 0.46), V3(0.1, 0.44, 0.3), V3(0.26, 0.4, 0.24)], [0.024, 0.02, 0.014], "tendon", { tubular: 16, radial: 6 }),
    )
    // inferior oblique: medial-inferior origin sweeping under the globe
    muscles.add(
      tube(
        [V3(-0.34, -0.38, 0.42), V3(-0.05, -0.46, 0.1), V3(0.28, -0.33, -0.18)],
        [0.05, 0.055, 0.03],
        "muscle",
        { tubular: 24, radial: 7 },
      ),
    )
    add(muscles, "eye")
  }

  return { group, partDefs }
}

/** Stamp a built eye assembly into pickable scene parts: assigns userData
 *  (sid, layer, interior, customMat so selection restores the authored look)
 *  and appends Part entries for the given parts list. */
export function registerEyeParts(
  eye: DetailedEye,
  layers: (sid: string) => number,
  parts: Part[],
): void {
  for (const def of eye.partDefs) {
    const layer = layers(def.sid)
    const mesh = def.mesh
    mesh.userData.sid = def.sid
    mesh.userData.layer = layer
    if (def.interior) mesh.userData.interior = true
    // record the authored material so SceneManager restores it after a
    // highlight or x-ray pass instead of swapping to a shared tissue
    mesh.traverse((child) => {
      const m = child as THREE.Mesh
      if (m.isMesh && m.material) {
        m.userData.sid = def.sid
        m.userData.layer = layer
        if (def.interior) m.userData.interior = true
        m.userData.customMat = m.material
      }
    })
    parts.push({ mesh: mesh as THREE.Mesh, sid: def.sid, layer })
  }
}
