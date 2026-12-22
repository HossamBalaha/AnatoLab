import * as THREE from 'three'
import { registerClipMaterial, tissueMaterial } from '../materials'
import { tube } from '../toolkit'
import { detachFromScene, disposeGeometries, type AtlasExtension } from './atlasExtensions'
import type { SceneManager } from '../scene/SceneManager'
import type { ViewerState } from '../../stores/viewer'

/**
 * variations.ts — VAR-01, the anatomical-variations overlay.
 *
 * One entry per staged variant of the viewer store's variations union. Each
 * variation authors its variant geometry at the body-space seat the
 * standard structure occupies (the same landmark frame the builders use),
 * and every text a user reads rides the atlas i18n keys
 * (atlas.variationStates.<id> / atlas.variationDesc.<id> /
 * atlas.variationPrevalence.<id>) — the data table below names only ids.
 */

const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const SIDES = [-1, 1] as const

/** The staged variation ids — the store's union minus the textbook "none". */
export type VariationId = Exclude<ViewerState['variations'], 'none'>

/** One authored anatomical variation. */
export interface VariationEntry {
  id: VariationId
  /** atlas structures whose textbook form this variant replaces or
   *  neighbors — pulsed on every arm so the reader lands in context */
  sidsToPulse: string[]
  /** textbook structures the variant makes ABSENT (hidden on arm, restored
   *  on disarm) — the palmaris longus story is a true absence */
  hidesSids?: string[]
  /** the honest teaching note the picker shows under the description
   *  (a full i18n key: atlas.variationNote.<id>) */
  noteKey: string
  /** builds the variant geometry (null = the variation is the ABSENCE
   *  itself, nothing extra to draw) */
  build(): THREE.Group | null
}

/* ── the variant materials — glassy arteries, veins and ghost markers ─── */
let variantArtery: THREE.MeshStandardMaterial | null = null
let variantVein: THREE.MeshStandardMaterial | null = null
let variantGhost: THREE.MeshStandardMaterial | null = null
function arteryVariantMaterial(): THREE.MeshStandardMaterial {
  if (variantArtery) return variantArtery
  const mat = tissueMaterial('artery').clone()
  mat.transparent = true
  mat.opacity = 0.72
  mat.emissive = new THREE.Color(0x431014)
  mat.emissiveIntensity = 0.35
  registerClipMaterial(mat)
  variantArtery = mat
  return mat
}
function veinVariantMaterial(): THREE.MeshStandardMaterial {
  if (variantVein) return variantVein
  const mat = tissueMaterial('vein').clone()
  mat.transparent = true
  mat.opacity = 0.72
  mat.emissive = new THREE.Color(0x101a33)
  mat.emissiveIntensity = 0.35
  registerClipMaterial(mat)
  variantVein = mat
  return mat
}
function ghostVariantMaterial(): THREE.MeshStandardMaterial {
  if (variantGhost) return variantGhost
  const mat = new THREE.MeshStandardMaterial({
    color: 0x9be8df,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
  })
  registerClipMaterial(mat)
  variantGhost = mat
  return mat
}

/** A variant vessel: a tube re-skinned with the variant glass material. */
function variantTube(pts: THREE.Vector3[], radius: number, artery: boolean): THREE.Mesh {
  const mesh = tube(pts, radius, artery ? 'artery' : 'vein', { tubular: 32 })
  mesh.material = artery ? arteryVariantMaterial() : veinVariantMaterial()
  return mesh
}

/** A mirrored-landmark ghost marker (the situs-inversus nubs). */
function ghostNub(at: THREE.Vector3, r: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), ghostVariantMaterial())
  mesh.position.copy(at)
  return mesh
}

/** The thirteen curated variations — every referenced sid verified against the
 *  atlas anatomy data. */
