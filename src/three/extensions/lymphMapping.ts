import * as THREE from 'three'
import { registerClipMaterial } from '../materials'
import { detachFromScene, disposeGeometries, type AtlasExtension } from './atlasExtensions'
import type { SystemId } from '../../lib/utils'

/**
 * lymphMapping.ts — LYMPH-MAP, the lymphatic macro-view overlay.
 *
 * The node-station chains rendered as glowing lymph nubs at the seats the
 * lymphatic builder authors against (see builders/lymphatic.ts), joined by a
 * translucent vessel web that funnels into the cisterna chyli and up the
 * thoracic duct. The drainage table maps each of the eleven atlas systems to
 * its primary nodal beds — the overlay glows those beds brighter while their
 * system owns the atlas, and the toolbar popover lists the chains.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** One station chain: its node seats (paired stations author both sides). */
export interface LymphStationChain {
  id: string
  /** the node centers, body space */
  points: { x: number; y: number; z: number }[]
}

/** The eight curated node-station chains (both sides of every paired set). */
export const LYMPH_STATIONS: LymphStationChain[] = [
  {
    // the cervical chain — along the carotid sheath
    id: 'cervical',
    points: [
      { x: -12, y: 396, z: 14 }, { x: -12, y: 389, z: 14 }, { x: -12, y: 382, z: 14 },
      { x: 12, y: 396, z: 14 }, { x: 12, y: 389, z: 14 }, { x: 12, y: 382, z: 14 },
    ],
  },
  {
    // the axillary cluster — the mid-axilla, posterior to the vessels
    id: 'axillary',
    points: [
      { x: -40, y: 376, z: 6 }, { x: -43, y: 371, z: 6 }, { x: -40, y: 366, z: 6 },
      { x: 40, y: 376, z: 6 }, { x: 43, y: 371, z: 6 }, { x: 40, y: 366, z: 6 },
    ],
  },
  {
    // the mediastinal stations — between the lungs, along the trachea
    id: 'mediastinal',
    points: [
      { x: -9, y: 352, z: 3 }, { x: -7, y: 340, z: 1 }, { x: -5, y: 326, z: 1 },
      { x: 9, y: 352, z: 3 }, { x: 7, y: 340, z: 1 }, { x: 5, y: 326, z: 1 },
    ],
  },
  {
    // the celiac stations — around the celiac trunk's fan
    id: 'celiac',
    points: [{ x: -5, y: 294, z: 5 }, { x: 0, y: 292, z: 8 }, { x: 5, y: 294, z: 5 }],
  },
  {
    // the para-aortic chain — flanking the aorta's descent
    id: 'para-aortic',
    points: [
      { x: -6, y: 272, z: -9 }, { x: -6, y: 258, z: -9 }, { x: -6, y: 244, z: -9 },
      { x: 6, y: 272, z: -9 }, { x: 6, y: 258, z: -9 }, { x: 6, y: 244, z: -9 },
    ],
  },
  {
    // the mesenteric fan — riding the SMA's root
    id: 'mesenteric',
    points: [
      { x: 2, y: 285, z: 12 }, { x: -4, y: 280, z: 14 }, { x: 5, y: 272, z: 14 },
      { x: -2, y: 264, z: 15 }, { x: 3, y: 256, z: 15 },
    ],
  },
  {
    // the pelvic stations — beside the pelvic organs
    id: 'pelvic',
    points: [{ x: -6, y: 218, z: 2 }, { x: 0, y: 212, z: 6 }, { x: 6, y: 218, z: 2 }],
  },
  {
    // the inguinal cluster — the superficial groin crease
    id: 'inguinal',
    points: [
      { x: -15, y: 248, z: 20 }, { x: -18, y: 243, z: 20 }, { x: -15, y: 238, z: 20 },
      { x: 15, y: 248, z: 20 }, { x: 18, y: 243, z: 20 }, { x: 15, y: 238, z: 20 },
    ],
  },
]

/** The drainage table — each atlas system's primary nodal beds with the
 *  one-line note the popover reads (noteKey is a full i18n key). */
