import { useLayoutEffect } from "react"
import { create } from "zustand"

/** The shared layer ladder — the semantic name of every depth class the 3D
 *  body is built from. Layer 0 is the outermost shell; layer 4 is the
 *  visceral core (see three/builders/* and public/data/models.json). The
 *  keys are the ONE unified vocabulary every surface renders verbatim —
 *  the toolbar chips, the tree tiers and the detail chips all read
 *  Skin / Surface / Muscles / Deep / Organs. */
export const LAYER_NAMES = [
  "skin",
  "surface",
  "muscles",
  "deep",
  "organs",
] as const

export interface ViewerState {
  /** deepest layer currently visible (0 skin .. 4 visceral) */
  maxLayer: number
  /** explicit per-layer visibility overrides — a layer listed here is hidden
   *  everywhere it matters: the 3D meshes (SceneManager), the atlas tree and
   *  the explorer rail both filter their rows by it, so the chips and the
   *  lists can never disagree (the bidirectional layer contract, LAY-09) */
  hiddenLayers: number[]
  showLabels: boolean
  isolate: boolean
  autoRotate: boolean
  clip: number // 0..1 across the body height, 1 = no cut
  /** the cross-section axis: axial (transverse, crown-down), coronal
   *  (front→back) or sagittal (side→side) — shared by every 3D surface */
  clipAxis: 'axial' | 'coronal' | 'sagittal'
  /** the living atlas: the heart beats, valves flutter and the pulse wave
   *  travels the welded arterial chains — a study overlay, not sim data */
  living: boolean
  /** PATHOLOGY-01: the staged disease-state overlay on the living atlas —
   *  "none" is the healthy body; atheroma seeds lipid plaques on the
   *  arterial tree; hypertrophy holds the left ventricle enlarged. The
   *  overlay rides every 3D surface and survives scene swaps. */
  pathology: 'none' | 'atheroma' | 'hypertrophy'
  /** PATHOLOGY-02: the severity within the staged disease state (0..1,
   *  default 0.5) — plaque density/size and the ventricular scale
   *  interpolate deterministically, and the stage survives scene swaps
   *  exactly like the kind does. */
  pathologyStage: number
  /** RADIO-3D: the radiodensity (CT-gray) tissue shading — an HU-informed
   *  grayscale ramp over the shared tissue materials. Illustrative CT
   *  alignment, not diagnostic windowing (the UI says exactly that). */
  radiodensityShading: boolean
  /** DEMO-3D: the live demographic proportion profile — adult verbatim,
   *  child/infant the illustrative pediatric rescales. */
  demographicProfile: 'adult' | 'child' | 'infant'
  /** SURG-01: the fascial-plane explorer — when armed, translucent fascia
   *  sheets render over the model and the surgical-corridor panel maps
   *  each dissection plane to the structures it encloses. */
  fascialPlanes: boolean
  /** FETAL-3D: the fetal-circulation shunt animator — when armed, the
   *  ductus arteriosus, foramen ovale and ductus venosus light up with a
   *  live particle flow beside the adult circulation. */
  fetalShunts: boolean
  /** LYMPH-MAP: the lymphatic macro-view — when armed, the node stations
   *  and vessels render beside the active system with the drainage
   *  mapping (which structures drain to which nodal beds). */
  lymphOverlay: boolean
  /** VAR-01: the anatomical-variations toggle — "none" renders the standard
   *  textbook body; each variation id swaps in the documented variant
   *  geometry (absent palmaris longus, arterial branching variants, the
   *  Circle-of-Willis configurations, the cervical/lumbar rib and
   *  os-acromiale skeletal variants, ...). */
  variations: 'none' | 'palmaris-longus-absent' | 'radial-artery-superficial' | 'accessory-renal-artery' | 'situs-inversus' | 'persistent-left-svc' | 'retroaortic-left-renal-vein' | 'bile-duct-variant' | 'willis-fetal-config' | 'willis-pca-hypoplasia' | 'persistent-trigeminal-artery' | 'cervical-rib' | 'lumbar-rib' | 'os-acromiale'
  /** LYMPH-MICRO: the micro-lymphatic capillary sprays — when on, the
   *  lymphatic macro-view adds a deterministic per-station capillary fan
   *  (illustrative capillary density, honestly labelled as such). */
  lymphMicro: boolean
  /** PALP-3D: the palpable-landmark overlay — small ring+dot markers at
   *  fourteen documented surface landmarks (McBurney's point, the sternal
   *  angle, the thyroid notch, ...) riding the anchors of the structures
   *  they name. */
  palpableLandmarks: boolean
  /** ASYM-3D: the natural-asymmetry toggle — the documented population-level
   *  asymmetries (the lower right kidney, the dominant right forearm volume)
   *  rendered as honest per-side scale/offset adjustments on the live meshes.
   *  Illustrative population data, never a patient scan. */
  naturalAsymmetry: boolean
  /** TRAUMA-3D: the staged trauma overlay — "none" is the intact body; the
   *  two staged injuries (the femoral midshaft fracture and the patellar
   *  ligament tear) render beside the live anatomy with the healing arc
   *  driven by the traumaStage slider. */
  traumaOverlay: 'none' | 'femur-fracture' | 'acl-tear'
  /** TRAUMA-3D: the healing stage within the staged injury (0..1, default
   *  0.5) — inflammation → soft callus → hard callus → remodeling, the
   *  documented fracture-healing arc (public/data/physiology/
   *  fracture-healing-phases.json rides the same phases). */
  traumaStage: number
  /** MUSEUM-SCALE: render the historical instruments at their documented
   *  true lengths against a fixed reference rail (the museum page reads
   *  this flag when it builds its dioramas). */
  instrumentTrueScale: boolean
  /** x-ray mode: organ walls render translucent, revealing inner structures */
  xray: boolean
  /** true once X-ray was toggled explicitly anywhere — the x-ray-by-default
   *  preference stops overriding the live state from then on (3D-18) */
  xrayTouched: boolean
  selected: string | null
  hovered: string | null
  /** the modest-first-paint genitalia gate (INIT-01): when true — the
   *  session default — the external-genitalia meshes (penis, scrotum,
   *  testes, epididymis, vulva, vagina; three/sex.ts GENITAL_SIDS) stay
   *  off the whole-body stage, exactly like the Genitals chip was toggled
   *  off. The meshes, pins and tree rows all stay in the system; the chip
   *  (and a live selection) brings them back at any time. */
  genitalsHidden: boolean
  /** true once the genitalia gate was toggled explicitly — from then on the
   *  whole-body / system-focus view defaults never override it (INIT-01,
   *  the same contract as xrayTouched) */
  genitalsTouched: boolean
  /** true once a body-layer chip was toggled explicitly — the per-view
   *  skin defaults stop overriding the layer set from then on (INIT-01) */
  layersTouched: boolean
  /** the 3D surface that currently owns the live selection ("home",
   *  "atlas", "explorer", "physiology") — each surface keeps its OWN
   *  selection history, so an organ picked in the atlas never bleeds into
   *  the home hero or the explorer studio (the per-view history contract) */
  surface: string
  /** the last selection each surface made — restored the moment its surface
   *  becomes active again, so every 3D view resumes its own study point */
  selectionBySurface: Record<string, string | null>
  setMaxLayer: (n: number) => void
  /** toggle one layer of the hiddenLayers override set (LAY-08 / LAY-09) */
  toggleLayer: (n: number) => void
  /** clear every per-layer override — all five depth classes render again */
  clearHiddenLayers: () => void
  /** flip the genitalia gate (INIT-01) — marks the state user-touched so
   *  the per-view defaults never clobber a manual choice */
  toggleGenitals: () => void
  /** apply a skin default for the mounting view (INIT-01) — writes the
   *  hiddenLayers set WITHOUT marking it user-touched; only explicit chip
   *  gestures do that (the applyXrayDefault contract) */
  applySkinDefault: (hidden: boolean) => void
  /** apply a genitalia default for the mounting view (INIT-01) — the same
   *  un-touching write as applySkinDefault */
  applyGenitalsDefault: (hidden: boolean) => void
  setShowLabels: (b: boolean) => void
  setIsolate: (b: boolean) => void
  setAutoRotate: (b: boolean) => void
  setClip: (n: number) => void
  /** switch the cross-section plane axis (axial / coronal / sagittal) */
  setClipAxis: (axis: 'axial' | 'coronal' | 'sagittal') => void
  /** arm/disarm the living-atlas animation (every 3D surface) */
  setLiving: (b: boolean) => void
  /** stage/clear the disease-state overlay (PATHOLOGY-01) with the optional
   *  severity stage (PATHOLOGY-02, 0..1 — the current stage stays when the
   *  kind alone changes) */
  setPathology: (kind: 'none' | 'atheroma' | 'hypertrophy', stage?: number) => void
  /** toggle the radiodensity (CT-gray) tissue shading (RADIO-3D) */
  setRadiodensityShading: (on: boolean) => void
  /** pick the demographic proportion profile (DEMO-3D) */
  setDemographicProfile: (profile: ViewerState['demographicProfile']) => void
  /** arm/disarm the fascial-plane explorer overlay (SURG-01) */
  setFascialPlanes: (b: boolean) => void
  /** arm/disarm the fetal-shunt flow animator (FETAL-3D) */
  setFetalShunts: (b: boolean) => void
  /** arm/disarm the lymphatic macro-view overlay (LYMPH-MAP) */
  setLymphOverlay: (b: boolean) => void
  /** toggle the micro-lymphatic capillary sprays (LYMPH-MICRO) — arms on the
   *  mounted lymphatic macro-view; the layer builds the fans when it flips */
  setLymphMicro: (b: boolean) => void
  /** arm/disarm the palpable-landmark overlay (PALP-3D) */
  setPalpableLandmarks: (b: boolean) => void
  /** arm/disarm the natural-asymmetry overlay (ASYM-3D) */
  setNaturalAsymmetry: (b: boolean) => void
  /** stage/clear the trauma overlay (TRAUMA-3D) with the optional healing
   *  stage (0..1 — the current stage stays when the kind alone changes) */
  setTrauma: (kind: ViewerState['traumaOverlay'], stage?: number) => void
  /** toggle the historical-instrument true-scale render (MUSEUM-SCALE) */
  setInstrumentTrueScale: (b: boolean) => void
  /** select an anatomical variation to stage (VAR-01; "none" = textbook) */
  setVariations: (kind: ViewerState['variations']) => void
  setXray: (b: boolean) => void
  /** apply the x-ray-by-default preference WITHOUT marking the state
   *  user-touched — only explicit setXray calls do that (3D-18) */
  applyXrayDefault: (b: boolean) => void
  /** activate one 3D surface — swaps the live selection to that surface's
   *  own remembered selection (null for a fresh surface) */
  setSurface: (surface: string) => void
  select: (sid: string | null) => void
  hover: (sid: string | null) => void
  reset: () => void
}