export const VARIATIONS: VariationEntry[] = [
  {
    // the classic absent tendon: ~14% of arms carry no palmaris longus —
    // the variation IS the absence, so nothing is drawn
    id: 'palmaris-longus-absent',
    sidsToPulse: ['flexor-carpi-radialis', 'palmaris-longus'],
    hidesSids: ['palmaris-longus'],
    noteKey: 'atlas.variationNote.palmaris-longus-absent',
    build: () => null,
  },
  {
    // the superficial radial artery — the wrist pulse rides in front of
    // the flexor tendons, the Allen test's lesson
    id: 'radial-artery-superficial',
    sidsToPulse: ['radial-artery'],
    noteKey: 'atlas.variationNote.radial-artery-superficial',
    build: () => {
      const g = new THREE.Group()
      for (const s of SIDES) {
        g.add(
          variantTube(
            [V3(s * 42, 300, 13), V3(s * 45, 280, 15), V3(s * 44, 262, 18), V3(s * 43.5, 250, 19)],
            3.5,
            true,
          ),
        )
      }
      return g
    },
  },
  {
    // the accessory renal artery — an extra pole vessel off the aorta to
    // the left kidney's lower pole, the transplant surgeon's map
    id: 'accessory-renal-artery',
    sidsToPulse: ['aorta', 'renal-artery', 'kidney'],
    noteKey: 'atlas.variationNote.accessory-renal-artery',
    build: () => {
      const g = new THREE.Group()
      g.add(variantTube([V3(2, 296, -8), V3(10, 288, -10), V3(14, 276, -13)], 1.8, true))
      return g
    },
  },
  {
    // situs inversus — the mirrored viscera marked as ghost seats at the
    // heart apex, liver, stomach and spleen (dextrocardia's full picture)
    id: 'situs-inversus',
    sidsToPulse: ['heart', 'liver', 'stomach', 'spleen'],
    noteKey: 'atlas.variationNote.situs-inversus',
    build: () => {
      const g = new THREE.Group()
      g.add(ghostNub(V3(-14, 330, 18), 6)) // the mirrored heart apex
      g.add(ghostNub(V3(24, 322, 13), 8)) // liver to the patient LEFT
      g.add(ghostNub(V3(-13, 325, 22), 6.5)) // stomach to the patient RIGHT
      g.add(ghostNub(V3(-30, 328, 10), 6.5)) // spleen to the patient RIGHT
      return g
    },
  },
  {
    // the persistent left superior vena cava — the embryonic left cardinal
    // vein kept, draining the left arm into the coronary sinus
    id: 'persistent-left-svc',
    sidsToPulse: ['superior-vena-cava', 'right-atrium', 'heart'],
    noteKey: 'atlas.variationNote.persistent-left-svc',
    build: () => {
      const g = new THREE.Group()
      g.add(
        variantTube(
          [V3(8, 381, 14), V3(11, 368, 8), V3(12, 350, 4), V3(4, 352, 9), V3(-11, 357, 11)],
          2.6,
          false,
        ),
      )
      return g
    },
  },
  {
    // the retroaortic left renal vein — the renal return diving BEHIND the
    // aorta instead of in front of it, the varicocele and DVT story
    id: 'retroaortic-left-renal-vein',
    sidsToPulse: ['renal-vein', 'aorta', 'kidney'],
    noteKey: 'atlas.variationNote.retroaortic-left-renal-vein',
    build: () => {
      const g = new THREE.Group()
      g.add(
        variantTube(
          [V3(13, 280, -12), V3(8, 282, -17), V3(3, 284, -21), V3(-2, 288, -17), V3(-8, 292, -8)],
          2.8,
          false,
        ),
      )
      return g
    },
  },
  {
    // the low/long cystic duct variant — a cystic duct riding a long
    // parallel course before joining the bile duct low, the cholecystectomy
    // surgeon's cautionary tale
    id: 'bile-duct-variant',
    sidsToPulse: ['gallbladder', 'bile-duct'],
    noteKey: 'atlas.variationNote.bile-duct-variant',
    build: () => {
      const g = new THREE.Group()
      const mesh = tube([V3(-18, 311, 22), V3(-13, 306, 20), V3(-7, 300, 18), V3(-3, 296, 17)], 1.6, 'tendon', { tubular: 24 })
      mesh.material = veinVariantMaterial()
      g.add(mesh)
      return g
    },
  },
  {
    // the fetal (posterior-fetal) Circle of Willis — the posterior cerebral
    // arteries are fed almost wholly by the internal carotids through large
    // patent posterior communicating arteries, so the posterior circulation
    // ends at the P1 stubs (the "fetal PCA", roughly a tenth of circles)
    id: 'willis-fetal-config',
    sidsToPulse: ['circle-of-willis', 'basilar-artery', 'common-carotid-artery'],
    noteKey: 'atlas.variationNote.willis-fetal-config',
    build: () => {
      const g = new THREE.Group()
      // the atlas carries no separate internal-carotid sid — the common
      // carotid is the closest carried vessel, so the variant's tubes ride
      // the documented circle seat around the sella in body space
      for (const s of SIDES) {
        // the large patent PCom: carotid terminus → PCA course
        g.add(variantTube([V3(s * 10, 420, 6), V3(s * 8, 421, 2), V3(s * 6, 423, -2)], 2.1, true))
        // the small P1 stub continuing to the basilar tip
        g.add(variantTube([V3(s * 6, 423, -2), V3(s * 3, 424, -3), V3(0, 424, -4)], 0.9, true))
      }
      return g
    },
  },
  {
    // posterior-communicating-artery hypoplasia — the PCom thread narrows to
    // a near-impervious string, the setup for the classic border-zone infarct
    // story when the circle cannot cross-shunt
    id: 'willis-pca-hypoplasia',
    sidsToPulse: ['circle-of-willis', 'basilar-artery', 'common-carotid-artery'],
    noteKey: 'atlas.variationNote.willis-pca-hypoplasia',
    build: () => {
      const g = new THREE.Group()
      for (const s of SIDES) {
        // the thin thread PCom + a full PCA course fed from the basilar tip
        g.add(variantTube([V3(s * 10, 420, 6), V3(s * 8, 421, 2), V3(s * 6, 423, -2)], 0.7, true))
        g.add(variantTube([V3(0, 424, -4), V3(s * 3, 424, -3), V3(s * 6, 423, -2), V3(s * 9, 422, 0)], 1.4, true))
      }
      return g
    },
  },
  {
    // the persistent trigeminal artery (the proatlantal-variant family's
    // best-known member) — an embryonic carotid–basilar link kept into
    // adult life, bypassing the vertebral route to the posterior circle
    id: 'persistent-trigeminal-artery',
    sidsToPulse: ['basilar-artery', 'circle-of-willis', 'common-carotid-artery'],
    noteKey: 'atlas.variationNote.persistent-trigeminal-artery',
    build: () => {
      const g = new THREE.Group()
      // the atlas carries no vertebral-artery or internal-carotid sid; the
      // documented variant rides the cavernous-carotid → basilar course
      g.add(variantTube([V3(11, 417, 8), V3(8, 420, 4), V3(4, 423, 0), V3(0, 424, -3)], 1.5, true))
      return g
    },
  },
  {
    // the cervical rib — a supernumerary rib from C7 toward the first rib,
    // crossing the subclavian artery's groove (the thoracic-outlet story);
    // no cervical-rib sid exists, so the variant builds its own small tube
    id: 'cervical-rib',
    sidsToPulse: ['cervical-vertebrae', 'ribs', 'subclavian-artery'],
    noteKey: 'atlas.variationNote.cervical-rib',
    build: () => {
      const g = new THREE.Group()
      // the right-side seat is the classic teaching case; the rib rides the
      // same bone material family as the true ribs (toolkit tube pattern)
      const rib = tube(
        [V3(-4, 382, -8), V3(-14, 384, -2), V3(-22, 385, 6), V3(-26, 384, 12)],
        [1.6, 1.9, 2.1, 1.7],
        'bone',
        { tubular: 26 },
      )
      g.add(rib)
      g.add(ghostNub(V3(-26, 384, 12), 2.2))
      return g
    },
  },
  {
    // the lumbar rib — a supernumerary stub from L1 into the renal bed, the
    // "cristal" variant the kidney surgeon meets on the plain film
    id: 'lumbar-rib',
    sidsToPulse: ['lumbar-vertebrae', 'ribs', 'kidney'],
    noteKey: 'atlas.variationNote.lumbar-rib',
    build: () => {
      const g = new THREE.Group()
      const rib = tube(
        [V3(-5, 226, -17), V3(-11, 229, -10), V3(-15, 232, -3), V3(-16, 233, 1)],
        [1.4, 1.7, 1.9, 1.5],
        'bone',
        { tubular: 22 },
      )
      g.add(rib)
      g.add(ghostNub(V3(-16, 233, 1), 1.8))
      return g
    },
  },
  {
    // os acromiale — the acromion's accessory ossification centre never
    // fuses, leaving a fibrous/cartilaginous suture line across it (the
    // deltoid's overhead story); the atlas has no separate acromion sid,
    // so the variant draws the suture-line marker at the acromion seat
    id: 'os-acromiale',
    sidsToPulse: ['scapula', 'clavicle', 'deltoid'],
    noteKey: 'atlas.variationNote.os-acromiale',
    build: () => {
      const g = new THREE.Group()
      for (const s of SIDES) {
        const marker = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.55, 10, 22), ghostVariantMaterial())
        marker.position.set(s * 46, 388, 3)
        marker.rotation.y = Math.PI / 2
        g.add(marker)
      }
      return g
    },
  },
]