export const SYSTEM_DRAINAGE: Record<SystemId, { beds: string[]; noteKey: string }[]> = {
  skeletal: [{ beds: ['inguinal', 'axillary'], noteKey: 'atlas.lymphNote.skeletal' }],
  muscular: [{ beds: ['inguinal', 'axillary', 'cervical'], noteKey: 'atlas.lymphNote.muscular' }],
  cardiovascular: [{ beds: ['mediastinal'], noteKey: 'atlas.lymphNote.cardiovascular' }],
  urinary: [{ beds: ['para-aortic'], noteKey: 'atlas.lymphNote.urinary' }],
  respiratory: [{ beds: ['mediastinal', 'cervical'], noteKey: 'atlas.lymphNote.respiratory' }],
  nervous: [{ beds: ['cervical'], noteKey: 'atlas.lymphNote.nervous' }],
  digestive: [{ beds: ['mesenteric', 'celiac'], noteKey: 'atlas.lymphNote.digestive' }],
  endocrine: [
    { beds: ['cervical'], noteKey: 'atlas.lymphNote.endocrineNeck' },
    { beds: ['para-aortic'], noteKey: 'atlas.lymphNote.endocrineDeep' },
  ],
  lymphatic: [{ beds: ['cervical', 'axillary', 'inguinal'], noteKey: 'atlas.lymphNote.lymphatic' }],
  integumentary: [{ beds: ['inguinal', 'axillary'], noteKey: 'atlas.lymphNote.integumentary' }],
  reproductive: [{ beds: ['pelvic', 'para-aortic', 'inguinal'], noteKey: 'atlas.lymphNote.reproductive' }],
}

/* ── LYMPH-MICRO: the micro-lymphatic capillary sprays ────────────────────
 * The stations above are the macro view; the micro pass adds a small
 * DETERMINISTIC capillary fan at each station's own coordinates: a seeded
 * RNG (mulberry32-style — the same family the pathology overlay uses)
 * scatters 8–14 afferent capillary nodes around the station and fans thin
 * LineSegments from them into the node, plus a small Points cloud at the
 * node centers. The density is an illustrative capillary density — the UI
 * says exactly that (honesty contract), and the same station id always
 * rebuilds the same spray. */

/** A tiny deterministic RNG — mulberry32 (integer seed → unit interval). */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Hash a station id into a stable 32-bit seed (same id → same spray). */
function seedOfStation(stationId: string): number {
  let h = 2166136261
  for (let i = 0; i < stationId.length; i++) {
    h ^= stationId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** The micro-spray material — the map's own teal, thin and translucent. */
let microMat: THREE.LineBasicMaterial | null = null
function microCapillaryMaterial(): THREE.LineBasicMaterial {
  if (microMat) return microMat
  microMat = new THREE.LineBasicMaterial({ color: 0x7fd8c8, transparent: true, opacity: 0.5 })
  return microMat
}

/** The node-center points material — a soft teal dot cloud. */
let microPointsMat: THREE.PointsMaterial | null = null
function microPointMaterial(): THREE.PointsMaterial {
  if (microPointsMat) return microPointsMat
  microPointsMat = new THREE.PointsMaterial({ color: 0x9be8df, size: 1.6, transparent: true, opacity: 0.85, sizeAttenuation: true })
  return microPointsMat
}

/** One station's micro-lymphatic spray: capillary fan lines + node-center
 *  points, all in a single group anchored at the station's own coordinates.
 *  Deterministic — the same station id always builds the same geometry. */
export function MicroNetworkOf(stationId: string): THREE.Group | null {
  const chain = LYMPH_STATIONS.find((c) => c.id === stationId)
  if (!chain) return null
  const group = new THREE.Group()
  group.name = `al-lymph-micro-${stationId}`
  const rand = seededRandom(seedOfStation(stationId))
  const fanPts: number[] = []
  const nodePts: number[] = []
  for (const p of chain.points) {
    // 8–14 afferent capillaries per station node — the illustrative density
    const count = 8 + Math.floor(rand() * 7)
    nodePts.push(p.x, p.y, p.z)
    for (let i = 0; i < count; i++) {
      const theta = rand() * Math.PI * 2
      const phi = Math.acos(rand() * 2 - 1)
      const reach = 3.5 + rand() * 7
      const cx = p.x + Math.sin(phi) * Math.cos(theta) * reach
      const cy = p.y + Math.cos(phi) * reach
      const cz = p.z + Math.sin(phi) * Math.sin(theta) * reach
      fanPts.push(cx, cy, cz, p.x, p.y, p.z)
      nodePts.push(cx, cy, cz)
    }
  }
  const fanGeo = new THREE.BufferGeometry()
  fanGeo.setAttribute('position', new THREE.Float32BufferAttribute(fanPts, 3))
  group.add(new THREE.LineSegments(fanGeo, microCapillaryMaterial()))
  const ptsGeo = new THREE.BufferGeometry()
  ptsGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodePts, 3))
  group.add(new THREE.Points(ptsGeo, microPointMaterial()))
  return group
}

