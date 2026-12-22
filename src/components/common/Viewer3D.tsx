import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Headset, Loader2, MonitorOff, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import type * as THREE from 'three'
import { useThemeStore } from '@/stores/theme'
import { useViewerStore } from '@/stores/viewer'
import { LoadingKeys, useLoadingStore } from '@/stores/LoadingStore'
import { SkeletonCanvas, useLoadGate } from '@/components/common/skeleton/SkeletonLoader'
import { SceneManager, type SceneEvents, type SceneRendererFactory } from '@/three/scene/SceneManager'
import { loadFemaleRealSupplement } from '@/three/loaders/femaleReal'
import { setColorblind, setRadiodensityShading } from '@/three/materials'
import { customLabelEntries, useCustomLabelStore } from '@/stores/customLabels'
import type { BuiltScene } from '@/three/builders/base'
import { DiagramCard } from '@/components/common/DiagramCard'
import { FigureViewer, type FigureMeta } from '@/components/common/FigureViewer'
import { loadRealBody, loadRealSystem } from '@/three/loaders/bodyparts'
import { loadNihScene, nihModelById } from '@/three/loaders/nih'
import { useNihModelStore } from '@/stores/nihModel'
import { ageAllowsSensitive, systemAllowedByAge, useAgeGateStore } from '@/stores/ageGate'
import { sceneGatedByAge } from '@/three/sensitiveFilter'
import { buildFemaleSupplement } from '@/three/builders/FemaleSupplement'
import { SYSTEMS, whenPageSettled } from '@/lib/utils'
import { webglSupported } from '@/lib/webgl'
import { logError } from '@/lib/errorLog'
import { cn } from '@/lib/utils'
import { StructureExplorer, markViewerActive } from '@/components/common/StructureExplorer'
import { armGazeFromPrefs, startGazeOrbitNudge } from '@/lib/eyeTracking'

/**
 * Viewer3D — mounts a SceneManager into a host element and binds it to the
 * global viewer store (layers, isolate, clip, labels, auto-rotate, theme).
 * Parents get the manager via onReady for focus/pulse/screenshot calls.
 *
 * When WebGL is unavailable (blocked GPU, missing driver, RDP session) or
 * the renderer fails to start, the viewer degrades to a guidance card —
 * optionally showing the system's 2D diagram — instead of taking the
 * whole app down with it.
 */

/** Tag a freshly built procedural scene so SceneManager releases its
 *  geometry on the next swap — real-mesh scenes stay untagged because the
 *  GLB caches and the supplement cache reuse their geometry verbatim (3D-02). */
function markProceduralBuilt(built: BuiltScene): BuiltScene {
  built.group.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (mesh.isMesh) {
      mesh.userData.procedural = true
    }
  })
  return built
}

/** The female supplement is built once per page load and reused — every
 *  scene attach re-fits the same group instead of rebuilding its geometry
 *  from scratch (3D-15). */
let femaleSupplementCache: ReturnType<typeof buildFemaleSupplement> | null = null
function sharedFemaleSupplement(): ReturnType<typeof buildFemaleSupplement> {
  femaleSupplementCache ??= buildFemaleSupplement()
  return femaleSupplementCache
}

function startSceneManager(
  host: HTMLDivElement,
  events: SceneEvents,
  nameOf: ((sid: string) => string) | undefined,
  build: () => BuiltScene,
  rendererFactory?: SceneRendererFactory,
): SceneManager | null {
  let m: SceneManager | null = null
  try {
    // the optional factory swaps the backend (WebGL tiers here, WebGPU via
    // src/three/webgpu.ts when the opt-in renderer is on)
    m = new SceneManager(host, events, rendererFactory)
    if (nameOf) m.setNameResolver(nameOf)
    // seed the stored body-model preference BEFORE the first scene attaches:
    // the manager's own default is 'both', so a whole-body build under a
    // stored 'male' preference used to pay the full female-body clone (a
    // deep geometry copy + per-vertex warp of the whole figure — a multi-
    // second main-thread freeze) only for setSexMode('male') to drop her a
    // beat later. Seeding first keeps the clone a both/female-only cost.
    m.setPreferredSexMode(useThemeStore.getState().bodyModel)
    m.setScene(markProceduralBuilt(build()))
    return m
  } catch (err) {
    try {
      m?.dispose()
    } catch {
      /* partially initialized — nothing more to release */
    }
    console.error('[anatolab] 3D renderer could not start:', err)
    return null
  }
}

