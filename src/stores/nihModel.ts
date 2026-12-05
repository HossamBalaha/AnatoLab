import { create } from 'zustand'

/**
 * NIH 3D model-source store — which public-domain NIH 3D specimen the 3D
 * viewport shows, session-wide. `active` holds a 3DPX entry id (e.g.
 * "3DPX-022787") or null for the primary BodyParts3D atlas meshes. The
 * store is intentionally session-only: the atlas route owns the scene, and
 * a reload returns to the atlas meshes (the URL stays canonical).
 *
 * Every viewer that opts in (`Viewer3D nih`) swaps its scene to the active
 * NIH model and back; the viewport toolbar hosts the source switcher.
 */
interface NihModelState {
  /** active 3DPX entry id, or null = the primary atlas (BodyParts3D) */
  active: string | null
  /** increments on every source change so scene effects can re-arm */
  epoch: number
  /** switch to a NIH 3D model (null returns to the atlas meshes) */
  setActive: (id: string | null) => void
}

export const useNihModelStore = create<NihModelState>((set) => ({
  active: null,
  epoch: 0,
  setActive: (id) =>
    set((s) => (s.active === id ? s : { active: id, epoch: s.epoch + 1 })),
}))