/* ── the station materials — glow tiers swapped per focus ─────────────── */
let brightMat: THREE.MeshStandardMaterial | null = null
let restingMat: THREE.MeshStandardMaterial | null = null
let dimMat: THREE.MeshStandardMaterial | null = null
function stationMaterial(tier: 'bright' | 'resting' | 'dim'): THREE.MeshStandardMaterial {
  const tiers = { bright: 0.7, resting: 0.35, dim: 0.12 } as const
  const cache: { bright: typeof brightMat; resting: typeof restingMat; dim: typeof dimMat } = {
    bright: brightMat,
    resting: restingMat,
    dim: dimMat,
  }
  const hit = cache[tier]
  if (hit) return hit
  const mat = new THREE.MeshStandardMaterial({
    color: 0xc9d3c2,
    roughness: 0.5,
    metalness: 0,
    emissive: new THREE.Color(0x7fd8c8),
    emissiveIntensity: tiers[tier],
  })
  registerClipMaterial(mat)
  if (tier === 'bright') brightMat = mat
  else if (tier === 'resting') restingMat = mat
  else dimMat = mat
  return mat
}

/** The cisterna chyli — the dilated origin sac the web funnels into. */
const CISTERN = V3(-6.5, 234, -13)
/** The thoracic duct's left venous-angle outflow. */
const DUCT_TOP = V3(18, 383, 10)

/** The lymphatic macro-view extension: the glowing station chains, the
 *  vessel web, and the per-system focus that brightens the beds draining
 *  the atlas's active system. */
