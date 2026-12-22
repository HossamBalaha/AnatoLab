import { useEffect, useRef, useSyncExternalStore } from "react"
import { useTranslation } from "react-i18next"
import { useViewerStore } from "@/stores/viewer"
import { useThemeStore } from "@/stores/theme"
import type { SystemId } from "@/lib/utils"
import type { SceneManager } from "@/three/scene/SceneManager"
import {
  getExtensionBusSnapshot,
  subscribeExtensionBus,
} from "@/three/extensions/atlasExtensions"
import { FascialPlanesExtension } from "@/three/extensions/fascialPlanes"
import { FetalShuntsExtension } from "@/three/extensions/fetalShunts"
import { VariationExtension } from "@/three/extensions/variations"
import { LymphOverlayExtension } from "@/three/extensions/lymphMapping"
import { PalpableLandmarksExtension, getLandmarkBusSnapshot, subscribeLandmarkBus } from "@/three/extensions/palpableLandmarks"
import { NaturalAsymmetryExtension } from "@/three/extensions/naturalAsymmetry"
import { TraumaOverlaysExtension } from "@/three/extensions/traumaOverlays"
import { ERRATA_CAPTURE_EVENT, SetCapturedMeshPosition } from "@/lib/errata"

/**
 * AtlasExtensionLayer — the React host of every atlas 3D overlay extension
 * (SURG-01 fascial planes · FETAL-3D fetal shunts · VAR-01 variations ·
 * LYMPH-MAP lymphatic macro-view + its micro-capillary pass · PALP-3D
 * palpable landmarks · ASYM-3D natural asymmetry · TRAUMA-3D staged
 * trauma, plus the errata tool's mesh-position capture listener).
 *
 * It renders NO canvas of its own: each armed extension's object3d is
 * attached to the live SceneManager's extra group (mgr.attach), ticked by
 * this layer's own rAF loop only while something is attached (decorative
 * motion pauses under reduce-motion), and re-armed whenever the live scene
 * changes (a system switch re-runs the effects; a background scene swap —
 * the real-mesh upgrade — is caught by the cheap occupancy fingerprint poll
 * below). The only DOM it owns is an sr-only status line.
 */

/** A cheap fingerprint of the manager's live scene — the occupied depth
 *  classes move on every scene swap (system switches, real-mesh upgrades,
 *  specimen round-trips); an unchanged print means the body-space overlays
 *  cannot have gone stale. */
function sceneFingerprint(mgr: SceneManager): string {
  return `${[...mgr.getLayerOccupancy()].sort((a, b) => a - b).join(",")}|${mgr.isXray() ? 1 : 0}`
}