/** The variation lookup — callers stage by the store's union value. */
export function variationById(id: VariationId): VariationEntry | null {
  return VARIATIONS.find((v) => v.id === id) ?? null
}

/** One staged variation: the variant geometry attached beside the textbook
 *  anatomy, the absent structures hidden (and restored on disarm), and
 *  the story's structures pulsed. */
export class VariationExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  private readonly entry: VariationEntry
  /** the manager's hidden-sid set as it was BEFORE the variation armed —
   *  restored verbatim on disarm so the explorer's own hidden structures
   *  survive the variation round trip */
  private readonly priorHidden: Set<string> | null

  constructor(id: VariationId, mgr: SceneManager | null) {
    this.entry = variationById(id) ?? { id, sidsToPulse: [], noteKey: `atlas.variationNote.${id}`, build: () => null }
    this.priorHidden = mgr?.getHiddenSids() ?? null
    this.object3d.name = `al-variation-${id}`
    const group = this.entry.build()
    if (group) this.object3d.add(group)
    if (this.entry.hidesSids && this.entry.hidesSids.length > 0 && mgr) {
      const next = new Set(this.priorHidden ?? [])
      for (const sid of this.entry.hidesSids) next.add(sid)
      mgr.setHiddenSids(next)
    }
  }

  rearm(mgr: SceneManager | null): void {
    // a scene swap re-pulses the story's structures and re-applies the
    // absence (the hidden set is a manager field, but an explicit re-arm
    // heals any swap that reset it)
    if (this.entry.hidesSids && this.entry.hidesSids.length > 0 && mgr) {
      const live = mgr.getHiddenSids()
      const missing = this.entry.hidesSids.some((sid) => !live?.has(sid))
      if (missing) {
        const next = new Set(live ?? this.priorHidden ?? [])
        for (const sid of this.entry.hidesSids) next.add(sid)
        mgr.setHiddenSids(next)
      }
    }
    for (const sid of this.entry.sidsToPulse) mgr?.pulse(sid, 1200)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
  }

  /** Restore the manager's hidden-sid set to the variation's pre-arm state
   *  (the caller runs it while the manager is still live). */
  restoreHidden(mgr: SceneManager | null): void {
    if (this.entry.hidesSids && this.entry.hidesSids.length > 0) {
      mgr?.setHiddenSids(this.priorHidden)
    }
  }
}