export const useViewerStore = create<ViewerState>((set) => ({
  maxLayer: 4,
  // the initial whole-body view opens like the Skin chip was toggled OFF
  // (INIT-01): the depth chips stay live — one click brings the skin shell
  // back. System-focused views (a system route, a lab scene) lift the
  // default again when the user never touched the chips.
  hiddenLayers: [0],
  genitalsHidden: true,
  genitalsTouched: false,
  layersTouched: false,
  // labels are OFF by default — the 3D model opens clean; the toolbar
  // Labels switch turns the persistent pin pool on
  showLabels: false,
  isolate: false,
  autoRotate: false,
  clip: 1,
  clipAxis: 'axial',
  living: false,
  pathology: 'none',
  pathologyStage: 0.5,
  radiodensityShading: false,
  demographicProfile: 'adult',
  fascialPlanes: false,
  fetalShunts: false,
  lymphOverlay: false,
  lymphMicro: false,
  palpableLandmarks: false,
  naturalAsymmetry: false,
  traumaOverlay: 'none',
  traumaStage: 0.5,
  instrumentTrueScale: false,
  variations: 'none',
  xray: false,
  xrayTouched: false,
  selected: null,
  hovered: null,
  // the atlas is the first surface a fresh session renders — the per-surface
  // selection memory starts empty and every surface records its own history
  surface: "atlas",
  selectionBySurface: {},
  setMaxLayer: (n) => set({ maxLayer: n }),
  // toggleLayer flips ONE depth class: hiding the skin (layer 0) while the
  // muscles, skeleton and organs stay visible is the canonical study gesture.
  // Every chip gesture marks the layer set user-touched (INIT-01) so the
  // per-view skin defaults never override a manual choice again.
  toggleLayer: (n) =>
    set((s) => ({
      layersTouched: true,
      hiddenLayers: s.hiddenLayers.includes(n)
        ? s.hiddenLayers.filter((x) => x !== n)
        : [...s.hiddenLayers, n],
    })),
  clearHiddenLayers: () => set({ hiddenLayers: [], layersTouched: true }),
  // the genitalia gate (INIT-01): an explicit flip marks the state
  // user-touched — the mounting-view defaults stop applying from then on
  toggleGenitals: () =>
    set((s) => ({ genitalsTouched: true, genitalsHidden: !s.genitalsHidden })),
  // the per-view default writes — they follow the applyXrayDefault contract
  // (an un-touching application of the view's own default)
  applySkinDefault: (hidden) =>
    set((s) => ({ hiddenLayers: hidden ? [0] : s.hiddenLayers.length > 0 ? [] : s.hiddenLayers })),
  applyGenitalsDefault: (hidden) => set({ genitalsHidden: hidden }),
  setShowLabels: (b) => set({ showLabels: b }),
  setIsolate: (b) => set({ isolate: b }),
  setAutoRotate: (b) => set({ autoRotate: b }),
  setClip: (n) => set({ clip: n }),
  setClipAxis: (axis: 'axial' | 'coronal' | 'sagittal') => set({ clipAxis: axis }),
  setLiving: (b) => set({ living: b }),
  // PATHOLOGY-02: the stage rides with the kind — a kind-only call keeps the
  //  live stage, a stage-only call keeps the live kind, and both reach the
  //  SceneManager together so the staged geometry never lags a frame behind
  setPathology: (kind, stage) =>
    set((s) => ({
      pathology: kind,
      pathologyStage: stage == null ? s.pathologyStage : Math.min(1, Math.max(0, stage)),
    })),
  setRadiodensityShading: (on) => set({ radiodensityShading: on }),
  setDemographicProfile: (profile) => set({ demographicProfile: profile }),
  setFascialPlanes: (b) => set({ fascialPlanes: b }),
  setFetalShunts: (b) => set({ fetalShunts: b }),
  setLymphOverlay: (b) => set({ lymphOverlay: b }),
  setLymphMicro: (b) => set({ lymphMicro: b }),
  setPalpableLandmarks: (b) => set({ palpableLandmarks: b }),
  setNaturalAsymmetry: (b) => set({ naturalAsymmetry: b }),
  // like PATHOLOGY-02: the stage rides with the kind — a kind-only call keeps
  // the live healing stage, a stage-only call keeps the live kind
  setTrauma: (kind, stage) =>
    set((s) => ({
      traumaOverlay: kind,
      traumaStage: stage == null ? s.traumaStage : Math.min(1, Math.max(0, stage)),
    })),
  setInstrumentTrueScale: (b) => set({ instrumentTrueScale: b }),
  setVariations: (kind) => set({ variations: kind }),
  // every explicit toggle marks the state user-touched so other viewers'
  // default applications never clobber a manual choice (3D-18)
  setXray: (b) => set({ xray: b, xrayTouched: true }),
  applyXrayDefault: (b) => set({ xray: b }),
  // activate one 3D surface: the LIVE selection swaps to that surface's own
  // remembered selection — a fresh surface starts clean (null), a surface
  // revisited resumes exactly where its study left off. Only the selection
  // changes; layers, labels and every other preference stay shared.
  setSurface: (surface) =>
    set((s) => {
      if (s.surface === surface) return s
      return { surface, selected: s.selectionBySurface[surface] ?? null }
    }),
  // every selection lands on BOTH the live slot and the ACTIVE surface's
  // memory, so leaving and returning never loses the study point
  select: (sid) =>
    set((s) => ({
      selected: sid,
      selectionBySurface: { ...s.selectionBySurface, [s.surface]: sid },
    })),
  hover: (sid) => set({ hovered: sid }),
  reset: () =>
    // showLabels is deliberately PRESERVED: the atlas calls reset() on every
    // system switch and must not discard the user's label preference (3D-17).
    // xrayTouched is preserved too, so a manual X-ray toggle survives system
    // switches instead of being overridden by the default again (3D-18).
    // hiddenLayers is preserved as well — the body-layer chips are a sticky
    // STUDY preference, not per-route state: navigating between the atlas,
    // the explorer and a system route (or deep-linking a structure from the
    // explorer) must never silently un-hide a depth class the user hid
    // (the bidirectional layer contract, LAY-09 — the reset used to wipe the
    // chips, so a hidden layer's structures came back on the next route).
    set((s) => ({
      maxLayer: 4,
      hiddenLayers: s.hiddenLayers,
      // the INIT-01 gates are sticky study preferences, like the layer set:
      // a system switch must never silently un-hide the genitalia the user
      // chose to keep off stage (or force them off a view the user opened)
      genitalsHidden: s.genitalsHidden,
      genitalsTouched: s.genitalsTouched,
      layersTouched: s.layersTouched,
      showLabels: s.showLabels,
      isolate: false,
      autoRotate: false,
      clip: 1,
      clipAxis: 'axial',
      living: false,
      pathology: 'none',
      pathologyStage: 0.5,
      // RADIO-3D / DEMO-3D are sticky study preferences like the label and
      // layer settings: a system switch must never silently un-gray the
      // tissues or grow the studied body back up to adult proportions
      radiodensityShading: s.radiodensityShading,
      demographicProfile: s.demographicProfile,
      fascialPlanes: false,
      fetalShunts: false,
      lymphOverlay: false,
      lymphMicro: false,
      palpableLandmarks: false,
      naturalAsymmetry: false,
      traumaOverlay: 'none',
      traumaStage: 0.5,
      instrumentTrueScale: s.instrumentTrueScale,
      variations: 'none',
      xray: false,
      xrayTouched: s.xrayTouched,
      selected: null,
      hovered: null,
      // the ACTIVE surface's own memory clears with its live selection — a
      // reset is a deliberate clean slate for the surface that asked for it
      selectionBySurface: { ...s.selectionBySurface, [s.surface]: null },
    })),
}))

/**
 * useSurfaceScope — claim one 3D surface for the calling page. Runs as a
 * LAYOUT effect so the surface swap (and the selection restore it performs)
 * lands BEFORE the page's own passive mount effects — the URL-driven
 * selection syncs in the atlas and the explorer then observe the restored
 * per-surface selection, and a page's picks always record against its OWN
 * surface. Home claims "home" (always clean — never inherits the atlas's
 * pick), the atlas claims "atlas", the explorer "explorer" and the
 * physiology labs "physiology".
 */
export function useSurfaceScope(surface: string) {
  useLayoutEffect(() => {
    useViewerStore.getState().setSurface(surface)
  }, [surface])
}
