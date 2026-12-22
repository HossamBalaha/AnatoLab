import * as THREE from "three"
import { detachFromScene, type AtlasExtension } from "./atlasExtensions"
import type { SceneManager } from "../scene/SceneManager"

/**
 * naturalAsymmetry.ts — ASYM-3D, the natural-asymmetry overlay.
 *
 * The documented population-level asymmetries of the standard textbook body:
 * the right kidney sitting lower, the dominant-side forearm carrying a
 * little more muscle volume, and the note-level asymmetries the atlas's
 * single meshes cannot express per side (the right liver lobe's dominance,
 * the lungs' three-versus-two lobe count, the gonadal volume differences).
 * Transform entries reach the LIVE meshes per sid through the scene graph
 * the extension's own attachment already sits inside (object3d.parent is
 * the manager's extra group; its parent is the scene root — no private
 * SceneManager state is touched): each mesh keeps a snapshot of its
 * resting scale/position, the asymmetry applies in place (cloning nothing),
 * and the exact snapshot restores on disarm. Illustrative population data,
 * never a patient scan.
 */

/** Whether an entry transforms meshes or only carries a teaching note. */
export type AsymmetryKind = "transform" | "note"

/** One authored population-level asymmetry. */
export interface AsymmetryEntry {
  id: string
  /** the honest teaching note the picker shows (a full i18n key:
   *  atlas.asymmetry.<id>.note) */
  noteKey: string
  /** transform = scale/offset the live meshes; note = data-only (the
   *  atlas models the structure as one mesh, so the asymmetry rides as a
   *  documented fact rather than a per-side geometry change) */
  kind: AsymmetryKind
  /** the atlas structures the entry names (transform entries apply to
   *  every mesh of them; every entry pulses them on arm) — verified sids */
  sids: string[]
  /** which side the transform applies to (the meshes whose world center
   *  sits on that side of the midline; omitted = every mesh) */
  side?: "right" | "left"
  /** the uniform scale factor applied (e.g. 1.04 = +4%) */
  scale?: number
  /** the vertical offset in the atlas's measured millimetres (negative =
   *  lower) */
  offsetYMm?: number
}

/** The five documented population-level asymmetries — every sid verified
 *  against the atlas anatomy data. */
export const ASYMMETRY: AsymmetryEntry[] = [
  {
    // the right hepatic lobe normally dominates the left by volume — the
    // atlas models the liver as ONE mesh (no separate lobe sids exist and
    // none are fabricated), so the dominance rides as an authored note
    id: "liver-lobe-dominance",
    noteKey: "atlas.asymmetry.liver-lobe-dominance.note",
    kind: "note",
    sids: ["liver"],
  },
  {
    // the right kidney sits roughly 1–1.5 cm lower than the left (the
    // liver's right-lobe push) — a real per-side transform: the meshes on
    // the patient-right side slide down by the documented offset
    id: "kidney-height",
    noteKey: "atlas.asymmetry.kidney-height.note",
    kind: "transform",
    sids: ["kidney"],
    side: "right",
    offsetYMm: -10,
  },
  {
    // the right lung carries three lobes against the left's two (the heart's
    // notch) — the atlas carries the right-middle-lobe as its own structure,
    // so the count asymmetry rides as a data-only note
    id: "right-middle-lobe",
    noteKey: "atlas.asymmetry.right-middle-lobe.note",
    kind: "note",
    sids: ["right-middle-lobe", "lungs"],
  },
  {
    // gonadal asymmetry — the right testis commonly sits higher and the
    // volumes differ side to side; the ovaries differ likewise. The atlas
    // meshes are symmetric, so the fact rides as a note
    id: "gonadal-volume",
    noteKey: "atlas.asymmetry.gonadal-volume.note",
    kind: "note",
    sids: ["testes", "ovaries"],
  },
  {
    // the dominant-side forearm carries a little more muscle volume — a real
    // per-side transform (+4% on the patient-right side; handedness is
    // simplified to the right side, the population majority)
    id: "dominant-forearm",
    noteKey: "atlas.asymmetry.dominant-forearm.note",
    kind: "transform",
    sids: ["brachioradialis", "flexor-carpi-radialis", "extensor-carpi-radialis"],
    side: "right",
    scale: 1.04,
  },
]

/** The honest picker data the UI reads (the components translate the keys). */
export function GetAsymmetryInfo(): AsymmetryEntry[] {
  return ASYMMETRY
}

/** The per-mesh resting snapshot an applied asymmetry restores on disarm. */
interface MeshSnapshot {
  scale: THREE.Vector3
  position: THREE.Vector3
}

/** The natural-asymmetry overlay extension: transform entries apply their
 *  per-side scale/offset to the live meshes (snapshots restore them), and
 *  every entry pulses its structures on arm. Degrades to a no-op on scenes
 *  that carry none of the sids. */
export class NaturalAsymmetryExtension implements AtlasExtension {
  readonly object3d = new THREE.Group()
  /** the meshes this arm touched → their exact resting snapshots */
  private applied = new Map<THREE.Object3D, MeshSnapshot>()

  constructor() {
    this.object3d.name = "al-natural-asymmetry"
  }

  /** The scene root the extra group sits inside — object3d.parent is the
   *  manager's own extra group (mgr.attach) and its parent is the live
   *  scene root, so the live built meshes are reachable without touching
   *  any private manager state. Null until the host attaches the object. */
  private sceneRoot(): THREE.Object3D | null {
    const extra = this.object3d.parent
    if (!extra) return null
    return extra.parent ?? null
  }

  /** Restore every snapshot whose mesh is still connected to a scene (a
   *  scene swap between arms drops dead meshes — their entry is skipped
   *  harmlessly) and clear the ledger. */
  private restore(): void {
    for (const [mesh, snap] of this.applied) {
      if (mesh.parent == null) continue
      mesh.scale.copy(snap.scale)
      mesh.position.copy(snap.position)
    }
    this.applied.clear()
  }

  rearm(mgr: SceneManager | null): void {
    // a scene swap may have carried the old transforms' meshes away —
    // restore whatever is still live, then re-apply to the fresh meshes
    this.restore()
    const root = this.sceneRoot()
    if (!root) return
    const world = new THREE.Vector3()
    for (const entry of ASYMMETRY) {
      if (entry.kind !== "transform") continue
      const wanted = new Set(entry.sids)
      root.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (!mesh.isMesh) return
        const sid = mesh.userData?.sid
        if (typeof sid !== "string" || !wanted.has(sid)) return
        // per-side selection: the mesh's world center against the midline
        // (body space: +x = patient left, so the patient RIGHT is x < 0)
        if (entry.side) {
          mesh.updateWorldMatrix(true, false)
          mesh.getWorldPosition(world)
          const isRight = world.x < 0
          if ((entry.side === "right") !== isRight) return
        }
        if (this.applied.has(mesh)) return
        this.applied.set(mesh, { scale: mesh.scale.clone(), position: mesh.position.clone() })
        if (entry.scale != null) mesh.scale.multiplyScalar(entry.scale)
        if (entry.offsetYMm != null) mesh.position.y += entry.offsetYMm
      })
      // every entry (transforms and notes alike) pulses its structures —
      // the arm gesture lands the reader on the story's anatomy
      for (const sid of entry.sids) mgr?.pulse(sid, 1100)
    }
  }

  dispose(): void {
    // restore the textbook meshes FIRST — the host calls dispose while the
    // manager is still live, so the exact snapshots can go back
    this.restore()
    detachFromScene(this.object3d)
  }
}