export function Viewer3D({
  build,
  onReady,
  onPick,
  onHover,
  nameOf,
  className,
  interactive = true,
  fallbackDiagram,
  fallbackFigure,
  realFor,
  realBody,
  labels,
  nih,
}: {
  build: () => BuiltScene
  onReady?: (m: SceneManager) => void
  onPick?: (sid: string | null) => void
  onHover?: (sid: string | null) => void
  nameOf?: (sid: string) => string
  className?: string
  interactive?: boolean
  /** 2D diagram shown in the fallback when WebGL is unavailable */
  fallbackDiagram?: string
  /** real openly-licensed figure (Gray 1918 etc.) shown in the fallback —
   *  takes precedence over the schematic diagram when available */
  fallbackFigure?: FigureMeta
  /** system id — when set, upgrades the procedural scene to the real-mesh
   *  GLB (BodyParts3D) as soon as it loads; procedural stays as fallback */
  realFor?: string
  /** when true, loads ALL systems' real meshes merged (whole-body browsing) */
  realBody?: boolean
  /** label visibility override: `false` forces labels OFF regardless of the
   *  viewer store (quiz answer-hiding), `true` forces them ON (guided
   *  narration), `undefined` follows the shared toolbar toggle */
  labels?: boolean
  /** opt into the NIH 3D model-source switcher: when set, this viewer swaps
   *  its scene to the public-domain NIH specimen picked in the toolbar
   *  (the atlas viewport), and back to the atlas meshes on clear */
  nih?: boolean
}) {
  const host = useRef<HTMLDivElement>(null)
  const mgr = useRef<SceneManager | null>(null)
  const { t } = useTranslation()
  const theme = useThemeStore((s) => s.scheme)
  const colorblind = useThemeStore((s) => s.colorblind)
  const bodyModel = useThemeStore((s) => s.bodyModel)
  const renderQuality = useThemeStore((s) => s.renderQuality)
  const cameraSpeed = useThemeStore((s) => s.cameraSpeed)
  const focusFlight = useThemeStore((s) => s.focusFlight)
  const organOpacity = useThemeStore((s) => s.organOpacity)
  const xrayByDefault = useThemeStore((s) => s.xrayByDefault)
  const [supported] = useState(webglSupported)
  const [glBroken, setGlBroken] = useState(false)
  // WebGL context lost mid-session (GPU driver reset, device sleep, too many
  // contexts): the manager stops its loop — an affordance overlay replaces
  // the silent frozen-canvas freeze (the error is breadcrumbed locally too).
  // AUTO-RECOVERY: a lost context does not force a page reload — after a
  // short grace window (the GPU process restart) the viewer remounts a
  // FRESH SceneManager (a new WebGL context) and re-applies the same scene
  // (glEpoch bumps the mount effect's key). Only when the recovery itself
  // fails twice does the manual-reload overlay stay up.
  const [contextLost, setContextLost] = useState(false)
  const [glEpoch, setGlEpoch] = useState(0)
  const glRetriesRef = useRef(0)
  // WEBXR-01: the VR handoff — silent feature detection (the button only
  // appears when the device reports immersive-vr support) + the live flag
  const [vrSupported, setVrSupported] = useState(false)
  const [inXR, setInXR] = useState(false)
  // WEBGPU-01: the optional WebGPU renderer backend. The backend module
  // loads behind a dynamic import (the heavy three/webgpu bundle never
  // enters a page without the opt-in); once the factory arrives the viewer
  // remounts itself ONCE with it in hand — the same fresh-manager recovery
  // the context-loss path already runs. The pref + module caches make
  // repeated mounts cheap.
  const useWebgpu = useThemeStore((s) => s.useWebgpu)
  const gazeControl = useThemeStore((s) => s.gazeControl)
  const [webgpuFactory, setWebgpuFactory] = useState<SceneRendererFactory | null>(null)
  const webgpuFactoryRef = useRef<SceneRendererFactory | null>(null)
  webgpuFactoryRef.current = webgpuFactory
  // the NIH 3D model-source switcher (atlas viewport opts in): the active
  // specimen id, re-arm epoch, and whether this viewer follows the store
  const nihActive = useNihModelStore((s) => (nih ? s.active : null))
  const nihEpoch = useNihModelStore((s) => s.epoch)
  const nihRef = useRef({ active: nihActive })
  nihRef.current.active = nihActive
  // brief "swapping model" badge while the 3D body is exchanged or upgraded
  const [swapping, setSwapping] = useState(false)
  // true while a real-mesh upgrade REPLACES the live template — the badge
  // reads "upgrading" instead of "loading" for that exchange
  const [upgrading, setUpgrading] = useState(false)
  // the model reveal choreography — the canvas fades in once a scene is ready
  const [modelReady, setModelReady] = useState(false)
  // the skeleton choreography: the pane is skeleton-owned from the FIRST
  // paint of a pending real load (SKL-01 synchronous re-arm) and the reveal
  // honors a 300 ms minimum hold with a crossfade — skeleton out / canvas in.
  // The contract the user specified: while ANY real model (system GLB, the
  // whole-body sweep or a runtime NIH specimen) is still downloading, the
  // skeleton OWNS the pane — the previous/procedural model stays dismissed
  // (opacity 0) until the requested model is actually ready, then it loads
  // in. The workspace UI around it reveals first (its own content gate), so
  // the page reads as two parts: the overall view without the model, then
  // the model. Only a load FAILURE hands the pane to the procedural template
  // as the graceful fallback with the retry chip riding above it.
  const [skeletonLive, setSkeletonLive] = useState(true)
  const [skeletonFading, setSkeletonFading] = useState(false)
  const skeletonShownAt = useRef<number | null>(null)

  // the loading-store key for the current real-mesh load (system or body)
  const loadKey = realBody ? LoadingKeys.model3d("body") : LoadingKeys.model3d(realFor ?? "none")
  // gate API drives the 3D skeleton canvas (phase, progress, retry)
  const gate = useLoadGate(loadKey)

  // stamp the skeleton's first paint exactly once per episode — during
  // render so the minimum hold measures the true visual start (the same
  // contract SkeletonGate follows).
  if (skeletonLive && skeletonShownAt.current == null) {
    skeletonShownAt.current = performance.now()
  }

  // the pending-real contract: a system GLB, the whole-body sweep or a live
  // NIH specimen means the pane waits for a REAL model before anything shows
  const pendingReal = realFor != null || realBody != null || nihActive != null

  // synchronous re-arm (SKL-01): a fresh loading episode arriving while the
  // skeleton rests must cover the pane on THIS paint — a system switch, a
  // model-source pick or a retry re-arms the skeleton (and dismisses the
  // current model) before any content frame can flash. Derived from the
  // pending-real contract alone (not the gate phase) so the very first render
  // of a pending viewer — and the render a specimen lands on — both own the
  // pane immediately; the old scene can never flash through.
  if (pendingReal && !modelReady && !skeletonLive) {
    skeletonShownAt.current = performance.now()
    setSkeletonLive(true)
    setSkeletonFading(false)
  }

  const maxLayer = useViewerStore((s) => s.maxLayer)
  const hiddenLayers = useViewerStore((s) => s.hiddenLayers)
  // whether the hidden-layer set came from the user's own chip gesture (a
  // view's own default, like the whole-body skin-off, must not hold a live
  // selection invisible — see SceneManager.setHiddenLayers)
  const layersTouched = useViewerStore((s) => s.layersTouched)
  const genitalsHidden = useViewerStore((s) => s.genitalsHidden)
  const isolate = useViewerStore((s) => s.isolate)
  const clip = useViewerStore((s) => s.clip)
  const clipAxis = useViewerStore((s) => s.clipAxis)
  const living = useViewerStore((s) => s.living)
  const pathology = useViewerStore((s) => s.pathology)
  const pathologyStage = useViewerStore((s) => s.pathologyStage)
  const radiodensityShading = useViewerStore((s) => s.radiodensityShading)
  const demographicProfile = useViewerStore((s) => s.demographicProfile)
  // CUST-LBL: the persisted user labels + their master switch — fed to the
  // manager below; the manager itself re-anchors the list on scene swaps
  const userLabels = useCustomLabelStore((s) => s.labels)
  const userLabelsEnabled = useCustomLabelStore((s) => s.enabled)
  const autoRotate = useViewerStore((s) => s.autoRotate)
  const selected = useViewerStore((s) => s.selected)
  const hovered = useViewerStore((s) => s.hovered)
  const showLabels = useViewerStore((s) => s.showLabels)
  const xray = useViewerStore((s) => s.xray)
  const setXray = useViewerStore((s) => s.setXray)
  const localRef = useRef({ onPick, onHover })
  // the interactive guard mirrored into a ref — the once-only mount effect's
  // hover handler must read the freshest value (3D-26)
  const interactiveRef = useRef(interactive)
  const layerRef = useRef({ maxLayer, hiddenLayers, genitalsHidden, isolate, clip, autoRotate, selected, showLabels, xray, labels, layersTouched })
  const themeRef = useRef(theme)
  const bodyModelRef = useRef(bodyModel)
  // The real-mesh targets tracked through refs so the mount effect can read
  // the freshest values without re-running the once-only mount choreography.
  const realForRef = useRef(realFor)
  realForRef.current = realFor
  const realBodyRef = useRef(realBody)
  realBodyRef.current = realBody

  localRef.current = { onPick, onHover }
  layerRef.current.labels = labels
  themeRef.current = theme
  bodyModelRef.current = bodyModel
  interactiveRef.current = interactive
  layerRef.current = { maxLayer, hiddenLayers, genitalsHidden, isolate, clip, autoRotate, selected, showLabels, xray, labels, layersTouched }

  /** The reveal choreography shared by every load path (SKL timing): the
   *  requested model is READY — flip the pane to revealed, then honor the
   *  300 ms minimum skeleton hold measured from the skeleton's FIRST paint
   *  and crossfade (skeleton fades out over 300 ms while the canvas fades
   *  in), so a cached GLB never flashes the skeleton for a single frame and
   *  a slow one never pops the model out from behind the skeleton. Called
   *  ONLY once real geometry has actually landed — never mid-download: the
   *  skeleton owns the pane until the model is ready (the user's loading
   *  contract — hide/dismiss the current model, skeleton until the next
   *  model is ready, then load it in). */
  const revealRealModel = () => {
    const shownAt = skeletonShownAt.current
    const hold = shownAt == null ? 0 : Math.max(0, 300 - (performance.now() - shownAt))
    if (hold === 0) {
      // the minimum hold already elapsed while the mesh streamed — fade out
      // the skeleton immediately while the canvas fades in beneath it.
      setSkeletonFading(true)
      setModelReady(true)
      window.setTimeout(() => {
        setSkeletonLive(false)
        setSkeletonFading(false)
      }, 300)
      return
    }
    // hold the skeleton for the remaining minimum, then crossfade.
    window.setTimeout(() => {
      setSkeletonFading(true)
      setModelReady(true)
      window.setTimeout(() => {
        setSkeletonLive(false)
        setSkeletonFading(false)
      }, 300)
    }, hold)
  }

  /** A brief shimmer over the live view while a fresh real scene takes the
   *  stage — the content exchange reads as an upgrade, not a blank flip. */
  const shimmerSwap = () => {
    setUpgrading(true)
    setSwapping(true)
    window.setTimeout(() => {
      setSwapping(false)
      setUpgrading(false)
    }, 420)
  }

  /** Retire the skeleton immediately — the failure path reveals the
   *  procedural fallback instead, with the retry chip riding above it. */
  const dropSkeleton = () => {
    skeletonShownAt.current = null
    setSkeletonLive(false)
    setSkeletonFading(false)
  }

  // ——— INIT-01: the initial whole-body view contract ——————————————————
  // The FIRST whole-body view a session renders (the home hero, the atlas
  // whole-body overview, the explorer studio) opens exactly like the Skin
  // chip and the Genitals chip were toggled OFF: everything else is on
  // stage, the skin shell and the external genitalia wait behind their
  // chips (one click brings either back; a live selection forces through
  // too). A SYSTEM-FOCUSED view (a system route, a lab scene, a quiz
  // stage) lifts both defaults so the focused system's own subject is
  // always visible — a skin-system or reproductive-system study view must
  // never open with its subject hidden. Both writes are pure view-start
  // defaults: the moment the user touches either chip (layersTouched /
  // genitalsTouched) the defaults stop applying for the session — the
  // exact applyXrayDefault / xrayTouched contract.
  useEffect(() => {
    const v = useViewerStore.getState()
    if (realBody) {
      if (!v.layersTouched) v.applySkinDefault(true)
      if (!v.genitalsTouched) v.applyGenitalsDefault(true)
    } else if (realFor != null) {
      if (!v.layersTouched) v.applySkinDefault(false)
      if (!v.genitalsTouched) v.applyGenitalsDefault(false)
    }
  }, [realBody, realFor])

  // mount once
  useEffect(() => {
    if (!host.current || !supported) return
    // A11Y: this viewer is a live 3D surface — the structure explorer's
    // launcher and the gaze behaviors read this liveness on boot
    markViewerActive(true)
    armGazeFromPrefs()
    const m = startSceneManager(
      host.current,
      {
        onPick: (sid) => localRef.current.onPick?.(sid),
        onHover: (sid) => {
          localRef.current.onHover?.(sid)
          // mirror scene hover into the global viewer store — only the
          // atlas-interactive viewer writes, mirroring the setHover effect
          // guard below (3D-26)
          if (interactiveRef.current) {
            useViewerStore.getState().hover(sid)
          }
        },
        onLabelClick: (sid) => localRef.current.onPick?.(sid),
        onContextLost: () => {
          logError('WebGL context lost — render loop stopped')
          setContextLost(true)
          // the auto-recovery: one fresh context after the grace window;
          // a second loss within the same session still auto-recovers once
          // more, then the overlay stays (no reload loops under a dead GPU)
          if (glRetriesRef.current < 2) {
            glRetriesRef.current += 1
            window.setTimeout(() => {
              setContextLost(false)
              setGlEpoch((n) => n + 1)
            }, 800)
          }
        },
      },
      nameOf,
      () => {
        // the audio-haptic explorer's parts snapshot: capture the fresh
        // template the manager is about to mount (same build, one capture)
        const built = markProceduralBuilt(build())
        lastBuiltRef.current = built
        return built
      },
      webgpuFactoryRef.current ?? undefined,
    )
    if (!m) {
      // context creation failed at MOUNT (the GPU momentarily exhausted
      // after heavy pages, a driver hiccup): retry on a fresh epoch after a
      // grace window before ever declaring the 3D view unavailable — the
      // same auto-recovery contract as the mid-session context loss
      if (glRetriesRef.current < 2) {
        glRetriesRef.current += 1
        window.setTimeout(() => setGlEpoch((n) => n + 1), 1000)
        return
      }
      setGlBroken(true)
      return
    }
    mgr.current = m
    // a healthy mount re-arms the auto-recovery budget — a loss hours later
    // still gets its fresh retry window (only REPEATED failures escalate)
    glRetriesRef.current = 0
    // the mount effect applied this exact build's scene — the swap effect's
    // first run must NOT rebuild it (the double-load guard below)
    appliedBuildRef.current = build
    m.setRenderQuality(useThemeStore.getState().renderQuality)
    m.setCameraSpeed(useThemeStore.getState().cameraSpeed ?? 'normal')
    m.setOrganShellOpacity(useThemeStore.getState().organOpacity)
    m.setHiddenLayers(useViewerStore.getState().hiddenLayers, useViewerStore.getState().layersTouched)
    m.setGenitalsHidden(useViewerStore.getState().genitalsHidden)
    if (useThemeStore.getState().xrayByDefault) {
      // the default applies without marking the state user-touched so later
      // setting changes keep reaching every 3D view (3D-18)
      useViewerStore.getState().applyXrayDefault(true)
    }
    onReady?.(m)
    // a11y: the keyboard-operable canvas itself needs an accessible name —
    // the host wrapper's role="img" label does not transfer to the focused
    // element for assistive tech announcing focus
    host.current?.querySelector('canvas.al-canvas')?.setAttribute('aria-label', t('viewer.a11yCanvasLabel'))
    const ro = new ResizeObserver(() => m.resize())
    ro.observe(host.current)
    // Reveal the procedural canvas only when NO real model is pending — a
    // system GLB, the whole-body sweep or a live NIH specimen keeps the pane
    // skeleton-owned until the requested model actually lands (the user's
    // loading contract); the load effects own the reveal in those cases.
    if (!realForRef.current && !realBodyRef.current && useNihModelStore.getState().active == null) {
      setModelReady(true)
    }
    return () => {
      ro.disconnect()
      m.dispose()
      mgr.current = null
      // A11Y: this 3D surface is gone — the launcher's honest note follows
      markViewerActive(false)
      // the remount (glEpoch bump) re-applies this exact build's scene —
      // null the guard so the swap effect's contract holds for the fresh
      // manager too
      appliedBuildRef.current = undefined
    }
    // glEpoch: the context-loss AUTO-RECOVERY remounts a fresh SceneManager
    // (a new WebGL context) with the same scene, build and preferences —
    // the recovery only repeats while the GPU keeps killing contexts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glEpoch])

  // upgrade to the real-mesh scene when the GLB arrives (procedural shows meanwhile)
  useEffect(() => {
    // a live NIH 3D specimen owns the scene — the atlas real-mesh upgrade
    // stays suspended until the source switches back
    if (nihRef.current.active != null) return
    const system = realForRef.current
    const m = mgr.current
    if (!system || !m) return
    // an age-gated system never streams its real mesh (the entry interview
    // gates the age-sensitive organs under a non-adult confirmed age)
    if (!systemAllowedByAge(system, useAgeGateStore.getState().age)) return
    // the real bundles ship male geometry; the female body model gets her
    // own procedural supplement fitted to the bladder, so both sexes have
    // real, pickable organs under every model selection
    let alive = true
    const key = LoadingKeys.model3d(system)
    const store = useLoadingStore.getState()
    // register the load on the global board so the skeleton canvas appears
    // immediately — the watchdog stays generous until the fetch actually
    // starts (the page-first gate below may hold the streaming back a beat
    // while the shell, the route chunk and the content JSONs land)
    store.begin(key, { timeoutMs: 30000 })
    // The skeleton owns the pane for the WHOLE load: the current model is
    // dismissed (modelReady false) and nothing replaces it until the
    // requested real mesh actually lands — the user's contract (hide the
    // current model; skeleton loading until the other model is ready; then
    // load it). The skeleton canvas carries the spinner + streamed progress
    // the whole way; a failure reveals the procedural fallback with the
    // retry chip instead (never a blank pane).
    skeletonShownAt.current = performance.now()
    setSkeletonLive(true)
    setSkeletonFading(false)
    setModelReady(false)
    // ——— the page-first gate (the requested atlas-speed order): the heavy
    // GLB streaming starts only AFTER the page itself has settled, so the
    // app shell and the reading content paint first and the meshes then
    // stream in behind the skeleton. On an already-settled page (in-app
    // navigation, cached GLBs) the gate resolves on the next idle tick —
    // hot navigation gains no artificial delay. ———
    void whenPageSettled().then(() => {
      if (!alive || mgr.current !== m) return
      // a specimen that became active while the gate waited owns the canvas —
      // the core sweep stays off entirely ("don't load multiple times"); the
      // nih epoch dep re-runs this effect when the specimen clears again
      if (useNihModelStore.getState().active != null) return
      // the fetch begins NOW — re-arm the honest watchdog for the streaming
      // itself (a single system GLB runs 150 kB–750 kB; 15 s covers a slow
      // link, and the watchdog re-arms on every progress event so an honest
      // stream can never be failed mid-flight)
      store.begin(key, { timeoutMs: 15000 })
      void loadRealSystem(system, (fraction) => store.setProgress(key, fraction))
        .then((real) => {
          if (!alive || mgr.current !== m) return
          m.setScene(real.built, { focusProxy: real.focusProxy })
          // the explorer's parts snapshot follows the real mesh on stage
          lastBuiltRef.current = real.built
          // the real-mesh scene took the stage — the procedural build no
          // longer owns it (the double-load guard re-arms for its return)
          appliedBuildRef.current = null
          // re-apply store state that the fresh scene reset
          m.applyTheme(themeRef.current)
          m.setMaxLayer(layerRef.current.maxLayer)
          m.setHiddenLayers(layerRef.current.hiddenLayers, layerRef.current.layersTouched)
          m.setGenitalsHidden(layerRef.current.genitalsHidden)
          m.setIsolate(layerRef.current.isolate)
          m.setClip(layerRef.current.clip)
          m.setXray(layerRef.current.xray)
          m.setAutoRotate(layerRef.current.autoRotate)
          m.setShowLabels(layerRef.current.labels === undefined ? layerRef.current.showLabels : layerRef.current.labels)
          // the kidney interior (pyramids, calyces, pelvis) joins real scenes
          // so X-ray mode has something real to reveal
          if (system === 'urinary') {
            m.attachInterior('kidney')
            // the macro nephron overlay (loop of Henle…) restores the
            // microscopic anatomy the real bundles cannot carry
            m.attachNephronSupplement()
          }
          // real geometry is male-only: give the female model her own organs.
          // The REAL HRA assembly (uterus, tubes, ovaries, mammary glands)
          // streams in when it lands — the procedural build stays the
          // offline fallback. The reproductive scene shows the assemblies,
          // and the urinary scene carries the bladder anchor the supplement
          // is fitted against
          if (system === 'reproductive' || system === 'urinary') {
            void loadFemaleRealSupplement().then((real) => {
              if (!alive || mgr.current !== m) return
              m.setFemaleSupplement(real ?? sharedFemaleSupplement())
            })
          }
          // the male tract completion (ductus deferens, ejaculatory ducts,
          // bulbourethral glands, scrotum) joins every scene with the anchors
          if (system === 'reproductive' || system === 'urinary') m.attachMaleSupplement()
          // apply the body-model selection AFTER the supplement is fitted, and
          // reframe the reproductive scene on whichever assembly is showing
          m.setSexMode(bodyModelRef.current, system === 'reproductive')
          m.select(layerRef.current.selected)
          // an interior-only selection (renal pyramids, calyces…) needs
          // X-ray on now that its geometry finally exists
          if (layerRef.current.selected && !layerRef.current.xray && m.isInteriorOnly(layerRef.current.selected)) {
            useViewerStore.getState().setXray(true)
          }
          // the fresh scene reframed the camera on the whole body — a live
          // selection (buccinator, eye subparts…) must keep its close-up, so
          // re-run the focus AFTER the scene swap restored the highlight
          // (Task 7: small parts stay visibly highlighted, never lost in the
          // whole-body framing)
          if (layerRef.current.selected) {
            m.focusOn(layerRef.current.selected)
          }
          // the real mesh is live: complete the loading phase and exchange the
          // template for the real scene with a brief upgrade shimmer — when
          // the GLB beat the 300 ms minimum hold the reveal crossfades the
          // skeleton straight into the real model instead (SKL timing)
          store.succeed(key)
          shimmerSwap()
          revealRealModel()
        })
        .catch((err) => {
          /* offline / bundle missing — the failure surfaces the non-blocking
           * retry chip while the procedural template stays as the graceful
           * fallback (never a blank pane) */
          console.error('[anatolab] real system attach failed:', err)
          if (alive) {
            store.fail(key, "offline")
            // reveal the procedural fallback if the skeleton still owns the pane
            dropSkeleton()
            setModelReady(true)
          }
        })
    })
    return () => {
      alive = false
    }
    // `build` re-arms the upgrade deliberately: the procedural build's
    // identity changes on an age-gate confirmation (the age-sensitive hero
    // composite swap) and the swap effect exchanges the live REAL scene for
    // the fresh template — without re-running this effect the viewer stayed
    // on the template forever behind an endless skeleton (the
    // confirm-age-then-stuck-loading defect). A re-run reloads the real
    // mesh (the per-system caches make the second sweep cheap) and the
    // reveal choreography completes again.
  }, [realFor, realBody, build, gate.attempt, nihEpoch, glEpoch])

  // whole-body mode: merge every system's real meshes into one scene
  useEffect(() => {
    if (nihRef.current.active != null) return
    if (!realBody) return
    const m = mgr.current
    if (!m) return
    let alive = true
    const key = LoadingKeys.model3d("body")
    const store = useLoadingStore.getState()
    // register the whole-body load on the global board (aggregated progress;
    // the watchdog stays generous until the fetch starts — the page-first
    // gate below may hold the streaming back while the shell and content
    // land first); the fetch itself re-arms the honest 20 s ceiling (the
    // body streams eleven GLBs, and on slow links the old 12 s ceiling
    // flipped honest loads into the retryable error card)
    store.begin(key, { timeoutMs: 30000 })
    // The skeleton owns the pane for the WHOLE eleven-GLB sweep: the current
    // model is dismissed and the merged body reveals only when it has
    // actually assembled — the user's contract (hide the current model;
    // skeleton loading with progress until the model is ready; then load
    // it). A failure reveals the procedural hero composite with the retry
    // chip instead (never a blank pane).
    skeletonShownAt.current = performance.now()
    setSkeletonLive(true)
    setSkeletonFading(false)
    setModelReady(false)
    // ——— the page-first gate: the eleven-GLB body sweep starts only after
    // the page itself has settled (page and content paint first, the meshes
    // then stream in behind the skeleton); an already-settled page resolves
    // on the next idle tick — hot navigation gains no delay ———
    void whenPageSettled().then(() => {
      if (!alive || mgr.current !== m) return
      // a specimen that became active while the gate waited owns the canvas —
      // the eleven-GLB sweep stays off entirely ("don't load multiple times");
      // the nih epoch dep re-runs this effect when the specimen clears again
      if (useNihModelStore.getState().active != null) return
      // the cold-cache ceiling: the eleven-GLB sweep streams behind the
      // content bundles and takes far longer than a warm-cache revisit; the
      // watchdog re-arms on every progress event, so only a stream that
      // truly stalls can ever land on the retry card
      store.begin(key, { timeoutMs: 30000 })
      // the merged body never carries the age-sensitive systems' meshes
      // under a non-adult confirmed age (the entry interview gates them)
      const gateAge = useAgeGateStore.getState().age
      const bodySystems = ageAllowsSensitive(gateAge)
        ? (SYSTEMS as unknown as string[])
        : (SYSTEMS as unknown as string[]).filter((s) => systemAllowedByAge(s, gateAge))
      void loadRealBody(bodySystems, (fraction) => store.setProgress(key, fraction))
      .then((real) => {
        if (!alive || mgr.current !== m) return
        try {
          m.setScene(real.built, { focusProxy: real.focusProxy })
          // the explorer's parts snapshot follows the merged body on stage
          lastBuiltRef.current = real.built
          // the merged whole-body real scene owns the stage now — the
          // procedural build's ownership is released (double-load guard)
          appliedBuildRef.current = null
        } catch (err) {
          console.error('[anatolab] real-mesh scene attach failed:', err)
        }
        m.applyTheme(themeRef.current)
        m.setMaxLayer(layerRef.current.maxLayer)
        m.setHiddenLayers(layerRef.current.hiddenLayers, layerRef.current.layersTouched)
        m.setGenitalsHidden(layerRef.current.genitalsHidden)
        m.setIsolate(layerRef.current.isolate)
        m.setClip(layerRef.current.clip)
        m.setXray(layerRef.current.xray)
        m.setAutoRotate(layerRef.current.autoRotate)
        m.setShowLabels(layerRef.current.labels === undefined ? layerRef.current.showLabels : layerRef.current.labels)
        // kidney interiors + the female assembly join the whole body so
        // X-ray mode and the female body model work here too
        m.attachInterior('kidney')
        // the whole body keeps the macro nephron overlay too — the loop of
        // Henle stays reachable from the whole-body urinary study view
        m.attachNephronSupplement()
        // the REAL HRA female assembly (uterus, tubes, ovaries, mammary
        // glands) attaches as soon as its bundle lands — the procedural
        // build is the offline fallback
        void loadFemaleRealSupplement().then((real) => {
          if (!alive || mgr.current !== m) return
          m.setFemaleSupplement(real ?? sharedFemaleSupplement())
        })
        // the whole body carries the completed male tract as well — the
        // ducts and glands sit inside the pelvis like every other viscus
        m.attachMaleSupplement()
        // sex mode after the supplement attach so the fitted female assembly
        // is present before visibility is computed
        m.setSexMode(bodyModelRef.current)
        m.select(layerRef.current.selected)
        // an interior-only selection (renal pyramids, calyces…) needs
        // X-ray on now that its geometry finally exists
        if (layerRef.current.selected && !layerRef.current.xray && m.isInteriorOnly(layerRef.current.selected)) {
          useViewerStore.getState().setXray(true)
        }
        // the whole-body reframed the camera on the merged systems — a live
        // selection must keep its close-up after the swap (Task 7)
        if (layerRef.current.selected) {
          m.focusOn(layerRef.current.selected)
        }
        // the whole-body mesh is live: complete the phase and exchange the
        // template for the real scene with the upgrade shimmer (a GLB that
        // beat the minimum hold crossfades straight from the skeleton)
        store.succeed(key)
        // SEXSWAP-BLACK: under 'female'/'both' the female body builds
        // COOPERATIVELY in the background — hold the skeleton reveal until
        // she settles so a fresh female load never flashes the male figure
        // (or the freeze-black swap) first; 'male' (nothing pending) reveals
        // immediately, exactly as before
        void m
          .whenFemaleBodySettles()
          .catch(() => undefined)
          .then(() => {
            if (!alive || mgr.current !== m) return
            shimmerSwap()
            revealRealModel()
          })
      })
      .catch(() => {
        /* procedural hero composite stays as the graceful fallback — the
         * failure surfaces the non-blocking retry chip instead of silence */
        if (alive) {
          store.fail(key, "offline")
          // keep the template revealed — the pane never sits blank after a
          // failed whole-body load
          dropSkeleton()
          setModelReady(true)
        }
      })
    })
    return () => {
      alive = false
    }
    // `build` re-arms the sweep for the same reason the system upgrade lists
    // it: the age-gate confirmation swaps the hero template and the swap
    // effect exchanges the merged body for the fresh template — the sweep
    // must run again or the pane stays skeleton-owned forever (the
    // confirm-age-then-stuck-loading defect). The re-run also re-reads the
    // confirmed age, so the reproductive system and the female supplements
    // join the body the moment an adult age is confirmed.
  }, [realBody, build, gate.attempt, nihEpoch, glEpoch])

  // NIH 3D model-source switcher (atlas viewport): swap the whole scene to
  // the picked public-domain NIH specimen, with the same skeleton
  // choreography the real-mesh loads follow — the pane never flashes. A
  // source change back to the atlas re-arms the procedural build + real
  // upgrade through the shared nih epoch dep.
  useEffect(() => {
    if (!nih) return
    const id = nihActive
    const m = mgr.current
    if (id == null || !m) return
    let alive = true
    const key = LoadingKeys.model3d(`nih-${id}`)
    const store = useLoadingStore.getState()
    // the watchdog scales with the specimen — a whole-body HRA model is a
    // ~56 MB runtime download, an organ runs 8 kB–12 MB
    const isBody = nihModelById(id)?.role === "body"
    store.begin(key, { timeoutMs: isBody ? 180000 : 30000 })
    // the skeleton owns the pane from the first paint of the swap (SKL-01)
    // and KEEPS it until the specimen has actually landed — the user's
    // model-source transition contract (first hide the current model,
    // skeleton loading while the next model downloads, then load it in).
    // The skeleton canvas carries the spinner + streamed byte progress the
    // whole way; a failure reveals the atlas scene underneath as the
    // graceful fallback with the retry chip riding above.
    skeletonShownAt.current = performance.now()
    setSkeletonLive(true)
    setSkeletonFading(false)
    setModelReady(false)
    // the page-first gate — a specimen picked on a freshly-opened page waits
    // for the shell to settle first; an in-app pick resolves immediately
    void whenPageSettled().then(() => {
      if (!alive || mgr.current !== m) return
      store.begin(key, { timeoutMs: isBody ? 180000 : 10000 })
      void loadNihScene(id, (fraction) => store.setProgress(key, fraction))
        .then(({ built }) => {
          if (!alive || mgr.current !== m) return
          // the age-sensitive sids leave an NIH specimen under a non-adult
          // confirmed age — a CLONE of the cached built drops their meshes
          // and pickable parts (the cache itself stays pristine, so a later
          // adult confirmation shows the full specimen again)
          const scene = sceneGatedByAge(built, ageAllowsSensitive(useAgeGateStore.getState().age))
          // a specimen scene never builds the female-body clone or the core
          // supplements — it owns the stage alone
          m.setScene(scene, { frame: true, specimen: true })
          // the explorer's parts snapshot follows the specimen on stage
          lastBuiltRef.current = scene
          // the specimen took the stage — the procedural build's ownership
          // is released so its return swap runs when the specimen leaves
          appliedBuildRef.current = null
          // re-apply the shared view state the fresh scene reset
          m.applyTheme(themeRef.current)
          m.setMaxLayer(layerRef.current.maxLayer)
          m.setHiddenLayers(layerRef.current.hiddenLayers, layerRef.current.layersTouched)
          m.setGenitalsHidden(layerRef.current.genitalsHidden)
          m.setIsolate(layerRef.current.isolate)
          m.setClip(layerRef.current.clip)
          m.setAutoRotate(layerRef.current.autoRotate)
          m.setShowLabels(layerRef.current.labels === undefined ? layerRef.current.showLabels : layerRef.current.labels)
          store.succeed(key)
          shimmerSwap()
          revealRealModel()
        })
        .catch((err) => {
          console.error('[anatolab] NIH 3D model attach failed:', err)
          if (alive) {
            store.fail(key, 'offline')
            // the atlas scene is still mounted underneath — reveal it as the
            // graceful fallback with the retry chip riding above
            dropSkeleton()
            setModelReady(true)
          }
        })
    })
    return () => {
      alive = false
    }
  }, [nih, nihActive, nihEpoch, gate.attempt, glEpoch])

  // scene swaps when the build fn identity changes
  const buildRef = useRef(build)
  buildRef.current = build
  // the parts snapshot of the scene currently on stage — the audio-haptic
  // structure explorer reads it (its virtual tactile grid spans the live
  // body's own layout: rows = height bands, columns = left-right, depth =
  // front-back)
  const lastBuiltRef = useRef<BuiltScene | null>(null)
  const explorerGetParts = () => {
    const live = lastBuiltRef.current
    if (live) return live.parts
    // no captured scene yet (a failed mount): build the template once — the
    // same call the mount path runs — and remember it
    const built = markProceduralBuilt(buildRef.current())
    lastBuiltRef.current = built
    return built.parts
  }
  // ——— the double-load guard ————————————————————————————————————
  // Tracks WHICH build function the manager's live scene came from. The
  // mount effect applies the build's scene once (startSceneManager), so the
  // swap effect's FIRST run after that mount must not rebuild the very same
  // scene — re-running setScene used to dispose + rebuild + reframe the
  // identical procedural scene (the eyes study view visibly flashed: model
  // → clear → model again; every procedural page paid the double build).
  // The real-load and NIH effects null the ref when THEY take the stage, so
  // a specimen leaving or a system switch still swaps correctly.
  const appliedBuildRef = useRef<(() => BuiltScene) | null | undefined>(undefined)
  useEffect(() => {
    const m = mgr.current
    if (!m) return
    // a live NIH 3D specimen owns the scene — the procedural build stays
    // suspended; returning to the atlas re-runs this effect (nih epoch dep)
    if (nihRef.current.active != null) return
    // the manager already carries THIS exact build's scene — nothing to swap
    // (the mount effect applied it); rebuilding would only flash the pane
    if (appliedBuildRef.current === buildRef.current) {
      return
    }
    appliedBuildRef.current = buildRef.current
    // a system switch dims the canvas until the fresh scene is applied
    setModelReady(false)
    const built = markProceduralBuilt(buildRef.current())
    lastBuiltRef.current = built
    m.setScene(built)
    // re-apply the store state the fresh scene reset — the same contract
    // the real-load effects follow, so a swap keeps the live view intact (3D-07)
    m.applyTheme(themeRef.current)
    m.setMaxLayer(layerRef.current.maxLayer)
    m.setHiddenLayers(layerRef.current.hiddenLayers, layerRef.current.layersTouched)
    m.setGenitalsHidden(layerRef.current.genitalsHidden)
    m.setIsolate(layerRef.current.isolate)
    m.setClip(layerRef.current.clip)
    m.setXray(layerRef.current.xray)
    m.setAutoRotate(layerRef.current.autoRotate)
    m.setShowLabels(layerRef.current.labels === undefined ? layerRef.current.showLabels : layerRef.current.labels)
    m.setSexMode(bodyModelRef.current)
    m.select(layerRef.current.selected)
    // a live selection keeps its close-up across the swap (3D-07)
    if (layerRef.current.selected) {
      m.focusOn(layerRef.current.selected)
    }
    // the procedural swap is synchronous — reveal on the next frame, but
    // ONLY when no real model is pending (a pending system GLB / body sweep
    // keeps the skeleton owning the pane until the real mesh lands; the
    // load effects own that reveal)
    if (!realForRef.current && !realBodyRef.current && useNihModelStore.getState().active == null) {
      requestAnimationFrame(() => setModelReady(true))
    }
  }, [build, nihEpoch])

  // body-model preference: both / female / male assemblies (reframes so the
  // chosen assembly is nicely centered, like the region filter does). The
  // swap shows the compact 3D skeleton shimmer over the canvas — a visible,
  // layout-matched loading state instead of instantaneous guesswork (Task 9)
  // — and guarantees a render happens for the fresh layout. The initial mount
  // does NOT shimmer: the mount path already owns its own reveal gate.
  const bodyModelFirstRun = useRef(true)
  useEffect(() => {
    const m = mgr.current
    if (!m) return
    // the very first application is the scene's baseline, not a swap
    const isSwap = !bodyModelFirstRun.current
    bodyModelFirstRun.current = false
    if (isSwap) setSwapping(true)
    // a live selection holds a close-up view — capture the camera pose and
    // restore it after the swap so the reframe never steals the zoom; with
    // nothing selected the reframe keeps its teaching purpose (3D-11)
    const keepView = layerRef.current.selected != null
    const view = keepView ? m.captureView() : null
    m.setSexMode(bodyModel, isSwap)
    if (view) {
      m.restoreView(view)
    }
    // SEXSWAP-BLACK: the female body builds COOPERATIVELY now (chunked warp
    // across idle ticks — no 13 s tab freeze, no one-frame geometry-upload
    // burst that killed the WebGL context into a black pane). The shimmer
    // stays honest through it: when the build is pending, the swap badge
    // rides until she actually lands; the plain 420 ms fade covers every
    // non-building swap (male / an already-built body).
    let alive = true
    if (isSwap) {
      void m
        .whenFemaleBodySettles()
        .catch(() => undefined)
        .then(() => {
          if (!alive) return
          setSwapping(false)
        })
    }
    const t = window.setTimeout(() => {
      if (!m.isFemaleBodyPending()) setSwapping(false)
    }, 420)
    return () => {
      alive = false
      window.clearTimeout(t)
    }
  }, [bodyModel])

  // x-ray-by-default preference: flip the live viewer state the moment the
  // setting changes — but only while the user has not manually toggled X-ray
  // anywhere; a manual toggle wins from then on (3D-18)
  useEffect(() => {
    const viewer = useViewerStore.getState()
    if (viewer.xrayTouched) return
    useViewerStore.getState().applyXrayDefault(xrayByDefault)
  }, [xrayByDefault])

  // WEBXR-01: ask once whether this device can present immersive-vr — a
  // rejection or a plain absence of navigator.xr keeps the UI silent
  useEffect(() => {
    const xr = navigator.xr
    if (xr == null) return
    let alive = true
    void xr
      .isSessionSupported('immersive-vr')
      .then((ok) => {
        if (alive && ok) setVrSupported(true)
      })
      .catch(() => {
        /* unsupported stays unsupported — no button, no noise */
      })
    return () => {
      alive = false
    }
  }, [])

  // WEBGPU-01: resolve the opt-in WebGPU backend behind its dynamic import
  // (the heavy three/webgpu bundle never rides a page without the pref); the
  // module's own probe decides availability and CreateRendererFactory hands
  // SceneManager the WebGPU renderer with its environment pipeline.
  useEffect(() => {
    let alive = true
    if (!useWebgpu) {
      setWebgpuFactory(null)
      return
    }
    void import('@/three/webgpu').then(
      (wg) => {
        if (!alive) return
        if (wg.WebgpuSupported()) {
          setWebgpuFactory(() => wg.CreateRendererFactory())
        } else {
          console.info('[anatolab] WebGPU unavailable — the WebGL renderer stays active')
        }
      },
      () => {
        /* the chunk failed to load — WebGL stays */
      },
    )
    return () => {
      alive = false
    }
  }, [useWebgpu])
  // a WebGPU renderer whose init failed mid-session hands the pane back to
  // WebGL: the module marks itself unsupported and this clears the factory
  useEffect(() => {
    const onFallback = () => setWebgpuFactory(null)
    window.addEventListener('al-webgpu-fallback', onFallback)
    return () => window.removeEventListener('al-webgpu-fallback', onFallback)
  }, [])
  // the factory arriving (or clearing) remounts the manager exactly once per
  // change — the first run is skipped (the mount effect already read the
  // current value through its ref)
  const webgpuFirstRun = useRef(true)
  useEffect(() => {
    if (webgpuFirstRun.current) {
      webgpuFirstRun.current = false
      return
    }
    setGlEpoch((n) => n + 1)
     
  }, [webgpuFactory])

  // A11Y eye tracking: the gaze-rest orbit nudge — armed only while the
  // gazeControl preference includes orbit, wired to THIS viewer's live
  // manager (nudgeOrbit is the same sink the arrow keys drive)
  useEffect(() => {
    if (gazeControl !== 'orbit' || !host.current) return
    return startGazeOrbitNudge(host.current, (dx, dy) => mgr.current?.nudgeOrbit(dx, dy))
  }, [gazeControl, glEpoch])

  /** WEBXR-01: request an immersive-vr session and hand the canvas to three's
   *  XR manager (renderer.xr) — SceneManager flips its render loop to the
   *  XR device's frame clock for the session's lifetime. A failed request
   *  or handoff toasts a friendly error and restores the normal loop. */
  const enterVR = async () => {
    const m = mgr.current
    const xr = navigator.xr
    if (!m || !xr || inXR) return
    try {
      const session = await xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor'],
      })
      // the session ending (headset button, device UI) restores the loop
      session.addEventListener('end', () => {
        m.exitXR()
        setInXR(false)
      })
      await m.enterXR(session)
      setInXR(true)
    } catch {
      setInXR(false)
      toast.error(t('viewer.vrFailed'))
    }
  }

  useEffect(() => void mgr.current?.applyTheme(theme), [theme])
  useEffect(() => setColorblind(colorblind), [colorblind])
  // RADIO-3D: the radiodensity (CT-gray) tissue shading rides the same
  // shared-material path the colorblind palette does — the module-level mode
  // re-tints the shared cache and repaints every mounted viewer itself
  useEffect(() => setRadiodensityShading(radiodensityShading), [radiodensityShading])
  // DEMO-3D: the demographic proportion profile — the manager re-applies it
  // itself on every scene swap; this effect carries profile CHANGES
  useEffect(() => void mgr.current?.setDemographicProfile(demographicProfile), [demographicProfile])
  useEffect(() => {
    mgr.current?.setRenderQuality(renderQuality)
  }, [renderQuality])
  // camera-flight speed preference — scales every cinematic focus flight
  useEffect(() => {
    mgr.current?.setCameraSpeed(cameraSpeed)
  }, [cameraSpeed])
  // cinematic focus-flight toggle (Settings → Animations) — off cuts every
  // focus hop instantly to its framing instead of flying the two-beat arc
  useEffect(() => {
    mgr.current?.setFocusFlight(focusFlight)
  }, [focusFlight])
  useEffect(() => void mgr.current?.setOrganShellOpacity(organOpacity), [organOpacity])
  useEffect(() => void mgr.current?.setMaxLayer(maxLayer), [maxLayer])
  // the hidden-layer set and its provenance ride together: a view default
  // (whole-body skin-off) lets a live selection force its layer through,
  // a user's own chip hide hides absolutely (LAY-09)
  useEffect(() => void mgr.current?.setHiddenLayers(hiddenLayers, layersTouched), [hiddenLayers, layersTouched])
  // the genitalia gate (INIT-01) rides the same live-subscription contract
  useEffect(() => void mgr.current?.setGenitalsHidden(genitalsHidden), [genitalsHidden])
  useEffect(() => void mgr.current?.setIsolate(isolate), [isolate])
  useEffect(() => void mgr.current?.setClip(clip), [clip])
  // the cross-section axis travels with the clip fraction (axial/coronal/sagittal)
  useEffect(() => void mgr.current?.setClipAxis(clipAxis), [clipAxis])
  // the living atlas (heartbeat + valves + the descending pulse wave) —
  // re-applied after every scene swap because setScene re-arms itself
  useEffect(() => void mgr.current?.setLiving(living), [living])
  // PATHOLOGY-01 + PATHOLOGY-02: the staged disease state (atheroma /
  // hypertrophy) at the staged severity — SceneManager re-arms both itself
  // on every scene swap
  useEffect(() => void mgr.current?.setPathology(pathology === 'none' ? null : pathology, pathologyStage), [pathology, pathologyStage])
  // CUST-LBL: the persisted user labels ride the same live-subscription
  // contract — the manager keeps the fed list and re-anchors it after every
  // scene swap itself, so this effect only needs to carry store changes
  useEffect(() => {
    mgr.current?.setCustomLabels(userLabelsEnabled ? customLabelEntries(userLabels) : [])
  }, [userLabelsEnabled, userLabels])
  useEffect(() => void mgr.current?.setXray(xray), [xray])
  useEffect(() => void mgr.current?.setAutoRotate(autoRotate), [autoRotate])
  // label override: an explicit `labels` prop wins over the shared store —
  // quiz pages pass false so answer-revealing pins and hover names can never
  // leak through the session-wide preference; the atlas and explorer pass
  // nothing so the toolbar LABELS switch always drives the pin pool (the
  // selection callout label is independent — SceneManager shows it whenever
  // a selection is live, so picking a part and toggling LABELS both work).
  useEffect(() => {
    const effective = labels !== undefined ? labels : showLabels
    void mgr.current?.setShowLabels(effective)
  }, [labels, showLabels])
  useEffect(() => {
    // selecting an interior-only structure (renal pyramids, calyces…)
    // auto-enables X-ray so the selection is actually visible
    if (interactive && selected && !xray && mgr.current?.isInteriorOnly(selected)) {
      setXray(true)
    }
  }, [selected, interactive, xray, setXray])
  useEffect(() => void mgr.current?.select(interactive ? selected : null), [selected, interactive])
  useEffect(() => void mgr.current?.setHover(interactive ? hovered : null), [hovered, interactive])

  if (!supported || glBroken) {
    return <Viewer3DFallback diagram={fallbackDiagram} figure={fallbackFigure} className={className} />
  }
  // the 3D skeleton canvas owns the pane from the FIRST paint of a pending
  // real load (system GLB, whole-body sweep or runtime NIH specimen) and
  // KEEPS it until the requested model has actually landed — the current
  // model stays dismissed the whole way ("hide the current model; skeleton
  // loading until the other model is ready; then load it"). The workspace
  // around the pane reveals first through its own content gate, so the page
  // reads as two parts: the overall view without the model, then the model.
  // A watchdog error phase hands the pane to the procedural fallback with
  // the retry chip riding above it (a retry re-arms the skeleton).
  const streaming = gate.phase === "loading" && pendingReal
  const showModelSkeleton = skeletonLive && pendingReal && gate.phase !== "error"
  // The canvas host stays hidden (opacity 0, pointer-events none) while the
  // skeleton owns the pane — the host fades back in when the requested model
  // actually lands (or the failure fallback reveals). During the crossfade
  // the host fades IN while the skeleton fades OUT over it.
  const hostRevealed = (modelReady || gate.phase === "error") && (!showModelSkeleton || skeletonFading)
  // the requested model is live while another load still streams — the
  // compact progress chip rides over the interactive view
  const showStreamChip = streaming && hostRevealed && !swapping
  // a failed real-mesh load surfaces the non-blocking retry chip below;
  // the procedural model keeps rendering and stays fully interactive
  const showModelError = gate.phase === "error" && pendingReal
  return (
    <div className={cn('relative h-full w-full', className)}>
      <div
        ref={host}
        className={cn(
          'canvas-host h-full w-full transition-opacity duration-500',
          hostRevealed ? 'opacity-100' : 'opacity-0 pointer-events-none',
        )}
        aria-label="3D anatomy viewer"
        role="img"
        aria-busy={streaming}
      />
      {/* A11Y: the audio-haptic structure explorer — hidden until the
          Accessibility tab launches it (the al-open-3d-explorer window
          event); it drives the live manager and its current parts above */}
      <StructureExplorer
        getManager={() => mgr.current}
        getParts={explorerGetParts}
        nameOf={nameOf ?? ((sid) => sid)}
      />
      {/* WebGL context lost mid-session — the last frame stays frozen; the
          affordance overlay explains it and offers the recovery reload */}
      {contextLost && (
        <div
          className="absolute inset-0 z-30 grid place-items-center bg-surface/85 p-6 text-center backdrop-blur-sm"
          data-testid="context-lost-overlay"
        >
          <div className="max-w-xs rounded-2xl border border-line bg-surface p-4 shadow-card">
            <MonitorOff className="mx-auto size-6 text-primary" aria-hidden />
            <p className="pt-2 text-sm font-bold">{t('viewer.contextLost')}</p>
            <p className="pt-1 text-xs leading-relaxed text-ink-faint">{t('viewer.contextLostHint')}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 inline-flex h-9 items-center rounded-xl bg-primary px-5 text-xs font-bold text-primary-ink transition-all hover:brightness-110"
            >
              {t('viewer.contextLostReload')}
            </button>
          </div>
        </div>
      )}
      {/* WEBXR-01: the VR handoff chip in the corner HUD — feature-detected
          silently; hidden while the context-lost affordance owns the pane */}
      {vrSupported && !contextLost && (
        <div className="pointer-events-none absolute right-3 top-3 z-10 print:hidden" data-noprint>
          <button
            type="button"
            onClick={() => void enterVR()}
            aria-pressed={inXR}
            title={inXR ? t('viewer.vrActiveHint') : t('viewer.vrButtonHint')}
            className="pointer-events-auto d-inline-flex align-items-center gap-1.5 rounded-full border border-line bg-surface/92 px-3 py-1.5 text-xs font-bold text-ink shadow-md backdrop-blur-sm transition-all hover:brightness-110"
            data-testid="vr-button"
          >
            <Headset className={cn('size-3.5', inXR ? 'text-primary' : 'text-ink-faint')} aria-hidden />
            {inXR ? t('viewer.vrActive') : t('viewer.vrButton')}
          </button>
        </div>
      )}
      {/* 3D model loading skeleton — shimmer canvas + progress + model name.
          It owns the pane from the first pending frame through the 300 ms
          minimum-hold crossfade (SKL timing), and the swap badge rides during
          a gender/model swap (Task 9): the exchange is a content change and
          gets the same skeleton treatment as any load. */}
      {(showModelSkeleton || swapping) && (
        <div
          className={cn(
            'absolute inset-0 z-20 transition-opacity duration-300',
            skeletonFading ? 'opacity-0' : 'opacity-100',
          )}
        >
          <SkeletonCanvas
            compact
            label={showModelSkeleton ? t('viewer.loadingModel') : t('viewer.loadingBody')}
            sublabel={
              showModelSkeleton
                ? (realBody || nihActive != null ? t('viewer.loadingBody') : (realFor ?? '').replace(/-/g, ' '))
                : (bodyModel === 'both' ? t('settings.model.both') : bodyModel)
            }
            progress={showModelSkeleton && streaming && gate.progress > 0 ? gate.progress : undefined}
            className="rounded-none bg-surface/80 backdrop-blur-[2px]"
          />
        </div>
      )}
      {/* the swap/upgrade badge only rides when the heavier real-mesh
          skeleton is NOT already covering the pane (avoids stacking two
          loading surfaces); an upgrade names itself while a gender swap
          keeps the loading label */}
      {swapping && !showModelSkeleton && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 z-10 grid place-items-center"
        >
          <span className="flex items-center gap-2 rounded-full border border-line bg-surface/90 px-4 py-1.5 text-xs font-bold text-ink shadow-md backdrop-blur-sm">
            <span className="size-2 animate-pulse rounded-full bg-primary" />
            {upgrading ? t('viewer.upgradingBody') : t('viewer.loadingBody')}
          </span>
        </div>
      )}
      {/* the streaming progress chip — the template is live and interactive
          while the real mesh (or a runtime specimen) downloads; a compact
          non-blocking status keeps the load visible without blanking the
          view (the skeleton phase already ran; this is its background half) */}
      {showStreamChip && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
          <div
            role="status"
            aria-live="polite"
            className="d-inline-flex align-items-center gap-2 rounded-full border border-primary/40 bg-surface/92 px-3 py-1.5 text-xs font-bold text-ink shadow-md backdrop-blur-sm"
          >
            <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" aria-hidden />
            <span className="whitespace-nowrap">{t('viewer.streamingModel')}</span>
            <span
              className="relative h-1.5 w-20 overflow-hidden rounded-full bg-surface-2"
              aria-hidden
            >
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-200"
                style={{ width: `${Math.round(Math.max(0.02, gate.progress) * 100)}%` }}
              />
            </span>
            <span className="tabular-nums text-primary">{Math.round(Math.max(0, gate.progress) * 100)}%</span>
          </div>
        </div>
      )}
      {/* real-mesh load failed — non-blocking retry chip at the bottom edge;
          the canvas underneath keeps the procedural model visible + interactive */}
      {showModelError && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
          <div
            className="pointer-events-auto d-inline-flex align-items-center gap-2 rounded-full border border-danger/40 bg-surface/92 px-3 py-1.5 text-xs font-bold text-ink shadow-md backdrop-blur-sm"
            role="alert"
          >
            <AlertTriangle className="size-3.5 text-danger" aria-hidden />
            <span>{t('viewer.realMeshFailed')}</span>
            <button
              type="button"
              className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
              onClick={() => {
                gate.retry()
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t('common.retry')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Viewer3DFallback({
  diagram,
  figure,
  className,
}: {
  diagram?: string
  figure?: FigureMeta
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'al-scroll-soft flex h-full min-h-[280px] w-full flex-col items-center overflow-auto bg-surface p-6 text-center',
        className,
      )}
      data-testid="viewer-fallback"
    >
      <div className="grid size-14 shrink-0 place-items-center rounded-2xl border border-line bg-surface-2">
        <MonitorOff className="size-7 text-primary" />
      </div>
      <h3 className="pt-4 text-xl font-black tracking-tight">{t('viewer.fallbackTitle')}</h3>
      <p className="max-w-md pt-2 text-sm leading-relaxed text-ink-soft">{t('viewer.fallbackBody')}</p>
      <ul className="grid max-w-md content-start gap-1.5 pt-4 text-left text-xs leading-relaxed text-ink-faint">
        <li>• {t('viewer.fallbackTip1')}</li>
        <li>• {t('viewer.fallbackTip2')}</li>
        <li>• {t('viewer.fallbackTip3')}</li>
      </ul>
      {figure ? (
        <div className="w-full max-w-xl pt-5">
          <p className="pb-2 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('viewer.fallbackFigureNote')}
          </p>
          <FigureViewer figure={figure} className="rounded-xl border border-line bg-surface p-2" />
        </div>
      ) : diagram ? (
        <div className="w-full max-w-xl pt-5">
          <p className="pb-2 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('viewer.fallbackDiagramNote')}
          </p>
          <DiagramCard diagram={diagram} className="rounded-xl border border-line bg-surface p-2" />
        </div>
      ) : null}
    </div>
  )
}
