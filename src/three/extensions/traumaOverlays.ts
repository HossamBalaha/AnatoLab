import * as THREE from "three"
import { registerClipMaterial } from "../materials"
import { tube } from "../toolkit"
import { detachFromScene, disposeGeometries, type AtlasExtension } from "./atlasExtensions"
import type { SceneManager } from "../scene/SceneManager"
import type { ViewerState } from "../../stores/viewer"

/**
 * traumaOverlays.ts — TRAUMA-3D, the staged trauma overlay.
 *
 * Two staged injuries rendered beside the live anatomy, each staged by the
 * 0–1 healing-arc slider the viewer store carries (traumaStage): the femoral
 * midshaft fracture (two offset capsule fragments + the hematoma sphere,
 * walking the documented fracture-healing arc — inflammation's soft red
 * mass → the translucent soft callus → the bone-colored hard callus → the
 * near-anatomical remodeling alignment) and the patellar ligament tear (a
 * fiber-disrupted interrupted tube beside the intact contralateral tube,
 * both spanning the patella → tibial tuberosity anchors). Every overlay is
 * seeded deterministically (the same jitter every arm) and degrades to a
 * no-op whenever its anchor sids are missing from the live scene.
 */

/** The staged trauma kinds — the store's union minus the intact "none". */
export type TraumaKindId = Exclude<ViewerState["traumaOverlay"], "none">

/** One staged trauma overlay. */
export interface TraumaEntry {
  id: TraumaKindId
  /** the honest teaching note the picker shows (a full i18n key:
   *  atlas.trauma.<id>.note) */
  noteKey: string
  /** the atlas structures the injury rides — verified sids; the overlay's
   *  seat derives from their world anchors and hides when they are absent */
  anchorSids: string[]
  /** the structures pulsed on every arm (the injury's anatomical context) */
  sidsToPulse: string[]
}

/** The two staged trauma overlays — every anchor sid verified against the
 *  atlas anatomy data. */
export const TRAUMA_LIBRARY: TraumaEntry[] = [
  {
    // the femoral midshaft fracture — the classic long-bone teaching case:
    // the fragments override and the healing arc walks the four documented
    // callus stages (the physiology data's own fracture-healing phases)
    id: "femur-fracture",
    noteKey: "atlas.trauma.femur-fracture.note",
    anchorSids: ["femur"],
    sidsToPulse: ["femur", "patella"],
  },
  {
    // the patellar ligament tear — the fiber-disruption pattern beside the
    // intact contralateral tube (the atlas carries no ligament structure of
    // its own, so the tubes span the patella → tibial tuberosity anchors)
    id: "acl-tear",
    noteKey: "atlas.trauma.acl-tear.note",
    anchorSids: ["patella", "tibia"],
    sidsToPulse: ["patella", "tibia"],
  },
]

/** The healing-arc phase names — the slider's honest readout (the same arc
 *  public/data/physiology/fracture-healing-phases.json documents). */
export type TraumaPhase = "inflammation" | "soft-callus" | "hard-callus" | "remodeling"

/** Map the 0–1 healing stage onto its documented phase name. */
export function TraumaPhaseOf(stage: number): TraumaPhase {
  const s = Math.min(1, Math.max(0, stage))
  if (s < 0.25) return "inflammation"
  if (s < 0.5) return "soft-callus"
  if (s < 0.8) return "hard-callus"
  return "remodeling"
}

/** The i18n key of a healing phase's label. */
export const TRAUMA_PHASE_KEYS: Record<TraumaPhase, string> = {
  inflammation: "atlas.trauma.phase.inflammation",
  "soft-callus": "atlas.trauma.phase.softCallus",
  "hard-callus": "atlas.trauma.phase.hardCallus",
  remodeling: "atlas.trauma.phase.remodeling",
}

/** The trauma lookup (null for unknown ids). */
export function traumaById(id: TraumaKindId): TraumaEntry | null {
  return TRAUMA_LIBRARY.find((t) => t.id === id) ?? null
}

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