export class LymphOverlayExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  /** every station node by chain id — the focus pass swaps materials */
  private readonly nodes = new Map<string, THREE.Mesh[]>()
  private focus: SystemId | null = null
  /** LYMPH-MICRO — the mounted capillary sprays (rebuilt when it flips) */
  private micro = false
  private microGroup: THREE.Group | null = null

  constructor() {
    this.object3d.name = 'al-lymph-map'
    const webPts: THREE.Vector3[] = []
    for (const chain of LYMPH_STATIONS) {
      const nodes: THREE.Mesh[] = []
      for (const p of chain.points) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 12), stationMaterial('resting'))
        mesh.position.set(p.x, p.y, p.z)
        this.object3d.add(mesh)
        nodes.push(mesh)
      }
      this.nodes.set(chain.id, nodes)
      // the intra-chain web — every node to its nearest neighbor below it
      const ordered = chain.points.map((p) => V3(p.x, p.y, p.z))
      for (let i = 1; i < ordered.length; i++) {
        // pairs first chain left-to-right by author order; sibling halves
        // (the mirrored side) never bridge across the midline
        if (chain.points[i - 1] && chain.points[i] && ordered[i - 1]!.distanceTo(ordered[i]!) < 40) {
          webPts.push(ordered[i - 1]!, ordered[i]!)
        }
      }
    }
    // the great collectors: inguinal → pelvic → para-aortic → the cisterna
    // chyli → up the thoracic duct → the left venous angle
    webPts.push(V3(-15, 238, 20), V3(-6, 218, 2), V3(15, 238, 20), V3(6, 218, 2))
    webPts.push(V3(-6, 218, 2), V3(-6, 244, -9), V3(6, 218, 2), V3(6, 244, -9))
    webPts.push(V3(-6, 244, -9), CISTERN, V3(6, 244, -9), CISTERN)
    webPts.push(V3(5, 294, 5), V3(6, 244, -9), V3(-5, 294, 5), V3(-6, 244, -9))
    webPts.push(CISTERN, V3(-8, 280, -18), V3(-8, 280, -18), V3(-9, 320, -18))
    webPts.push(V3(-9, 320, -18), V3(-10, 366, -14), V3(-10, 366, -14), V3(-9, 326, 1))
    webPts.push(V3(-10, 366, -14), DUCT_TOP, DUCT_TOP, V3(12, 396, 14))
    webPts.push(V3(-9, 352, 3), V3(-9, 326, 1), V3(9, 352, 3), V3(9, 326, 1))
    webPts.push(V3(-40, 376, 6), V3(-9, 352, 3), V3(40, 376, 6), V3(9, 352, 3))
    const webGeo = new THREE.BufferGeometry().setFromPoints(webPts)
    const webMat = new THREE.LineBasicMaterial({
      color: 0x7fd8c8,
      transparent: true,
      opacity: 0.32,
    })
    this.object3d.add(new THREE.LineSegments(webGeo, webMat))
    // the cisterna chyli itself — the web's pooling point
    const cisterna = new THREE.Mesh(new THREE.SphereGeometry(3.4, 14, 12), stationMaterial('bright'))
    cisterna.scale.set(1, 1.4, 1)
    cisterna.position.copy(CISTERN)
    this.object3d.add(cisterna)
  }

  /** Focus the beds draining the active system — their stations glow at
   *  full brightness while the rest of the map dims to a whisper. */
  setSystemFocus(system: SystemId | null): void {
    this.focus = system
    const beds = new Set<string>()
    if (system != null) {
      for (const route of SYSTEM_DRAINAGE[system] ?? []) {
        for (const bed of route.beds) beds.add(bed)
      }
    }
    for (const [chain, nodes] of this.nodes) {
      const mat = stationMaterial(
        system == null ? 'resting' : beds.has(chain) ? 'bright' : 'dim',
      )
      for (const n of nodes) n.material = mat
    }
  }

  /** The beds currently glowing (the popover reads them back). */
  get focusedBeds(): Set<string> {
    const beds = new Set<string>()
    if (this.focus != null) {
      for (const route of SYSTEM_DRAINAGE[this.focus] ?? []) {
        for (const bed of route.beds) beds.add(bed)
      }
    }
    return beds
  }

  /** LYMPH-MICRO — arm or disarm the micro-lymphatic capillary sprays.
   *  Disarming releases the spray geometries (disposeGeometries) and drops
   *  the group; arming rebuilds the deterministic fan at every station. */
  setMicro(on: boolean): void {
    if (this.micro === on) return
    this.micro = on
    if (!on) {
      if (this.microGroup) {
        disposeGeometries(this.microGroup)
        this.microGroup.removeFromParent()
        this.microGroup = null
      }
      return
    }
    const micro = new THREE.Group()
    micro.name = 'al-lymph-micro'
    for (const chain of LYMPH_STATIONS) {
      const spray = MicroNetworkOf(chain.id)
      if (spray) micro.add(spray)
    }
    this.microGroup = micro
    this.object3d.add(micro)
  }

  /** Whether the micro sprays are armed (the host's status line reads it). */
  get microArmed(): boolean {
    return this.micro
  }

  rearm(): void {
    // the glow tiers are pure material swaps — re-applying the live focus
    // after a scene swap is the whole re-arm
    this.setSystemFocus(this.focus)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
    this.object3d.traverse((child) => {
      const seg = child as THREE.LineSegments
      if (seg.isLineSegments) seg.geometry.dispose()
      const pts = child as THREE.Points
      if (pts.isPoints) pts.geometry.dispose()
    })
    this.microGroup = null
    this.micro = false
  }
}