export function AtlasExtensionLayer({
  mgr,
  system,
}: {
  mgr: SceneManager | null
  /** the active anatomical system — drives the lymphatic drainage focus */
  system: SystemId | null
}) {
  const { t } = useTranslation()
  const fascialPlanes = useViewerStore((s) => s.fascialPlanes)
  const fetalShunts = useViewerStore((s) => s.fetalShunts)
  const lymphOverlay = useViewerStore((s) => s.lymphOverlay)
  const lymphMicro = useViewerStore((s) => s.lymphMicro)
  const palpableLandmarks = useViewerStore((s) => s.palpableLandmarks)
  const naturalAsymmetry = useViewerStore((s) => s.naturalAsymmetry)
  const traumaOverlay = useViewerStore((s) => s.traumaOverlay)
  const traumaStage = useViewerStore((s) => s.traumaStage)
  const variations = useViewerStore((s) => s.variations)
  const reduceMotion = useThemeStore((s) => s.reduceMotion)

  // the mounted extensions — refs so the rAF loop and the re-arm passes
  // always read the live instances without re-subscribing
  const fascialRef = useRef<FascialPlanesExtension | null>(null)
  const fetalRef = useRef<FetalShuntsExtension | null>(null)
  const variationRef = useRef<VariationExtension | null>(null)
  const lymphRef = useRef<LymphOverlayExtension | null>(null)
  const palpableRef = useRef<PalpableLandmarksExtension | null>(null)
  const asymmetryRef = useRef<NaturalAsymmetryExtension | null>(null)
  const traumaRef = useRef<TraumaOverlaysExtension | null>(null)

  // the shared fascial-plane selection (the toolbar popover writes it)
  const bus = useSyncExternalStore(subscribeExtensionBus, getExtensionBusSnapshot)
  // its latest value for the arm pass below (the selection made while the
  // overlay was off still lands the moment the sheets mount)
  const busRef = useRef(bus)
  busRef.current = bus
  // the shared palpable-landmark selection (the same pattern)
  const landmarkBus = useSyncExternalStore(subscribeLandmarkBus, getLandmarkBusSnapshot)
  const landmarkBusRef = useRef(landmarkBus)
  landmarkBusRef.current = landmarkBus
  // the latest store flags the mount passes read (the same never-resubscribe
  // pattern as the bus refs — a micro flip or a stage drag re-runs the small
  // dedicated pass below instead of remounting the whole overlay)
  const lymphMicroRef = useRef(lymphMicro)
  lymphMicroRef.current = lymphMicro
  const traumaStageRef = useRef(traumaStage)
  traumaStageRef.current = traumaStage

  /* ——— SURG-01: the fascial-plane explorer ——— */
  useEffect(() => {
    if (!fascialPlanes || !mgr) return
    const ext = new FascialPlanesExtension()
    fascialRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    // the live selection (a plane picked while the overlay was off) lands
    // the moment the sheets mount
    ext.selectPlane(busRef.current.plane)
    return () => {
      ext.dispose()
      fascialRef.current = null
    }
  }, [fascialPlanes, mgr])

  // the plane selection flows into the mounted overlay
  useEffect(() => {
    fascialRef.current?.selectPlane(bus.plane)
  }, [bus.plane, fascialPlanes, mgr])

  /* ——— FETAL-3D: the fetal-shunt animator ——— */
  useEffect(() => {
    if (!fetalShunts || !mgr) return
    const ext = new FetalShuntsExtension()
    fetalRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    return () => {
      ext.dispose()
      fetalRef.current = null
    }
  }, [fetalShunts, mgr])

  // the reduced-motion contract applies LIVE — the trains park and resume
  // with the preference, and a parked train still places its beads once so
  // the static overlay reads as a frozen circuit, not an empty route
  useEffect(() => {
    const ext = fetalRef.current
    if (!ext) return
    ext.setStatic(reduceMotion)
    if (reduceMotion) ext.update(0)
  }, [reduceMotion, fetalShunts, mgr])

  // the decorative tick — the layer's own rAF loop, running ONLY while the
  // particle overlay is armed and motion is allowed
  useEffect(() => {
    if (!fetalShunts || !mgr || reduceMotion) return
    let raf = 0
    let last = performance.now()
    const tick = () => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      fetalRef.current?.update(dt)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [fetalShunts, mgr, reduceMotion])

  /* ——— VAR-01: the anatomical variation ——— */
  useEffect(() => {
    if (variations === "none" || !mgr) return
    const ext = new VariationExtension(variations, mgr)
    variationRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    return () => {
      // restore the textbook body first — the hidden-sid set must go back
      // while the manager is still reachable
      ext.restoreHidden(mgr)
      ext.dispose()
      variationRef.current = null
    }
  }, [variations, mgr])

  /* ——— LYMPH-MAP: the lymphatic macro-view ——— */
  useEffect(() => {
    if (!lymphOverlay || !mgr) return
    const ext = new LymphOverlayExtension()
    lymphRef.current = ext
    mgr.attach(ext.object3d)
    ext.setSystemFocus(system)
    // a micro pass switched on while the overlay was off arms the moment
    // the stations mount (the latest value via the ref — flips re-run only
    // the dedicated setMicro pass below)
    ext.setMicro(lymphMicroRef.current)
    ext.rearm()
    return () => {
      ext.dispose()
      lymphRef.current = null
    }
  }, [lymphOverlay, mgr, system])

  // the drainage focus follows the active system (the arm effect above
  // re-runs with it — this pass also covers the in-place focus updates
  // while the overlay itself stays mounted)
  useEffect(() => {
    lymphRef.current?.setSystemFocus(system)
  }, [system, lymphOverlay, mgr])

  // LYMPH-MICRO — the capillary sprays flip live, mounted or not
  useEffect(() => {
    lymphRef.current?.setMicro(lymphMicro)
  }, [lymphMicro, lymphOverlay, mgr])

  /* ——— PALP-3D: the palpable-landmark overlay ——— */
  useEffect(() => {
    if (!palpableLandmarks || !mgr) return
    const ext = new PalpableLandmarksExtension()
    palpableRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    ext.selectLandmark(landmarkBusRef.current.landmark)
    return () => {
      ext.dispose()
      palpableRef.current = null
    }
  }, [palpableLandmarks, mgr])

  // the landmark selection flows into the mounted overlay
  useEffect(() => {
    palpableRef.current?.selectLandmark(landmarkBus.landmark)
  }, [landmarkBus.landmark, palpableLandmarks, mgr])

  /* ——— ASYM-3D: the natural-asymmetry overlay ——— */
  useEffect(() => {
    if (!naturalAsymmetry || !mgr) return
    const ext = new NaturalAsymmetryExtension()
    asymmetryRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    return () => {
      // the textbook meshes restore FIRST — dispose() replays the exact
      // resting snapshots while the manager is still reachable
      ext.dispose()
      asymmetryRef.current = null
    }
  }, [naturalAsymmetry, mgr])

  /* ——— TRAUMA-3D: the staged trauma overlay ——— */
  useEffect(() => {
    if (traumaOverlay === "none" || !mgr) return
    const ext = new TraumaOverlaysExtension(traumaOverlay, traumaStageRef.current)
    traumaRef.current = ext
    mgr.attach(ext.object3d)
    ext.rearm(mgr)
    return () => {
      ext.dispose()
      traumaRef.current = null
    }
  }, [traumaOverlay, mgr])

  // the healing stage moves without a remount — the same meshes reposition
  useEffect(() => {
    traumaRef.current?.setStage(traumaStage)
  }, [traumaStage, traumaOverlay, mgr])

  /* ——— ERRATA-01: the mesh-position capture listener —————————————————
   * The errata dialog dispatches the al-errata-capture event; this layer
   * answers synchronously with the selected mesh's world position through
   * the manager's own anchor resolver (null when nothing live is picked). */
  useEffect(() => {
    const onCapture = () => {
      const sid = useViewerStore.getState().selected
      const pos = sid && mgr ? mgr.worldPositionOfSid(sid) : null
      SetCapturedMeshPosition(pos ? { x: pos.x, y: pos.y, z: pos.z } : null)
    }
    window.addEventListener(ERRATA_CAPTURE_EVENT, onCapture)
    return () => window.removeEventListener(ERRATA_CAPTURE_EVENT, onCapture)
  }, [mgr])

  /* ——— the scene-swap heal —————————————————————————————————
   * The manager keeps extra-group objects across scene swaps, but the
   * highlights and pulses an extension landed died with the outgoing
   * meshes. A 2-second fingerprint poll catches the swaps that do not
   * re-render this layer (the background real-mesh upgrade); each change
   * re-arms every mounted extension. */
  useEffect(() => {
    if (!mgr) return
    let print = sceneFingerprint(mgr)
    const id = window.setInterval(() => {
      if (document.hidden) return
      const next = sceneFingerprint(mgr)
      if (next === print) return
      print = next
      fascialRef.current?.rearm(mgr)
      fetalRef.current?.rearm(mgr)
      variationRef.current?.rearm(mgr)
      lymphRef.current?.rearm()
      palpableRef.current?.rearm(mgr)
      asymmetryRef.current?.rearm(mgr)
      traumaRef.current?.rearm(mgr)
    }, 2000)
    return () => window.clearInterval(id)
  }, [mgr])

  // the sr-only status line — screen readers hear what is armed
  const armed: string[] = []
  if (fascialPlanes) armed.push(t("atlas.fascialLabel"))
  if (fetalShunts) armed.push(t("atlas.fetalShuntsLabel"))
  if (lymphOverlay) armed.push(t("atlas.lymphMapLabel"))
  if (lymphOverlay && lymphMicro) armed.push(t("atlas.lymphMicroLabel"))
  if (palpableLandmarks) armed.push(t("atlas.palpableLabel"))
  if (naturalAsymmetry) armed.push(t("atlas.asymmetryLabel"))
  if (traumaOverlay !== "none") armed.push(t(`atlas.traumaStates.${traumaOverlay}`))
  if (variations !== "none") armed.push(t(`atlas.variationStates.${variations}`))
  const status = armed.length > 0 ? t("atlas.extStatusArmed", { list: armed.join(", ") }) : t("atlas.extStatusIdle")

  return (
    <span className="sr-only" role="status" aria-live="polite">
      {status}
      {fetalShunts && reduceMotion ? ` ${t("atlas.fetalShuntsStatic")}` : ""}
    </span>
  )
}