/** Hash a kind id into a stable 32-bit seed (same kind → same jitter). */
function seedOfKind(kindId: string): number {
  let h = 2166136261
  for (let i = 0; i < kindId.length; i++) {
    h ^= kindId.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** The per-instance trauma materials — they mutate with the stage, so they
 *  are created per extension and disposed with it (never module-cached). */
interface TraumaMaterials {
  bone: THREE.MeshStandardMaterial
  hematoma: THREE.MeshStandardMaterial
  softCallus: THREE.MeshStandardMaterial
  hardCallus: THREE.MeshStandardMaterial
  fiber: THREE.MeshStandardMaterial
}

function makeMaterials(): TraumaMaterials {
  const bone = new THREE.MeshStandardMaterial({ color: 0xe8dcc3, roughness: 0.7 })
  const hematoma = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5, transparent: true, opacity: 0.85 })
  const softCallus = new THREE.MeshStandardMaterial({ color: 0xd9c8b0, roughness: 0.65, transparent: true, opacity: 0.45 })
  const hardCallus = new THREE.MeshStandardMaterial({ color: 0xe8dcc3, roughness: 0.6, transparent: true, opacity: 0.9 })
  const fiber = new THREE.MeshStandardMaterial({ color: 0xd9d2c2, roughness: 0.6 })
  for (const mat of [bone, hematoma, softCallus, hardCallus, fiber]) registerClipMaterial(mat)
  return { bone, hematoma, softCallus, hardCallus, fiber }
}

/** The staged trauma overlay extension. One instance renders one staged
 *  injury at its anchor-derived seat; the healing stage updates the
 *  fragments, the hematoma and the callus in place (no rebuild — the
 *  setStage pass moves and recolors the same meshes). */
