import * as THREE from 'three'
import { registerClipMaterial } from '../materials'
import { detachFromScene, disposeGeometries, type AtlasExtension } from './atlasExtensions'
import type { SceneManager } from '../scene/SceneManager'

/**
 * fascialPlanes.ts — SURG-01, the fascial-plane explorer overlay.
 *
 * The named fascial planes rendered as translucent teal sheets at their
 * anatomically-plausible body-space seats (the same landmark frame every
 * builder authors against, see bodySpace.ts). Each plane carries the
 * structures it encloses and the surgical corridor it defines — the corridor
 * text and structure names live in the atlas i18n keys
 * (atlas.fascialPlanes.<id>.name / .region / .note) so the data table below
 * only names ids.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/** The fascia sheet material — flat teal glass over the anatomy. */
let baseMaterial: THREE.MeshBasicMaterial | null = null
function fasciaMaterial(): THREE.MeshBasicMaterial {
  if (baseMaterial) return baseMaterial
  const mat = new THREE.MeshBasicMaterial({
    color: 0x62d0c6,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  registerClipMaterial(mat)
  baseMaterial = mat
  return mat
}

/** The brightened material of the currently selected plane. */
let activeMaterial: THREE.MeshBasicMaterial | null = null
function activeFasciaMaterial(): THREE.MeshBasicMaterial {
  if (activeMaterial) return activeMaterial
  const mat = new THREE.MeshBasicMaterial({
    color: 0x8ee8de,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  registerClipMaterial(mat)
  activeMaterial = mat
  return mat
}

/** One authored fascial plane: where its sheet sits and what it encloses. */
export interface FascialPlaneEntry {
  /** the id — also the i18n key stem (atlas.fascialPlanes.<id>.name) */
  id: string
  /** the anatomical region badge (i18n: atlas.fascialPlanes.<id>.region) */
  region: 'neck' | 'abdomen' | 'back' | 'thigh'
  /** atlas structures the plane wraps or borders — pulsed on selection */
  sids: string[]
  /** two representative boundary structures (drawn from sids) whose
   *  caliper distance measures the corridor — absent on single-structure
   *  planes (the check degrades to an honest needs-a-pair note) */
  corridorSids?: [string, string]
  /** the documented corridor depth/interval between the boundary pair, in
   *  the atlas's measured-millimetre convention (the same mm the caliper
   *  reports) — educational approximations from standard texts */
  toleranceMm: { min: number; max: number }
  /** the documented lateral spread of the dissection corridor along the
   *  plane (educational approximation) */
  corridorSpanMm: number
  /** builds this plane's meshes (a single logical plane may be several
   *  meshes: a paired sheath, a collar + roof, ...) */
  build(): THREE.Object3D[]
}

/** The corridor-check verdict — measured against the documented range.
 *  "unavailable" is the honest answer when either structure carries no
 *  live geometry (or the plane names only one structure). */
export type CorridorVerdictKind = 'pass' | 'high' | 'low' | 'unavailable'

/** Pure corridor verdict — a measured caliper distance against the
 *  documented tolerance range (null measures read "unavailable"). */
export function CorridorVerdict(
  measuredMm: number | null,
  tolerance: { min: number; max: number },
): CorridorVerdictKind {
  if (measuredMm == null || !Number.isFinite(measuredMm)) return 'unavailable'
  if (measuredMm < tolerance.min) return 'low'
  if (measuredMm > tolerance.max) return 'high'
  return 'pass'
}

/** A translucent quad between four body-space points. */
function quad(
  a: THREE.Vector3,
  b: THREE.Vector3,
  c: THREE.Vector3,
  d: THREE.Vector3,
): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  const pos = new Float32Array([
    a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
    a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
  ])
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.computeVertexNormals()
  const mesh = new THREE.Mesh(geo, fasciaMaterial())
  mesh.renderOrder = 5
  return mesh
}

/** An open-ended translucent collar around an axis (the neck's investing
 *  layer, the thigh's fascia lata wrap). */
function collar(at: THREE.Vector3, radius: number, height: number, tiltZ = 0): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius, radius, height, 30, 1, true)
  const mesh = new THREE.Mesh(geo, fasciaMaterial())
  mesh.position.copy(at)
  mesh.rotation.z = tiltZ
  mesh.renderOrder = 5
  return mesh
}

/** The ten curated fascial planes — every sid verified against the anatomy
 *  data (the atlas resolves names through its own structure pool). */
export const FASCIAL_PLANES: FascialPlaneEntry[] = [
  {
    // the investing layer of the deep cervical fascia — a complete collar
    // around the neck between the hyoid and the clavicles
    id: 'deep-cervical-investing',
    region: 'neck',
    sids: ['trachea', 'sternocleidomastoid', 'thyroid'],
    corridorSids: ['trachea', 'sternocleidomastoid'],
    // the airway's depth behind the investing collar's anterior line
    toleranceMm: { min: 15, max: 25 },
    corridorSpanMm: 100,
    build: () => [collar(V3(0, 397, 9), 15, 32)],
  },
  {
    // the pretracheal plane — the anterior sheet in front of the trachea
    // and thyroid, the retropharyngeal descent corridor
    id: 'pretracheal',
    region: 'neck',
    sids: ['trachea', 'thyroid'],
    corridorSids: ['thyroid', 'trachea'],
    // the thyroid lobe's interval to the airway it caps
    toleranceMm: { min: 4, max: 10 },
    corridorSpanMm: 60,
    build: () => [
      quad(V3(-11, 388, 24), V3(11, 388, 24), V3(11, 414, 21), V3(-11, 414, 21)),
    ],
  },
  {
    // the carotid sheath — the paired tubular compartment carrying the
    // carotid, the internal jugular and the vagus
    id: 'carotid-sheath',
    region: 'neck',
    sids: ['common-carotid-artery', 'internal-jugular-vein', 'vagus-nerve'],
    corridorSids: ['common-carotid-artery', 'internal-jugular-vein'],
    // the intra-sheath arterial–venous interval (the carotid lies medial and
    // posterior to the jugular; the documented corridor depth to the
    // anterior SCM border is wider but the atlas pair measures the sheath
    // interval itself, ~10–15 mm deep to the anterior border of SCM)
    toleranceMm: { min: 2, max: 6 },
    corridorSpanMm: 20,
    build: () => {
      const out: THREE.Object3D[] = []
      for (const s of SIDES) {
        const geo = new THREE.CylinderGeometry(4.4, 4.4, 32, 22, 1, true)
        const mesh = new THREE.Mesh(geo, fasciaMaterial())
        mesh.position.set(s * 10, 396, 16)
        mesh.renderOrder = 5
        out.push(mesh)
      }
      return out
    },
  },
  {
    // Scarpa's layer — the membranous superficial fascia of the lower
    // abdominal wall, the plane of undermining in abdominal flaps
    id: 'scarpa',
    region: 'abdomen',
    sids: ['skin', 'rectus-abdominis'],
    corridorSids: ['skin', 'rectus-abdominis'],
    // the superficial-fascia-to-muscle depth (varies with habitus)
    toleranceMm: { min: 8, max: 15 },
    corridorSpanMm: 240,
    build: () => [
      quad(V3(-22, 242, 28), V3(22, 242, 28), V3(22, 284, 28), V3(-22, 284, 28)),
    ],
  },
  {
    // the rectus sheath — the paired anterior compartment of the recti,
    // the midline repair plane (the linea alba between the two sheets)
    id: 'rectus-sheath',
    region: 'abdomen',
    sids: ['rectus-abdominis'],
    // a single-structure plane: the corridor check needs a boundary pair,
    // so the check degrades to the honest needs-a-pair note
    toleranceMm: { min: 0, max: 0 },
    corridorSpanMm: 76,
    build: () =>
      SIDES.map((s) =>
        quad(
          V3(s * 9 - 3.5, 236, 27), V3(s * 9 + 3.5, 236, 27),
          V3(s * 9 + 3.5, 312, 28), V3(s * 9 - 3.5, 312, 28),
        ),
      ),
  },
  {
    // the transversalis fascia — the deep lining of the abdominal cavity,
    // the plane behind which the retroperitoneum breathes
    id: 'transversalis',
    region: 'abdomen',
    sids: ['rectus-abdominis', 'mesentery'],
    corridorSids: ['rectus-abdominis', 'mesentery'],
    // the deep abdominal wall's interval to the bowel root it backs
    toleranceMm: { min: 10, max: 20 },
    corridorSpanMm: 180,
    build: () => [
      quad(V3(-18, 238, 11), V3(18, 238, 11), V3(18, 310, 13), V3(-18, 310, 13)),
    ],
  },
  {
    // the iliotibial tract — the lateral thigh's tensile band from the
    // iliac crest to the Gerdy's tubercle, the tendinous "shin splint" rail
    id: 'iliotibial-tract',
    region: 'thigh',
    sids: ['tensor-fasciae-latae', 'quadriceps-femoris'],
    corridorSids: ['tensor-fasciae-latae', 'quadriceps-femoris'],
    // the tract's lateral border to the anterior compartment it binds
    toleranceMm: { min: 15, max: 30 },
    corridorSpanMm: 200,
    build: () =>
      SIDES.map((s) =>
        quad(
          V3(s * 24 - 2, 132, 8), V3(s * 24 + 2, 132, 8),
          V3(s * 24 + 2.5, 234, 0), V3(s * 24 - 2.5, 234, 0),
        ),
      ),
  },
  {
    // the fascia lata — the deep wrap of the whole thigh, the outer limit
    // of the anterior compartment (a compartment syndrome's ceiling)
    id: 'fascia-lata',
    region: 'thigh',
    sids: ['quadriceps-femoris'],
    // a single-structure plane: no boundary pair to caliper
    toleranceMm: { min: 0, max: 0 },
    corridorSpanMm: 104,
    build: () =>
      SIDES.map((s) => collar(V3(s * 17, 186, 4), 12, 104, s * 0.05)),
  },
  {
    // the thoracolumbar fascia — the broad tendinous sheet over the back,
    // the erector spinae's own compartment and the lumbar puncture's view
    id: 'thoracolumbar',
    region: 'back',
    sids: ['latissimus-dorsi', 'erector-spinae'],
    corridorSids: ['latissimus-dorsi', 'erector-spinae'],
    // the superficial back sheet's interval to the paraspinal compartment
    // it roofs (the lumbar puncture's own passage is deeper still)
    toleranceMm: { min: 10, max: 20 },
    corridorSpanMm: 300,
    build: () => [
      quad(V3(-24, 232, -19), V3(24, 232, -19), V3(24, 330, -20), V3(-24, 330, -20)),
    ],
  },
  {
    // Gerota's fascia — the perinephric sheath: the sagittal planes flanking
    // each kidney, the renal surgery's natural avascular plane
    id: 'gerota',
    region: 'back',
    sids: ['kidney', 'renal-fascia'],
    corridorSids: ['kidney', 'renal-fascia'],
    // the perinephric space's fat interval (varies with body habitus)
    toleranceMm: { min: 10, max: 25 },
    corridorSpanMm: 64,
    build: () =>
      SIDES.map((s) =>
        quad(
          V3(s * 21, 266, -22), V3(s * 21, 266, -6),
          V3(s * 21, 298, -6), V3(s * 21, 298, -22),
        ),
      ),
  },
]

/** The fascial-plane overlay extension — all ten sheets while armed, the
 *  selected sheet brightened and its structures pulsed. */
export class FascialPlanesExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  /** the plane meshes by entry id (one entry may own several meshes) */
  private readonly meshes = new Map<string, THREE.Mesh[]>()
  private selectedId: string | null = null
  private manager: SceneManager | null = null

  constructor() {
    for (const plane of FASCIAL_PLANES) {
      const meshes: THREE.Mesh[] = []
      for (const obj of plane.build()) {
        const mesh = obj as THREE.Mesh
        this.object3d.add(mesh)
        meshes.push(mesh)
      }
      this.meshes.set(plane.id, meshes)
    }
    this.object3d.name = 'al-fascial-planes'
  }

  /** Highlight one plane (its sheets brighten, its sids pulse) — null
   *  returns every sheet to the resting teal glass. */
  selectPlane(id: string | null): void {
    this.selectedId = id
    for (const [pid, meshes] of this.meshes) {
      const mat = pid === id ? activeFasciaMaterial() : fasciaMaterial()
      for (const m of meshes) m.material = mat
    }
    if (id == null) return
    const plane = FASCIAL_PLANES.find((p) => p.id === id)
    if (!plane) return
    for (const sid of plane.sids) this.manager?.pulse(sid)
  }

  /** The live selected plane id (the toolbar's popover reads it for the
   *  pressed states). */
  get selected(): string | null {
    return this.selectedId
  }

  rearm(mgr: SceneManager | null): void {
    this.manager = mgr
    // re-pulse the selected plane's structures — the previous scene's
    // highlight died with its meshes
    if (this.selectedId != null) this.selectPlane(this.selectedId)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
  }
}