export class TraumaOverlaysExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  private readonly entry: TraumaEntry
  private readonly mats: TraumaMaterials
  private stage: number
  /** the fracture seat — the femur family anchor lifted onto the patient
   *  RIGHT midshaft (body space −x), null while the anchor is absent */
  private fractureSeat: THREE.Vector3 | null = null
  /** the ligament span — right patella seat → right tuberosity seat */
  private ligFrom: THREE.Vector3 | null = null
  private ligTo: THREE.Vector3 | null = null
  /* the femur-fracture pieces (empty on the acl-tear kind) */
  private fragments: THREE.Mesh[] = []
  private hematoma: THREE.Mesh | null = null
  private callus: THREE.Mesh | null = null
  /* the acl-tear pieces (empty on the femur-fracture kind) */
  private dashes: THREE.Mesh[] = []
  private intact: THREE.Mesh | null = null

  constructor(kind: TraumaKindId, stage: number) {
    this.entry = traumaById(kind) ?? TRAUMA_LIBRARY[0]!
    this.stage = Math.min(1, Math.max(0, stage))
    this.mats = makeMaterials()
    this.object3d.name = `al-trauma-${this.entry.id}`
    // build the pieces once; every arm re-seats them at the live anchors and
    // the setStage pass positions/colors them
    if (this.entry.id === "femur-fracture") this.buildFemurPieces()
    else this.buildLigamentPieces()
    this.applyStage()
  }

  /** The femur-fracture pieces: two fragment capsules, the hematoma sphere
   *  and the callus bridging blob, all positioned relative to the seat by
   *  the applyStage pass. */
  private buildFemurPieces(): void {
    const rand = seededRandom(seedOfKind(this.entry.id))
    for (let i = 0; i < 2; i++) {
      const frag = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 15, 6, 12), this.mats.bone)
      // a deterministic slight override tilt per fragment (the same every arm)
      frag.rotation.z = (i === 0 ? 1 : -1) * (0.14 + rand() * 0.08)
      frag.renderOrder = 4
      this.fragments.push(frag)
      this.object3d.add(frag)
    }
    this.hematoma = new THREE.Mesh(new THREE.SphereGeometry(5.4, 18, 14), this.mats.hematoma)
    this.hematoma.renderOrder = 4
    this.object3d.add(this.hematoma)
    this.callus = new THREE.Mesh(new THREE.SphereGeometry(4.6, 18, 14), this.mats.softCallus)
    this.callus.renderOrder = 5
    this.object3d.add(this.callus)
  }

  /** The patellar-ligament pieces: the torn side's interrupted fiber dashes
   *  and the intact contralateral tube (built in local space around the
   *  origin, then seated at the mirrored live anchors on every arm). */
  private buildLigamentPieces(): void {
    for (let i = 0; i < 5; i++) {
      const dash = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), this.mats.fiber)
      dash.renderOrder = 5
      this.dashes.push(dash)
      this.object3d.add(dash)
    }
    this.intact = tube(
      [
        new THREE.Vector3(0, 2.6, 0),
        new THREE.Vector3(0, 0, 0.5),
        new THREE.Vector3(0, -2.6, 1),
      ],
      [1.1, 1, 0.9],
      "tendon",
      { tubular: 12 },
    )
    this.intact.material = this.mats.fiber
    this.intact.renderOrder = 5
    this.object3d.add(this.intact)
  }

  /** The healing-stage pass — moves and recolors the pieces in place. */
  private applyStage(): void {
    const s = Math.min(1, Math.max(0, this.stage))
    const phase = TraumaPhaseOf(s)
    if (this.entry.id === "femur-fracture") {
      const seat = this.fractureSeat
      // displacement: full override through the callus phases, easing back
      // to near-anatomical alignment through remodeling (the documented arc)
      const ease = s < 0.8 ? 1 : Math.max(0, 1 - (s - 0.8) / 0.2)
      const offset = 8 * ease
      for (let i = 0; i < this.fragments.length; i++) {
        const frag = this.fragments[i]!
        const dir = i === 0 ? 1 : -1
        frag.visible = seat != null
        if (!seat) continue
        frag.position.set(
          seat.x + dir * offset * 0.5,
          seat.y + (i === 0 ? 11 : -11),
          seat.z + dir * offset * 0.35,
        )
      }
      // the hematoma: a soft red mass through inflammation, fading as the
      // soft callus takes over
      if (this.hematoma) {
        this.hematoma.visible = seat != null && s < 0.3
        if (seat) this.hematoma.position.copy(seat)
        this.mats.hematoma.opacity = 0.85 * Math.max(0.2, 1 - s / 0.3)
        this.hematoma.scale.setScalar(1 - s * 0.4)
      }
      // the callus: absent in inflammation, translucent through the soft
      // phase, bone-colored and shrinking through remodeling
      if (this.callus) {
        this.callus.visible = seat != null && s >= 0.25
        if (seat) this.callus.position.copy(seat)
        const shrink = 1 - Math.max(0, (s - 0.5) / 0.5) * 0.45
        this.callus.scale.set(1.15 * shrink, 1.5 * shrink, 1.15 * shrink)
        if (phase === "soft-callus") {
          this.mats.softCallus.opacity = 0.45
          this.callus.material = this.mats.softCallus
        } else {
          this.mats.hardCallus.opacity = phase === "hard-callus" ? 0.9 : 0.8
          this.callus.material = this.mats.hardCallus
        }
      }
      return
    }
    // the ligament tear: the fiber dashes spread apart with the stage (the
    // fresh tear's fiber ends retract; the gap reads through every phase)
    const from = this.ligFrom
    const to = this.ligTo
    for (let i = 0; i < this.dashes.length; i++) {
      const dash = this.dashes[i]!
      dash.visible = from != null && to != null
      if (!from || !to) continue
      const t = i / (this.dashes.length - 1)
      dash.position.lerpVectors(from, to, t)
      const retraction = (i % 2 === 0 ? 1 : -1) * (0.3 + s * 2.2)
      dash.position.x += retraction
      dash.position.z += retraction * 0.4
      dash.scale.setScalar(1 - s * 0.25)
    }
  }

  /** Move the healing stage (the store's slider) — a pure reposition pass. */
  setStage(stage: number): void {
    this.stage = Math.min(1, Math.max(0, stage))
    this.applyStage()
  }

  rearm(mgr: SceneManager | null): void {
    // seat the pieces at the anchors' live world positions; a missing
    // anchor parks every piece (the honest no-op degradation)
    if (this.entry.id === "femur-fracture") {
      const anchor = mgr?.worldPositionOfSid("femur") ?? null
      this.fractureSeat = anchor
        ? anchor.clone().add(new THREE.Vector3(-19, 0, 0))
        : null
    } else {
      const patella = mgr?.worldPositionOfSid("patella") ?? null
      const tibia = mgr?.worldPositionOfSid("tibia") ?? null
      if (patella && tibia) {
        // the right patellar-ligament span: the right patella's lower pole
        // to the right tibial tuberosity (body space −x = patient right)
        this.ligFrom = patella.clone().add(new THREE.Vector3(-18, -3, 1))
        this.ligTo = tibia.clone().add(new THREE.Vector3(-17, 34, 9))
        // the intact contralateral tube seats at the mirrored span's middle,
        // scaled to the torn span's own length so the pair reads comparable
        if (this.intact) {
          const spanLen = Math.max(this.ligFrom.distanceTo(this.ligTo), 0.5)
          this.intact.position.set(
            -this.ligFrom.x,
            (this.ligFrom.y + this.ligTo.y) / 2,
            (this.ligFrom.z + this.ligTo.z) / 2 - 0.5,
          )
          this.intact.scale.set(1, spanLen / 5.2, 1)
        }
      } else {
        this.ligFrom = null
        this.ligTo = null
      }
    }
    this.applyStage()
    for (const sid of this.entry.sidsToPulse) mgr?.pulse(sid, 1400)
  }

  dispose(): void {
    detachFromScene(this.object3d)
    disposeGeometries(this.object3d)
    for (const mat of Object.values(this.mats)) mat.dispose()
  }
}
