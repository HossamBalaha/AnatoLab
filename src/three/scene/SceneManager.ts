import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { ghostMaterial, hotMaterial, xrayMaterial, assignClipPlane, tissueMaterial, setOrganOpacity, bindGlassEnvironment, registerSceneInvalidator, registerClipMaterial } from '../materials'
import { sexOfSid, visibleUnderSex, GENITAL_SIDS, type SexMode } from '../sex'
import type { SectionAnnotation } from '@/stores/sectionAnnotations'
import { buildKidneyInterior } from '../builders/KidneyInterior'
import { buildNephronModel, fitNephronModel } from '../builders/NephronModel'
import { buildPulmonaryOverlay } from '../builders/pulmonaryOverlay'
import { fitFemaleSupplement, type FemalePelvicRefs } from '../builders/FemaleSupplement'
import { buildMaleSupplement, maleAnchorsFrom } from '../builders/MaleSupplement'
import {
  femaleWarpRefsOf,
  isWholeBodyScene,
  NIPPLE_LINE_STERNUM_FRACTION,
  planFemaleWarp,
  runFemaleWarpChunk,
  type FemaleWarpPlan,
} from '../builders/FemaleBody'
import { FLOW_ROUTES, type FlowKind, type FlowRouteStop } from '@/physiology-engine/flows'
import type { BuiltScene } from '../builders/base'
import type { Part } from '../toolkit'
import { familySidsOf, ancestorSidsOf } from '../partGroups'
import { DetectInterpenetrations, type CollisionHit, type PartLike } from '../collision'
import { DemographicSpecOf, IsHeadRegionSid, type DemographicProfile } from '../demographics'
import { pngDataUrlWithDpi } from '@/lib/pngDpi'
import { useThemeStore } from '@/stores/theme'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'

export interface SceneEvents {
  onPick?: (sid: string | null) => void
  onHover?: (sid: string | null) => void
  onLabelClick?: (sid: string) => void
  /** WebGL context lost — the render loop is dead; the host UI may surface
   *  a reload affordance instead of a silently frozen canvas */
  onContextLost?: () => void
}

export type ThemeName = 'light' | 'dark'

/** The optional renderer factory hook: when provided, the manager mounts
 *  the returned renderer instead of its own WebGL context — the WebGPU
 *  backend (three/webgpu) is constructed by src/three/webgpu.ts and passed
 *  through here. A TYPE-ONLY import: the three/webgpu runtime never loads
 *  through this module (only the lazy environment pipeline imports it). */
export type SceneRendererFactory = (
  host: HTMLElement,
) => THREE.WebGLRenderer | import('three/webgpu').WebGPURenderer

/** Fixed render-quality tiers — the stored 'auto' preference resolves to high.
 *  Beyond Ultra: extreme (3× supersampling), cinematic (3.5× + 8K shadows
 *  + richer ambience) and hyper (4× — the display ceiling). */
export type QualityTier = "low" | "medium" | "high" | "ultra" | "extreme" | "cinematic" | "hyper" | "extreme" | "cinematic" | "hyper"

/** Template for the X-ray bone/cartilage edge outlines — cloned per
 *  SceneManager instance so two managers never fight over one shared
 *  material's clipping state (3D-19). */
const edgeLineMaterial = new THREE.LineBasicMaterial({ color: 0x9fd8e8, transparent: true, opacity: 0.55 })

/** The studio backdrop tones per theme. The light theme deliberately rides
 *  a DEEPER cool sage-gray than the page surface: pale tissues (bone #e8dcc3,
 *  lung #e6bcc6, gland pink) tone-map to within a few RGB units of a light
 *  background and the skeleton read as "not showing" — the darker stage
 *  restores real figure-ground contrast for every light tissue. */
const THEME_BG: Record<ThemeName, number> = {
  light: 0xb9c6bf,
  dark: 0x0a0f0d,
}

/** The radial studio backdrop — a soft vignette (lighter center, THEME_BG
 *  edges) drawn once per theme on an offscreen canvas. Cached per color so
 *  every SceneManager swap reuses one texture. The channels are taken from
 *  the hex literal DIRECTLY (no THREE.Color): the canvas is authored in
 *  sRGB and the texture carries SRGBColorSpace, so any linear-space detour
 *  would double-convert and darken the plate. */
const backdropCache = new Map<number, THREE.CanvasTexture>()
function backdropTexture(edge: number): THREE.CanvasTexture {
  const cached = backdropCache.get(edge)
  if (cached) return cached
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const er = (edge >> 16) & 255
  const eg = (edge >> 8) & 255
  const eb = edge & 255
  // the center lifts ~9% toward white — the subtle spotlight plates carry
  const lift = (v: number) => Math.round(v + (255 - v) * 0.09)
  const grad = ctx.createRadialGradient(size / 2, size * 0.42, size * 0.12, size / 2, size / 2, size * 0.72)
  grad.addColorStop(0, `rgb(${lift(er)}, ${lift(eg)}, ${lift(eb)})`)
  grad.addColorStop(1, `rgb(${er}, ${eg}, ${eb})`)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  backdropCache.set(edge, tex)
  return tex
}

/**
 * Firefox (unlike Chrome) has no automatic software-WebGL fallback: when the
 * GPU driver refuses, context creation throws. Try progressively more
 * conservative configurations before giving up — many "broken driver" cases
 * succeed once antialias / performance hints are dropped.
 * preserveDrawingBuffer stays on in every tier so screenshots keep working.
 */
function createRenderer(): THREE.WebGLRenderer {
  const tiers: WebGLContextAttributes[] = [
    { antialias: true, preserveDrawingBuffer: true },
    { antialias: false, preserveDrawingBuffer: true },
    { antialias: false, preserveDrawingBuffer: true, alpha: false, stencil: false },
    {
      antialias: false,
      preserveDrawingBuffer: true,
      alpha: false,
      stencil: false,
      depth: true,
      powerPreference: 'low-power',
      failIfMajorPerformanceCaveat: false,
    },
  ]
  let lastError: unknown = null
  for (const attrs of tiers) {
    try {
      return new THREE.WebGLRenderer(attrs)
    } catch (err) {
      lastError = err
    }
  }
  throw lastError ?? new Error('WebGL context could not be created')
}

/** Firefox detection — its WebGL pipeline (native GL, no ANGLE) renders the
 * same scenes markedly slower than Chromium browsers: shader compilation is
 * slower, MSAA render targets and supersampled canvases cost far more per
 * frame. The quality tiers below adapt (a softer pixel-ratio cap and no
 * post-processing at the default tier) so the 3D model stays fluid there. */
const IS_FIREFOX =
  typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent)

/**
 * SceneManager — one WebGL context per page, reused across systems.
 * Owns: orbit controls, raycast picking, hover/selection labels (CSS2D),
 * layer filtering, isolate dimming, the clipping plane, camera focus tweens
 * and screenshots.
 */
export class SceneManager {
  private host: HTMLElement
  private renderer: THREE.WebGLRenderer | import('three/webgpu').WebGPURenderer
  private labelRenderer: CSS2DRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private controls: OrbitControls
  private clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 470)
  private parts: Part[] = []
  private bySid = new Map<string, Part[]>()
  private built: BuiltScene | null = null
  private extra = new THREE.Group() // sim particles etc.
  /** scene-revision counter — flow curves (physiology particles) cache
   *  against it and re-derive whenever the live anatomy swaps (the real
   *  mesh landing after the procedural build, a sex-mode body swap…) */
  private sceneEpoch = 0
  /** cached live flow curves per (kind, epoch) — the centerline sweep is
   *  not cheap, and a 2 Hz provider poll must not rebuild per call */
  private flowCurveCache = new Map<string, { epoch: number; curves: THREE.CatmullRomCurve3[] | null }>()
  private theme: ThemeName = 'light'
  private events: SceneEvents = {}
  /** display-name resolver — public so the toolbar can name the live selection. */
  nameOf: (sid: string) => string = (sid) => sid

  private hovered: string | null = null
  private selected: string | null = null
  private maxLayer = 4
  /** explicit per-layer overrides — a layer in this set never renders, even
   *  when maxLayer would include it (the "remove the skin" controls, LAY-08) */
  private hiddenLayers = new Set<number>()
  private isolating = false
  private labelsOn = true
  private focusProxy: Record<string, string> = {}
  private clipTop = 470
  private clipLast = 1
  /** the cross-section axis — axial sweeps the transverse plane from the
   *  crown down (the classic CT cut), coronal front-to-back, sagittal
   *  side-to-side; the plane's sweep ceiling derives per axis */
  private clipAxisMode: 'axial' | 'coronal' | 'sagittal' = 'axial'
  private fogNear = 1400
  private fogFar = 2400
  /** key light — the only shadow caster, refitted to every scene's bounds */
  private key: THREE.DirectionalLight
  /** invisible ground plane that only receives the soft body shadow */
  private shadowCatcher: THREE.Mesh
  /** active quality tier (auto resolves to high before it lands here) */
  private tier: QualityTier = "high"
  /** shadows disabled on the low tier */
  private shadowsOn = true
  /** post-processing runs on high/ultra (and only when the composer is healthy) */
  private postOn = false
  private composer: EffectComposer | null = null
  /** set permanently when composer creation or a frame fails — plain rendering from then on */
  private composerBroken = false
  private ssaoPass: SSAOPass | null = null
  private bloomPass: UnrealBloomPass | null = null
  /** lazy PMREM environment (room studio) driving scene.environment */
  private pmrem: THREE.PMREMGenerator | null = null
  /** true while any X-ray bone edge outlines are attached */
  private hasXrayEdges = false
  /** when set, only these structure ids render (region browsing) */
  private regionFilter: Set<string> | null = null
  /** the camera pose captured before the current focus chain — restored on
   *  deselect so leaving a zoomed structure returns the previous view (the
   *  svitylo "deselecting a zoomed structure brings the camera back") */
  private preFocusView: { position: THREE.Vector3; target: THREE.Vector3 } | null = null
  /** which body model is shown: both assemblies, or one sex's organs */
  private sexMode: SexMode = 'both'
  /** Gated context decoration (EXP-13): meshes that ride the scene WITH a
   *  structure id but WITHOUT being pickable parts — the head-cluster skull
   *  context behind the face muscles. They follow the same visibility
   *  engines as the parts (depth chips, per-sid hides, region filter, sex
   *  modes), so a "hide everything" pass clears them too — ungated, the
   *  skull cluster was the lone survivor on an empty stage. */
  private decoMeshes: { mesh: THREE.Object3D; sid: string; layer: number }[] = []
  /** true while a runtime-downloaded NIH/HRA specimen owns the stage — the
   *  female-body clone machinery and the core-atlas supplements stay off a
   *  specimen scene (cloning a 660-mesh HRA body would duplicate every
   *  pick target and stretch the framing box to nothing) */
  private specimenScene = false
  /** x-ray mode: non-selected organs render semi-transparent so inner
   *  structures (nephrons, conduction tissue, fetal parts…) show through */
  private xrayOn = false
  /** procedural female assembly merged into real-mesh scenes (which ship
   *  male geometry only) so the female body model has real organs to show */
  private female: { group: THREE.Group; parts: Part[] } | null = null
  private femaleInScene = false
  /** anatomical x position of the fitted supplement (female mode) */
  private femaleBaseX: number | null = null
  /** the pelvic anchor box the supplement was fitted against — drives the
   *  side-by-side teaching offset on fragment scenes (no female body) */
  private femaleAnchorBox: THREE.Box3 | null = null
  /** the full female body: a clone of the entire real-mesh body whose
   *  geometry is deep-copied and warped to female proportions
   *  (narrower shoulders, wider hips, breast domes, shorter stature — see
   *  builders/FemaleBody.ts). Male reproductive geometry is hidden on her
   *  and the female supplement rides her. Shown side-by-side with the male
   *  body under 'both', or ALONE in place of the male body under 'female'. */
  private femaleBody: THREE.Group | null = null
  private femaleBodyInScene = false
  /** the COOPERATIVE female-body build (SEXSWAP-BLACK): the old synchronous
   *  ensureFemaleBody cloned and warped the whole real-mesh body inside one
   *  setSexMode call — two ~6 s long tasks froze the tab for ~13 s and the
   *  following one-frame geometry-upload burst could kill the WebGL context
   *  (a permanently black 3D pane until refresh — the reported "switching
   *  male to female makes the live black"). The clone phase stays sync
   *  (cheap, geometry shared); the warp runs as a chunked task queue driven
   *  from idle ticks (see tickFemaleWarp), so the page stays interactive
   *  while she builds and the swap lands when the plan completes. */
  private femaleBodyBuild: {
    clone: THREE.Object3D
    plan: FemaleWarpPlan
    srcMeshes: THREE.Mesh[]
    dstMeshes: THREE.Mesh[]
  } | null = null
  /** resolved when the pending female-body build settles (built or cancelled) */
  private femaleSettledCbs: (() => void)[] = []
  /** true while the male built.group is attached to the scene — under the
   *  single 'female' mode the female body replaces it entirely */
  private maleBodyInScene = false
  /** clone parts — the per-body sex gating and off-scene hiding key off these */
  private femaleBodyParts = new Set<Part>()
  /** x offset that parks the female body clear of the male body */
  private femaleBodyOffsetX = 0
  /** set when the clone attached outside setSexMode (the async supplement
   *  attach) — the next setSexMode owes the union reframe then */
  private dualFrameOwed = false
  /** procedural interior geometry (kidney pyramids/calyces/pelvis) fitted
   *  inside real organ meshes; revealed by X-ray mode */
  private interiors: { group: THREE.Group; parts: Part[]; anchor: string }[] = []
  /** the macro nephron supplement (loop of Henle teaching overlay) — built
   *  once and cached, fitted beside the kidneys of every real urinary scene */
  private nephronSupp: { group: THREE.Group; parts: Part[] } | null = null
  private nephronInScene = false
  /** The cached pulmonary-circuit overlay (the real-frame PA/PV completion
   *  — see builders/pulmonaryOverlay.ts); built once, attached per real
   *  scene that carries the heart. */
  private pulmonaryOverlay: { group: THREE.Group; parts: Part[] } | null = null
  private pulmonaryInScene = false
  /** the male supplement (ductus deferens, ejaculatory ducts, bulbourethral
   *  glands, scrotum) — built in world space against the CURRENT scene's
   * real anchors, so it is rebuilt (not cached) on every attach */
  private maleSupp: { group: THREE.Group; parts: Part[] } | null = null
  private maleInScene = false
  private hoverLabel: CSS2DObject
  private selLabel: CSS2DObject
  /** watches the host's reveal/hide class flips (loading overlay lifecycle). */
  private hostObserver: MutationObserver | null = null
  /** persistent structure pins — small always-on labels for every visible structure. */
  private pinPool = new Map<string, CSS2DObject>()
  /** on-screen budget for the persistent pin pool (the decluttering cap). */
  private pinBudget = 16
  /** wall-clock stamp of the last pin rebuild — the ~150 ms declutter throttle. */
  private pinLastRebuild = 0
  /** signature of the view state the current pool was laid out against. */
  private pinKey = ""
  /** bumped on every scene swap so a fresh scene always re-declutters. */
  private sceneVersion = 0
  /** in-flight camera animation — a cinematic pull-back arc (quadratic
   *  Bezier through an elevated apex) plus the eased look-target glide. */
  private focusAnim: {
    from: THREE.Vector3
    to: THREE.Vector3
    apex: THREE.Vector3
    tFrom: THREE.Vector3
    tTo: THREE.Vector3
    start: number
    duration: number
  } | null = null
  /** camera-flight speed preference — scales the cinematic flight duration. */
  private cameraSpeed: 'slow' | 'normal' | 'fast' = 'normal'
  /** the cinematic focus-flight toggle (Settings → Animations) — false cuts
   *  every focus hop instantly instead of flying the arc. */
  private focusFlight = true
  private downPt = { x: 0, y: 0 }
  private raf = 0
  private raycaster = new THREE.Raycaster()
  /** on-demand rendering: only draw when something actually changed */
  private dirty = true
  private pulsing = 0
  /** per-instance X-ray edge line material — never a shared module global (3D-19) */
  private edgeLines: THREE.LineBasicMaterial
  /** true once dispose() ran or the WebGL context was lost — deferred
   *  timers and rAF chains bail on it (3D-03, 3D-16) */
  private disposed = false
  /** pending window timeouts (flash restorers) — all cleared in dispose (3D-16) */
  private pendingTimeouts = new Set<number>()
  /** WEBXR-01: true while an immersive-vr session owns the frames — the
   *  on-demand rAF loop is suspended for its duration (enterXR/exitXR). */
  private xrActive = false
  /** true while a pointer button is held — drags suspend hover picking (3D-13) */
  private pointerDown = false
  /** latest pointermove event awaiting its one-per-frame pick (3D-13) */
  private pendingHover: PointerEvent | null = null
  /** rAF guard so at most one hover pick runs per animation frame (3D-13) */
  private hoverPickQueued = false
  /** cached kidney interiors per anchor sid — reused across scene attaches (3D-15) */
  private interiorCache = new Map<string, { group: THREE.Group; parts: Part[] }[]>()
  /** last raw device pixel ratio seen — drives re-applying the canvas ratio (3D-12) */
  private lastRawDpr = 1
  /** last applied CSS size — ZOOM-FLICKER: an unchanged geometry must make
   *  resize() a no-op; every earlier ResizeObserver tick re-ran setSize()
   *  unconditionally, and each setSize wipes the drawing buffer (one to two
   *  black frames) — the black window/rectangle that flashed while zooming
   *  in/out in the explorer and atlas. */
  private lastSizeW = 0
  private lastSizeH = 0
  /** the quality tier's pixel-ratio cap — respected on DPR changes too (3D-12) */
  private pixelRatioCap = 2
  /** the active DPR media query + handler — removed in dispose (3D-12) */
  private dprQuery: MediaQueryList | null = null
  private dprHandler: (() => void) | null = null
  /** webglcontextlost handler — removed in dispose (3D-03) */
  private contextLostHandler: ((e: Event) => void) | null = null
  /** motion state of the current frame — pin DOM probes skip while true (3D-14) */
  private frameInMotion = false
  /** the pin layout owes a settled (probe-pass) rebuild after motion ends (3D-14) */
  private pinsOweSettle = false
  /** explicitly hidden structure ids (the explorer's Hide action): while a
   *  sid rides this set its meshes never render, exactly like a hidden layer
   * — the set is null-aware so clearing restores everything at once. */
  private hiddenSids: Set<string> | null = null
  /** the external-genitalia gate (INIT-01): while true the GENITAL_SIDS
   *  meshes stay off the stage - the modest initial whole-body view, exactly
   *  like the Genitals chip was toggled off. A LIVE selection forces through
   *  so picking a genital structure to study always shows it (the explorer's
   *  Hide-action contract). */
  private genitalsHidden = false
  /** the cross-section annotations (SEC-ANN-01): the notes and calipers the
   *  student pinned on the live CT-style plane — rendered as CSS2D pins at
   *  their structures' anchors, but only while the CURRENT plane actually
   *  slices those structures (a pin follows its plane, not the camera). */
  private sectionAnnotations: SectionAnnotation[] = []
  private sectionPins: CSS2DObject[] = []
  /** the unregister callback for the shared-material repaint hook — dropped
   *  in dispose so a dead manager never stays in the invalidator set. */
  private unregisterInvalidator: (() => void) | null = null

  /** Mark the frame as changed — the render loop picks it up on the next tick. */
  invalidate() {
    this.dirty = true
    // the memoized world anchors and the collision markers describe the
    // pre-change scene state — drop them so the next reader recomputes
    this.anchorCache.clear()
    this.clearCollisionMarkers()
  }

  constructor(host: HTMLElement, events: SceneEvents = {}, rendererFactory?: SceneRendererFactory) {
    this.host = host
    this.events = events
    // Dev-only QA hook: window.__alSceneManager exposes the live manager so
    // automated browser checks can inspect part placement and label state.
    if (import.meta.env.DEV) {
      ;(window as unknown as Record<string, unknown>).__alSceneManager = this
    }
    const w = host.clientWidth || 800
    const h = host.clientHeight || 600
    // the factory hook decides the backend (WebGL tiers here, WebGPU from
    // src/three/webgpu.ts when the opt-in renderer is on)
    this.renderer = rendererFactory?.(host) ?? createRenderer()
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    // THRE-TRIM crash guard: three.js' onFirstUse shader diagnostics call
    // gl.getProgramInfoLog(program).trim() the first time a program's
    // uniforms are requested — on a WebGL context that died without (yet)
    // firing webglcontextlost (GPU reset, context-pressure eviction from
    // other tabs) the info log returns null and the diagnostics themselves
    // throw "Cannot read properties of null (reading 'trim')", crashing the
    // whole viewer through the ErrorBoundary. The diagnostics are a dev aid;
    // shipping with them off eliminates the entire crash class while valid
    // shaders render identically.
    this.renderer.debug.checkShaderErrors = false
    // remember the raw ratio so resize() can detect later DPR drift (3D-12)
    this.lastRawDpr = window.devicePixelRatio || 1
    this.renderer.setSize(w, h)
    this.renderer.localClippingEnabled = true
    // Neutral tone mapping: ACES' filmic curve compressed pale tissues
    // (bone, lung, gland) to within a couple of RGB units of the backdrop —
    // the neutral curve keeps their authored hue/contrast so light anatomy
    // stays readable against the studio stage.
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1.0
    // soft shadows: the key light casts, the ground catcher receives
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.renderer.domElement.classList.add('al-canvas')
    host.appendChild(this.renderer.domElement)
    // authored glass (cornea, lens, humors) needs its black environment bound
    // before the first frame so transmission shows the tissue behind it — a
    // WebGL-only PMREM path; the WebGPU backend gets its room environment
    // through the three/webgpu PMREM pipeline in ensureEnvironment instead
    if (this.renderer instanceof THREE.WebGLRenderer) {
      bindGlassEnvironment(this.renderer)
    }

    this.labelRenderer = new CSS2DRenderer()
    this.labelRenderer.setSize(w, h)
    Object.assign(this.labelRenderer.domElement.style, {
      position: 'absolute',
      inset: '0',
      pointerEvents: 'none',
    })
    host.appendChild(this.labelRenderer.domElement)

    this.camera = new THREE.PerspectiveCamera(34, w / h, 1, 30000)
    this.camera.position.set(0, 300, 780)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    // full mouse interaction, explicit by design: rotate (left), pan (right
    // or two-finger), zoom (wheel / pinch). The generous, snappy tuning lets
    // users pull far out, dive in close, and move with real speed — the
    // body is ~1.7 units tall in procedural space and ~1.75 in real space.
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.12
    this.controls.enableRotate = true
    this.controls.enablePan = true
    this.controls.enableZoom = true
    this.controls.rotateSpeed = 1.0
    this.controls.zoomSpeed = 1.6
    this.controls.panSpeed = 1.2
    this.controls.screenSpacePanning = true
    // right-drag pans; the default context menu must never steal it
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    }
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    }
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault())
    // a lost WebGL context kills the manager: stop the render loop and mark
    // it dead so deferred callbacks never touch the lost context (3D-03)
    this.contextLostHandler = (e: Event) => {
      e.preventDefault()
      cancelAnimationFrame(this.raf)
      this.disposed = true
      this.dirty = false
      // tell the host so a recovery affordance replaces the silent freeze
      this.events.onContextLost?.()
    }
    this.renderer.domElement.addEventListener('webglcontextlost', this.contextLostHandler)
    // watch for device-pixel-ratio changes (browser zoom, monitor moves) so
    // the canvas pixel ratio follows them (3D-12)
    this.watchDpr()
    // host reveal/hide class flips (loading overlays) invalidate the frame so
    // a pin pool laid out under a covered canvas re-declutters once it clears
    this.hostObserver = new MutationObserver(() => this.invalidate())
    this.hostObserver.observe(host, { attributes: true, attributeFilter: ["class", "style"] })
    this.controls.target.set(0, 300, 0)
    this.controls.maxDistance = 16000
    this.controls.minDistance = 15
    this.controls.autoRotateSpeed = 1.1
    // fatter envelopes for line/point picking so thin strands (zonules,
    // nerve fibers, vessels) hover reliably at body scale
    if (this.raycaster.params.Line) this.raycaster.params.Line.threshold = 4
    if (this.raycaster.params.Points) this.raycaster.params.Points.threshold = 6
    // any user interaction (orbit / zoom / pan) marks the frame dirty
    this.controls.addEventListener('change', () => {
      this.dirty = true
    })

    // lights
    const hemi = new THREE.HemisphereLight(0xfff6e8, 0x5c665f, 0.95)
    const key = new THREE.DirectionalLight(0xffffff, 1.15)
    key.position.set(220, 620, 420)
    // the only shadow caster; its camera is refitted per scene in setScene
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.bias = -0.0004
    this.key = key
    const rim = new THREE.DirectionalLight(0xd6f4ef, 0.5)
    rim.position.set(-320, 240, -380)
    // invisible ground plane that only shows the received soft shadow
    const catcher = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShadowMaterial({ opacity: 0.16 }),
    )
    catcher.rotation.x = -Math.PI / 2
    catcher.receiveShadow = true
    catcher.visible = false
    this.shadowCatcher = catcher
    this.scene.add(hemi, key, key.target, rim, this.extra, catcher)

    assignClipPlane(this.clipPlane)
    // the X-ray bone outlines follow the same cross-section as the bones — a
    // per-instance clone so no manager mutates the shared template (3D-19)
    this.edgeLines = edgeLineMaterial.clone()
    this.edgeLines.clippingPlanes = [this.clipPlane]
    this.edgeLines.clipShadows = true
    this.applyTheme(this.theme)

    // join the shared-material repaint registry: the toolbar highlight
    // picker and the colorblind toggle mutate SHARED materials outside this
    // manager — their invalidation call repaints this canvas on the same
    // tick, so a new highlight color shows without any pointer move (the
    // "wave the mouse over the 3D to see the new color" defect).
    this.unregisterInvalidator = registerSceneInvalidator(() => this.invalidate())

    // labels
    this.hoverLabel = makeLabel('al-label', '')
    this.selLabel = makeLabel('al-label is-active', '')
    this.hoverLabel.visible = false
    this.selLabel.visible = false
    this.scene.add(this.hoverLabel, this.selLabel)

    // keyboard camera control — canvas is focusable; arrows orbit,
    // Shift+arrows pan, +/- zoom, 0 re-frames the scene.
    this.renderer.domElement.tabIndex = 0
    this.renderer.domElement.classList.add('al-canvas-keys')
    this.renderer.domElement.addEventListener('keydown', (e) => {
      const pan = e.shiftKey
      switch (e.key) {
        case 'ArrowLeft':
          if (pan) this.panBy(-90, 0)
          else this.nudgeOrbit(8, 0)
          break
        case 'ArrowRight':
          if (pan) this.panBy(90, 0)
          else this.nudgeOrbit(-8, 0)
          break
        case 'ArrowUp':
          if (pan) this.panBy(0, 70)
          else this.nudgeOrbit(0, 6)
          break
        case 'ArrowDown':
          if (pan) this.panBy(0, -70)
          else this.nudgeOrbit(0, -6)
          break
        case '+': case '=':
          this.zoomBy(0.72)
          break
        case '-': case '_':
          this.zoomBy(1.4)
          break
        case '0':
          this.resetView()
          break
        default:
          return
      }
      e.preventDefault()
    })

    // picking
    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this.downPt = { x: e.clientX, y: e.clientY }
      // a held pointer is an orbit/pan/zoom drag — hover picking suspends
      // for its whole duration (3D-13)
      this.pointerDown = true
    })
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      this.pointerDown = false
      const moved = Math.hypot(e.clientX - this.downPt.x, e.clientY - this.downPt.y)
      if (moved > 7) return
      const hit = this.pickAt(e)
      this.events.onPick?.(hit)
    })
    this.renderer.domElement.addEventListener('pointercancel', () => {
      // an aborted drag also releases the hover-pick suspension (3D-13)
      this.pointerDown = false
    })
    this.renderer.domElement.addEventListener('pointermove', (e) => {
      // drags never re-pick (the camera is moving) and at most one pick runs
      // per animation frame — the latest event wins (3D-13)
      if (this.pointerDown) return
      this.pendingHover = e
      if (this.hoverPickQueued) return
      this.hoverPickQueued = true
      requestAnimationFrame(() => {
        this.hoverPickQueued = false
        const evt = this.pendingHover
        this.pendingHover = null
        if (!evt || this.pointerDown || this.disposed) return
        const hit = this.pickAt(evt, true)
        if (hit !== this.hovered) {
          this.hovered = hit
          this.events.onHover?.(hit)
          this.updateLabels()
          this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab'
        }
      })
    })
    this.renderer.domElement.addEventListener('pointerleave', () => {
      // a leave during a drag must not resurrect mid-drag picking — the
      // pointer capture keeps the upcoming pointerup on the canvas (3D-13)
      this.pendingHover = null
      if (this.hovered) {
        this.hovered = null
        this.events.onHover?.(null)
        this.updateLabels()
      }
    })

    this.loop()
  }

  setNameResolver(fn: (sid: string) => string) {
    this.nameOf = fn
  }

  /** The measured caliper — minimum vertex-to-vertex distance in
   *  MILLIMETRES between two structures' live meshes: the same
   *  nearest-vertex method the connection audit used to weld the vessel
   *  chains. Each side samples at most ~2500 world-space points (stride
   *  chosen per mesh), so even the whole-body meshes answer in one click
   *  without freezing the loop; the sampled result is an upper bound of
   *  the true surface gap, accurate to the stride. Returns null when
   *  either structure has no live geometry. */
  caliperDistance(sidA: string, sidB: string): number | null {
    const cloudA = this.samplePoints(sidA, 2500)
    const cloudB = this.samplePoints(sidB, 2500)
    if (cloudA.length === 0 || cloudB.length === 0) return null
    // brute-force nearest pair over the two bounded clouds (≤6.25M ops)
    let best = Infinity
    for (let i = 0; i < cloudA.length; i += 3) {
      const ax = cloudA[i], ay = cloudA[i + 1], az = cloudA[i + 2]
      for (let j = 0; j < cloudB.length; j += 3) {
        const dx = ax - cloudB[j]
        const dy = ay - cloudB[j + 1]
        const dz = az - cloudB[j + 2]
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < best) best = d2
      }
    }
    return Math.sqrt(best)
  }

  /** Collect up to `cap` world-space sample points from a structure's live
   *  meshes (a flat Float32Array of xyz triples). Strides big meshes so the
   *  cloud stays bounded; small meshes contribute every vertex. */
  private samplePoints(sid: string, cap: number): Float32Array {
    const parts = this.bySid.get(sid)
    if (!parts?.length) return new Float32Array(0)
    const out: number[] = []
    const v = new THREE.Vector3()
    for (const part of parts) {
      const mesh = part.mesh as THREE.Mesh
      const geom = mesh.geometry as THREE.BufferGeometry | null
      const pos = geom?.attributes?.position as THREE.BufferAttribute | undefined
      if (!pos) continue
      mesh.updateWorldMatrix(true, false)
      const count = pos.count
      // stride so this mesh contributes at most its fair share of the cap
      const share = Math.max(1, Math.floor(cap / parts.length))
      const stride = Math.max(1, Math.ceil(count / share))
      for (let i = 0; i < count; i += stride) {
        v.set(pos.getX(i), pos.getY(i), pos.getZ(i))
        v.applyMatrix4(mesh.matrixWorld)
        out.push(v.x, v.y, v.z)
        if (out.length >= cap * 3) return new Float32Array(out)
      }
    }
    return new Float32Array(out)
  }

  setEvents(events: SceneEvents) {
    this.events = events
  }

  /* ——— POS-API: the public per-mesh position accessors ——————————————————
   *
   * The classroom shared pins consume exactly these two calls: a pin's 3D
   * anchor comes from worldPositionOfSid and its screen-space twin from
   * screenProjectionOfSid, so a shared pin on a follower's canvas lands at
   * the same anatomical point the presenter aimed at. Anchors are the same
   * teaching anchors the callouts, pins and camera use (the family bbox
   * center, or the canonical micro-surface station for structures proxied
   * onto a whole-body surface), memoized per scene epoch.
   */

  /**
   * The world-space anchor of a structure — the bbox center of its whole
   * part-of family (after every group transform), or the canonical
   * micro-surface station the camera would frame for a micro structure
   * proxied onto a whole-body surface. Memoized per scene epoch (and cleared
   * by invalidate()); the returned vector is a private clone. Classroom
   * shared pins consume this as their geometric anchor.
   */
  worldPositionOfSid(sid: string): THREE.Vector3 | null {
    if (this.anchorCacheEpoch !== this.sceneEpoch) {
      this.anchorCache.clear()
      this.anchorCacheEpoch = this.sceneEpoch
    }
    const cached = this.anchorCache.get(sid)
    if (cached) return cached.clone()
    const anchor = this.anchorOfSid(sid)
    if (!anchor) return null
    this.anchorCache.set(sid, anchor)
    return anchor.clone()
  }

  /**
   * Project a structure's world anchor into CSS pixel coordinates of the
   * live host: x/y ride the host's client rect (the same space the CSS2D
   * label layer and the pin declutterer use), and visible reads false when
   * the anchor sits behind the camera / outside the clip frustum, when the
   * cross-section plane cut the structure away, or when no mesh of its
   * family is currently visible (the label-suppression contract). Classroom
   * shared pins consume this to place their DOM twins over the canvas.
   */
  screenProjectionOfSid(sid: string): { x: number; y: number; visible: boolean } | null {
    const world = this.worldPositionOfSid(sid)
    if (!world) return null
    const w = this.host.clientWidth || 800
    const h = this.host.clientHeight || 600
    const shot = ProjectAnchorToScreen(world, this.camera, w, h)
    // the manager-side halves of visibility: the cross-section plane and
    // the structure's mesh flags (the label-suppression contract)
    const clipped = this.clipPlane.distanceToPoint(world) < 0
    const visible = shot.visible && !clipped && this.anyPartVisible(this.resolveSid(sid))
    return { x: shot.x, y: shot.y, visible }
  }

  /* ——— the living atlas (the heartbeat + pulse-wave animation) —————————
   *
   * The heart's chambers contract in sequence (atria first, then the
   * ventricles), the four valves flutter through the cycle, and a pulse
   * wave travels down the welded arterial chains — each vessel dilating
   * as the wave passes its height. The mode forces continuous rendering
   * while armed and never starts under reduced motion.
   */
  private living = false
  private livingBpm = 72
  private livingTargets: {
    mesh: THREE.Mesh
    base: THREE.Vector3
    kind: 'atria' | 'ventricle' | 'valve' | 'artery'
    /** 0..1 down the body — the pulse wave's arrival delay for arteries */
    wave: number
  }[] = []

  /** Arm/disarm the living atlas. Re-arms itself on scene swaps (the Viewer3D
   *  effect re-applies the flag). Under reduced motion the mode refuses to
   *  start (a static, un-armed scene stays). */
  setLiving(on: boolean) {
    if (on && reduceMotionActive()) on = false
    this.living = on
    if (on) this.armLiving()
    else this.releaseLiving()
    this.dirty = true
  }

  /** The living mode's live state (the toolbar switch reflects it). */
  isLiving(): boolean {
    return this.living
  }

  /** Collect the animation targets from the live scene: the four chambers,
   *  the four authored valves, and the arterial chain the connection audit
   *  welded (aorta down to the tibials, plus the arm/head/renal branches). */
  private armLiving() {
    this.releaseLiving()
    const roles: { sids: string[]; kind: 'atria' | 'ventricle' | 'valve' | 'artery' }[] = [
      { sids: ['right-atrium', 'left-atrium'], kind: 'atria' },
      { sids: ['right-ventricle', 'left-ventricle'], kind: 'ventricle' },
      { sids: ['tricuspid-valve', 'mitral-valve', 'aortic-valve', 'pulmonary-valve'], kind: 'valve' },
      {
        sids: [
          'aorta', 'common-iliac-artery', 'external-iliac-artery', 'femoral-artery',
          'popliteal-artery', 'tibial-artery', 'common-carotid-artery', 'subclavian-artery',
          'axillary-artery', 'brachial-artery', 'renal-artery',
        ],
        kind: 'artery',
      },
    ]
    // the scene's y-extent normalizes each artery's wave delay
    const bounds = this.built?.bounds ?? null
    const yLo = bounds?.min.y ?? 0
    const yHi = Math.max(bounds?.max.y ?? 1, yLo + 1)
    const box = new THREE.Box3()
    for (const { sids, kind } of roles) {
      for (const sid of sids) {
        for (const part of this.familyPartsOf(sid)) {
          part.mesh.traverse((c) => {
            const m = c as THREE.Mesh
            if (!m.isMesh) return
            let wave = 0
            if (kind === 'artery') {
              box.setFromObject(m)
              const mid = (box.min.y + box.max.y) / 2
              wave = 1 - Math.min(1, Math.max(0, (mid - yLo) / (yHi - yLo)))
            }
            this.livingTargets.push({ mesh: m, base: m.scale.clone(), kind, wave })
          })
        }
      }
    }
  }

  /** Restore every living target to its resting scale (scene swaps, mode
   *  off, or reduced motion taking over). */
  private releaseLiving() {
    for (const t of this.livingTargets) t.mesh.scale.copy(t.base)
    this.livingTargets = []
  }

  /* ——— PATHOLOGY-01: disease-state overlays on the living atlas ———————————
   * Two exemplary disease states ride the existing overlay/pulse machinery:
   *   atheroma    — yellow-ochre lipid plaques seeded ON the arterial tree
   *                 (attached as children of the artery meshes, so they ride
   *                 the same visibility, sex/age gates, cross-section clip
   *                 and the travelling pulse-wave dilation the wall rides);
   *   hypertrophy — the left ventricle's myocardium held ~18% larger with a
   *                 darker working-myocardium tint, the living beat still
   *                 running on top (the wall contracts from the enlarged
   *                 resting scale — the classic pressure-overload picture).
   * Lesions never pick (raycast disabled) and are rebuilt on every scene
   * swap; the cleared state restores the captured resting scale + material. */
  private pathology: 'atheroma' | 'hypertrophy' | null = null
  private pathologyLesions: { parent: THREE.Object3D; blob: THREE.Object3D }[] = []
  private pathologyHolds: { mesh: THREE.Object3D; base: THREE.Vector3; mat: THREE.Material | null }[] = []
  /** PATHOLOGY-02: the disease severity within the staged state (0..1,
   *  default 0.5) — plaque count/radius/opacity and the ventricular scale
   *  all interpolate on it, deterministically given (kind, stage). */
  private pathologyStage = 0.5
  /** CUST-LBL: the persisted user labels the host feed wants on stage — a
   *  dedicated pool renders them (separate from the decluttered structure
   *  pins: user content is never ranked away), re-anchored per scene swap. */
  private customLabels: { sid: string; text: string; color?: string }[] = []
  private userLabelPool = new Map<string, CSS2DObject>()
  private userLabelSpecs = new Map<string, { text: string; color: string }>()
  private userLabelBudget = 40
  /** POS-API: per-sid world anchors memoized against the live scene — the
   *  classroom shared pins and any projection consumer read these; the
   *  cache invalidates on scene swaps (the epoch) and invalidate() calls. */
  private anchorCache = new Map<string, THREE.Vector3>()
  private anchorCacheEpoch = -1
  /** DEMO-3D: the live demographic proportion profile + the per-mesh authored
   *  transforms captured before the first rescale (restore on adult). */
  private demographicProfile: DemographicProfile = 'adult'
  private demographicBases = new WeakMap<THREE.Object3D, { position: THREE.Vector3; scale: THREE.Vector3 }>()
  /** 3D-INT: the collision debug overlay — small red wireframe spheres at
   *  interpenetration points, rebuilt on every report, cleared on invalidate. */
  private collisionOverlayOn = false
  private collisionMarkers: THREE.Mesh[] = []
  private collisionMarkerGeo: THREE.SphereGeometry | null = null
  private collisionMarkerMat: THREE.MeshBasicMaterial | null = null
  /** AO-PARITY: the WebGPU PostProcessing pipeline (scene pass + GTAO) —
   *  built lazily behind the tier gate, dropped permanently on any failure
   *  (the composerBroken contract, mirrored for the WebGPU backend). */
  private webgpuPost: import('three/webgpu').PostProcessing | null = null
  private webgpuPostBroken = false

  /** Stage or clear the disease-state overlay (idempotent, PATHOLOGY-02):
   *  the optional stage (0..1, default the previously staged severity)
   *  interpolates the plaque field or the ventricular hold deterministically
   *  given (kind, stage). While the living beat runs, the beat's captured
   *  resting scale is re-armed around the staged size so every frame
   *  contracts FROM the staged resting geometry, never around it. */
  setPathology(kind: 'atheroma' | 'hypertrophy' | null, stage?: number) {
    const nextStage = stage == null ? this.pathologyStage : THREE.MathUtils.clamp(stage, 0, 1)
    if (this.pathology === kind && this.pathologyStage === nextStage) return
    // park the beat at its resting scale first — the re-arm below then
    // captures the freshly staged resting geometry, not a mid-beat one
    if (this.living) this.releaseLiving()
    this.clearPathology()
    this.pathology = kind
    this.pathologyStage = nextStage
    if (kind) this.applyPathology()
    if (this.living) this.armLiving()
    // the staged field/hold CHANGED the live geometry (plaque children ride
    // the walls, the held ventricle rescales) — drop the memoized world
    // anchors so the shared pins and projections read the staged state
    this.invalidate()
  }

  /** The currently staged disease state (null = the healthy atlas). */
  getPathology() {
    return this.pathology
  }

  /** The staged severity within the disease state (0..1, 0.5 the default). */
  getPathologyStage() {
    return this.pathologyStage
  }

  /** The arterial sids atheroma seeds its plaques along — the same welded
   *  chains the living pulse wave travels. */
  private static readonly ATHEROMA_SIDS: readonly string[] = [
    'aorta', 'common-iliac-artery', 'external-iliac-artery', 'femoral-artery',
    'popliteal-artery', 'tibial-artery', 'common-carotid-artery', 'subclavian-artery',
    'axillary-artery', 'brachial-artery', 'radial-artery', 'renal-artery',
    'coronary-arteries',
  ]

  /** The shared plaque blob geometry + material (built once per manager —
   *  the material registers with the clip plane so cross-sections cut it). */
  private lesionGeo: THREE.SphereGeometry | null = null
  private lesionMat: THREE.MeshStandardMaterial | null = null
  /** the staged hypertrophy working-myocardium tint (PATHOLOGY-02) — its
   *  color interpolates from the myocardium tone toward the deep saturated
   *  red as the stage rises; clip-registered like every disease material. */
  private hypertrophyStagedMat: THREE.MeshStandardMaterial | null = null

  /** Deterministic RNG — the same arterial tree regrows the SAME plaque
   *  field on every re-arm (a stable teaching image, not a random blob
   *  shower that changes with every toggle). */
  private seededRng(seed: number) {
    let a = seed >>> 0
    return () => {
      a |= 0
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /** Attach the current disease state's geometry to the LIVE scene's parts. */
  private applyPathology() {
    if (!this.pathology) return
    if (!this.lesionGeo) this.lesionGeo = new THREE.SphereGeometry(1, 12, 10)
    if (!this.lesionMat) {
      this.lesionMat = new THREE.MeshStandardMaterial({
        // yellow-ochre lipid core with a faint glow so small plaques still
        // read at body scale against the artery's red
        color: 0xc9a63a,
        emissive: 0x3a2f08,
        emissiveIntensity: 0.35,
        roughness: 0.45,
        metalness: 0.05,
      })
      registerClipMaterial(this.lesionMat)
    }
    if (this.pathology === 'atheroma') {
      const profile = AtheromaStageProfile(this.pathologyStage)
      // the seeded rng keeps the plaque POSITIONS identical at every stage —
      // only count, radius, opacity and the late-stage lipid glow ride the
      // severity, so a drag of the stage slider reads as the SAME lesions
      // maturing, not a reshuffled field
      this.lesionMat.opacity = profile.opacity
      this.lesionMat.transparent = profile.opacity < 0.999
      this.lesionMat.depthWrite = profile.opacity >= 0.999
      this.lesionMat.emissiveIntensity = 0.35 + profile.emissive
      this.lesionMat.needsUpdate = true
      const rng = this.seededRng(0x414243)
      let arm = 0
      // PASS 1 — collect the wall meshes first: attaching children INSIDE a
      // live traverse() re-visits them forever (the walk follows the array
      // it is mutating), so the hosts gather before any blob is added
      const hosts: THREE.Mesh[] = []
      for (const sid of SceneManager.ATHEROMA_SIDS) {
        for (const part of this.familyPartsOf(sid)) {
          part.mesh.traverse((c) => {
            const host = c as THREE.Mesh
            if (!host.isMesh) return
            const pos = host.geometry.getAttribute('position')
            if (pos == null || pos.count === 0) return
            hosts.push(host)
          })
        }
      }
      // PASS 2 — seed the plaques on the collected walls
      for (const host of hosts) {
        const pos = host.geometry.getAttribute('position')
        // the wall's own size bounds the blob (procedural and real-mesh
        // spaces both work — the plaque is ~14% of the wall's girth)
        const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute)
        const size = new THREE.Vector3()
        box.getSize(size)
        const span = Math.max(0.001, Math.min(size.x, size.y))
        // 2–3 plaques per wall segment at mid-stage (the count factor hits
        // exactly 1.0 at stage 0.5), riding the wall's own surface
        const n = Math.max(1, Math.round((2 + (arm++ % 2)) * profile.countFactor))
        for (let i = 0; i < n; i++) {
          const which = Math.floor(rng() * pos.count)
          const b = new THREE.Mesh(this.lesionGeo!, this.lesionMat!)
          b.position.set(pos.getX(which), pos.getY(which), pos.getZ(which))
          const g = span * (0.10 + 0.07 * rng()) * profile.radiusScale
          b.scale.set(g, g * (0.7 + 0.5 * rng()), g)
          // lesions are NEVER pick targets — the wall under them stays
          // the selectable structure
          b.raycast = () => {}
          b.userData.pathology = 'atheroma'
          host.add(b)
          this.pathologyLesions.push({ parent: host, blob: b })
        }
      }
      return
    }
    if (this.pathology === 'hypertrophy') {
      const profile = HypertrophyStageProfile(this.pathologyStage)
      if (!this.hypertrophyStagedMat) {
        this.hypertrophyStagedMat = new THREE.MeshStandardMaterial({
          roughness: 0.5,
          metalness: 0.02,
          emissive: 0x1c0808,
          emissiveIntensity: 0.2,
        })
        registerClipMaterial(this.hypertrophyStagedMat)
      }
      // the wall tint deepens with the stage: the healthy myocardium tone
      // at stage 0 slides toward the saturated pressure-overload red at 1
      this.hypertrophyStagedMat.color.set(0xb04e55).lerp(new THREE.Color(0x8f2b2b), profile.wallTint)
      this.hypertrophyStagedMat.needsUpdate = true
      for (const sid of ['left-ventricle', 'interventricular-septum']) {
        for (const part of this.familyPartsOf(sid)) {
          part.mesh.traverse((c) => {
            const m = c as THREE.Mesh
            if (!m.isMesh) return
            this.pathologyHolds.push({
              mesh: m,
              base: m.scale.clone(),
              mat: m.material as THREE.Material | null,
            })
            // the staged resting myocardium (×1.0 at stage 0 to ×1.28 at
            // stage 1) — the beat still runs on top of THIS resting scale
            m.scale.multiplyScalar(profile.ventricleScale)
            m.material = this.hypertrophyStagedMat!
          })
        }
      }
    }
  }

  /** Strip every lesion and restore every held scale/material (scene swap
   *  or mode off). */
  private clearPathology() {
    for (const { parent, blob } of this.pathologyLesions) parent.remove(blob)
    this.pathologyLesions = []
    for (const h of this.pathologyHolds) {
      h.mesh.scale.copy(h.base)
      const held = h.mesh as THREE.Mesh
      if (h.mat != null && held.isMesh) held.material = h.mat
    }
    this.pathologyHolds = []
    this.pathology = null
  }

  /** Re-arm the disease state on the CURRENT scene (called at the end of
   *  every setScene so a swapped arterial tree regrows its plaque field) —
   *  the staged severity rides along, and the beat's resting capture is
   *  refreshed so the swap never leaves it contracting around stale sizes. */
  private syncPathology() {
    const kind = this.pathology
    if (!kind) return
    if (this.living) this.releaseLiving()
    this.clearPathology()
    this.pathology = kind
    this.applyPathology()
    if (this.living) this.armLiving()
  }

  /** One animation step — called every frame while the mode is armed. */
  private stepLiving(now: number) {
    if (this.livingTargets.length === 0) return
    const period = 60000 / this.livingBpm
    const phi = (now % period) / period
    // the cardiac cycle: atrial systole 0..0.15, ventricular systole 0.12..0.45
    const atrialK = phi < 0.15 ? Math.sin(Math.PI * phi / 0.15) : 0
    const ventK = phi >= 0.12 && phi < 0.45 ? Math.sin(Math.PI * (phi - 0.12) / 0.33) : 0
    for (const t of this.livingTargets) {
      switch (t.kind) {
        case 'atria': {
          // atria contract (shrink briefly) as they top up the ventricles
          const s = 1 - 0.028 * atrialK
          t.mesh.scale.copy(t.base).multiplyScalar(s)
          break
        }
        case 'ventricle': {
          // the ventricles contract harder — the ejection
          const s = 1 - 0.036 * ventK
          t.mesh.scale.copy(t.base).multiplyScalar(s)
          break
        }
        case 'valve': {
          // the leaflets flutter through the cycle's moving phases
          const open = Math.max(atrialK, ventK)
          t.mesh.scale.copy(t.base).multiplyScalar(1 + 0.1 * open)
          break
        }
        case 'artery': {
          // the pulse wave: a travelling dilation that leaves the heart at
          // phi ≈ 0.2 and arrives at the feet about a quarter-cycle later
          const p = (phi - 0.2 - t.wave * 0.25 + 1) % 1
          const gauss = Math.exp(-((p - 0.3) ** 2) / 0.006)
          t.mesh.scale.copy(t.base).multiplyScalar(1 + 0.024 * gauss)
          break
        }
      }
    }
  }

  setScene(built: BuiltScene, opts: { frame?: boolean; focusProxy?: Record<string, string>; specimen?: boolean } = {}) {
    if (this.built) {
      // release the outgoing scene's throwaway geometry before the swap —
      // only meshes marked procedural (freshly built preview scenes) go; the
      // GLB-cached real meshes and cached supplement groups survive (3D-02)
      this.disposeScene(this.built)
      this.scene.remove(this.built.group)
      this.maleBodyInScene = false
    }
    // strip any X-ray outlines while the outgoing parts are still reachable,
    // then detach the female supplement and the procedural interiors
    // (owners re-attach what the new scene needs)
    this.removeXrayEdges()
    this.detachFemaleSupplement()
    // the full-body clone belongs to the outgoing scene — drop it; the
    // 'both' view rebuilds it lazily against the incoming body
    this.detachFemaleBody()
    this.detachInteriors()
    // the macro nephron overlay is re-fitted by the urinary owner after the
    // fresh scene attaches (setScene strips it like every other supplement)
    this.detachNephronSupplement()
    // the pulmonary-circuit overlay is re-attached by the fresh scene itself
    // when it carries a real-frame heart (same strip-then-reown contract)
    this.detachPulmonaryOverlay()
    // the male supplement is scene-specific — the fresh scene's owner
    // rebuilds it against its own anchors after attaching
    this.detachMaleSupplement()
    this.built = built
    // a specimen scene (the runtime-downloaded NIH/HRA models) never builds
    // the female body clone or the core-atlas supplements
    this.specimenScene = opts.specimen === true
    // ADOPT A COPY, never the cached array: the loaders cache BuiltScene
    // objects (realCache / bodyCache, 3D-02), and every supplement attach
    // below (female-body clone, female/male supplements, interiors, the
    // nephron overlay) PUSHES into this.parts — adopting the cached array
    // by reference would pollute the shared cache with this manager's
    // parts, so a later re-attach of the same cached scene (page remount,
    // load retry, NIH round-trip) would inherit stale clone/supplement
    // parts: doubled supplements, ghost clone meshes parked at the old
    // side-by-side offset, and male-supplement anchor boxes spanning BOTH
    // figures — which stretched the scrotum and ducts halfway to the
    // second body (the misplaced-organs defect).
    this.parts = [...built.parts]
    this.focusProxy = opts.focusProxy ?? {}
    this.bySid.clear()
    for (const p of this.parts) {
      const arr = this.bySid.get(p.sid) ?? []
      arr.push(p)
      this.bySid.set(p.sid, arr)
    }
    // the live anatomy just changed wholesale — flow curves re-derive on the
    // next request (the procedural → real-mesh upgrade is the big one)
    this.sceneEpoch += 1
    this.scene.add(built.group)
    this.maleBodyInScene = true
    // sync the body-model layout immediately — under the single 'female'
    // mode the fresh male group must swap out for the female body right
    // away (the clone is built here under 'both'/'female'), and under
    // 'female' the male parts must already read as out-of-scene for the
    // visibility/pin/framing passes below
    this.syncFemaleBody()
    // every mesh casts onto the ground catcher; none self-receives (the
    // tissue would shade itself muddy otherwise)
    built.group.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) {
        m.castShadow = true
        m.receiveShadow = false
      }
    })
    // record the original tissue of every mesh once, for cheap restore
    for (const p of this.parts) {
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) {
          const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
          if (t) m.userData.origTissue = t
        }
      })
    }
    this.selected = null
    this.hovered = null
    // the pulmonary-circuit completion joins every real-frame scene that
    // carries the heart (the cardio system page + the whole-body merge)
    this.maybeAttachPulmonaryOverlay()
    // a fresh scene frames itself — the svitylo camera-return pose of the
    // outgoing scene's focus chain must never leak into the new framing
    this.preFocusView = null
    this.hoverLabel.visible = false
    this.selLabel.visible = false
    // pins of the outgoing scene must never float over the incoming one — the
    // pool rebuilds against the fresh parts on the next rendered frame
    this.clearPinPool()
    // the user label pins belong to the OUTGOING anchors too — drop the DOM
    // pool here and re-anchor the persisted list against the fresh parts
    // (the same strip-then-reown contract the pin pool and section pins keep)
    this.clearUserLabelPool()
    // DEMO-3D: apply the live demographic profile to the fresh parts BEFORE
    // the frame/shadow/beat passes — the framing must follow the scaled body
    // and the beat's resting capture must see the scaled geometry
    this.applyDemographics()
    // DEMO-3D: under a pediatric profile the framing/clip/shadow passes below
    // must follow the SCALED body — recompute the bounds from the live parts
    // (never mutate built.bounds: the loaders cache the BuiltScene object)
    const frameBounds = this.demographicProfile === 'adult' ? built.bounds : (() => {
      const box = new THREE.Box3()
      for (const p of this.parts) box.expandByObject(p.mesh)
      return box.isEmpty() ? built.bounds : box
    })()
    // force the next dirty frame to re-declutter even when the camera holds
    this.sceneVersion += 1
    // adapt clip + fog range to the scene scale (procedural ~470, real body ~1750).
    // fog sits well beyond the framed body so it never washes out the model.
    const size = frameBounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 120)
    // scene-relative camera near plane: the core body (~1750 units) keeps its
    // classic 1-unit floor, while a meters-scale specimen (the HRA bodies are
    // normalized to ~1700 units, but any small scene stays safe) gets the
    // sub-unit near plane close inspection needs
    this.camera.near = Math.max(0.005, Math.min(1, size.length() * 0.002))
    this.camera.updateProjectionMatrix()
    // the cross-section ceiling sits a small margin above the crown, CAPPED
    // at 20 body-scale units and scaled DOWN with the scene's own height — an
    // absolute +20 left the cut dead on small scenes (an NIH specimen ~1
    // unit tall never engaged the plane until the slider hit ~5%), while the
    // cap keeps the real body's 20-unit slack exactly as before (3D-24)
    this.clipTop = frameBounds.max.y + Math.min(20, Math.max(0.02, size.y * 0.02))
    this.fogNear = radius * 5
    this.fogFar = radius * 9
    // scene-relative close-zoom clamp: the flat 15-unit floor (right for the
    // ~1750-unit body) kept a ~1-unit NIH specimen a city block away — the
    // camera could never approach it, so it read as a speck (3D-24)
    this.controls.minDistance = Math.max(0.001, Math.min(15, size.length() * 0.1))
    this.fitShadowToScene(frameBounds)
    this.setClip(this.clipLast)
    // the living atlas re-arms itself on every scene swap (the chambers,
    // valves and arterial chain re-collect from the fresh meshes)
    if (this.living) this.armLiving()
    this.updateFog()
    // A live region/category filter reframes the camera on what REMAINS
    // visible — a fresh scene swap used to reset to the whole-body bounds,
    // so a region picked while the real mesh streamed ended up framing the
    // entire body around a small filtered subset (the "region never focuses"
    // defect). With no filter the fresh scene frames its own bounds as before.
    if (opts.frame !== false) {
      if (this.regionFilter != null && this.regionFilter.size > 0) this.frameVisible()
      else this.frameScene(frameBounds)
    }
    // re-collect the gated context decoration for the fresh scene graph
    // (the head-cluster skull context and — once built — her warped copy)
    this.collectDecoMeshes()
    this.applyAll()
    // PATHOLOGY-01: a swapped scene (system change, real-mesh upgrade, body
    // merge) regrows the active disease state on the new parts — the plaque
    // field follows the arterial tree it teaches on, at the staged severity
    this.syncPathology()
    // CUST-LBL: re-anchor the persisted user labels onto the fresh scene —
    // labels whose structure is not in this scene stay off-stage silently
    this.syncCustomLabels()
  }

  /** Re-collect the scene's context decoration (EXP-13): every mesh that
   *  carries a structure id but belongs to NO registered part. These are
   *  non-pickable background meshes (the fitted skull context behind the
   *  face muscles and its clone inside the female body); applyAll() gates
   *  them through the same visibility engines as the parts so they can
   *  never outlive a hide pass. Rebuilt from scratch on every structural
   *  change so stale entries never linger. */
  private collectDecoMeshes() {
    this.decoMeshes = []
    // every mesh owned by a registered part (the part mesh itself and all
    // of its descendants) — collected once so the scene walk stays cheap
    const owned = new Set<THREE.Object3D>()
    for (const p of this.parts) {
      owned.add(p.mesh)
      p.mesh.traverse((c) => owned.add(c))
    }
    // walk the live scene AND the female body while she is still detached
    // (ensureFemaleBody builds her BEFORE syncFemaleBody parks her in the
    // scene — a scene-only walk would miss her context copies)
    const roots: THREE.Object3D[] = [this.scene]
    if (this.femaleBody && this.femaleBody.parent !== this.scene) {
      roots.push(this.femaleBody)
    }
    for (const root of roots) {
      root.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const sid = m.userData?.sid
        if (typeof sid !== 'string' || sid.length === 0) return
        if (owned.has(m)) return
        const layer = typeof m.userData?.layer === 'number' ? m.userData.layer : 4
        this.decoMeshes.push({ mesh: m, sid, layer })
      })
    }
  }

  /** Release a built scene's throwaway geometry: only meshes marked
   *  `userData.procedural` (freshly built preview scenes) are disposed —
   *  real-mesh geometry from the GLB caches and cached supplement groups
   *  are reused verbatim and must survive the swap (3D-02). */
  private disposeScene(built: BuiltScene) {
    built.group.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh && mesh.userData?.procedural === true) {
        mesh.geometry.dispose()
      }
    })
  }

  /** Dispose every mesh geometry under a group — shared cached materials
   *  are never touched, only the geometry goes (3D-15). */
  private disposeGroupGeometry(group: THREE.Object3D) {
    group.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh) {
        mesh.geometry.dispose()
      }
    })
  }

  /** Fit the key light and its shadow camera around a scene's bounds, and
   *  size/position the ground shadow catcher beneath it. */
  private fitShadowToScene(bounds: THREE.Box3) {
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, 120)
    // keep the authored key-light direction, scaled to the scene's size
    const dir = new THREE.Vector3(220, 620, 420).normalize()
    const lightDist = radius * 3.4
    this.key.position.copy(center).addScaledVector(dir, lightDist)
    this.key.target.position.copy(center)
    this.key.target.updateMatrixWorld()
    // ortho shadow frustum around the whole body
    const cam = this.key.shadow.camera
    const extent = radius * 1.3
    cam.left = -extent
    cam.right = extent
    cam.top = extent
    cam.bottom = -extent
    cam.near = Math.max(lightDist - radius * 2, 1)
    cam.far = lightDist + radius * 2
    cam.updateProjectionMatrix()
    // bias scaled with the scene so neither tier shows acne nor peter-panning
    this.key.shadow.normalBias = radius * 0.012
    // ground catcher: just below the feet, four horizontal radii across
    const horizontalRadius = Math.max(size.x, size.z) / 2
    this.shadowCatcher.position.set(center.x, bounds.min.y - 6, center.z)
    this.shadowCatcher.scale.set(horizontalRadius * 4, horizontalRadius * 4, 1)
    this.shadowCatcher.visible = this.shadowsOn
  }

  frameScene(bounds: THREE.Box3, minRadius = 60) {
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const radius = Math.max(size.length() / 2, minRadius)
    // aspect-aware fit: the camera's vertical fov is fixed and the
    // horizontal fov scales with the viewport aspect — a wide scene (the
    // side-by-side dual bodies) must fit BOTH extents, so the distance is
    // the max of the vertical and horizontal axis fits. The old
    // diagonal-radius distance over-zoomed wide unions into small figures.
    const vTan = Math.tan((this.camera.fov * Math.PI) / 360)
    const hTan = vTan * (this.camera.aspect > 0 ? this.camera.aspect : 1)
    // depth-aware fit: perspective magnifies the box's NEAREST face, so a
    // deep box (fragment organs spread front-to-back) must be fitted from
    // its near face, not its centre — the centre-fit let near content
    // (protruding penis/vestibule tips) blow past the frame edge while the
    // far half shrank to a speck (the "models clipped at the bottom" defect
    // on the reproductive scene). Adding half the depth to the required
    // distance pushes the whole box, near face included, inside the frustum.
    const vDist = size.y / 2 / vTan + size.z / 2
    const hDist = size.x / 2 / hTan + size.z / 2
    // the fit floors at the scene's OWN diagonal — the absolute minRadius
    // floor (60/vTan ~ 196 units) rendered tiny scenes (an NIH specimen ~1
    // unit tall) as a ~6-px speck; a scene-relative floor keeps body-scale
    // framing EXACTLY as before while small specimens fill the view (3D-24)
    const sizeFloor = Math.max(size.length() * 2.4, 0.001)
    const floorDist = Math.min(minRadius / vTan, sizeFloor)
    let dist = Math.max(Math.max(vDist, hDist) * 1.12, floorDist)
    // the dual-body union keeps a modest extra margin so both complete
    // figures clear the pane edges side by side (the control strip moved
    // BELOW the canvas — the retired floating-strip 1.35× pull-back left
    // the two figures shrink-wrapped in empty space)
    const dual = size.x > 900 && size.y > 1200
    if (dual) {
      dist *= 1.1
    }
    // the asymmetric teaching offsets only read on large whole-body scenes;
    // small symmetric midline scenes (organs, the eye) frame dead-center
    // with a small vertical margin instead of a hard-coded skew (3D-22)
    if (radius > 400) {
      const shift = dual ? size.y * 0.07 : 0
      this.animateTo(
        new THREE.Vector3(center.x + dist * 0.22, center.y + radius * 0.18 - shift, center.z + dist),
        new THREE.Vector3(center.x, center.y - shift, center.z),
      )
    } else {
      // the slight top-down vantage reads well on SHALLOW boxes (a stack of
      // organs), but on deep boxes the near-face bottom corners magnify past
      // the frame under the same tilt (the reproductive fragment assemblies
      // clipped at the canvas bottom) — deep boxes frame dead-level instead
      const deep = size.z > size.y * 0.8
      const vantage = deep ? 0 : radius * 0.1
      this.animateTo(new THREE.Vector3(center.x, center.y + vantage, center.z + dist), center)
    }
  }

  /** Resolve a sid through the focus-proxy chain (structures without own
   *  geometry — e.g. the SA node — focus their parent region instead). */
  private resolveSid(sid: string): string {
    let cur = sid
    for (let i = 0; i < 4 && !this.bySid.has(cur); i++) {
      const next = this.focusProxy[cur]
      if (!next) break
      cur = next
    }
    return cur
  }

  /** The teaching anchor for a MICRO structure proxied onto a WHOLE-BODY
   *  surface (the skin, the hair — surfaces whose box spans nearly the whole
   *  scene, so the proxy box CENTER lands mid-torso/pelvis and a framed
   *  "region of the proxy" reads as a meaningless groin crop). The anchor
   *  is a modest, canonical skin territory instead:
   *    - the HAND first (fingerprints — the dermal-papillae territory every
   *      textbook photographs) when the scene carries the hand bones;
   *    - the palm, the volar forearm as the next fallbacks;
   *    - the anterior chest wall last (the per-system integumentary view
   *      ships skin + hair only).
   *  Returns the anchor plus the region-span factor the focus should frame
   *  it with, or null when the sid is not proxied onto a whole-body surface
   *  — every other focus keeps its normal framing. */
  private microSurfaceAnchorOf(raw: string): { anchor: THREE.Vector3; span: number } | null {
    if (raw === this.resolveSid(raw)) return null
    const parts = this.bySid.get(this.resolveSid(raw))
    if (!parts || parts.length === 0) return null
    const box = new THREE.Box3()
    for (const p of parts) box.expandByObject(p.mesh)
    if (box.isEmpty()) return null
    const sceneRadius = this.built ? Math.max(this.built.bounds.getSize(new THREE.Vector3()).length() / 2, 120) : 120
    const size = box.getSize(new THREE.Vector3())
    // a proxy surface covering most of the body's height IS the body
    if (size.y < sceneRadius * 1.05) return null
    // the canonical skin station: the HAND first (fingerprints — the
    // dermal-papillae territory every textbook photographs), then the
    // palm, then the volar forearm as the last resort. The real bundles
    // merge BOTH limbs into one mesh, so every box-based average lands
    // on the CHEST between the two arms — average ONE side's VERTICES
    // instead, a point that rides the limb itself (the reading path is
    // safe on the meshopt interleaved buffers; only writes would not be)
    const anchorSids: { sid: string; span: number }[] = [
      { sid: "phalanges-hand", span: 0.062 },
      { sid: "metacarpals", span: 0.07 },
      { sid: "radius", span: 0.085 },
      { sid: "ulna", span: 0.085 },
    ]
    for (const { sid: anchorSid, span } of anchorSids) {
      const anchor = this.oneSidedLimbCentroid(anchorSid)
      if (anchor == null) continue
      anchor.z += 6
      return { anchor, span }
    }
    // no limb in this scene — the anterior chest wall: frontal, modest,
    // unmistakably skin territory (never the proxy box's pelvis-biased
    // center), framed as a readable TORSO REGION rather than a limb-tight
    // crop (the per-system integumentary view ships skin + hair only, so
    // there is no hand to anchor on and a chest patch must carry the view)
    const center = box.getCenter(new THREE.Vector3())
    return {
      anchor: new THREE.Vector3(0, center.y + size.y * 0.16, box.max.z * 0.88),
      span: 0.13,
    }
  }

  /** The centroid of ONE side's vertices for a bilateral limb mesh — the
   *  real bundles merge both sides into a single mesh, so a plain average
   *  or box lands between the two limbs. Only the lateral third's vertices
   *  (the patient-LEFT, +x limb) are averaged, a point that rides the limb
   *  itself. Returns null when the mesh is missing or too small. */
  private oneSidedLimbCentroid(sid: string): THREE.Vector3 | null {
    const parts = this.bySid.get(sid)
    if (!parts || parts.length === 0) return null
    const box = new THREE.Box3()
    for (const p of parts) box.expandByObject(p.mesh)
    if (box.isEmpty()) return null
    const size = box.getSize(new THREE.Vector3())
    if (size.y < 60) return null
    const cutX = box.min.x + size.x * 0.66
    let sumX = 0
    let sumY = 0
    let sumZ = 0
    let count = 0
    for (const p of parts) {
      p.mesh.updateWorldMatrix(true, false)
      p.mesh.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (!mesh.isMesh) return
        const pos = mesh.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = mesh.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const lx = pos.getX(i)
          const ly = pos.getY(i)
          const lz = pos.getZ(i)
          const wx = e[0] * lx + e[4] * ly + e[8] * lz + e[12]
          if (wx < cutX) continue
          sumX += wx
          sumY += e[1] * lx + e[5] * ly + e[9] * lz + e[13]
          sumZ += e[2] * lx + e[6] * ly + e[10] * lz + e[14]
          count++
        }
      })
    }
    if (count === 0) return null
    return new THREE.Vector3(sumX / count, sumY / count, sumZ / count)
  }

  focusOn(sid: string) {
    // the svitylo camera-return: remember the pose the camera held BEFORE the
    // current focus chain started (the first focus of a chain only — hopping
    // between structures keeps the working view); deselecting later restores it
    if (this.preFocusView == null) {
      this.preFocusView = this.captureView()
    }
    // prefer the single body's geometry — under the side-by-side view every
    // sid rides both figures and a spanning box would zoom to the midpoint.
    // The part-of family joins the framing: focusing the sternum frames the
    // whole sternum (manubrium + body + xiphoid), focusing the heart frames
    // chambers and valves together (the RAW family unions the proxy family,
    // so a mesh-less parent like the heart spans every chamber it owns).
    const parts = this.preferBodyParts(this.familyPartsOf(sid))
    if (!parts || parts.length === 0) {
      // unmapped structure — no geometry to frame: flash the scene instead
      // of returning silently so the focus attempt still gives feedback (3D-04)
      this.flashScene()
      return
    }
    const box = new THREE.Box3()
    for (const p of parts) box.expandByObject(p.mesh)
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    // tiny subparts (cornea, iris, lens, cheek muscles…) would otherwise park
    // the camera inside the head or through the mesh: allow genuine close-ups
    // but keep a scene-relative minimum viewing distance
    const sceneRadius = this.built ? Math.max(this.built.bounds.getSize(new THREE.Vector3()).length() / 2, 120) : 120
    const tinyFloor = Math.max(sceneRadius * 0.012, 2)
    let radius = Math.max(size.length() / 2, tinyFloor)
    // ——— the MICRO-on-WHOLE-SURFACE focus (the study-path skin stops) ———
    // A micro structure proxied onto a whole-body surface (dermal papillae →
    // skin) has no meaningful "region of its proxy": the proxy box center
    // lands mid-torso/pelvis and the first region cap framed an ~800-unit
    // span around it — a meaningless groin crop that still read as zoomed
    // out. These stops now frame a canonical teaching region (the hand —
    // fingerprints are the dermal-papillae territory; the palm, the volar
    // forearm, the anterior chest as fallbacks) TIGHTLY, so the highlighted
    // proxy skin, the callout and the camera all agree on one modest,
    // RECOGNIZABLE station.
    const microStation = this.microSurfaceAnchorOf(sid)
    if (microStation != null) {
      // a tight neighborhood scaled by the chosen station (the hand is the
      // tightest — a limb-wide patch of skin with a recognizable silhouette)
      const regionRadius = Math.max(sceneRadius * microStation.span, 60)
      const dist = Math.max(
        (regionRadius / Math.sin((this.camera.fov * Math.PI) / 360)) * 2.0,
        THREE.MathUtils.clamp(sceneRadius * 0.05, 6, 40),
      )
      const dir = this.camera.position.clone().sub(this.controls.target).normalize()
      this.animateTo(
        microStation.anchor.clone().addScaledVector(dir, dist),
        microStation.anchor.clone(),
      )
      return
    }
    // a MICRO structure riding a MERELY-LARGE proxy (a nephron part →
    // kidney…): when the proxy's box spans nearly half the scene, framing
    // the whole box reads as a zoom-out — cap a proxied focus to a
    // comfortable REGION of its proxy: same center, a sixth of the scene,
    // so the highlighted proxy reads as the subject inside its neighborhood
    // instead of a speck-in-everything shot. A DIRECT pick of a big
    // structure (the skin itself, the whole skeleton) still frames whole.
    if (sid !== this.resolveSid(sid) && radius > sceneRadius * 0.45) {
      const regionScale = (sceneRadius * 0.16) / radius
      size.multiplyScalar(regionScale)
      radius = sceneRadius * 0.16
    }
    const minDist = THREE.MathUtils.clamp(sceneRadius * 0.05, 6, 40)
    // the comfortable-shot contract (ZOOM-RELAX, round two): a focused
    // structure fills roughly a THIRD of the view — the old 1.4x margin on
    // the exact-fit distance dove the camera deep inside the part (no
    // context, no neighborhood), and the first relaxation (2.4x) still
    // framed small organs tight enough to read as "inside the part". 2.8x
    // pulls the camera back one more step so every focus — a tree row, a
    // tour stop, a circuit stop, a case pick — shows the part inside its
    // neighborhood: neighbors give the position, the highlight gives the
    // subject, nothing reads as a camera trapped in the mesh.
    let dist = Math.max(radius / Math.sin((this.camera.fov * Math.PI) / 360) * 2.8, minDist)
    // small structures framed by their widest on-screen axis: diagonal
    // framing leaves eye subparts and cheek muscles as specks, because a wide
    // flat pair box (both corneas / both cheeks) parks the camera far away —
    // fit the pair's dominant axis for a comfortable close view instead
    const smallLimit = sceneRadius * 0.5
    if (radius <= smallLimit && this.camera.aspect > 0) {
      const vTan = Math.tan((this.camera.fov * Math.PI) / 360)
      const hTan = vTan * this.camera.aspect
      const fitByAxis = Math.max(
        Math.abs(size.x) / (2 * hTan),
        Math.abs(size.y) / (2 * vTan),
      )
      dist = Math.min(dist, Math.max(fitByAxis * 2.8, minDist))
    }
    const dir = this.camera.position.clone().sub(this.controls.target).normalize()
    this.animateTo(center.clone().addScaledVector(dir, dist), center)
  }

  private animateTo(pos: THREE.Vector3, target: THREE.Vector3, opts: { gentle?: boolean } = {}) {
    // reduced motion snaps the camera straight to the target framing —
    // no flight while the user asked the app to hold still. The
    // "cinematic focus flights" preference (Settings → Animations) is the
    // same contract: off means instant cuts for every focus hop.
    if (reduceMotionActive() || !this.focusFlight) {
      this.camera.position.copy(pos)
      this.controls.target.copy(target)
      this.controls.update()
      this.dirty = true
      this.focusAnim = null
      return
    }
    // the gentle variant (EXP-15): a straight-line glide with NO pull-back
    // apex — used when hiding the selected structure dismisses its highlight
    // and the camera only needs to ease a little way off the dismissed part.
    // The cinematic two-beat arc would retreat ABOVE and BEYOND the target,
    // which reads as a wild detour for what should be a small step out.
    if (opts.gentle) {
      const travel = pos.distanceTo(this.camera.position)
      const speedFactor = this.cameraSpeed === 'slow' ? 1.55 : this.cameraSpeed === 'fast' ? 0.62 : 1
      const duration = THREE.MathUtils.clamp(340 + travel * 0.22, 380, 640) * speedFactor
      this.focusAnim = {
        from: this.camera.position.clone(),
        to: pos.clone(),
        apex: this.camera.position.clone().lerp(pos, 0.5),
        tFrom: this.controls.target.clone(),
        tTo: target.clone(),
        start: performance.now(),
        duration,
      }
      return
    }
    // Cinematic two-beat focus flight: the camera first pulls back along an
    // elevated arc — the spatial-orientation beat that shows where the target
    // sits inside the body — then dollies onto the target's bounding-box
    // framing. The arc is a quadratic Bezier from the current position
    // through an apex pushed away from the final target; the look-target
    // glides on the same eased clock so the whole flight reads as one
    // choreographed move, not a cut.
    const from = this.camera.position.clone()
    const travel = pos.clone().sub(from)
    const travelLen = travel.length()
    // final view distance from the look-target at the flight's end
    const viewDist = pos.distanceTo(target)
    // pull-back budget: scales with travel + final distance — a short hop
    // (an adjacent part nudge) stays tight, a long cross-body hop pulls
    // well back so the destination's body context reads mid-flight
    const pull = THREE.MathUtils.clamp(0.18 + travelLen * 0.0009, 0.18, 0.6)
    const retreat = Math.max(travelLen * 0.35, viewDist * pull)
    // the apex retreats from the FINAL framing along its own view axis and
    // lifts slightly — farther from the target than either endpoint, so the
    // Bezier arc swings out and above before dollying onto the target
    const viewDir = pos.clone().sub(target).normalize()
    const apex = pos.clone().addScaledVector(viewDir, retreat)
    apex.y += retreat * 0.35
    // flight duration scales with travel and the camera-speed preference —
    // tiny nudges stay snappy, cross-body journeys get the full flourish
    const speedFactor = this.cameraSpeed === 'slow' ? 1.55 : this.cameraSpeed === 'fast' ? 0.62 : 1
    const duration = THREE.MathUtils.clamp(420 + travelLen * 0.35, 480, 1050) * speedFactor
    this.focusAnim = {
      from,
      to: pos,
      apex,
      tFrom: this.controls.target.clone(),
      tTo: target,
      start: performance.now(),
      duration,
    }
  }

  /** Set the camera-flight speed preference ('slow' | 'normal' | 'fast') —
   *  scales the cinematic focus-flight duration for every later flight. */
  setCameraSpeed(mode: 'slow' | 'normal' | 'fast') {
    this.cameraSpeed = mode
  }

  /** Set the cinematic focus-flight toggle — off means every focus hop cuts
   *  instantly to the framing instead of flying the two-beat arc. */
  setFocusFlight(on: boolean) {
    this.focusFlight = on
  }

  /** Dismissal reframe (EXP-15, revised per the hide-zoom contract): a
   *  hide engine removed the SELECTED structure from the stage, so its
   *  highlight is going with it — and the camera must NOT yank back to the
   *  pre-focus pose, and must NOT re-frame some "neighborhood" box either
   *  (the old behavior flew the user onto whatever the zone union caught —
   *  hiding the frontal bone landed them on the chest). Instead the camera
   *  does the one predictable thing: it keeps the user's own orbit
   *  direction and look-target EXACTLY where they are and dollies smoothly
   *  OUT by 30% along its own view axis — a step back to see around the
   *  part that just vanished, never a reset, never a re-aim. */
  dismissFocus(sid: string | null) {
    // the pre-focus restore must never fire for a dismissal — the pose the
    // user came from is ancient history once the structure is gone
    this.preFocusView = null
    if (sid == null || !this.built) return
    // the frozen look-target — the dismissal never re-aims the camera
    const target = this.controls.target.clone()
    // the camera's own view axis (its current orbit direction)
    const dir = this.camera.position.clone().sub(target)
    const dist = dir.length()
    if (dist <= 0.001) return
    dir.normalize()
    // the smooth 30% pull-back: current distance × 1.3 along the SAME view
    // axis, so the framing center stays put and the eye reads a pure
    // dolly-out onto the anatomy left standing around the dismissed part
    const pos = target.clone().addScaledVector(dir, dist * 1.3)
    this.animateTo(pos, target, { gentle: true })
  }

  select(sid: string | null) {
    // the svitylo camera-return: leaving a selection that zoomed the camera
    // (and nothing new was picked) restores the view the user came from —
    // but only when the focus chain actually MOVED the camera (capture/restore
    // is a no-op for plain picks that never focused)
    if (sid == null && this.preFocusView) {
      const back = this.preFocusView
      this.preFocusView = null
      this.restoreView(back)
    } else if (sid != null) {
      // a fresh pick keeps its own chain; a superseded chain hands the pose on
      this.preFocusView = this.preFocusView ?? null
    }
    this.selected = sid
    this.applyAll()
    this.dirty = true
    this.updateLabels()
    // Task 7: small-structure emphasis — a selection landing on a part whose
    // extent is small relative to the scene pulses it briefly so the
    // highlight is unmistakable even on thin strips (buccinator, cheek
    // muscles, eye subparts, nephron segments)
    if (sid) {
      this.pulseIfSmall(sid)
    }
  }

  /** True when the structure's visible geometry is small relative to the
   *  scene — the pulse emphasis threshold (Task 7). */
  private isSmallStructure(sid: string): boolean {
    const parts = this.preferBodyParts(this.familyPartsOf(sid))
    if (!parts || parts.length === 0 || !this.built) return false
    const sceneRadius = Math.max(this.built.bounds.getSize(new THREE.Vector3()).length() / 2, 120)
    const box = new THREE.Box3()
    for (const p of parts) box.expandByObject(p.mesh)
    const size = box.getSize(new THREE.Vector3())
    return size.length() / 2 <= sceneRadius * 0.09
  }

  /** Brief contract pulse for small structures only — skipped entirely under
   *  reduced motion, where the solid highlight still applies (Task 7). */
  private pulseIfSmall(sid: string, ms = 640) {
    if (!this.isSmallStructure(sid)) return
    this.pulse(this.resolveSid(sid), ms)
  }

  setHover(sid: string | null) {
    this.hovered = sid
    this.applyAll()
    this.dirty = true
    this.updateLabels()
  }

  setMaxLayer(n: number) {
    this.maxLayer = n
    this.applyAll()
    this.dirty = true
  }

  /** Whether the live hiddenLayers set came from an explicit chip gesture
   *  (true) or only from a view's own default (false — the selection may
   *  force its layer through, see setHiddenLayers). */
  private layerUserTouched = true

  /** Per-layer visibility overrides (LAY-08): every layer listed here is
   *  hidden outright — e.g. hide the skin shell (0) while the muscles and
   *  organs stay visible. Empty set = the plain maxLayer depth peel.
   *
   *  `userTouched` (default true) says whether the set came from an explicit
   *  chip gesture or only from a view's own default (the whole-body views
   *  open with the skin layer off). While the hide is only a default, a
   *  LIVE SELECTION forces its layer through (see applyAll) — the whole-body
   *  study tools pick skin subparts (dermal papillae, the epidermis strata…)
   *  and the pick must SHOW its structure, not select into an invisible
   *  layer. A user's own hide still hides absolutely (LAY-09). */
  setHiddenLayers(layers: number[], userTouched = true) {
    this.hiddenLayers = new Set(layers)
    this.layerUserTouched = userTouched
    this.applyAll()
    this.dirty = true
  }

  setIsolate(b: boolean) {
    this.isolating = b
    this.applyAll()
    this.dirty = true
  }

  /** Region browsing: restrict the scene to a set of structure ids (null =
   *  show everything again), then frame the camera on what remains. */
  setRegionFilter(sids: Set<string> | null, frame = true) {
    this.regionFilter = sids
    this.selected = null
    this.applyAll()
    if (frame) this.frameVisible()
    this.dirty = true
    this.updateLabels()
  }

  /** Frame the camera on the currently visible meshes (region view). An
   *  optional exclusion set keeps far-flung authored features (the fitted
   *  mammary glands) from stretching the framing box (Task 9).
   *  Procedural supplement meshes the median body-fit dropped BELOW the
   *  body's feet (nail blobs, vessel tips) never join the framing box —
   *  once they stretched it ~320 mm under the ground plane and shrank
   *  both figures in the dual view. */
  frameVisible(excludeSids?: Set<string> | null) {
    if (!this.parts.length || !this.built) return
    const box = new THREE.Box3()
    const scratch = new THREE.Box3()
    let any = false
    for (const p of this.parts) {
      if (!p.mesh.visible) continue
      if (excludeSids && excludeSids.has(p.sid)) continue
      scratch.setFromObject(p.mesh)
      if (scratch.isEmpty()) continue
      // entirely below the body's own feet — clamped-but-low furniture
      if (scratch.max.y < this.built.bounds.min.y) continue
      box.union(scratch)
      any = true
    }
    if (any) this.frameScene(box, 12)
  }

  /** The live region/category filter (null = everything) — read back by the
   *  pages so a late content load never re-applies an equal filter (which
   *  would clear a selection made in between). */
  getRegionFilter(): Set<string> | null {
    return this.regionFilter
  }

  /** The depth classes the CURRENT context actually carries — the toolbar's
   *  layer chips disable for classes with nothing in them (a skeletal view
   *  has no skin to peel away). Honest by construction: derived from the
   *  live parts UNDER the context filters (the region filter, the explorer's
   *  hidden set and the sex gating), so it follows every scene swap AND
   *  every context narrowing. The depth peel and the explicit per-layer
   *  overrides deliberately DO NOT count — a chip whose layer is only
   *  peeled away must stay clickable to bring the layer back. */
  getLayerOccupancy(): Set<number> {
    const occupied = new Set<number>()
    for (const p of this.parts) {
      // the detached female body's parts never count — they only render
      // under the 'both' / 'female' teaching views
      if (this.femaleBodyParts.has(p) && !this.femaleBodyInScene) continue
      // under the single 'female' mode the male body's parts sit in no
      // scene at all — they are not part of the live context
      if (
        !this.maleBodyInScene &&
        this.femaleBodyInScene &&
        !this.femaleBodyParts.has(p) &&
        !(this.female?.parts.includes(p) ?? false)
      ) {
        continue
      }
      // context filters — the same gates applyAll() uses for visibility,
      // minus the layer peel (chips must stay enabled to restore layers)
      if (this.regionFilter != null && !this.regionFilter.has(p.sid)) continue
      if (this.hiddenSids != null && this.hiddenSids.has(p.sid)) continue
      // the genitalia gate counts as a context filter too - a gated genital
      // mesh is not "in the live context" the chips describe (INIT-01)
      if (this.genitalsHidden && GENITAL_SIDS.has(p.sid)) continue
      const femalePart = this.female?.parts.includes(p) ?? false
      if (this.sexMode === "both") {
        const sex = sexOfSid(p.sid)
        const onFemaleBody = this.femaleBodyParts.has(p) || femalePart
        if (sex != null && (sex === "male" ? onFemaleBody : !onFemaleBody)) continue
      } else if (!visibleUnderSex(p.sid, this.sexMode)) {
        continue
      }
      occupied.add(p.layer)
    }
    return occupied
  }

  /** Explicitly hidden structures (the explorer's Hide action): every sid
   *  in the set stops rendering — picking, pins and framing follow the
   *  visibility automatically. null clears the set and brings everything
   *  back. A live selection stays visible even while hidden (the hot
   *  highlight forces through, mirroring the layer-override contract). */
  setHiddenSids(sids: Set<string> | null) {
    this.hiddenSids = sids && sids.size > 0 ? sids : null
    this.applyAll()
    this.dirty = true
  }

  /** The live hidden-sid set (the explorer's hidden-count chip). */
  getHiddenSids(): Set<string> | null {
    return this.hiddenSids
  }

  /** The external-genitalia gate (INIT-01): while hidden the GENITAL_SIDS
   *  meshes stay off the stage - the modest first paint of the whole-body
   *  view, exactly like the Genitals chip was toggled off. Nothing leaves
   *  the system: the gate is a pure visibility default the chip lifts. */
  setGenitalsHidden(hidden: boolean) {
    if (this.genitalsHidden === hidden) return
    this.genitalsHidden = hidden
    this.applyAll()
    this.dirty = true
  }

  /** Whether the live scene carries any external-genitalia meshes - the
   *  UI chip availability read (the chip never renders for a scene with
   *  nothing to gate; e.g. a muscular system view). */
  hasGenitalParts(): boolean {
    for (const p of this.parts) {
      if (GENITAL_SIDS.has(p.sid)) return true
    }
    return false
  }

  /** Standard anatomical view presets (the explorer's Anterior / Posterior /
   *  Left / Right / Superior / Inferior buttons): the camera glides to the
   *  cardinal azimuth on a level horizon, KEEPING its current viewing
   *  distance — a pure rotation around the orbit target, never a re-frame.
   *  Superior looks down from above (vertex view), inferior looks up from
   *  below (plantar view) — the polar azimuths settle just off the poles so
   *  the orbit controls never hit the gimbal singularity. */
  setViewPreset(view: 'anterior' | 'posterior' | 'left' | 'right' | 'superior' | 'inferior') {
    const target = this.controls.target.clone()
    const offset = this.camera.position.clone().sub(this.controls.target)
    const sph = new THREE.Spherical().setFromVector3(offset)
    // the cardinal azimuths: anterior looks at the body's front (+z),
    // posterior at the back, left/right at the subject's sides
    const thetas: Record<typeof view, number> = {
      anterior: 0,
      left: Math.PI / 2,
      posterior: Math.PI,
      right: -Math.PI / 2,
      superior: 0,
      inferior: 0,
    }
    sph.theta = thetas[view]
    // a lateral preset is a level, square view — settle the horizon too; the
    // polar presets (superior/inferior) sit just off the pole so the camera
    // never degenerates at the gimbal singularity
    if (view === 'superior') {
      sph.phi = 0.12
    } else if (view === 'inferior') {
      sph.phi = Math.PI - 0.12
    } else {
      sph.phi = Math.PI / 2
    }
    sph.makeSafe()
    this.animateTo(new THREE.Vector3().setFromSpherical(sph).add(target), target)
  }

  setAutoRotate(b: boolean) {
    this.controls.autoRotate = b
  }

  /** Capture the current camera pose (position + orbit target) — used to
   *  keep a close-up view alive across body-model swaps (3D-11). */
  captureView(): { position: THREE.Vector3; target: THREE.Vector3 } {
    return { position: this.camera.position.clone(), target: this.controls.target.clone() }
  }

  /** Restore a captured pose immediately — any running focus tween is
   *  cancelled so the restored framing is final (3D-11). */
  restoreView(view: { position: THREE.Vector3; target: THREE.Vector3 }) {
    this.focusAnim = null
    this.camera.position.copy(view.position)
    this.controls.target.copy(view.target)
    this.controls.update()
    this.dirty = true
  }

  /** Whether the confirmed age unlocks the age-sensitive supplements (the
   *  content threshold — a belt-and-braces guard that keeps the female
   *  assembly, the male tract and the female body itself out of every
   *  whole-body scene under a non-adult confirmed age, whatever the
   *  surrounding view code requests). */
  private ageAllowsSensitiveContent(): boolean {
    try {
      return ageAllowsSensitive(useAgeGateStore.getState().age)
    } catch {
      return false
    }
  }

  /** Seed the sex mode BEFORE the first scene attaches — the stored 'male'
   *  preference must not pay the female-body clone: SceneManager's own
   *  default is 'both', so a fresh manager that attaches a whole-body scene
   *  built the full female clone (a deep geometry copy + per-vertex warp of
   *  the entire body, a multi-second main-thread freeze) and only THEN
   *  dropped her when setSexMode('male') arrived a beat later. Seeding the
   *  preferred mode first keeps the clone a both/female-only cost.
   *  Under a non-adult confirmed age the female figure (whose skin carries
   *  the breast region) never builds — the mode clamps to 'male'. */
  setPreferredSexMode(mode: SexMode) {
    // the content threshold gates the female body model exactly like
    // setSexMode — a minor always starts (and stays) on the male reference
    this.sexMode = this.ageAllowsSensitiveContent() ? mode : "male"
  }

  /* ——— DEMO-3D: demographic proportional scaling —————————————————————————
   *
   * The pediatric profiles rescale the live scene's parts in two passes: a
   * uniform whole-body scale (positions and sizes about the group origin —
   * the body frame centers x/z at the origin, so scaling positions shrinks
   * the stature exactly), then a head-region pass that scales the head
   * structures about the head anchor (the head-center of the scaled body) —
   * the relatively-larger-head proportion lesson of pediatric anatomy. The
   * numbers are illustrative teaching proportions (see three/demographics.ts),
   * NOT patient-specific growth data; the anchored per-mesh authored
   * transforms are captured on first touch so 'adult' restores verbatim and
   * a scene swap with cached real meshes never double-applies a profile. */

  /** Apply the demographic profile to the live scene (DEMO-3D): 'adult' is
   *  the verbatim authored atlas; 'child'/'infant' rescale the parts
   *  region-wise as the profile spec describes. */
  setDemographicProfile(profile: DemographicProfile) {
    if (this.demographicProfile === profile) return
    this.demographicProfile = profile
    // the disease hold and the beat both capture resting transforms — they
    // must be re-applied on the rescaled body, never around stale bases
    if (this.living) this.releaseLiving()
    const kind = this.pathology
    this.clearPathology()
    this.applyDemographics()
    if (kind) {
      this.pathology = kind
      this.applyPathology()
    }
    if (this.living) this.armLiving()
    // the rescaled body MOVED every anchor — drop the memoized world anchors
    // (invalidate()) so the shared pins / projections read the fresh geometry
    // instead of the pre-rescale cache until the next scene swap
    this.invalidate()
  }

  /** The live demographic profile (the segmented control reads it back). */
  getDemographicProfile(): DemographicProfile {
    return this.demographicProfile
  }

  /** The two-pass rescale itself — restore every part to its authored
   *  transform first (a cached real-mesh part arrives wearing the outgoing
   *  profile), then scale uniformly and re-scale the head region about the
   *  head anchor. Idempotent for any profile sequence. */
  private applyDemographics() {
    const spec = DemographicSpecOf(this.demographicProfile)
    const headParts: Part[] = []
    for (const p of this.parts) {
      const mesh = p.mesh
      let base = this.demographicBases.get(mesh)
      if (!base) {
        base = { position: mesh.position.clone(), scale: mesh.scale.clone() }
        this.demographicBases.set(mesh, base)
      }
      // the restore step — the authored transform, before any profile
      mesh.position.copy(base.position)
      mesh.scale.copy(base.scale)
      if (spec.bodyScale !== 1) {
        // uniform whole-body pass: positions shrink about the group origin
        // (the body frame's stature axis), sizes shrink with them
        mesh.position.multiplyScalar(spec.bodyScale)
        mesh.scale.multiplyScalar(spec.bodyScale)
      }
      if (IsHeadRegionSid(p.sid)) headParts.push(p)
    }
    if (headParts.length === 0 || spec.headScale === 1) return
    // the head anchor — the centroid of the head parts' AUTHORED positions,
    // carried through the same body pass the rest of the body just took
    const headAnchor = new THREE.Vector3()
    for (const p of headParts) {
      headAnchor.add(this.demographicBases.get(p.mesh)!.position)
    }
    headAnchor.multiplyScalar(spec.bodyScale / headParts.length)
    for (const p of headParts) {
      // the head-region pass: positions re-scale ABOUT the head anchor so
      // the head stays in place on the neck while growing relatively larger
      p.mesh.position.sub(headAnchor).multiplyScalar(spec.headScale).add(headAnchor)
      p.mesh.scale.multiplyScalar(spec.headScale)
    }
  }

  /** Body-model selection: 'both' shows TWO complete figures — the male
   *  real-mesh body plus the full female body (female-proportioned warp)
   *  side-by-side; 'female' shows the female body ALONE in place of the
   *  male body; 'male' shows the male body with only the male reproductive
   *  assembly. The reframe after a swap frames the union of both figures
   *  under 'both'; single-sex modes keep the mammary exclusion so the
   *  chest pair never blows up the framing box (Task 9). */
  setSexMode(mode: SexMode, frame = false) {
    // the content threshold gates the female body model: a minor always
    // sees the male reference body (the breast region never renders)
    this.sexMode = this.ageAllowsSensitiveContent() ? mode : 'male'
    // 'both' and 'female' both carry the full female body — a reframe
    // follows the attach so the complete figure(s) land in view
    const cloneAttached = this.syncFemaleBody()
    this.syncFemaleSupplement()
    this.applyAll()
    if (frame || cloneAttached || this.dualFrameOwed) {
      this.dualFrameOwed = false
      // the dual view frames the union of both figures; the single-sex
      // modes keep the mammary exclusion so the chest pair never stretches
      // the framing box (Task 9)
      this.frameVisible(this.female && mode !== 'both' ? MAMMARY_EXCLUDE : null)
    }
    this.dirty = true
    this.updateLabels()
  }

  /** X-ray mode: organ walls turn translucent so inner structures show.
   *  The selection keeps its solid highlight; everything else that is not
   *  itself an "inner" structure fades to a ghost of its own tissue tint. */
  setXray(on: boolean) {
    this.xrayOn = on
    this.applyAll()
    this.dirty = true
  }

  isXray() {
    return this.xrayOn
  }

  /** Register a procedural female reproductive assembly for real-mesh
   *  scenes (the BodyParts3D bundles ship male geometry only). The parts
   *  become full scene citizens: pickable, highlightable, focusable. The
   *  assembly is fitted against the first available pelvic anchor — the
   *  urinary bladder where present, otherwise the prostate / seminal
   *  vesicles of the male assembly it replaces. The mammary chest
   *  sub-group is fitted against the host's sternum/rib-cage box — and
   *  only when the scene actually carries head references (a whole-body
   *  atlas); fragment scenes hide the pair instead of floating it. */
  setFemaleSupplement(supp: { group: THREE.Group; parts: Part[] } | null) {
    this.detachFemaleSupplement()
    // the female reproductive assembly (uterus, tubes, ovaries and the
    // mammary chest pair) never attaches under a non-adult confirmed age
    if (supp && !this.ageAllowsSensitiveContent()) {
      this.female = null
      return
    }
    this.female = supp
    if (supp) {
      // Anchor candidates in priority order: the bladder is the natural
      // neighbour in whole-body scenes; isolated reproductive scenes carry
      // only the male glands, which occupy the same pelvic volume.
      const anchorCandidates = ['urinary-bladder', 'prostate', 'seminal-vesicles', 'testes']
      let anchored = false
      // the WIDEST available pelvic anchor wins (the fragment-scene scale
      // fix): the reproductive fragment carries no bladder, and the first
      // small gland box fitted the whole assembly at half scale — every
      // candidate is measured and the roomiest box (the vesicles span a
      // bladder-like ~69 mm in the real mesh, vs the prostate's ~34 mm)
      // anchors the assembly at the same scale the whole-body bladder fit
      // calibrates to
      let widest: THREE.Box3 | null = null
      let widestSpan = 0
      for (const anchorSid of anchorCandidates) {
        // MALE-only anchors (the coordinate fix): under 'both' the female
        // body clone registers duplicate sids at HER offset, and a box over
        // both figures fitted the assembly at a ~16x scale midway between
        // them — mirror the male supplement's own body filter so the first
        // fit lands on the male frame; the refit below re-anchors her onto
        // the female body's own geometry when the clone exists
        const anchors = (this.bySid.get(anchorSid) ?? []).filter(
          (a) => !this.femaleBodyParts.has(a),
        )
        if (anchors.length === 0) continue
        const box = new THREE.Box3()
        for (const a of anchors) box.expandByObject(a.mesh)
        if (box.isEmpty()) continue
        const size = box.getSize(new THREE.Vector3())
        const span = Math.max(size.y, size.x)
        if (span > widestSpan) {
          widestSpan = span
          widest = box
        }
      }
      if (widest) {
        fitFemaleSupplement(
          supp.group,
          widest,
          this.chestReferenceBox(),
          this.sternumReferenceBox(),
          this.femalePelvicRefs(false),
        )
        this.femaleAnchorBox = widest
        anchored = true
      }
      // No pelvic anchor at all (e.g. a limb-only scene): fall back to the
      // scene bounds so the assembly still lands somewhere sensible.
      if (!anchored && this.built) {
        fitFemaleSupplement(supp.group, this.built.bounds)
      }
      // Remember the anatomical position — under 'both' the whole assembly
      // rides the full female body clone at the same offset (the clone is a
      // complete second figure, so the organs no longer park alone beside
      // the male body).
      this.femaleBaseX = supp.group.position.x
      for (const p of supp.parts) {
        this.parts.push(p)
        const arr = this.bySid.get(p.sid) ?? []
        arr.push(p)
        this.bySid.set(p.sid, arr)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (m.isMesh) {
            // supplement organs cast shadows like every other body mesh
            m.castShadow = true
            m.receiveShadow = false
            const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
            if (t) m.userData.origTissue = t
          }
        })
      }
    }
    this.syncFemaleBody()
    this.syncFemaleSupplement()
    this.applyAll()
    this.dirty = true
  }

  /** The sternum / rib-cage bounds of the current scene, but ONLY when the
   *  scene carries skull references — i.e. a whole-body context where a
   *  chest wall actually exists. Fragment scenes (reproductive, urinary…)
   *  return null so the female supplement's mammary pair hides instead of
   *  floating in empty space far outside the visible fragment. */
  private chestReferenceBox(): THREE.Box3 | null {
    const HEAD_SIDS = ['frontal', 'parietal', 'mandible', 'maxilla', 'occipital']
    const hasHead = HEAD_SIDS.some((sid) => this.bySid.has(sid))
    if (!hasHead) return null
    const box = new THREE.Box3()
    let any = false
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      const anchors = this.bySid.get(sid)
      if (!anchors) continue
      for (const a of anchors) {
        // MALE chest only (the coordinate fix): the female body clone's
        // sternum rides HER offset — a box over both chests fitted the
        // mammary pair ~12x too big, parked between the two figures
        if (this.femaleBodyParts.has(a)) continue
        box.expandByObject(a.mesh)
        any = true
      }
    }
    return any ? box : null
  }

  /** Attach procedural interior geometry inside every mesh of `anchorSid`
   *  (e.g. the kidney pyramids and calyces inside each real kidney). The
   *  parts hide inside the opaque organ until X-ray mode reveals them. The
   *  built interiors are cached per anchor sid and reused across scene
   *  attaches instead of being rebuilt every time (3D-15). */
  attachInterior(anchorSid: string) {
    this.detachInteriors(anchorSid)
    const anchors = this.bySid.get(anchorSid)
    if (!anchors || anchors.length === 0) return
    // cached interiors re-attach as-is — the procedural geometry builds
    // once per anchor sid for the manager's whole life (3D-15)
    const cached = this.interiorCache.get(anchorSid)
    if (cached) {
      for (const interior of cached) {
        this.scene.add(interior.group)
        this.interiors.push({ ...interior, anchor: anchorSid })
        this.registerInteriorParts(interior.parts)
      }
      this.applyAll()
      this.dirty = true
      return
    }
    const built: { group: THREE.Group; parts: Part[] }[] = []
    for (const anchor of anchors) {
      const box = new THREE.Box3().setFromObject(anchor.mesh)
      const interior = buildKidneyInterior(box)
      this.scene.add(interior.group)
      this.interiors.push({ ...interior, anchor: anchorSid })
      built.push({ group: interior.group, parts: interior.parts })
      this.registerInteriorParts(interior.parts)
    }
    this.interiorCache.set(anchorSid, built)
    this.applyAll()
    this.dirty = true
  }

  /** Attach the macro nephron teaching overlay (glomerulus, loop of Henle,
   *  collecting duct…) beside the kidneys of the current scene — the real
   *  BodyParts3D bundles carry no microscopic geometry, so without this
   *  supplement the urinary scene loses the nephron entirely. The overlay
   *  is built once per manager and re-fitted to each host scene's kidneys. */
  attachNephronSupplement() {
    // an earlier attach of this episode is replaced cleanly.
    this.detachNephronSupplement()
    // whole-body scenes keep the overlay OFF — parked beside the kidney it
    // would ride OUTSIDE the body silhouette (floating clutter beside the
    // torso); the focused urinary scene is where the nephron is studied.
    if (this.built && isWholeBodyScene(this.built.bounds)) return
    const kidneys = this.bySid.get('kidney')
    if (!kidneys || kidneys.length === 0) return
    // the cached overlay builds once per manager lifetime.
    this.nephronSupp ??= buildNephronModel()
    // fit against the LEFT kidney only (the pair often ships as one merged
    // sid) — clamping the combined pair box to its negative-x half isolates
    // the left kidney's bounds so the overlay parks beside THAT kidney, not
    // half a torso away from it in whole-body scenes.
    const box = new THREE.Box3()
    for (const k of kidneys) box.expandByObject(k.mesh)
    const midX = (box.min.x + box.max.x) / 2
    const leftKidneyBox = new THREE.Box3(
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(midX, box.max.y, box.max.z),
    )
    fitNephronModel(this.nephronSupp.group, leftKidneyBox)
    this.scene.add(this.nephronSupp.group)
    this.nephronInScene = true
    // the nephron's filtrate route just became resolvable — re-derive curves
    this.sceneEpoch += 1
    // register the WHOLE model under its own 'nephron' id too — the list row
    // and the deep link then frame the entire teaching model (the tiny
    // connector segment alone would park the camera at a 4 mm close-up).
    const nephronWhole = { mesh: this.nephronSupp.group as unknown as THREE.Mesh, sid: 'nephron', layer: 4 }
    this.nephronSupp.parts.push(nephronWhole)
    // the group carries the id for findSid walks (children keep their own).
    this.nephronSupp.group.userData.sid = 'nephron'
    for (const p of this.nephronSupp.parts) {
      this.parts.push(p)
      const arr = this.bySid.get(p.sid) ?? []
      arr.push(p)
      this.bySid.set(p.sid, arr)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) {
          // the overlay casts shadows like every other body mesh.
          m.castShadow = true
          m.receiveShadow = false
          const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
          if (t) m.userData.origTissue = t
        }
      })
    }
    this.applyAll()
    this.dirty = true
  }

  /** Detach the pulmonary-circuit overlay — the cached group survives for
   *  the next heart-carrying real scene (only its scene membership and part
   *  registry go, exactly like the nephron overlay's detach contract). */
  private detachPulmonaryOverlay() {
    if (!this.pulmonaryOverlay) return
    if (this.pulmonaryInScene) {
      this.scene.remove(this.pulmonaryOverlay.group)
      this.pulmonaryInScene = false
    }
    this.removeXrayEdges()
    this.parts = this.parts.filter((p) => !this.pulmonaryOverlay?.parts.includes(p))
    for (const p of this.pulmonaryOverlay.parts) {
      const arr = this.bySid.get(p.sid)
      if (!arr) continue
      const next = arr.filter((x) => x !== p)
      if (next.length === 0) this.bySid.delete(p.sid)
      else this.bySid.set(p.sid, next)
    }
  }

  /** Attach the pulmonary-circuit completion (the left/right pulmonary
   *  arteries from the trunk's bifurcation to the lung hila + the four
   *  pulmonary veins returning into the left atrium) to a REAL-frame
   *  heart-carrying scene. The overlay is authored directly in the fixed
   *  real frame (mm), so it needs no seat fitting — only the frame check:
   *  procedural scenes (~500 units tall) carry their own branches and must
   *  never receive these ~1750-frame courses. The parts register under the
   *  EXISTING sids (pulmonary-trunk / left-atrium), so the tree cards,
   *  highlighting and focusing all keep working with no new content. */
  private maybeAttachPulmonaryOverlay() {
    if (this.specimenScene) return
    const height = this.built ? this.built.bounds.max.y - this.built.bounds.min.y : 0
    if (height < 1200) return
    if (!this.bySid.has('pulmonary-trunk') || !this.bySid.has('left-atrium')) return
    this.detachPulmonaryOverlay()
    this.pulmonaryOverlay ??= buildPulmonaryOverlay()
    this.scene.add(this.pulmonaryOverlay.group)
    this.pulmonaryInScene = true
    for (const p of this.pulmonaryOverlay.parts) {
      this.parts.push(p)
      const arr = this.bySid.get(p.sid) ?? []
      arr.push(p)
      this.bySid.set(p.sid, arr)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) {
          m.castShadow = true
          m.receiveShadow = false
          const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
          if (t) m.userData.origTissue = t
        }
      })
    }
  }

  /** Detach the macro nephron overlay — the cached group survives for the
   *  next urinary scene (only its scene membership and part registry go). */
  private detachNephronSupplement() {
    if (!this.nephronSupp) return
    if (this.nephronInScene) {
      this.scene.remove(this.nephronSupp.group)
      this.nephronInScene = false
    }
    // strip X-ray outlines while the overlay parts are still reachable.
    this.removeXrayEdges()
    this.parts = this.parts.filter((p) => !this.nephronSupp?.parts.includes(p))
    for (const p of this.nephronSupp.parts) {
      const arr = this.bySid.get(p.sid)
      if (!arr) continue
      const next = arr.filter((x) => x !== p)
      if (next.length === 0) this.bySid.delete(p.sid)
      else this.bySid.set(p.sid, next)
    }
  }

  /** Build and attach the male supplement (ductus deferens, ejaculatory
   *  ducts, bulbourethral glands, scrotum) against the CURRENT scene's real
   * reproductive anchors. The geometry is world-space fitted, so it is
   * rebuilt on every attach instead of cached; scenes without the anchors
   * (non-reproductive contexts) attach nothing. */
  attachMaleSupplement() {
    // an earlier attach of this episode is replaced cleanly.
    this.detachMaleSupplement()
    // the male reproductive tract (ductus deferens, ejaculatory ducts,
    // bulbourethral glands, scrotum) never attaches under a non-adult
    // confirmed age — the content threshold hides the region everywhere
    if (!this.ageAllowsSensitiveContent()) return
    // MALE-side parts only: under the 'both' view the female body clone
    // registers duplicate sids (testes, prostate…) at HER position — the
    // anchor boxes must never span both figures or the supplement lands
    // floating midway between them.
    const bySidMale = new Map(this.bySid)
    for (const [sid, parts] of bySidMale) {
      const maleParts = parts.filter((p) => !this.femaleBodyParts.has(p))
      if (maleParts.length > 0) bySidMale.set(sid, maleParts)
      else bySidMale.delete(sid)
    }
    const anchors = maleAnchorsFrom(bySidMale)
    if (!anchors) return
    // the genital skin plane: the front-most body-skin vertex over the
    // genital band (|x| ≤ 45, from below the testes to the prostate's base)
    // — the scrotum seat crowns the sac proud of this plane at the surface
    // instead of leaving it buried in situ around the internal testes.
    const genitalSkinZ = this.genitalSkinFrontZ(bySidMale, anchors.testes)
    if (genitalSkinZ != null) {
      // undefined keeps the in-situ fit on fragment scenes without skin
      anchors.genitalSkinZ = genitalSkinZ
      // the real penis rides forward of the plug: the source geometry's
      // glans stopped ~7 mm BEHIND the skin plane, so the flush plug would
      // swallow it whole. The shift is idempotent (a userData stamp) — the
      // real meshes are cached across scene attaches, and a re-attach must
      // never stack a second shift on top of the first.
      this.crownRealPenisToPlane(bySidMale, genitalSkinZ)
    }
    // real geometry that already rides the scene wins over its procedural
    // stand-in — the BodyParts3D deferent duct (vas deferens) replaces the
    // fitted tubes, so the two never stack in the same pelvis.
    const skip = new Set<string>()
    if (bySidMale.has("vas-deferens")) skip.add("vas-deferens")
    this.maleSupp = buildMaleSupplement(anchors, skip)
    this.scene.add(this.maleSupp.group)
    this.maleInScene = true
    for (const p of this.maleSupp.parts) {
      this.parts.push(p)
      const arr = this.bySid.get(p.sid) ?? []
      arr.push(p)
      this.bySid.set(p.sid, arr)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) {
          // the supplement organs cast shadows like every other body mesh.
          m.castShadow = true
          m.receiveShadow = false
          const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
          if (t) m.userData.origTissue = t
        }
      })
    }
    this.applyAll()
    this.dirty = true
  }

  /** The front-most body-skin z over the genital band — the pubic/crotch
   *  plane the external genitalia ride on. Probes the male-frame skin parts
   *  (the supplement's own anchor slice) inside |x| ≤ 45, from below the
   *  testes' bottom to the prostate's base, and returns null when the scene
   *  carries no skin there (fragment scenes keep the in-situ sac fit). */
  private genitalSkinFrontZ(
    bySidMale: Map<string, { mesh: THREE.Object3D }[]>,
    testes: THREE.Box3,
  ): number | null {
    // the skin parts of the male frame — the probe's own slice
    const skinParts = bySidMale.get("skin")
    if (!skinParts || skinParts.length === 0) return null
    // the band: the testes' bottom minus a margin up to the prostate's base
    const yMin = testes.min.y - 25
    const yMax = testes.max.y + 70
    let front = -Infinity
    for (const p of skinParts) {
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          // the world-space vertex — expanded from the matrix by hand so the
          // probe allocates nothing per vertex
          const vx = pos.getX(i)
          const vy = pos.getY(i)
          const vz = pos.getZ(i)
          const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
          const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
          if (Math.abs(wx) > 45) continue
          if (wy < yMin || wy > yMax) continue
          const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
          if (wz > front) front = wz
        }
      })
    }
    return Number.isFinite(front) ? front : null
  }

  /** Crown the REAL penis mesh forward of the genital skin plane — the
   *  source geometry's glans stops just behind the skin, so the flush
   *  aperture plug would hide the whole shaft. The shift moves every penis
   *  mesh +z so its front-most vertex rides ~8 mm proud of the plane (the
   *  natural emergence from the pubic mound), with a userData stamp keeping
   *  the operation idempotent across cached-mesh re-attaches. */
  private crownRealPenisToPlane(
    bySidMale: Map<string, { mesh: THREE.Object3D }[]>,
    planeZ: number,
  ): void {
    const parts = bySidMale.get("penis")
    if (!parts || parts.length === 0) return
    // the penis's current front-most vertex (the whole mesh, any height —
    // the glans is the front extreme wherever it rides)
    let front = -Infinity
    for (const p of parts) {
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
          if (wz > front) front = wz
        }
      })
    }
    if (!Number.isFinite(front)) return
    const dz = planeZ + 8 - front
    if (dz <= 0.5) return
    for (const p of parts) {
      // the idempotence stamp — a cached mesh that already carries its
      // crown shift must never be shifted again on a later attach
      if ((p.mesh.userData as Record<string, unknown>)?.penisCrownShift === true) continue
      ;(p.mesh.userData as Record<string, unknown>).penisCrownShift = true
      p.mesh.position.z += dz
      p.mesh.updateMatrixWorld(true)
    }
    this.dirty = true
  }

  /** Detach the male supplement — its world-space geometry belongs to the
   *  outgoing scene, so it is fully disposed (unlike the cached overlays). */
  private detachMaleSupplement() {
    if (!this.maleSupp) return
    if (this.maleInScene) {
      this.scene.remove(this.maleSupp.group)
      this.maleInScene = false
    }
    // strip X-ray outlines while the supplement parts are still reachable.
    this.removeXrayEdges()
    this.parts = this.parts.filter((p) => !this.maleSupp?.parts.includes(p))
    for (const p of this.maleSupp.parts) {
      const arr = this.bySid.get(p.sid)
      if (!arr) continue
      const next = arr.filter((x) => x !== p)
      if (next.length === 0) this.bySid.delete(p.sid)
      else this.bySid.set(p.sid, next)
    }
    // the world-space geometry is scene-specific — release it for real.
    this.disposeGroupGeometry(this.maleSupp.group)
    this.maleSupp = null
  }

  /** Register interior parts as full scene citizens (pickable, layered). */
  private registerInteriorParts(parts: Part[]) {
    for (const p of parts) {
      this.parts.push(p)
      const arr = this.bySid.get(p.sid) ?? []
      arr.push(p)
      this.bySid.set(p.sid, arr)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh) {
          // interior geometry casts shadows like every other body mesh
          m.castShadow = true
          m.receiveShadow = false
          const t = (m.material as unknown as { userData?: { tissue?: string } }).userData?.tissue
          if (t) m.userData.origTissue = t
        }
      })
    }
  }

  private detachInteriors(anchorSid?: string) {
    // strip X-ray outlines while the outgoing parts are still reachable
    this.removeXrayEdges()
    const keep: typeof this.interiors = []
    for (const interior of this.interiors) {
      if (anchorSid && interior.anchor !== anchorSid) {
        keep.push(interior)
        continue
      }
      this.scene.remove(interior.group)
      this.parts = this.parts.filter((p) => !interior.parts.includes(p))
      for (const p of interior.parts) {
        const arr = this.bySid.get(p.sid)
        if (!arr) continue
        const next = arr.filter((x) => x !== p)
        if (next.length === 0) this.bySid.delete(p.sid)
        else this.bySid.set(p.sid, next)
      }
      // cached interiors are reused on the next attach — only entries that
      // fell out of the cache release their geometry here (3D-15)
      if (!this.isCachedInterior(interior.group)) {
        this.disposeGroupGeometry(interior.group)
      }
    }
    this.interiors = keep
  }

  /** True when a group is held by the interior cache for later reuse. */
  private isCachedInterior(group: THREE.Object3D): boolean {
    for (const entries of this.interiorCache.values()) {
      if (entries.some((e) => e.group === group)) return true
    }
    return false
  }

  /** True when a structure's only geometry is X-ray-only interior geometry
   *  (renal pyramids, calyces…): selecting it should enable X-ray so the
   *  selection is actually visible. */
  isInteriorOnly(sid: string): boolean {
    const parts = this.familyPartsOf(sid)
    if (!parts || parts.length === 0) return false
    return parts.every((p) => p.mesh.userData?.interior === true)
  }

  /** Attach/detach the female supplement group: it renders under the
   *  female body model in its anatomical place on the single body, and
   * rides the full female body under 'both' (the side-by-side teaching
   *  view of two complete figures). */
  private syncFemaleSupplement() {
    if (!this.female) return
    const want = this.sexMode === 'female' || this.sexMode === 'both'
    if (want && !this.femaleInScene) {
      this.scene.add(this.female.group)
      this.femaleInScene = true
    } else if (!want && this.femaleInScene) {
      this.scene.remove(this.female.group)
      this.femaleInScene = false
    }
    // The assembly was first fitted against the MALE anchor boxes — when
    // the full female body (female-proportioned warp) carries it, those
    // anchors moved: refit against HER bladder/chest boxes so the organs
    // sit inside her pelvis and the mammary pair rides her chest wall
    if (this.femaleInScene && this.femaleBody) {
      this.refitFemaleSupplementToFemaleBody()
    }
    // Under 'both' the assembly rides the full female body — the same
    // anatomical fit shifted with the body's x offset; under 'female' it
    // sits in its anatomical place on the single body. Fragment scenes (no
    // female body clone — syncFemaleBody gates them out) get a compact
    // side-by-side teaching layout instead: the female assembly parks one
    // anchor-width plus a gap to the right of the male parts, and the owed
    // re-frame pulls both assemblies into view.
    if (this.femaleInScene && this.femaleBaseX != null) {
      let rideX = 0
      if (this.sexMode === 'both') {
        if (this.femaleBodyInScene) {
          rideX = this.femaleBodyOffsetX
        } else if (this.femaleAnchorBox) {
          const anchorWidth = this.femaleAnchorBox.max.x - this.femaleAnchorBox.min.x
          rideX = Math.max(anchorWidth * 1.2 + 70, 110)
          this.dualFrameOwed = true
        }
      }
      this.female.group.position.x = this.femaleBaseX + rideX
      this.female.group.updateMatrixWorld(true)
    }
    // The supplement and the full female body it rides extend outside the
    // male-only scene bounds the clip ceiling and the shadow rig were
    // fitted to — re-fit both around the full visible extent whenever the
    // assembly actually shows.
    if (this.femaleInScene && this.built) {
      const suppBox = new THREE.Box3().setFromObject(this.female.group)
      const all = new THREE.Box3().union(this.built.bounds).union(suppBox)
      if (this.femaleBodyInScene && this.femaleBody) {
        all.union(new THREE.Box3().setFromObject(this.femaleBody))
      }
      this.fitShadowToScene(all)
      const ceiling = all.max.y + Math.min(20, Math.max(0.02, (all.max.y - all.min.y) * 0.02))
      if (ceiling > this.clipTop) {
        this.clipTop = ceiling
        this.setClip(this.clipLast)
      }
    } else if (this.built) {
      // the supplement is hidden — the raised clip ceiling it forced is no
      // longer needed: restore the scene's own ceiling so the cross-section
      // slider tracks the actual body again (3D-20)
      const ceiling =
        this.built.bounds.max.y + Math.min(20, Math.max(0.02, (this.built.bounds.max.y - this.built.bounds.min.y) * 0.02))
      if (this.clipTop > ceiling) {
        this.clipTop = ceiling
        this.setClip(this.clipLast)
      }
    }
  }

  /** The sternum-only bounds of the current scene (manubrium..xiphoid) —
   *  the true nipple line (4th–5th rib) sits at its lower third; the
   *  rib-cage box reaches down to the floating ribs and would park the
   *  breast domes at the epigastrium. */
  private sternumReferenceBox(): THREE.Box3 | null {
    const box = new THREE.Box3()
    let any = false
    for (const sid of ['sternum', 'manubrium', 'xiphoid-process']) {
      const anchors = this.bySid.get(sid)
      if (!anchors) continue
      for (const a of anchors) {
        box.expandByObject(a.mesh)
        any = true
      }
    }
    return any ? box : null
  }

  /** Refit the female supplement against the full female body's OWN anchor
   *  boxes (her bladder / pelvic gland volume, her sternum chest wall):
   *  the dimorphism warp moved them off the male positions the assembly
   *  was first fitted against, and the mammary pair must sit within her
   *  breast domes, not on the male chest wall. The anchor boxes are
   *  measured while she may already be PARKED at her side-by-side offset —
   *  shift them back onto her own midline first so the fitted assembly
   *  rides her anatomy instead of the world-space offset (which once
   *  parked the whole group ~1000 mm past her body). No pelvic anchor on
   *  the female body (fragment scenes) keeps the male-frame fit. */
  private refitFemaleSupplementToFemaleBody() {
    if (!this.female || !this.femaleBody) return
    // the clone only ever translates along x — shift her boxes by that
    const shiftX = -this.femaleBody.position.x
    const anchorCandidates = ['urinary-bladder', 'prostate', 'seminal-vesicles', 'testes']
    let anchored = false
    for (const anchorSid of anchorCandidates) {
      const anchors = [...this.femaleBodyParts].filter((p) => p.sid === anchorSid)
      if (anchors.length === 0) continue
      const box = new THREE.Box3()
      for (const a of anchors) box.expandByObject(a.mesh)
      box.min.x += shiftX
      box.max.x += shiftX
      fitFemaleSupplement(
        this.female.group,
        box,
        this.chestReferenceBoxOf([...this.femaleBodyParts], shiftX),
        this.sternumReferenceBoxOf([...this.femaleBodyParts], shiftX),
        this.femalePelvicRefs(true),
      )
      anchored = true
      break
    }
    if (!anchored) return
    // the bladder-derived fit lands the surface anatomy INSIDE her warped
    // skin (the breast pair under the dome, the vulva behind the perineum
    // plane) — the surfacing pass measures her own skin and crowns both
    // sub-groups on it (EXP-14, the "breast and genital are not real"
    // defect)
    this.surfaceFemaleAnatomy()
    // the refit moved the assembly — remember her anatomical base position
    this.femaleBaseX = this.female.group.position.x
  }

  /** Crown the female surface anatomy on her OWN skin (EXP-17 redesign).
   *  Three placements, all measured against HER warped mesh so the surface
   *  reads as one continuous body:
   *   - the mammary GLAND pair tucks against her chest wall at the shared
   *    nipple line — it is the breast's inner volume (the study view the
   *    skin-hidden / X-ray modes show), never a crown past the sculpted
   *    domes (the old crowned pair poked THROUGH the skin as pasted mounds
   *    two breast-positions high);
   *   - the areola + nipple SURFACE detail seats each unit exactly on its
   *    measured dome apex — the pigmented-skin finish the chest was
   *    missing;
   *   - the vulva crowns on the perineum midline, sized by the fit's own
   *    anatomy scale (the old fixed ×1.6 patch is gone).
   *  Runs once per refit (a rare structural event), never per frame. */
  private surfaceFemaleAnatomy() {
    if (!this.female || !this.femaleBody) return
    const skinParts = this.parts.filter(
      (p) => p.sid === 'skin' && this.femaleBodyParts.has(p) && p.mesh.visible !== false,
    )
    if (skinParts.length === 0) return
    /** her skin's front-most z inside a body band (world space, mm). The
     *  lateral band is centred on HER midline (`midX`) — the perineum probe
     *  under 'both' must measure HER parked skin, not the male midline the
     *  bare |x| band read (EXP-20: the probe missed her skin by a full body
     *  width and the vulva kept the deep fit z, buried inside the
     *  perineum). */
    const skinFrontZIn = (yMin: number, yMax: number, xMax: number, midX = 0): number => {
      let maxZ = -Infinity
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i)
            const vy = pos.getY(i)
            const vz = pos.getZ(i)
            const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
            const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
            const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
            if (wy < yMin || wy > yMax) continue
            if (Math.abs(wx - midX) > xMax) continue
            if (wz > maxZ) maxZ = wz
          }
        })
      }
      return maxZ
    }
    /** her skin's front-most z inside a COLUMN around (x, y) — the per-point
     *  probe that seats each areola on ITS OWN dome apex. */
    const skinFrontZAt = (x: number, y: number, r: number): number => {
      let maxZ = -Infinity
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i)
            const vy = pos.getY(i)
            const vz = pos.getZ(i)
            const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
            const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
            const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
            if (Math.abs(wx - x) > r || Math.abs(wy - y) > r) continue
            if (wz > maxZ) maxZ = wz
          }
        })
      }
      return maxZ
    }
    /** her skin's front-most VERTEX inside a wide window around a target
     *  column (EXP-21): returns the crown's (x, y, z) so the areolae and
     *  the gland pair can seat on the MEASURED dome apex — the sculpted
     *  mound peaks where the base skin's own bulge plus the warp's Gaussian
     *  actually summated, which measured ~18 mm medial and ~23 mm low of
     *  the theoretical line on the real mesh; seating at the line alone left
     *  the nipples riding the upper-outer SLOPE of the mounds (the "breast
     *  is not in the correct place" defect). */
    const skinCrownAt = (x: number, y: number, rX: number, rY: number): { x: number; y: number; z: number } | null => {
      let best: { x: number; y: number; z: number } | null = null
      for (const p of skinParts) {
        p.mesh.updateWorldMatrix(true, true)
        p.mesh.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
          if (!pos) return
          const e = m.matrixWorld.elements
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i)
            const vy = pos.getY(i)
            const vz = pos.getZ(i)
            const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
            const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
            const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
            if (Math.abs(wx - x) > rX || Math.abs(wy - y) > rY) continue
            if (best == null || wz > best.z) best = { x: wx, y: wy, z: wz }
          }
        })
      }
      return best
    }
    /** slide an object by a WORLD-space delta. `obj.position` lives in its
     *  PARENT's local frame, so the world delta must be transformed through
     *  the PARENT's inverse world matrix — using the object's own inverse
     *  would cancel its self-scale and shrink the shift by exactly that
     *  factor, and a forward transform would instead blast the sub-group
     *  off the body. Tilted/scaled parents stay honest. */
    const slideByWorld = (obj: THREE.Object3D, dx: number, dy: number, dz: number) => {
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(dz) < 0.5) return
      const parent = obj.parent ?? obj
      parent.updateWorldMatrix(true, false)
      const inv = new THREE.Matrix4().copy(parent.matrixWorld).invert()
      const e = inv.elements
      obj.position.add(new THREE.Vector3(
        e[0] * dx + e[4] * dy + e[8] * dz,
        e[1] * dx + e[5] * dy + e[9] * dz,
        e[2] * dx + e[6] * dy + e[10] * dz,
      ))
      obj.updateMatrixWorld(true)
    }
    // ——— the shared references: her own sternum line, chest width and the
    // chest wall the gland pair tucks against. Everything is measured in
    // the PARKED world frame (she may stand at the side-by-side offset
    // under 'both'), so her live midline x anchors every absolute target —
    // probing at the bare anatomical x would miss her domes entirely when
    // she is parked (the per-point probes are new in EXP-17; the old
    // box-based crownOn never had absolute x targets).
    const midX = this.femaleBody.position.x
    // ——— the PENDING RIDE (EXP-20, the 'both' frame contract) ————————————
    // This pass runs BEFORE syncFemaleSupplement applies the side-by-side
    // ride, so the supplement group still stands at its ANATOMICAL base
    // (x ≈ femaleBaseX) while HER skin is already parked at her offset.
    // Sliding the breast units to the parked dome x's here, then riding the
    // group +femaleBodyOffsetX afterwards, parked them a FULL BODY WIDTH
    // lateral of her chest. Every X target below therefore lands in the
    // frame the group will occupy AFTER the ride — midX - rideX — so the
    // ride composes to exactly her parked anatomy.
    const pendingRideX =
      this.sexMode === 'both' && this.femaleBodyInScene ? this.femaleBodyOffsetX : 0
    // the midline the supplement group rides onto once the ride applies
    const rideMidX = midX - pendingRideX
    const sternumBox = this.sternumReferenceBoxOf([...this.femaleBodyParts], 0)
    if (sternumBox == null) return
    const sternumH = sternumBox.max.y - sternumBox.min.y
    const nippleY = sternumBox.max.y - sternumH * NIPPLE_LINE_STERNUM_FRACTION
    // her rib-cage half width (the chest box includes the clavicle's flare,
    // which would push the areolae too lateral)
    const ribsBox = new THREE.Box3()
    let ribsAny = false
    for (const p of this.femaleBodyParts) {
      if (p.sid !== 'ribs') continue
      ribsBox.expandByObject(p.mesh)
      ribsAny = true
    }
    const ribsHalf = ribsAny ? (ribsBox.max.x - ribsBox.min.x) / 2 : 120
    // the intended areola spacing — the SAME 0.76-of-ribs the warp clamps
    const ax = THREE.MathUtils.clamp(ribsHalf * 0.76, 85, 112)
    // the chest wall front at the breast band: her ribs' front face plus
    // the pectoral/skin cover (measured ≈ 28 mm on the real mesh)
    const wallZ = ribsBox.max.z + 28
    // ——— the MEASURED dome crowns (EXP-21) ———————————————————————————
    // The sculpted mounds peak where the base skin's own pectoral bulge
    // plus the warp's Gaussian summated — measured ~18 mm medial and
    // ~23 mm low of the (±ax, nippleY) line on the real mesh — so every
    // breast seat below rides the crown VERTEX wherever it actually
    // peaked, falling back to the theoretical line only when no crown is
    // findable. All crown coordinates are measured in HER parked world
    // frame; the seat x lands in the POST-RIDE frame (rideMidX logic)
    // exactly like the old fixed targets did (EXP-20 contract).
    const crownOfSide = (side: number) => skinCrownAt(midX + side * ax, nippleY, 42, 42)
    const crownBySide = new Map<number, { x: number; y: number; z: number } | null>()
    crownBySide.set(-1, crownOfSide(-1))
    crownBySide.set(1, crownOfSide(1))
    // ——— 1) the gland pair: PER-BREAST seats under their own domes ———
    // The HRA pair ships as merged meshes whose lobes kiss the sternum
    // (per-breast centres ≈ ±34 mm in the fitted frame while the sculpted
    // domes and the seated areolae ride ±ax), and the procedural pair rides
    // ±0.55 local ≈ ±40 mm — both far medial of the domes. The split
    // halves / per-breast meshes seat EACH breast on ITS OWN measured dome
    // crown (EXP-21): centre dead under the crown, the front just inside
    // the crown z so the volume FILLS the sculpted skin instead of pooling
    // on the midline ("uniboob", EXP-19) or hanging below the mounds. The
    // halves keep the fit's scale; only their seats move.
    const chest = this.female.group.children.find((c) => c.userData?.femaleChest === true)
    if (chest && chest.visible) {
      chest.updateMatrixWorld(true)
      const bySide = new Map<number, THREE.Object3D[]>()
      for (const child of chest.children) {
        const m = child as THREE.Mesh
        if (!m.isMesh) continue
        const side = (m.userData?.breastSide as number | undefined) ?? (m.position.x >= 0 ? 1 : -1)
        const arr = bySide.get(side) ?? []
        arr.push(m)
        bySide.set(side, arr)
      }
      for (const [side, meshes] of bySide) {
        const box = new THREE.Box3()
        for (const m of meshes) box.expandByObject(m)
        if (box.isEmpty()) continue
        const cx = (box.min.x + box.max.x) / 2
        const cy = (box.min.y + box.max.y) / 2
        // the seat target: the measured crown when found, the theoretical
        // line otherwise (the front just inside the crown — the areola
        // detail rides ON it ≈1 mm proud, so the gland tucks ~10 mm back)
        const crown = crownBySide.get(side) ?? null
        const seatX = crown ? crown.x - pendingRideX : rideMidX + side * ax
        const seatY = crown ? crown.y : nippleY
        const domeZ = crown ? crown.z : skinFrontZAt(midX + side * ax, nippleY, 24)
        const targetZ = Number.isFinite(domeZ) ? domeZ - 10 : wallZ
        // each breast's centre rides 12 mm above the crown line (the
        // teardrop hangs: the nipple sits below the mound's mid-height);
        // the x target lands in the POST-RIDE frame (rideMidX) so the
        // pending side-by-side ride composes onto her parked domes
        // exactly (EXP-20)
        for (const m of meshes) {
          slideByWorld(m, seatX - cx, seatY + 12 - cy, targetZ - box.max.z)
        }
      }
    }
    // ——— 2) the surface detail: each areola+nipple unit seated on its own
    // measured dome crown — the per-point probe follows the sculpted skin
    // wherever the Gaussian actually peaked, now in x AND y (EXP-21: the
    // probe used to honour the peak in z only while the seat stayed on the
    // theoretical line, which left the areolae riding the upper-outer
    // slope of the mounds — the visible "breast is not in the correct
    // place" defect) ———
    const detail = this.female.group.children.find((c) => c.userData?.femaleSurfaceDetail === true)
    if (detail && detail.visible) {
      for (const unit of detail.children) {
        const side = unit.userData?.detailSide
        if (side !== -1 && side !== 1) continue
        unit.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(unit)
        if (box.isEmpty()) continue
        const crown = crownBySide.get(side) ?? null
        const domeZ = crown ? crown.z : skinFrontZAt(midX + side * ax, nippleY, 24)
        if (!Number.isFinite(domeZ)) continue
        const seatX = crown ? crown.x - pendingRideX : rideMidX + side * ax
        const seatY = crown ? crown.y : nippleY
        // the areola disc's front rides ~1 mm proud of the skin; the
        // unit's box spans the areola + the nipple, so seat the whole unit
        // with the areola face (≈ the box's lower-front corner region) on
        // the crown and let the nipple stand proud of it
        const targetZ = domeZ - 2
        const cx = (box.min.x + box.max.x) / 2
        const cy = (box.min.y + box.max.y) / 2
        // the x target lands in the POST-RIDE frame (rideMidX) — EXP-20
        slideByWorld(unit, seatX - cx, seatY - cy, targetZ - (box.min.z + 3))
      }
    }
    // ——— 3) the vulva: the cleft crowns ON the pubic surface ——————————
    // the local design hangs the labial elements proud of the group's
    // origin plane and buries the fill work behind it (see buildCanalVulva).
    // The seat measures her skin's front over the PUBIC FLANKS — the band
    // spanning the cleft's own height out to |x − midX| ≤ 60 — NOT the old
    // narrow midline probe: the male-source skin's genital aperture leaves a
    // recessed midline valley, and seating the origin 12 mm behind THAT
    // buried the whole cleft inside the thigh gap, invisible from the front
    // (the "female genitals are not in the correct place" defect). The
    // front-most labial element now lands ~8 mm PROUD of the flanking skin,
    // so the majora crest the pubic surface and the minora peek between them
    // — measured against the vulva's OWN box, so the seat holds at any fit
    // scale.
    const vulva = this.female.group.children.find((c) => c.userData?.femaleVulva === true)
    if (vulva && vulva.visible) {
      vulva.updateWorldMatrix(true, true)
      const box = new THREE.Box3().setFromObject(vulva)
      if (!box.isEmpty()) {
        // the flanking pubic skin plane (her parked midline, |x| ≤ 60): the
        // wider lateral band catches the mons/thigh crests beside the cleft
        // instead of the aperture recess at the midline
        const flankZ = skinFrontZIn(box.min.y - 12, box.max.y + 12, 60, midX)
        if (Number.isFinite(flankZ)) {
          // crown the cleft: the front-most labial element rides 8 mm proud
          // of the flanking skin — real relief the anterior view reads
          slideByWorld(vulva, 0, 0, flankZ + 8 - box.max.z)
        }
      }
    }
  }

  /** The sternum / rib-cage / clavicle bounds of a given parts slice (the
   *  female body's own meshes), but ONLY when the slice carries skull
   *  references — i.e. a whole-body context where a chest wall exists.
   * Fragment slices return null so the mammary pair hides instead of
   * floating in empty space. */
  private chestReferenceBoxOf(parts: Part[], shiftX = 0): THREE.Box3 | null {
    const HEAD_SIDS = ['frontal', 'parietal', 'mandible', 'maxilla', 'occipital']
    const bySid = new Map<string, Part[]>()
    for (const p of parts) {
      const arr = bySid.get(p.sid) ?? []
      arr.push(p)
      bySid.set(p.sid, arr)
    }
    const hasHead = HEAD_SIDS.some((sid) => bySid.has(sid))
    if (!hasHead) return null
    const box = new THREE.Box3()
    let any = false
    for (const sid of ['sternum', 'ribs', 'clavicle']) {
      const anchors = bySid.get(sid)
      if (!anchors) continue
      for (const a of anchors) {
        box.expandByObject(a.mesh)
        any = true
      }
    }
    if (!any) return null
    box.min.x += shiftX
    box.max.x += shiftX
    return box
  }

  /** The sternum-only bounds of a given parts slice (her manubrium..xiphoid,
   *  shifted back onto her own midline) — the shared nipple line the
   *  dimorphism warp and the supplement fits both key off (EXP-17). */
  private sternumReferenceBoxOf(parts: Part[], shiftX = 0): THREE.Box3 | null {
    const box = new THREE.Box3()
    let any = false
    for (const p of parts) {
      if (p.sid !== 'sternum' && p.sid !== 'manubrium' && p.sid !== 'xiphoid-process') continue
      box.expandByObject(p.mesh)
      any = true
    }
    if (!any) return null
    box.min.x += shiftX
    box.max.x += shiftX
    return box
  }

  /** Pelvic landmark boxes the female fit keys the external genitalia
   *  against (EXP-18): the rectum's lower end is the anal orifice — the
   *  introitus rides ~22 mm above it on the true perineal body — and the
   *  urethra's front face anchors the vestibule plane. `forHer` measures
   *  HER warped meshes (shifted back onto her midline when she is parked at
   *  the side-by-side offset under 'both'); the male frame otherwise. Hosts
   *  without either landmark return undefined and the fit falls back to its
   *  bladder-derived estimate. */
  private femalePelvicRefs(forHer: boolean): FemalePelvicRefs | undefined {
    const shiftX = forHer && this.femaleBody ? -this.femaleBody.position.x : 0
    const boxOf = (sid: string): THREE.Box3 | null => {
      const box = new THREE.Box3()
      let any = false
      for (const p of this.parts) {
        if (p.sid !== sid) continue
        // her frame: only her warped meshes; male frame: everything but hers
        if (forHer ? !this.femaleBodyParts.has(p) : this.femaleBodyParts.has(p)) continue
        box.expandByObject(p.mesh)
        any = true
      }
      if (!any) return null
      box.min.x += shiftX
      box.max.x += shiftX
      return box
    }
    const rectumBox = boxOf('rectum')
    const urethraBox = boxOf('urethra')
    if (!rectumBox && !urethraBox) return undefined
    return { rectumBox, urethraBox }
  }

  /** The pubic-symphysis height (male frame, mm): the front-most hip-bone
   *  vertex cluster at the lower midline — the line the mons pubis dome must
   *  crest above (EXP-18; the old stature fraction parked the mound ~40 mm
   *  low, on the perineum behind the cleft). Returns undefined when the host
   *  carries no hip bones — the warp then keeps its stature fallback. */
  private pubicSymphysisY(): number | undefined {
    const hips = (this.bySid.get('hip-bone') ?? []).filter((p) => !this.femaleBodyParts.has(p))
    if (hips.length === 0) return undefined
    const box = new THREE.Box3()
    for (const p of hips) box.expandByObject(p.mesh)
    if (box.isEmpty()) return undefined
    // the symphysis lives in the lower ~45% of the hip mass (the iliac
    // crests above, the ischia below): probe the midline (|x| ≤ 45) for the
    // front-most vertex in that band and take ITS height
    const yMin = box.min.y
    const yMax = box.min.y + (box.max.y - box.min.y) * 0.45
    let bestZ = -Infinity
    let bestY = 0
    let any = false
    for (const p of hips) {
      p.mesh.updateWorldMatrix(true, true)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const pos = m.geometry?.attributes?.position as THREE.BufferAttribute | undefined
        if (!pos) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const wx = e[0] * pos.getX(i) + e[4] * pos.getY(i) + e[8] * pos.getZ(i) + e[12]
          const wy = e[1] * pos.getX(i) + e[5] * pos.getY(i) + e[9] * pos.getZ(i) + e[13]
          const wz = e[2] * pos.getX(i) + e[6] * pos.getY(i) + e[10] * pos.getZ(i) + e[14]
          if (Math.abs(wx) > 45) continue
          if (wy < yMin || wy > yMax) continue
          if (wz > bestZ) {
            bestZ = wz
            bestY = wy
            any = true
          }
        }
      })
    }
    return any ? bestY : undefined
  }

  private detachFemaleSupplement() {
    if (!this.female) return
    if (this.femaleInScene) {
      this.scene.remove(this.female.group)
      this.femaleInScene = false
    }
    // strip X-ray outlines while the supplement parts are still reachable
    this.removeXrayEdges()
    this.parts = this.parts.filter((p) => !this.female?.parts.includes(p))
    for (const p of this.female.parts) {
      const arr = this.bySid.get(p.sid)
      if (!arr) continue
      const next = arr.filter((x) => x !== p)
      if (next.length === 0) this.bySid.delete(p.sid)
      else this.bySid.set(p.sid, next)
    }
    // the supplement group is cached by the viewer and reused verbatim on
    // the next attach — its geometry is deliberately NOT disposed here,
    // unlike the detachInteriors path (3D-15)
    this.female = null
    this.femaleBaseX = null
    this.femaleAnchorBox = null
  }

  /** Attach/detach the female body: under 'both' she stands beside the male
   *  body at the teaching offset; under 'female' she REPLACES the male body
   *  (the male built.group detaches, so the single-figure view is the
   *  female-proportioned body — not a male body wearing female organs).
   *  Returns true when she entered the scene on this call (the caller
   *  re-frames then). */
  private syncFemaleBody(): boolean {
    if (!this.built) return false
    // a runtime specimen (the NIH/HRA models) owns the stage alone — the
    // female-body clone machinery never runs on it
    if (this.specimenScene) return false
    const wasIn = this.femaleBodyInScene
    // fragment scenes (a lone organ system, a limb…) never build the full
    // female body: the clone would duplicate the fragment's male parts at
    // an offset, inflate the framing box and double every pick target — the
    // earlier reproductive page rendered each male organ twice (x≈0 and
    // x≈+130) and pushed the tiny real organs to the frame's bottom edge.
    // Whole-body scenes keep the two-complete-figures teaching view. The
    // structural check (femur + tibia + skull at procedural scale) lets the
    // procedural HERO composite qualify too, so Both/Female show two figures
    // even while the real mesh streams (or forever, when it fails offline).
    const wholeBody = this.built ? isWholeBodyScene(this.built.bounds, (s) => this.bySid.has(s)) : false
    const want = (this.sexMode === 'both' || this.sexMode === 'female') && wholeBody
    // the cooperative build: ensureFemaleBody starts the chunked warp and
    // returns immediately — she is NOT in the scene yet (no this.femaleBody),
    // so this call attaches nothing; finalizeFemaleBody re-runs the CURRENT
    // sex mode when she lands and this path attaches her then. A switch back
    // to 'male' while she still builds cancels the build (see below).
    if (want && !this.femaleBody) this.ensureFemaleBody()
    if (!want) {
      // 'male' (or a fragment scene) never needs her — a still-running
      // background build is cancelled before it wastes more frames
      this.cancelFemaleBodyBuild()
    }
    if (want && this.femaleBody && !this.femaleBodyInScene) {
      this.scene.add(this.femaleBody)
      this.femaleBody.updateMatrixWorld(true)
      this.femaleBodyInScene = true
      // attached outside setSexMode (the supplement attach path) — the next
      // setSexMode owes the union reframe
      this.dualFrameOwed = true
    } else if (!want && this.femaleBodyInScene && this.femaleBody) {
      this.scene.remove(this.femaleBody)
      this.femaleBodyInScene = false
    }
    // the male body swap: ONLY the single 'female' mode detaches the male
    // group — 'both' keeps both complete figures and 'male' (or a female
    // body that could not be built) keeps the male body attached
    const maleWanted = !(this.sexMode === 'female' && this.femaleBody)
    const maleInScene = this.built.group.parent === this.scene
    if (maleWanted && !maleInScene) {
      this.scene.add(this.built.group)
      this.built.group.updateMatrixWorld(true)
      this.maleBodyInScene = true
    } else if (!maleWanted && maleInScene) {
      this.scene.remove(this.built.group)
      this.maleBodyInScene = false
      // SEXSWAP-BLACK (GPU half): a detached group keeps its GPU buffers —
      // the male body left the scene but his ~half-body of WebGL memory
      // stayed allocated, so the single-figure female view paid TWO bodies
      // of GPU memory and memory-tight machines killed the WebGL context
      // (a black 3D pane until refresh). dispose() releases the GPU
      // buffers now; three re-uploads them on demand the moment he
      // returns ('male' / 'both'), so this is free, not lossy.
      this.releaseDetachedMaleGpuGeometry()
    }
    // park the female body: beside the male under 'both', dead-center in
    // her own single-figure view under 'female'
    if (this.femaleBody && this.femaleBodyInScene) {
      this.femaleBody.position.x = this.sexMode === 'both' ? this.femaleBodyOffsetX : 0
      this.femaleBody.updateMatrixWorld(true)
    }
    return this.femaleBodyInScene && !wasIn
  }

  /** Release the detached male body's GPU buffers (the GPU half of
   *  SEXSWAP-BLACK): BufferGeometry.dispose() evicts three's WebGL buffer
   * allocations while the CPU-side attribute arrays stay intact — a later
   * re-attach ('male' / 'both') simply re-uploads on demand. Cached
   * supplement groups (the interiors, the nephron overlay) live directly on
   * the scene, not inside built.group, so they are untouched here. */
  private releaseDetachedMaleGpuGeometry() {
    if (!this.built) return
    this.built.group.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh && !(child as THREE.LineSegments).isLineSegments) return
      const geo = (mesh as THREE.Mesh).geometry
      if (geo && geo.userData?.femaleClone !== true) geo.dispose()
    })
  }

  /** Build the full female body of the current real-mesh scene: the whole
   *  hierarchy duplicates (materials stay shared with the male body), every
   *  cloned mesh is registered as a pickable part carrying the same
   *  sid/layer, authored-material references — which die in the JSON
   *  userData copy Object3D.clone performs — are transplanted back from the
   *  originals by zipping the two mesh lists in traversal order, and — on
   *  whole-body scenes — every geometry is deep-copied and warped to female
   *  proportions (builders/FemaleBody.ts): stature × 0.945, narrower
   *  shoulders/waist, wider hips, breast domes on the skin.
   *
   *  COOPERATIVE BUILD (SEXSWAP-BLACK): the clone phase runs synchronously
   *  (cheap — geometry still shared with the male body); the per-mesh warp
   *  runs as a chunked task queue from idle ticks (tickFemaleWarp) so the
   *  tab never freezes and the geometry-upload burst never lands in one
   *  frame. She is NOT in the scene when this returns — syncFemaleBody
   *  re-runs on completion and lands her (isFemaleBodyPending /
   *  whenFemaleBodySettles report the pending state). Fragment scenes never
   *  call this (syncFemaleBody gates on isWholeBodyScene). */
  private ensureFemaleBody() {
    if (!this.built || this.femaleBody || this.femaleBodyBuild) return
    if (!isWholeBodyScene(this.built.bounds, (s) => this.bySid.has(s))) return
    // THREE's Object3D.copy() JSON-round-trips userData — live material
    // references (the eye assembly's authored customMat, which carries
    // textures) cannot survive it and THREE logs "Unable to serialize
    // Texture" per hit. Strip them for the copy, restore immediately, and
    // transplant them onto the cloned meshes in the finalize pass below.
    const liveMats = new Map<THREE.Object3D, THREE.Material>()
    this.built.group.traverse((o) => {
      const cm = o.userData?.customMat as THREE.Material | undefined
      if (cm) {
        liveMats.set(o, cm)
        delete o.userData.customMat
      }
    })
    const clone = this.built.group.clone(true)
    for (const [o, cm] of liveMats) o.userData.customMat = cm
    // zip source/clone meshes by traversal order — identical hierarchies;
    // the actual registration lands at finalize (post-warp) so a cancelled
    // build leaves no orphan parts behind
    const srcMeshes: THREE.Mesh[] = []
    this.built.group.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) srcMeshes.push(m)
    })
    const dstMeshes: THREE.Mesh[] = []
    clone.traverse((c) => {
      const m = c as THREE.Mesh
      if (m.isMesh) dstMeshes.push(m)
    })
    // x-ray edge outlines cloned off the male body would double up — drop
    // them; applyAll re-creates the clone's own outlines when X-ray is on
    const staleEdges: THREE.Object3D[] = []
    clone.traverse((c) => {
      if ((c as THREE.LineSegments).isLineSegments) staleEdges.push(c)
    })
    for (const e of staleEdges) {
      e.parent?.remove(e)
    }
    // the warp plan captures every mesh's world/local frame while the clone
    // still stands at the male origin, so the banded lateral scale stays
    // anchored on the body's own midline (parking at the side-by-side offset
    // happens at finalize, after the warp)
    const plan = planFemaleWarp(
      clone,
      femaleWarpRefsOf(
        this.built.bounds,
        this.chestReferenceBox(),
        this.sternumReferenceBox(),
        (s) => this.bySid.has(s),
        this.pubicSymphysisY(),
      ),
    )
    this.femaleBodyBuild = { clone, plan, srcMeshes, dstMeshes }
    this.tickFemaleWarp()
  }

  /** One cooperative slice of the female-body warp. setTimeout-spaced by
   *  design (NOT rAF — a backgrounded tab throttles rAF to a crawl, which
   *  would stall her forever; a timer still fires). Each slice spends at
   *  most ~12 ms on the hot vertex loop, so the page stays interactive and
   *  the renderer keeps meeting frames while she builds. */
  private tickFemaleWarp() {
    const build = this.femaleBodyBuild
    if (!build) return
    const done = runFemaleWarpChunk(build.plan, 12)
    if (!done) {
      setTimeout(() => this.tickFemaleWarp(), 0)
      return
    }
    this.finalizeFemaleBody(build)
  }

  /** Land the finished female body: register her cloned meshes as pickable
   *  parts, park her at the side-by-side offset, and re-run the sex mode so
   *  she enters the scene under the CURRENT selection ('both' side-by-side,
   *  'female' in the male's place) with visibility, framing and labels
   *  applied. */
  private finalizeFemaleBody(build: {
    clone: THREE.Object3D
    plan: FemaleWarpPlan
    srcMeshes: THREE.Mesh[]
    dstMeshes: THREE.Mesh[]
  }) {
    this.femaleBodyBuild = null
    const { clone, srcMeshes, dstMeshes } = build
    const partByMesh = new Map<THREE.Object3D, Part>()
    for (const p of this.built?.parts ?? []) partByMesh.set(p.mesh, p)
    // Real-mesh parts are registered per MESH, but procedural supplement
    // parts (the head-muscle cluster, nails, tonsils…) are registered per
    // GROUP — a clone of the individual meshes inside those groups used to
    // find no owner and was left UNREGISTERED: the female body carried
    // ungated copies that never received X-ray / isolate / layer / sex
    // material swaps and rendered as opaque red stray geometry around the
    // head. Resolving the owner through the NEAREST REGISTERED ANCESTOR
    // registers every cloned mesh under its owning part's sid/layer.
    const ownerOf = (obj: THREE.Object3D): Part | null => {
      let cur: THREE.Object3D | null = obj
      while (cur) {
        const owner = partByMesh.get(cur)
        if (owner) return owner
        cur = cur.parent
      }
      return null
    }
    const n = Math.min(srcMeshes.length, dstMeshes.length)
    for (let i = 0; i < n; i++) {
      const src = srcMeshes[i]
      const dst = dstMeshes[i]
      // authored materials (the detailed eye assembly) reference live
      // Material objects — the clone's JSON-copied userData cannot carry
      // them, so the originals' references are transplanted back in
      const custom = src.userData?.customMat as THREE.Material | undefined
      if (custom) {
        dst.userData.customMat = custom
      } else if (dst.userData?.customMat !== undefined) {
        delete dst.userData.customMat
      }
      if (typeof src.userData?.origTissue === 'string') dst.userData.origTissue = src.userData.origTissue
      dst.castShadow = true
      dst.receiveShadow = false
      const owner = ownerOf(src)
      if (!owner) continue
      const clonePart: Part = { sid: owner.sid, layer: owner.layer, mesh: dst }
      // clone parts become full scene citizens: pickable, highlightable,
      // layered — flagged for the per-body sex gating in applyAll
      this.femaleBodyParts.add(clonePart)
      this.parts.push(clonePart)
      const arr = this.bySid.get(clonePart.sid) ?? []
      arr.push(clonePart)
      this.bySid.set(clonePart.sid, arr)
    }
    // park the female body clear of the male: a full body width plus a wide
    // teaching gap — hanging arms nearly touch at smaller offsets, and the
    // two figures must read as clearly separate models side by side
    const width = Math.max(this.built!.bounds.max.x - this.built!.bounds.min.x, 60)
    this.femaleBodyOffsetX = width * 1.45 + Math.max(width * 0.05, 30)
    clone.position.x = this.femaleBodyOffsetX
    clone.updateMatrixWorld(true)
    this.femaleBody = clone as THREE.Group
    // her warped copy of the context decoration joins the gated set too —
    // the clone carries ungated copies of the head-cluster skull context
    // (they have no owning part), so re-collect now that she exists
    this.collectDecoMeshes()
    // she exists now — re-run the CURRENT sex mode so syncFemaleBody attaches
    // her (and applies visibility, framing and labels) under 'both'/'female'
    this.setSexMode(this.sexMode)
    // the pending waiters (the viewer's swap shimmer / reveal gate) may go
    this.resolveFemaleSettled()
    this.dirty = true
    this.updateLabels()
  }

  /** Cancel a pending female-body build (scene swap, dispose, or a return to
   *  the 'male' mode): dispose whatever femaleClone geometries the finished
   *  warp slices already created — the un-run meshes still share the male
   *  geometry and must NOT be disposed here. */
  private cancelFemaleBodyBuild() {
    const build = this.femaleBodyBuild
    if (!build) return
    this.femaleBodyBuild = null
    build.clone.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (mesh.isMesh && mesh.geometry?.userData?.femaleClone === true) {
        mesh.geometry.dispose()
      }
    })
    this.resolveFemaleSettled()
  }

  /** Whether the female body is still building in the background — the
   *  viewer keeps its "swapping model" shimmer honest until this clears. */
  isFemaleBodyPending(): boolean {
    return this.femaleBodyBuild != null
  }

  /** Resolve when the female-body build settles: resolved immediately when
   *  nothing is pending; resolved on build completion or cancellation
   *  otherwise. The viewer's reveal/shimmer gates ride this so a fresh
   *  'female' load never shows a male flash first. */
  whenFemaleBodySettles(): Promise<void> {
    if (this.femaleBodyBuild == null) return Promise.resolve()
    return new Promise((resolve) => {
      this.femaleSettledCbs.push(resolve)
    })
  }

  private resolveFemaleSettled() {
    const cbs = this.femaleSettledCbs
    this.femaleSettledCbs = []
    for (const cb of cbs) cb()
  }

  /** Drop the female body (scene swap / dispose): materials stay shared
   *  with the male body, but the warp deep-copied her geometry — every
   *  geometry marked `femaleClone` is released here; meshes that kept the
   *  male geometry (fragment-scene clones) keep it alive for him. A still
   *  pending cooperative build is cancelled with it. */
  private detachFemaleBody() {
    this.cancelFemaleBodyBuild()
    if (this.femaleBody) {
      if (this.femaleBodyInScene) this.scene.remove(this.femaleBody)
      this.femaleBody.traverse((child) => {
        const mesh = child as THREE.Mesh
        if (mesh.isMesh && mesh.geometry?.userData?.femaleClone === true) {
          mesh.geometry.dispose()
        }
      })
    }
    this.femaleBody = null
    this.femaleBodyInScene = false
    this.maleBodyInScene = false
    this.femaleBodyParts = new Set()
    this.femaleBodyOffsetX = 0
    // the clone's gated decoration entries die with her — re-collect
    this.collectDecoMeshes()
  }

  /** Parts of ONE body only: under the 'both' teaching view every sid
   *  rides both complete figures, so focus/size/anchor computations drop
   *  the clone's duplicates — a spanning box would otherwise zoom or float
   *  labels to the midpoint between the two bodies. Under the single
   *  'female' mode the female body REPLACED the male, so her geometry is
   *  the body on screen and the male originals are dropped instead. */
  private preferBodyParts(parts: Part[]): Part[] {
    if (!this.femaleBodyInScene) return parts
    if (this.sexMode === 'female') {
      const own = parts.filter((p) => this.femaleBodyParts.has(p) || this.female?.parts.includes(p) === true)
      if (own.length > 0) return own
      return parts
    }
    const own = parts.filter((p) => !this.femaleBodyParts.has(p))
    return own.length > 0 ? own : parts
  }

  /** Orbit the camera by degrees (positive dx = model spins left, dy tilts
   *  toward the crown). Drives the on-screen arrow pad and keyboard. */
  nudgeOrbit(dxDeg: number, dyDeg: number) {
    const offset = this.camera.position.clone().sub(this.controls.target)
    const sph = new THREE.Spherical().setFromVector3(offset)
    sph.theta -= THREE.MathUtils.degToRad(dxDeg)
    sph.phi = THREE.MathUtils.clamp(
      sph.phi - THREE.MathUtils.degToRad(dyDeg),
      0.06,
      Math.PI - 0.06,
    )
    this.animateTo(
      new THREE.Vector3().setFromSpherical(sph).add(this.controls.target),
      this.controls.target.clone(),
    )
  }

  /** Zoom by a factor (<1 pulls in, >1 pushes out), clamped to min/max. */
  zoomBy(factor: number) {
    const target = this.controls.target
    const offset = this.camera.position.clone().sub(target)
    const dist = THREE.MathUtils.clamp(
      offset.length() * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    )
    this.animateTo(target.clone().addScaledVector(offset.normalize(), dist), target.clone())
  }

  /** Screen-space pan by pixel-ish steps, scaled to viewing distance so it
   *  feels the same zoomed in or out. */
  panBy(dx: number, dy: number) {
    const dist = this.camera.position.distanceTo(this.controls.target)
    const perPx = (2 * Math.tan((this.camera.fov * Math.PI) / 360) * dist) / (this.host.clientHeight || 600)
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1)
    const move = right.multiplyScalar(dx * perPx).add(up.multiplyScalar(dy * perPx))
    this.animateTo(this.camera.position.clone().add(move), this.controls.target.clone().add(move))
  }

  /** Re-frame the whole scene (the Reset button / key 0). */
  resetView() {
    if (this.built) this.frameScene(this.built.bounds)
  }

  setShowLabels(b: boolean) {
    this.labelsOn = b
    if (!b) {
      // the hover label and the pin pool die immediately — removing from the
      // scene detaches the DOM elements synchronously, so the OFF toggle
      // settles within a frame. The SELECTION callout label deliberately
      // survives: it tracks the live selection, not the label preference
      // (clicking a part always names it — the LABELS switch owns the
      // persistent pin pool and the hover label, never the selection callout).
      this.hoverLabel.visible = false
      this.clearPinPool()
    } else {
      this.updateLabels()
      // the ON toggle rebuilds the pool right away — the throttle never
      // delays the toggle's visible effect
      this.rebuildPinPool()
    }
    // force an immediate render so the CSS2D layer converges with the pool
    // in the SAME tick — a rapid OFF/ON double-toggle can never leave stale
    // pin DOM behind while the chip reads a different count (Task 6)
    this.renderFrame()
    this.labelRenderer.render(this.scene, this.camera)
  }

  /** Live count of persistent structure pins currently on screen — the
   *  toolbar chip polls this so the count always matches the canvas. */
  getLabelCount(): number {
    return this.pinPool.size
  }

  /** Set the cross-section annotations (SEC-ANN-01) — the full store list;
   *  the manager renders only the pins whose plane matches the live axis
   *  and whose structures the CURRENT cut actually slices. */
  setSectionAnnotations(list: SectionAnnotation[]) {
    this.sectionAnnotations = list
    this.rebuildSectionPins()
    this.dirty = true
    this.renderFrame()
    this.labelRenderer.render(this.scene, this.camera)
  }

  /** The annotations pinned on the live plane (the UI read). */
  getSectionAnnotations(): SectionAnnotation[] {
    return this.sectionAnnotations
  }

  /* ——— CUST-LBL: the persistent user label pool —————————————————————————
   *
   * The persisted custom-label store feeds its entries here; the manager
   * renders them as pin-style CSS2D pills in their OWN pool — separate from
   * the decluttered structure pins, because user content is never ranked
   * away: a label pins exactly what its author pinned, at the same world
   * anchor worldPositionOfSid resolves. Labels whose structure is not in
   * the live scene simply stay off-stage (the store keeps them); the pool
   * re-anchors on every scene swap. Clicking a user label routes through the
   * same onLabelClick contract as every other label. */

  /** Feed the user label list (cap 40 — the store enforces the same budget)
   *  and rebuild the pool. Pass an empty list to clear the stage. */
  setCustomLabels(list: { sid: string; text: string; color?: string }[]) {
    this.customLabels = list.slice(0, this.userLabelBudget)
    this.syncCustomLabels()
    this.dirty = true
    // converge the DOM layer in the same tick — the store feed and the
    // visible pins must never disagree across a frame
    this.renderFrame()
    this.labelRenderer.render(this.scene, this.camera)
  }

  /** Diff the live pool against the fed specs: anchors refresh in place,
   *  changed texts/colors rebuild their pin, and structures absent from the
   *  live scene drop off-stage until their geometry returns. */
  private syncCustomLabels() {
    const nextSpecs = new Map<string, { text: string; color: string }>()
    for (const label of this.customLabels) {
      nextSpecs.set(label.sid, { text: label.text, color: label.color ?? DEFAULT_USER_LABEL_COLOR })
    }
    for (const [sid, obj] of [...this.userLabelPool]) {
      const spec = nextSpecs.get(sid)
      const anchor = spec ? this.anchorOfSid(sid) : null
      if (!spec || !anchor) {
        this.scene.remove(obj)
        this.userLabelPool.delete(sid)
        this.userLabelSpecs.delete(sid)
        continue
      }
      obj.position.copy(anchor)
      const current = this.userLabelSpecs.get(sid)
      if (current == null || current.text !== spec.text || current.color !== spec.color) {
        this.scene.remove(obj)
        this.userLabelPool.delete(sid)
      }
    }
    for (const [sid, spec] of nextSpecs) {
      if (this.userLabelPool.has(sid)) continue
      const anchor = this.anchorOfSid(sid)
      if (!anchor) continue
      const obj = makeUserLabel(sid, spec.text, spec.color, (clicked) => this.events.onLabelClick?.(clicked))
      obj.position.copy(anchor)
      this.scene.add(obj)
      this.userLabelPool.set(sid, obj)
      this.userLabelSpecs.set(sid, spec)
    }
  }

  /** Drop every user label pin (scene swap — the sync rebuilds against the
   *  incoming parts; the store list itself survives). */
  private clearUserLabelPool() {
    for (const obj of this.userLabelPool.values()) {
      this.scene.remove(obj)
    }
    this.userLabelPool.clear()
    this.userLabelSpecs.clear()
  }

  /* ——— 3D-INT: real-time mesh interpenetration ———————————————————————————
   *
   * getCollisionReport sweeps the VISIBLE parts through the pure collision
   * module (bounding-sphere broadphase, oriented-AABB SAT narrowphase) and
   * returns the interpenetrations — the interesting class being procedural
   * vessels/supplements landing inside real meshes. The optional filter
   * narrows the report to hits INVOLVING the given sids while still testing
   * them against everything on stage. The debug overlay draws small red
   * wireframe spheres at the hit points; the DevEx performance/inspector
   * surface consumes the same report. */

  /** Detect interpenetrations across the visible parts (3D-INT). With
   *  filterSids the report keeps only hits involving those structures, but
   *  they are still tested against every visible part. Part-of relatives are
   *  always skipped — composites interpenetrate their own parts by design. */
  getCollisionReport(filterSids?: string[]): CollisionHit[] {
    const candidates: PartLike[] = []
    for (const p of this.parts) {
      if (!p.mesh.visible) continue
      candidates.push({ sid: p.sid, mesh: p.mesh })
    }
    const hits = DetectInterpenetrations(candidates, 200, { skipSameFamily: true })
    if (filterSids == null || filterSids.length === 0) {
      if (this.collisionOverlayOn) this.drawCollisionMarkers(hits)
      return hits
    }
    const filter = new Set(filterSids)
    const filtered = hits.filter((hit) => filter.has(hit.aSid) || filter.has(hit.bSid))
    if (this.collisionOverlayOn) this.drawCollisionMarkers(filtered)
    return filtered
  }

  /** Toggle the collision debug overlay (3D-INT): small red wireframe spheres
   *  at the current hit points, refreshed by every report, cleared on
   *  invalidate() — a diagnostic view for the DevEx inspector, never a
   *  default. While on, reports also log their first hits to console.debug. */
  setCollisionOverlay(on: boolean) {
    this.collisionOverlayOn = on
    if (!on) {
      this.clearCollisionMarkers()
      this.dirty = true
      return
    }
    // turning the overlay on draws the current state immediately
    this.getCollisionReport()
    this.dirty = true
  }

  /** The overlay's live state (the DevEx surface reads it back). */
  isCollisionOverlay(): boolean {
    return this.collisionOverlayOn
  }

  /** Draw one small red wireframe sphere per hit point (scaled by the
   *  interpenetration depth so a deep hit reads larger than a graze). */
  private drawCollisionMarkers(hits: CollisionHit[]) {
    this.clearCollisionMarkers()
    this.collisionMarkerGeo ??= new THREE.SphereGeometry(1, 10, 8)
    this.collisionMarkerMat ??= new THREE.MeshBasicMaterial({ color: 0xff2222, wireframe: true })
    const sceneRadius = this.built ? Math.max(this.built.bounds.getSize(new THREE.Vector3()).length() / 2, 120) : 120
    for (const hit of hits.slice(0, 40)) {
      const marker = new THREE.Mesh(this.collisionMarkerGeo, this.collisionMarkerMat)
      marker.position.copy(hit.point)
      marker.scale.setScalar(THREE.MathUtils.clamp(sceneRadius * 0.012 + hit.depth * 0.5, sceneRadius * 0.008, sceneRadius * 0.06))
      marker.raycast = () => {}
      this.scene.add(marker)
      this.collisionMarkers.push(marker)
    }
    // while the overlay is on, the first hits ride the debug channel — a
    // diagnostic trace, capped so a pathological scene never floods it
    for (const hit of hits.slice(0, 8)) {
      console.debug(
        "[anatolab] collision:",
        hit.aSid,
        "↔",
        hit.bSid,
        `depth ${hit.depth.toFixed(2)}`,
      )
    }
    this.dirty = true
  }

  /** Drop every overlay marker (invalidate clears the pool so stale markers
   *  never outlive the scene state they described). */
  private clearCollisionMarkers() {
    for (const marker of this.collisionMarkers) {
      this.scene.remove(marker)
    }
    this.collisionMarkers = []
  }

  /** Rebuild the annotation pins: every note/caliper whose structures the
   *  CURRENT plane slices gets a CSS2D pin at its anchor — a note at its
   *  structure's anchor, a caliper at the midpoint of its two anchors with
   *  the measured distance (the same nearest-vertex millimetre the atlas
   *  caliper reads). Pins of structures outside the current slice hide —
   *  the annotation is pinned ON the plane, not on the body. */
  private rebuildSectionPins() {
    for (const pin of this.sectionPins) {
      if (pin.parent != null) pin.parent.remove(pin)
    }
    this.sectionPins = []
    if (this.sectionAnnotations.length === 0) return
    if (this.clipLast >= 0.995) return
    const sliced = new Set(this.sliceContents(400).map((c) => c.sid))
    for (const a of this.sectionAnnotations) {
      if (a.axis !== this.clipAxisMode) continue
      if (a.kind === 'note' && a.sid) {
        if (!sliced.has(a.sid)) continue
        const anchor = this.anchorOfSid(a.sid)
        if (!anchor) continue
        const pin = makeLabel('al-sec-pin', `⌖ ${this.nameOf(a.sid)}${a.text ? ` — ${a.text}` : ''}`)
        pin.position.copy(anchor)
        this.scene.add(pin)
        this.sectionPins.push(pin)
      } else if (a.kind === 'caliper' && a.sids) {
        const [sa, sb] = a.sids
        if (!sliced.has(sa) || !sliced.has(sb)) continue
        const aa = this.anchorOfSid(sa)
        const ab = this.anchorOfSid(sb)
        if (!aa || !ab) continue
        const mm = this.caliperDistance(sa, sb)
        const pin = makeLabel(
          'al-sec-pin al-sec-caliper',
          `${this.nameOf(sa)} ↔ ${this.nameOf(sb)} · ${mm != null ? mm.toFixed(1) : '—'} mm`,
        )
        pin.position.copy(aa.clone().add(ab).multiplyScalar(0.5))
        this.scene.add(pin)
        this.sectionPins.push(pin)
      }
    }
  }

  setClip(f: number) {
    // f in 0..1 (1 = no cut). the plane sweeps from the max side inward
    // along the active axis (axial = from the crown downward, the default).
    this.clipLast = f
    const top = this.clipSweepCeiling()
    this.clipPlane.constant = top * Math.max(0.02, Math.min(1, f))
    // the cross-section live fix: the on-demand loop only draws dirty frames,
    // so moving the cut plane must repaint IMMEDIATELY — the slider used to
    // mutate the plane with no dirty flag and the canvas kept the uncut body
    // until the next camera move (the "cross-section is not working" report).
    this.dirty = true
    // anchors (labels, pins) ride the cut region too — converge them with the
    // freshly moved plane in the same tick, then repaint the label layer.
    // the section pins rebuild with the moved plane — a pinned note or
    // caliper shows exactly while its structure is in the slice (SEC-ANN-01)
    this.rebuildSectionPins()
    this.updateLabels()
    this.renderFrame()
    this.labelRenderer.render(this.scene, this.camera)
  }

  /** Switch the cross-section axis: axial (transverse, top-down), coronal
   *  (front→back) or sagittal (side→side). Re-arms the current cut fraction
   *  against the new axis so the slider position carries over. */
  setClipAxis(axis: 'axial' | 'coronal' | 'sagittal') {
    this.clipAxisMode = axis
    switch (axis) {
      case 'coronal':
        this.clipPlane.normal.set(0, 0, -1)
        break
      case 'sagittal':
        this.clipPlane.normal.set(-1, 0, 0)
        break
      default:
        this.clipPlane.normal.set(0, -1, 0)
    }
    this.setClip(this.clipLast)
  }

  /** The sweep ceiling for the active axis: the body's max extent along
   *  it, plus the same small margin clipTop carries (the axial ceiling
   *  keeps the supplement-aware clipTop the scene fitted). */
  private clipSweepCeiling(): number {
    if (this.clipAxisMode === 'axial') return this.clipTop
    const b = this.built?.bounds
    if (!b) return this.clipTop
    const raw = this.clipAxisMode === 'coronal' ? b.max.z : b.max.x
    return raw + Math.min(20, Math.max(0.02, Math.abs(raw) * 0.02))
  }

  /** Live slice labelling: the structures whose geometry the CURRENT cut
   *  plane passes through (the CT-readout of the cross-section mode).
   *  Bounding-box intersection per sid — grounded in the same measured
   *  world boxes the connection audit used. Capped, depth-ordered. */
  sliceContents(limit = 18): { sid: string; name: string; layer: number }[] {
    const n = this.clipPlane.normal
    const pos = this.clipPlane.constant
    const axis = Math.abs(n.y) > 0.5 ? 'y' : Math.abs(n.z) > 0.5 ? 'z' : 'x'
    const box = new THREE.Box3()
    const out: { sid: string; name: string; layer: number }[] = []
    for (const [sid, parts] of this.bySid) {
      if (parts.length === 0) continue
      box.makeEmpty()
      for (const p of parts) box.expandByObject(p.mesh)
      if (box.isEmpty()) continue
      const lo = axis === 'y' ? box.min.y : axis === 'z' ? box.min.z : box.min.x
      const hi = axis === 'y' ? box.max.y : axis === 'z' ? box.max.z : box.max.x
      // the plane sits at component = constant for all three normals —
      // a structure is IN the slice when its box spans it
      if (lo <= pos && pos <= hi) {
        out.push({ sid, name: this.nameOf(sid), layer: parts[0].layer })
      }
    }
    out.sort((a, b2) => a.layer - b2.layer || a.name.localeCompare(b2.name))
    return out.slice(0, limit)
  }

  applyTheme(t: ThemeName) {
    this.theme = t
    // the radial studio vignette — a plain flat color left pale tissues
    // (bone, lungs) indistinguishable from the stage; the gradient plate
    // plus the deeper THEME_BG restores figure-ground contrast
    this.scene.background = backdropTexture(THEME_BG[t])
    this.updateFog()
    this.dirty = true
  }

  private updateFog() {
    this.scene.fog = new THREE.Fog(THEME_BG[this.theme], this.fogNear, this.fogFar)
  }

  attach(obj: THREE.Object3D) {
    this.extra.add(obj)
    this.dirty = true
  }

  /** Build the particle-flow curves for a flow kind from the LIVE scene's
   *  own meshes (flows.FLOW_ROUTES names the route per kind): every route
   * stop's part(s) are sliced along their dominant axis and the slice
   * centroids become the curve's waypoints, so the particle train threads
   * the REAL vessels at their true coordinates. The procedural paths the
   *  flows module ships were authored against the ~470-unit procedural body
   * — once the real mm-space mesh owned the physiology stage they landed
   * near the feet, which is exactly the "simulation coordinates are
   * incorrect" defect. Missing sids are skipped; routes that resolve fewer
   * than two stops drop out; a kind with nothing resolvable returns null so
   * the caller keeps its procedural fallback. Cached per (kind, epoch). */
  buildFlowCurves(kind: string): THREE.CatmullRomCurve3[] | null {
    const routes = FLOW_ROUTES[kind as FlowKind]
    if (!routes) return null
    const cacheKey = `${kind}`
    const hit = this.flowCurveCache.get(cacheKey)
    if (hit && hit.epoch === this.sceneEpoch) return hit.curves
    const out: THREE.CatmullRomCurve3[] = []
    for (let ri = 0; ri < routes.length; ri++) {
      const route = routes[ri]!
      const pts: THREE.Vector3[] = []
      let prev: THREE.Vector3 | null = null
      for (let si = 0; si < route.length; si++) {
        const stop = route[si]!
        const stopPts = this.flowCenterlineOf(stop)
        if (!stopPts || stopPts.length === 0) continue
        // orient the stop's centerline toward the flow direction (the end
        // nearest the previous stop's exit leads)
        if (prev && stopPts.length > 1) {
          const first = stopPts[0]!
          const last = stopPts[stopPts.length - 1]!
          if (first.distanceToSquared(prev) > last.distanceToSquared(prev)) stopPts.reverse()
        }
        for (const p of stopPts) pts.push(p)
        prev = pts[pts.length - 1] ?? null
        // the pulmonary lung arc: the cardiovascular bundle carries no lung
        // mesh, so the trunk→LA hop gets synthetic lateral waypoints that
        // swing the train out through the lung root and back
        if (kind === 'pulmonary' && stop.sid === 'pulmonary-trunk' && stopPts.length > 0) {
          const next = route[si + 1]
          if (next?.sid === 'left-atrium') {
            const side = ri === 0 ? -1 : 1
            const top = stopPts[stopPts.length - 1]!
            const la = this.flowCenterlineOf({ sid: 'left-atrium' })
            const laC = la && la.length > 0 ? la[0]! : new THREE.Vector3(top.x, top.y - 60, top.z)
            const mid = new THREE.Vector3(
              (top.x + laC.x) / 2 + side * 62,
              (top.y + laC.y) / 2 + 18,
              (top.z + laC.z) / 2,
            )
            const apex = new THREE.Vector3(mid.x + side * 14, mid.y - 4, mid.z)
            pts.push(mid, apex)
            prev = apex
          }
        }
      }
      if (pts.length >= 2) {
        out.push(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.32))
      }
    }
    const curves = out.length > 0 ? out : null
    this.flowCurveCache.set(cacheKey, { epoch: this.sceneEpoch, curves })
    return curves
  }

  /** The world-space centerline of one flow stop: the stop's parts' vertex
   *  cloud, laterality-filtered for paired vessels, sliced along its
   *  dominant axis into bins whose centroids trace the vessel's true course
   * (the aorta's arch bends, the saphenous' descent…). Blob-like structures
   * (heart chambers) collapse to their centroid. */
  private flowCenterlineOf(stop: FlowRouteStop): THREE.Vector3[] | null {
    const parts = this.bySid.get(stop.sid)
    if (!parts || parts.length === 0) return null
    // which body's parts anchor the route: under the single 'female' mode
    // the male group is gone — her clones own the stage
    const wantFemale = this.sexMode === 'female' && this.femaleBodyInScene
    const verts: number[] = []
    const seen = new Set<THREE.BufferGeometry>()
    for (const p of parts) {
      const isFemale = this.femaleBodyParts.has(p)
      if (wantFemale ? !isFemale : isFemale) continue
      p.mesh.updateWorldMatrix(true, false)
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh) return
        const geo = m.geometry
        if (!geo || seen.has(geo)) return
        seen.add(geo)
        const pos = geo.attributes.position as THREE.BufferAttribute | undefined
        if (!pos || pos.count < 2) return
        const e = m.matrixWorld.elements
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i)
          const vy = pos.getY(i)
          const vz = pos.getZ(i)
          const wx = e[0] * vx + e[4] * vy + e[8] * vz + e[12]
          const wy = e[1] * vx + e[5] * vy + e[9] * vz + e[13]
          const wz = e[2] * vx + e[6] * vy + e[10] * vz + e[14]
          if (stop.side === -1 && wx > 1) continue
          if (stop.side === 1 && wx < -1) continue
          verts.push(wx, wy, wz)
        }
      })
    }
    const n = verts.length / 3
    if (n < 4) {
      if (n === 0) return null
      // a tiny or blob stop: its centroid as a single waypoint
      let sx = 0
      let sy = 0
      let sz = 0
      for (let i = 0; i < n; i++) {
        sx += verts[i * 3]!
        sy += verts[i * 3 + 1]!
        sz += verts[i * 3 + 2]!
      }
      return [new THREE.Vector3(sx / n, sy / n, sz / n)]
    }
    // the dominant axis (the longest extent) carries the slices
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    let minZ = Infinity
    let maxZ = -Infinity
    for (let i = 0; i < n; i++) {
      const x = verts[i * 3]!
      const y = verts[i * 3 + 1]!
      const z = verts[i * 3 + 2]!
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    const ex = maxX - minX
    const ey = maxY - minY
    const ez = maxZ - minZ
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2
    const span = axis === 0 ? ex : axis === 1 ? ey : ez
    // a blob (no clearly dominant axis) collapses to its centroid
    const second = [ex, ey, ez].sort((a, b) => b - a)[1]!
    if (span < second * 1.25) {
      let sx = 0
      let sy = 0
      let sz = 0
      for (let i = 0; i < n; i++) {
        sx += verts[i * 3]!
        sy += verts[i * 3 + 1]!
        sz += verts[i * 3 + 2]!
      }
      return [new THREE.Vector3(sx / n, sy / n, sz / n)]
    }
    const lo = axis === 0 ? minX : axis === 1 ? minY : minZ
    const bins = Math.max(2, Math.min(7, Math.round(span / 45)))
    const sums = new Float64Array(bins * 4) // x, y, z, count per bin
    for (let i = 0; i < n; i++) {
      const x = verts[i * 3]!
      const y = verts[i * 3 + 1]!
      const z = verts[i * 3 + 2]!
      const v = axis === 0 ? x : axis === 1 ? y : z
      let b = Math.floor(((v - lo) / span) * bins)
      if (b < 0) b = 0
      if (b >= bins) b = bins - 1
      sums[b * 4] += x
      sums[b * 4 + 1] += y
      sums[b * 4 + 2] += z
      sums[b * 4 + 3] += 1
    }
    const pts: THREE.Vector3[] = []
    for (let b = 0; b < bins; b++) {
      const c = sums[b * 4 + 3]!
      if (c < 1) continue
      pts.push(new THREE.Vector3(sums[b * 4]! / c, sums[b * 4 + 1]! / c, sums[b * 4 + 2]! / c))
    }
    return pts.length > 0 ? pts : null
  }

  detachAll() {
    this.extra.clear()
    this.dirty = true
  }

  screenshot(): string {
    // ——— export-density supersampling ——————————————————————————
    // The configured export DPI (Settings → General → Export) drives the
    // still's TRUE resolution: the renderer renders ONE frame at the export
    // pixel ratio (independent of the live quality tier), the frame is read
    // out, then the live ratio is restored and re-rendered. The pHYs chunk
    // stamps the density into the file itself, so the export is not just
    // bigger — it IS the configured DPI.
    const exportDpi = (() => {
      try {
        return useThemeStore.getState().exportDpi || 192
      } catch {
        return 192
      }
    })()
    const host = this.host
    const w = host.clientWidth || 800
    const h = host.clientHeight || 600
    const liveRatio = this.renderer.getPixelRatio()
    const exportRatio = Math.max(1, exportDpi / 96)
    let supersampled = false
    if (exportRatio > liveRatio + 0.01) {
      try {
        this.renderer.setPixelRatio(exportRatio)
        this.renderer.setSize(w, h)
        this.labelRenderer.setSize(w, h)
        if (this.composer) {
          this.composer.setPixelRatio(exportRatio)
          this.composer.setSize(w, h)
        }
        supersampled = true
      } catch {
        supersampled = false
      }
    }
    // force one fresh frame through the active path (plain or composer) so
    // the buffer holds the current state before it is read out
    this.renderFrame()
    let out: string
    // best-effort: composite the CSS2D labels over the WebGL frame so the
    // export carries their text too; the plain frame is the fallback (3D-23)
    try {
      out = this.composeLabeledScreenshot()
    } catch {
      out = this.renderer.domElement.toDataURL('image/png')
    }
    if (supersampled) {
      // restore the live pixel ratio and re-render so the on-screen canvas
      // returns to its interactive state immediately
      try {
        this.renderer.setPixelRatio(liveRatio)
        this.renderer.setSize(w, h)
        this.labelRenderer.setSize(w, h)
        if (this.composer) {
          this.composer.setPixelRatio(liveRatio)
          this.composer.setSize(w, h)
        }
        this.renderFrame()
      } catch {
        /* best-effort — the next resize() re-applies the live ratio */
      }
    }
    return pngDataUrlWithDpi(out, exportDpi)
  }

  /** Composite the WebGL frame plus every visible CSS2D label (hover,
   *  selection, the pin pool) onto one offscreen canvas — the DOM labels
   *  never reach the WebGL buffer on their own (3D-23). */
  private composeLabeledScreenshot(): string {
    const src = this.renderer.domElement
    const width = src.width
    const height = src.height
    const out = document.createElement('canvas')
    out.width = width
    out.height = height
    const ctx = out.getContext('2d')
    if (!ctx) throw new Error('2d context unavailable')
    ctx.drawImage(src, 0, 0, width, height)
    // the live labels: the styled hover/selection chips plus the pin pool
    const items: { text: string; world: THREE.Vector3; active: boolean; pin: boolean }[] = []
    if (this.hoverLabel.visible) {
      items.push({ text: this.hoverLabel.element.textContent ?? '', world: this.hoverLabel.position, active: false, pin: false })
    }
    if (this.selLabel.visible) {
      items.push({ text: this.selLabel.element.textContent ?? '', world: this.selLabel.position, active: true, pin: false })
    }
    for (const obj of this.pinPool.values()) {
      if (!obj.visible) continue
      items.push({ text: obj.element.textContent ?? '', world: obj.position, active: false, pin: true })
    }
    for (const item of items) {
      const projected = item.world.clone().project(this.camera)
      // anchors behind the camera never draw
      if (projected.z < -1 || projected.z > 1) continue
      const x = ((projected.x + 1) / 2) * width
      const y = ((1 - projected.y) / 2) * height
      this.drawScreenshotLabel(ctx, x, y, item.text, item.active, item.pin)
    }
    return out.toDataURL('image/png')
  }

  /** Draw one label chip in the DOM labels' visual language (rounded pill,
   *  small bold text) onto the export canvas (3D-23). */
  private drawScreenshotLabel(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, active: boolean, pin: boolean) {
    const dpr = this.renderer.getPixelRatio() || 1
    const fontSize = Math.max(9, Math.round((pin ? 10 : 11) * dpr))
    ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`
    const padX = (pin ? 7 : 8) * dpr
    const padY = (pin ? 2 : 3.5) * dpr
    const textWidth = ctx.measureText(text).width
    const w = textWidth + padX * 2
    const h = fontSize + padY * 2
    // the DOM chips hover above their anchor (translate -50%,-140%)
    const x0 = x - w / 2
    const y0 = y - h * 1.2
    // pill background + hairline border, matching the CSS label language
    ctx.beginPath()
    ctx.roundRect(x0, y0, w, h, h / 2)
    const light = this.theme === 'light'
    ctx.fillStyle = active
      ? 'rgba(14, 116, 104, 0.95)'
      : pin
        ? (light ? 'rgba(233, 236, 230, 0.72)' : 'rgba(20, 27, 24, 0.72)')
        : (light ? 'rgba(233, 236, 230, 0.9)' : 'rgba(20, 27, 24, 0.9)')
    ctx.fill()
    ctx.lineWidth = Math.max(1, dpr)
    ctx.strokeStyle = active ? 'rgba(14, 116, 104, 0.95)' : (light ? 'rgba(28, 36, 31, 0.35)' : 'rgba(232, 236, 230, 0.35)')
    ctx.stroke()
    // centered text in the chip's ink color
    ctx.fillStyle = active ? '#ffffff' : (light ? '#1c241f' : '#e8ece6')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x0 + w / 2, y0 + h / 2)
  }

  /** Brief contract-scale pulse on a structure (sim feedback / quiz reveal).
   *  Skipped entirely under reduced motion — the highlight still applies.
   *  Pulses the whole part-of family so a parent structure (sternum, heart)
   *  contracts as one entity. */
  pulse(sid: string, ms = 520) {
    const parts = this.familyPartsOf(sid)
    if (parts.length === 0) return
    if (reduceMotionActive()) {
      // no scale animation: a brief, cheap highlight flash instead
      this.flash(sid, Math.min(ms, 500))
      return
    }
    const t0 = performance.now()
    const targets: { mesh: THREE.Object3D; base: THREE.Vector3 }[] = []
    for (const p of parts) {
      p.mesh.traverse((c) => {
        if ((c as THREE.Mesh).isMesh) {
          // the RESTING scale snapshot (3D-21 hardening): the lab steps pulse
          // several structures in the same frame and consecutive steps can
          // chain pulses on the same meshes — a naive c.scale.clone() base
          // captured mid-pulse made every later pulse restore to the shrunken
          // scale, and the highlight shrank a little more with every step
          // (the "model collapses while playing" hazard). The FIRST pulsing
          // chain owns the snapshot; every overlapping chain shares it via a
          // ref count, and the LAST one to finish restores the true resting
          // scale and releases the snapshot.
          const m = c as THREE.Mesh
          const held = m.userData as { pulseBase?: THREE.Vector3; pulseRefs?: number }
          const base = held.pulseBase ?? m.scale.clone()
          held.pulseBase = base
          held.pulseRefs = (held.pulseRefs ?? 0) + 1
          targets.push({ mesh: c, base })
        }
      })
    }
    const release = () => {
      for (const t of targets) {
        t.mesh.scale.copy(t.base)
        const held = t.mesh.userData as { pulseBase?: THREE.Vector3; pulseRefs?: number }
        held.pulseRefs = Math.max(0, (held.pulseRefs ?? 1) - 1)
        if (held.pulseRefs === 0) {
          delete held.pulseBase
          delete held.pulseRefs
        }
      }
    }
    this.pulsing++
    const step = () => {
      // a disposed manager stops the chain immediately — no rAF loop leaks
      // past the viewer's life and no scale is left mid-pulse (3D-16)
      if (this.disposed) {
        release()
        return
      }
      const k = Math.min(1, (performance.now() - t0) / ms)
      const s = 1 - 0.07 * Math.sin(Math.PI * k)
      for (const t of targets) t.mesh.scale.copy(t.base).multiplyScalar(s)
      this.dirty = true
      if (k < 1) requestAnimationFrame(step)
      else {
        release()
        this.pulsing = Math.max(0, this.pulsing - 1)
        this.dirty = true
      }
    }
    step()
  }

  flash(sid: string, ms = 1200) {
    const prev = this.hovered
    this.setHover(this.resolveSid(sid))
    // the restorer goes through the tracked-timeout registry so dispose()
    // cancels it instead of firing on a dead manager (3D-16)
    this.trackTimeout(() => this.setHover(prev), ms)
  }

  /** setTimeout that dispose() can cancel — every deferred scene callback
   *  goes through here so a dead manager never mutates state (3D-16). */
  private trackTimeout(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.pendingTimeouts.delete(id)
      if (this.disposed) return
      fn()
    }, ms)
    this.pendingTimeouts.add(id)
    return id
  }

  /** Brief scene-wide background flash — feedback for focus attempts on
   *  structures without any geometry (3D-04). */
  private flashScene(ms = 240) {
    const prev = this.scene.background
    this.scene.background = new THREE.Color(THEME_BG[this.theme]).lerp(new THREE.Color(0x9fd8e8), 0.4)
    this.dirty = true
    this.trackTimeout(() => {
      this.scene.background = prev
      this.dirty = true
    }, ms)
  }

  resize() {
    const w = this.host.clientWidth || 800
    const h = this.host.clientHeight || 600
    // ZOOM-FLICKER: the guard — identical geometry (and an unchanged DPR)
    // must leave the renderer, its canvas and the composer's MSAA targets
    // completely untouched; the ResizeObserver fires repeated ticks during
    // interaction (layout jitter, subpixel rounding, scrollbar shifts) and
    // each unconditional setSize() cleared the canvas to black for a frame.
    const rawDpr = window.devicePixelRatio || 1
    const dprChanged = rawDpr !== this.lastRawDpr
    const sizeChanged = w !== this.lastSizeW || h !== this.lastSizeH
    if (!dprChanged && !sizeChanged) return
    this.lastSizeW = w
    this.lastSizeH = h
    // the device pixel ratio can change under us (browser zoom, monitor
    // moves) — re-apply it whenever it drifted from the last applied value,
    // still respecting the quality tier's cap (3D-12)
    if (dprChanged) {
      this.lastRawDpr = rawDpr
      this.renderer.setPixelRatio(Math.min(rawDpr, this.pixelRatioCap))
      if (this.composer) {
        this.composer.setPixelRatio(this.renderer.getPixelRatio())
      }
    }
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(w, h)
    this.labelRenderer.setSize(w, h)
    // the composer follows the canvas size and its pixel ratio
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio())
      this.composer.setSize(w, h)
    }
    this.dirty = true
  }

  /** Render-quality tier: caps the WebGL pixel ratio, toggles shadows,
   *  environment lighting and post-processing. 'auto' resolves to high;
   *  the fixed tiers pin a predictable GPU load for slower machines.
   *  The display-native tiers (low..ultra) CAP the device pixel ratio — they
   *  never supersample past the physical display — while the presentation
   *  tiers (extreme/cinematic/hyper) deliberately push past it (3x, 3.5x, 4x).
   *  Firefox additionally softens the default tier (see IS_FIREFOX). */
  setRenderQuality(q: "auto" | "ultra" | "extreme" | "cinematic" | "hyper" | "high" | "medium" | "low") {
    const tier: QualityTier = q === "auto" ? "high" : q
    this.tier = tier
    const dpr = window.devicePixelRatio || 1
    // the per-tier device-pixel-ratio caps — the display-native tiers clamp
    // to min(dpr, cap) so a 1x monitor never renders 4x the pixels (the old
    // raw-cap application supersampled EVERY high-tier display, a heavy and
    // invisible cost that read as "the 3D model lags", worst on Firefox)
    const nativeCap =
      tier === "low" ? 1
        : tier === "medium" ? 1.5
          : IS_FIREFOX && tier === "high" ? 1.5
            : tier === "high" ? 2
              : tier === "ultra" ? 2.5
                : tier === "extreme" ? 3
                  : tier === "cinematic" ? 3.5
                    : 4
    const supersampled = tier === "extreme" || tier === "cinematic" || tier === "hyper"
    const dprCap = supersampled ? nativeCap : Math.min(dpr, nativeCap)
    // remember the tier's cap so later DPR-change re-applications in resize()
    // keep respecting the selected quality (3D-12)
    this.pixelRatioCap = dprCap
    this.lastRawDpr = dpr
    this.renderer.setPixelRatio(dprCap)
    // shadows: off on low; map resolution grows with the tier to 8K
    const shadows = tier !== "low"
    const mapSize =
      tier === "ultra" ? 4096
        : tier === "high" ? 2048
          : tier === "extreme" ? 6144
            : tier === "cinematic" || tier === "hyper" ? 8192
              : 1024
    this.applyShadowTier(shadows, mapSize)
    // PMREM room environment intensity per tier — the top tiers lift the
    // ambient fill for the studio-soft look
    const env =
      tier === "low" ? 0
        : tier === "medium" ? 0.35
          : tier === "high" ? 0.55
            : tier === "ultra" ? 0.7
              : tier === "extreme" ? 0.85
                : tier === "cinematic" ? 1.0
                  : 1.15
    this.applyEnvironmentIntensity(env)
    // post-processing from high upward — SSAO and bloom grow with the tier.
    // Firefox skips the composer at the DEFAULT tier: its MSAA render-target
    // path is expensive and the plain antialiased canvas already renders the
    // same picture, so the default view stays fluid there (ultra+ opts back in).
    // The SAME table drives the WebGPU AO pipeline — WebgpuPostEnabled (in
    // src/three/webgpu.ts) mirrors it verbatim; keep the two in lockstep.
    const post =
      tier === "ultra" || tier === "extreme" || tier === "cinematic" || tier === "hyper" ||
      (tier === "high" && !IS_FIREFOX)
    this.postOn = post
    if (post) {
      this.ensureComposer()
    }
    if (this.composer) {
      this.composer.setPixelRatio(dprCap)
    }
    this.dirty = true
  }

  /** The active fixed quality tier ('auto' reports as high). */
  getQualityTier(): QualityTier {
    return this.tier
  }

  /** Apply the shadow on/off flag and shadow-map resolution for a tier. */
  private applyShadowTier(on: boolean, mapSize: number) {
    this.shadowsOn = on
    // toggling castShadow (not shadowMap.enabled) lets three recompile the
    // light programs cleanly instead of leaving stale shadow chunks
    this.key.castShadow = on
    if (this.key.shadow.mapSize.x !== mapSize) {
      // drop the old map so the new resolution reallocates cleanly
      this.key.shadow.map?.dispose()
      this.key.shadow.map = null
      this.key.shadow.mapSize.set(mapSize, mapSize)
    }
    this.shadowCatcher.visible = on && this.built != null
    this.dirty = true
  }

  /** Set the environment-light intensity, building the PMREM room lazily. */
  private applyEnvironmentIntensity(intensity: number) {
    if (intensity > 0) {
      this.ensureEnvironment()
    }
    this.scene.environmentIntensity = intensity
  }

  /** Build the room-studio environment map once per renderer. */
  private ensureEnvironment() {
    if (this.scene.environment) return
    // the WebGL PMREM generator cannot run on the WebGPU renderer — the
    // previously skipped environment pipeline lives in three/webgpu (its
    // own PMREMGenerator + RoomEnvironment), loaded as its own chunk so the
    // WebGL path never pays for the WebGPU bundle
    if (!(this.renderer instanceof THREE.WebGLRenderer)) {
      const renderer = this.renderer
      void import('../webgpu')
        .then((m) => m.ApplyWebgpuEnvironment(renderer, this.scene))
        .catch(() => {
          /* no environment is fatal-safe: the analytic lights carry the scene */
        })
      return
    }
    try {
      this.pmrem ??= new THREE.PMREMGenerator(this.renderer)
      // a small studio room gives organs believable soft reflections
      const room = new RoomEnvironment()
      const env = this.pmrem.fromScene(room, 0.04)
      this.scene.environment = env.texture
    } catch (err) {
      // no environment is fatal-safe: the analytic lights carry the scene
      console.warn("[anatolab] environment lighting unavailable:", err)
      this.scene.environment = null
    }
  }

  /** Build the post-processing composer lazily (first high/ultra selection).
   *  Any failure falls back to plain rendering permanently. The WebGPU
   *  backend never touches this WebGL composer — its own AO pipeline builds
   *  through ensureWebgpuPost instead (AO-PARITY). */
  private ensureComposer(): EffectComposer | null {
    // the WebGL composer is a WebGL-only pipeline — the WebGPU backend gets
    // its native PostProcessing + GTAO pipeline instead (see below)
    if (!(this.renderer instanceof THREE.WebGLRenderer)) {
      this.ensureWebgpuPost()
      return null
    }
    if (this.composerBroken) return null
    if (this.composer) {
      this.syncPostPasses()
      return this.composer
    }
    try {
      const size = this.renderer.getSize(new THREE.Vector2())
      const dpr = this.renderer.getPixelRatio()
      // MSAA on the composer's own render target keeps edges clean without
      // a separate anti-aliasing pass
      const target = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(size.width * dpr)),
        Math.max(1, Math.floor(size.height * dpr)),
        { type: THREE.HalfFloatType, samples: 4 },
      )
      const composer = new EffectComposer(this.renderer, target)
      composer.setPixelRatio(dpr)
      composer.setSize(size.width, size.height)
      const renderPass = new RenderPass(this.scene, this.camera)
      composer.addPass(renderPass)
      composer.addPass(new OutputPass())
      this.composer = composer
      this.syncPostPasses()
      return composer
    } catch (err) {
      // post-processing is a bonus, never a hard requirement
      console.warn("[anatolab] post-processing unavailable — plain rendering:", err)
      this.composerBroken = true
      return null
    }
  }

  /** Build the WebGPU-native AO pipeline lazily (AO-PARITY, the Known-Issue
   *  16 resolution): the backend module loads behind its dynamic import,
   *  re-checks the tier table through WebgpuPostEnabled (the mirror of the
   *  WebGL composer gate) and wires three/webgpu's PostProcessing with the
   *  vendored GTAO node. Any failure warns ONCE and falls back to plain
   *  WebGPU rendering permanently — the composerBroken contract, mirrored. */
  private ensureWebgpuPost(): void {
    if (this.webgpuPostBroken || this.webgpuPost != null) return
    if (this.renderer instanceof THREE.WebGLRenderer) return
    const renderer = this.renderer
    void import('../webgpu')
      .then((m) => {
        if (!m.WebgpuPostEnabled(this.tier, IS_FIREFOX)) return null
        return m.CreateWebgpuPostAO(renderer, this.scene, this.camera)
      })
      .then((post) => {
        if (post != null) {
          this.webgpuPost = post
          this.dirty = true
        }
      })
      .catch((err: unknown) => {
        console.warn("[anatolab] WebGPU AO post-processing unavailable — plain WebGPU rendering:", err)
        this.webgpuPostBroken = true
      })
  }

  /** Keep the ultra-only passes (SSAO + bloom) present but enabled per tier;
   *  they slot between the render pass and the output pass. */
  private syncPostPasses() {
    if (!this.composer) return
    const ultra = this.tier === "ultra"
    if (ultra && !this.ssaoPass && !this.bloomPass) {
      try {
        const size = this.renderer.getSize(new THREE.Vector2())
        const ssao = new SSAOPass(this.scene, this.camera, size.width, size.height)
        ssao.kernelRadius = 10
        ssao.minDistance = 0.0008
        ssao.maxDistance = 0.05
        this.composer.insertPass(ssao, 1)
        this.ssaoPass = ssao
        const bloom = new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.12, 0.5, 0.92)
        this.composer.insertPass(bloom, 2)
        this.bloomPass = bloom
      } catch (err) {
        // SSAO/bloom are cosmetic — the composer keeps running without them
        console.warn("[anatolab] SSAO/bloom unavailable — continuing without:", err)
      }
    }
    if (this.ssaoPass) this.ssaoPass.enabled = ultra
    if (this.bloomPass) this.bloomPass.enabled = ultra
  }

  /** One frame through the active path — the WebGPU AO pipeline while armed
   *  and healthy, the WebGL composer on high/ultra (while healthy), plain
   *  rendering otherwise. A failing pipeline disables itself permanently so
   *  the viewer never crash-loops on the same pass. */
  private renderFrame() {
    // the WebGPU AO pipeline owns the frame while armed and healthy — a
    // failing frame drops it permanently (plain WebGPU render from then on)
    if (this.postOn && this.webgpuPost != null && !this.webgpuPostBroken) {
      try {
        this.webgpuPost.render()
        return
      } catch (err) {
        console.warn("[anatolab] WebGPU post-processing failed — plain WebGPU rendering from now on:", err)
        this.webgpuPostBroken = true
        this.webgpuPost = null
      }
    }
    if (this.postOn && this.composer && !this.composerBroken) {
      try {
        this.composer.render()
        return
      } catch (err) {
        // covers e.g. SSAO choking on an exotic state (clipping, context
        // loss) — from here on the viewer renders plain, forever
        console.warn("[anatolab] post-processing failed — plain rendering from now on:", err)
        this.composerBroken = true
      }
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** Global organ translucency (1 = solid, 0.15 ≈ ghost glass) applied to
   *  the shared tissue-material cache — buried structures show through. */
  setOrganShellOpacity(opacity: number) {
    setOrganOpacity(opacity)
    this.dirty = true
  }

  /** WEBXR-01: the XR frame callback — the headset pose changes every frame,
   *  so the on-demand dirty gate is suspended: every callback renders. The
   *  composer is bypassed (its screen quad breaks stereo) and the CSS2D
   *  labels are skipped (DOM never shows in the headset). */
  private xrFrame: XRFrameRequestCallback = () => {
    if (this.disposed) return
    if (this.living) this.stepLiving(performance.now())
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  /** Hand the canvas to an immersive-vr session (WEBXR-01): the on-demand
   *  rAF loop stops and the XR device's frame clock drives rendering through
   *  renderer.setAnimationLoop (three's WebXRManager routes it to the
   *  session's requestAnimationFrame). Safe to ignore when already active;
   *  a rejected handoff restores the normal loop and rethrows so the host
   *  can surface it. */
  enterXR(session: XRSession): Promise<void> {
    if (this.disposed || this.xrActive) return Promise.resolve()
    // the immersive handoff runs through the WebGL renderer's WebXRManager
    // — the WebGPU backend does not carry it in this build
    if (!(this.renderer instanceof THREE.WebGLRenderer)) {
      return Promise.reject(new Error('XR handoff requires the WebGL renderer'))
    }
    this.xrActive = true
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.renderer.xr.enabled = true
    this.renderer.setAnimationLoop(this.xrFrame)
    return this.renderer.xr
      .setSession(session)
      .then(() => undefined)
      .catch((err: unknown) => {
        // the handoff failed (the context refused the XR handoff) — end the
        // orphan session and fall straight back to the normal loop
        void session.end().catch(() => {
          /* an already-dying session needs no help */ 
        })
        this.exitXR()
        throw err
      })
  }

  /** Restore the normal on-demand loop after the XR session ends (WEBXR-01).
   *  Idempotent: both the session 'end' listener and the host can land here. */
  exitXR(): void {
    if (!this.xrActive) return
    this.xrActive = false
    this.renderer.setAnimationLoop(null)
    this.renderer.xr.enabled = false
    this.dirty = true
    if (!this.disposed) this.loop()
  }

  dispose() {
    // mark dead first — pending timeouts and rAF chains bail on the flag (3D-16)
    this.disposed = true
    cancelAnimationFrame(this.raf)
    // an XR session outliving the viewer must not keep rendering into it
    if (this.xrActive) {
      this.xrActive = false
      this.renderer.setAnimationLoop(null)
    }
    // cancel every deferred scene callback (flash restorers, scene flashes)
    for (const id of this.pendingTimeouts) {
      window.clearTimeout(id)
    }
    this.pendingTimeouts.clear()
    this.controls.dispose()
    // leave the shared-material repaint registry — a disposed manager must
    // never receive highlight/colorblind invalidations again
    this.unregisterInvalidator?.()
    this.unregisterInvalidator = null
    // stop watching the host's reveal/hide class flips
    this.hostObserver?.disconnect()
    this.hostObserver = null
    // stop watching device-pixel-ratio changes (3D-12)
    if (this.dprQuery && this.dprHandler) {
      this.dprQuery.removeEventListener('change', this.dprHandler)
    }
    this.dprQuery = null
    this.dprHandler = null
    // drop the context-lost watcher — the manager is going away on purpose (3D-03)
    if (this.contextLostHandler) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.contextLostHandler)
      this.contextLostHandler = null
    }
    // release the per-manager GPU extras: X-ray outlines, post-processing,
    // the PMREM pipeline (the shared tissue cache stays — it outlives viewers)
    this.removeXrayEdges()
    // drop the full female body — her warped geometry is released inside
    // detachFemaleBody (marked meshes only; the male geometry stays alive)
    this.detachFemaleBody()
    // drop the persistent pin pool together with its DOM elements
    this.clearPinPool()
    // the user label pool rides the same disposal contract
    this.clearUserLabelPool()
    // the collision overlay's markers and their per-manager resources
    this.clearCollisionMarkers()
    this.collisionMarkerGeo?.dispose()
    this.collisionMarkerGeo = null
    this.collisionMarkerMat?.dispose()
    this.collisionMarkerMat = null
    // the WebGPU AO pipeline never renders again — its node graph goes
    this.webgpuPost = null
    this.webgpuPostBroken = false
    // release the cached kidney interiors — their geometry is per-manager
    // and dies with the viewer (3D-15)
    for (const entries of this.interiorCache.values()) {
      for (const entry of entries) {
        this.disposeGroupGeometry(entry.group)
      }
    }
    this.interiorCache.clear()
    // release the PMREM environment render target — the texture behind
    // scene.environment is never freed otherwise (3D-21)
    if (this.scene.environment) {
      this.scene.environment.dispose()
      this.scene.environment = null
    }
    this.ssaoPass?.dispose()
    this.bloomPass?.dispose()
    this.composer?.dispose()
    this.pmrem?.dispose()
    // the per-instance X-ray edge material goes with the manager (3D-19)
    this.edgeLines.dispose()
    // drop the WebGL context itself — browsers cap live contexts per page
    // and a disposed viewer must not hold one hostage (3D-03); the WebGPU
    // device context has no force-release equivalent (dispose suffices)
    try {
      if (this.renderer instanceof THREE.WebGLRenderer) this.renderer.forceContextLoss()
    } catch {
      /* the context may already be gone — nothing left to release */
    }
    this.renderer.dispose()
    this.renderer.domElement.remove()
    this.labelRenderer.domElement.remove()
  }

  /** Watch for device-pixel-ratio changes (browser zoom, monitor moves) and
   *  re-apply the canvas pixel ratio through resize() — the media query
   *  re-arms itself after every change so consecutive moves are all caught
   *  (3D-12). */
  private watchDpr() {
    const dpr = window.devicePixelRatio || 1
    const query = window.matchMedia(`(resolution: ${dpr}dppx)`)
    const handler = () => {
      query.removeEventListener('change', handler)
      this.resize()
      this.watchDpr()
    }
    this.dprHandler = handler
    query.addEventListener('change', handler)
    this.dprQuery = query
  }

  /* ---------- internals ---------- */

  private pickAt(e: PointerEvent, hoverMode = false): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera)
    const targets: THREE.Object3D[] = []
    for (const p of this.parts) {
      if (!p.mesh.visible) continue
      // interior geometry is only clickable while X-ray reveals it
      if (!this.xrayOn && p.mesh.userData?.interior === true) continue
      targets.push(p.mesh)
    }
    const hits = this.raycaster.intersectObjects(targets, true)
    for (const h of hits) {
      // a hit point the cross-section clipped away is invisible — the next
      // hit behind it wins instead of the hidden surface (3D-05)
      if (this.clipPlane.distanceToPoint(h.point) < 0) continue
      const sid = findSid(h.object)
      if (sid) {
        void hoverMode
        return sid
      }
    }
    // the ray grazed past every mesh — thin structures (a cheek muscle strip,
    // a small gland) still deserve a click: fall back to their projected
    // screen footprint so near-misses land on the small part itself
    const fallback = this.pickSmallPartAt(e.clientX, e.clientY, rect, targets)
    if (fallback) {
      void hoverMode
      return fallback
    }
    return null
  }

  /** Screen-space fallback hit test for small parts: project each visible
   *  part's bounding box (the same visibility / X-ray / interior gating the
   *  raycast applies) and accept clicks within its projected footprint plus a
   *  few pixels of tolerance, choosing the nearest projected part. */
  private pickSmallPartAt(px: number, py: number, rect: DOMRect, targets: THREE.Object3D[]): string | null {
    if (!this.built) return null
    // "small" is relative to the scene: a fraction of the body's bounding
    // radius — cheek strips, glands and eye subparts qualify, trunks do not
    const sceneRadius = Math.max(this.built.bounds.getSize(new THREE.Vector3()).length() / 2, 120)
    const smallLimit = sceneRadius * 0.09
    const tolerancePx = 10
    const cameraDir = this.camera.getWorldDirection(new THREE.Vector3())
    const box = new THREE.Box3()
    const center = new THREE.Vector3()
    const corner = new THREE.Vector3()
    const projected = new THREE.Vector3()
    let bestSid: string | null = null
    let bestDist = Infinity
    for (const p of this.parts) {
      if (!targets.includes(p.mesh)) continue
      box.setFromObject(p.mesh)
      const size = box.getSize(new THREE.Vector3())
      if (size.length() / 2 > smallLimit) continue
      box.getCenter(center)
      // a part whose center the cross-section cut away is invisible — its
      // projected footprint must not claim the click (3D-05)
      if (this.clipPlane.distanceToPoint(center) < 0) continue
      // parts behind the camera project to mirrored coordinates — skip them
      if (cameraDir.dot(center.clone().sub(this.camera.position)) <= 0) continue
      // projected footprint: the furthest projected corner from the center
      let reachPx = 0
      projected.copy(center).project(this.camera)
      const cxPx = ((projected.x + 1) / 2) * rect.width + rect.left
      const cyPx = ((-projected.y + 1) / 2) * rect.height + rect.top
      if (cxPx < -tolerancePx || cyPx < -tolerancePx || cxPx > rect.right + tolerancePx || cyPx > rect.bottom + tolerancePx) continue
      for (let dx = -1; dx <= 1; dx += 2) {
        for (let dy = -1; dy <= 1; dy += 2) {
          for (let dz = -1; dz <= 1; dz += 2) {
            corner.set(dx ? box.max.x : box.min.x, dy ? box.max.y : box.min.y, dz ? box.max.z : box.min.z)
            corner.project(this.camera)
            const sx = ((corner.x + 1) / 2) * rect.width + rect.left
            const sy = ((-corner.y + 1) / 2) * rect.height + rect.top
            reachPx = Math.max(reachPx, Math.hypot(sx - cxPx, sy - cyPx))
          }
        }
      }
      const distPx = Math.hypot(px - cxPx, py - cyPx)
      if (distPx <= reachPx + tolerancePx && distPx < bestDist) {
        bestDist = distPx
        bestSid = p.sid
      }
    }
    return bestSid
  }

  private applyAll() {
    // hot sids resolve through the focus-proxy chain, so proxy-only
    // structures (e.g. the atlas/axis vertebrae on the real meshes) highlight
    // their parent geometry and stay visible under Isolate. The part-of
    // FAMILY joins the hot set too: selecting a parent structure (sternum,
    // heart, kidney) highlights every mesh of its constituent parts — the
    // whole-bone/whole-organ highlight contract (a picked part of the same
    // bone never reads as a scattered fragment again).
    const hotSids = new Set<string>()
    if (this.selected) {
      // the RAW family unions the proxy resolution's family: a parent whose
      // own id carries no mesh (the heart on the chamber-modelled bundle)
      // still hot-lights EVERY part it owns, not just the one chamber its
      // proxy resolves to — the whole-organ half of the highlight contract
      for (const member of familySidsOf(this.selected)) hotSids.add(member)
      for (const member of familySidsOf(this.resolveSid(this.selected))) hotSids.add(member)
    }
    if (this.hovered) {
      for (const member of familySidsOf(this.hovered)) hotSids.add(member)
      for (const member of familySidsOf(this.resolveSid(this.hovered))) hotSids.add(member)
    }
    // ——— the covering-shell contract (the scattered-highlight fix) ———
    // The real bundles ship COMPOSITE meshes for part-of parents alongside
    // the individual part meshes (the sternum body covers the manubrium; the
    // tarsal mass covers the calcaneus). While one of the parts is hot, the
    // parent composite's own opaque geometry sits ON TOP of the highlight
    // and only fragments of the yellow read through. Every `partOf` ancestor
    // of the RAW hot sid that carries geometry and is not itself hot turns
    // into a translucent ghost shell, so the whole hot bone/organ stays
    // visible through the composite that covers it.
    const shellSids = new Set<string>()
    for (const hot of [this.selected, this.hovered]) {
      if (hot == null) continue
      for (const ancestor of ancestorSidsOf(hot)) {
        if (hotSids.has(ancestor)) continue
        if (this.bySid.has(ancestor)) shellSids.add(ancestor)
      }
    }
    for (const p of this.parts) {
      // the detached female body's parts are never rendered or picked —
      // they only live under the 'both' / 'female' teaching views
      if (this.femaleBodyParts.has(p) && !this.femaleBodyInScene) {
        p.mesh.visible = false
        continue
      }
      // mirror image: under the single 'female' mode the MALE body's parts
      // (and its kidney interiors, which are male-body furniture) sit in no
      // scene at all — invisible so framing/pins/labels never see them
      if (
        !this.maleBodyInScene &&
        this.femaleBodyInScene &&
        !this.femaleBodyParts.has(p) &&
        !(this.female?.parts.includes(p) ?? false)
      ) {
        p.mesh.visible = false
        continue
      }
      // the hot-family membership first — the layer gate below needs it
      // (a live selection may force through a view-default layer hide)
      const isHot = hotSids.has(p.sid)
      // layer gating has two halves: the depth peel (maxLayer) and the
      // explicit per-layer overrides (hiddenLayers — the "remove the skin"
      // controls, LAY-08). A layer the USER hid never renders — the hot
      // selection can no longer force through it: hiding the muscles must
      // hide the muscles, period (the bidirectional layer contract, LAY-09).
      // A layer a VIEW DEFAULT hid is different: the whole-body views open
      // with the skin shell off, but a live SELECTION of a skin subpart (the
      // study path's dermal-papillae stop, a tree pick of the epidermis)
      // forces its layer back on for as long as the pick lives — a selection
      // must always show its structure, never select into an invisible
      // layer (the "live selection forces through" INIT-01 intent).
      const forceThroughLayer = isHot && this.selected != null && !this.layerUserTouched
      const visibleByLayer =
        p.layer <= this.maxLayer && (!this.hiddenLayers.has(p.layer) || forceThroughLayer)
      const inRegion = !this.regionFilter || this.regionFilter.has(p.sid)
      // explicitly hidden structures (the explorer's Hide action) never
      // render — the hot selection still forces through so a hidden pick
      // stays readable
      const explicitlyHidden = this.hiddenSids != null && this.hiddenSids.has(p.sid)
      // the genitalia gate (INIT-01) rides the same contract: the gated
      // meshes stay off the modest stage, but a live selection forces
      // through so picking a genital structure always shows it
      const gatedGenital = this.genitalsHidden && GENITAL_SIDS.has(p.sid)
      const femalePart = this.female?.parts.includes(p) ?? false
      // per-body sex gating: under 'both' each complete body renders only
      // its own sex's assembly (the male body keeps the male organs; the
      // female body clone hides them and carries the female supplement);
      // the single-sex modes keep the plain per-sid gating
      let inSex: boolean
      if (this.sexMode === 'both') {
        const sex = sexOfSid(p.sid)
        const onFemaleBody = this.femaleBodyParts.has(p) || femalePart
        inSex = sex == null ? true : sex === 'male' ? !onFemaleBody : onFemaleBody
      } else {
        inSex = visibleUnderSex(p.sid, this.sexMode)
      }
      // a covering composite of the hot part's own family renders as a
      // translucent ghost so the hot part's whole surface shows through it —
      // visibility itself follows the normal gates (a composite the region
      // filter already removed covers nothing and must not come back)
      const isShell = !isHot && shellSids.has(p.sid)
      const dimmed = this.isolating && this.selected != null && !isHot
      const interiorPart = p.mesh.userData?.interior === true
      // a hot (selected/hovered) structure stays visible even when its sex
      // is currently hidden — the old formula dropped hot selections (3D-08)
      p.mesh.visible = visibleByLayer && ((inRegion && inSex && !explicitlyHidden && !gatedGenital) || isHot)
      // procedural interiors render only while X-ray mode reveals them
      // (they hide inside the opaque organ otherwise); a hot selection on
      // an interior structure forces it visible too
      if (interiorPart && !this.xrayOn && !isHot) {
        p.mesh.visible = false
      }
      // female supplement parts render under the female and both models —
      // but a hot selection keeps its highlight even under 'male' (3D-08)
      if (femalePart && this.sexMode === 'male' && !isHot) {
        p.mesh.visible = false
      }
      // material state — x-ray keeps the hot highlight solid and fades the
      // surrounding tissue so buried structures become visible; a covering
      // shell ghosts the same way the isolate dimming does so the hot part
      // underneath reads whole, never scattered
      if (isHot) {
        setMat(p.mesh, hotMaterial())
      } else if (interiorPart) {
        // interiors keep their authored tissue tint (pyramids vs calyces)
        restoreMat(p.mesh)
      } else if (isShell) {
        setMat(p.mesh, ghostMaterial())
      } else if (this.xrayOn && !dimmed) {
        setMat(p.mesh, xrayMaterial())
      } else if (dimmed) {
        setMat(p.mesh, ghostMaterial())
      } else {
        restoreMat(p.mesh)
      }
    }
    // ——— the gated context decoration (EXP-13) ————————————————————
    // Non-pickable context meshes (the head-cluster skull context behind
    // the face muscles) follow the SAME visibility engines as the parts:
    // the depth chips, the per-sid hides (the explorer's tree eyes), the
    // region filter and the sex modes. Ungated, the skull cluster was the
    // lone survivor of a "hide everything" pass — the "some parts are
    // still remaining" defect. The per-body attach/detach already keeps
    // each copy off the stage when its body is out of the scene.
    for (const d of this.decoMeshes) {
      const visibleByLayer = d.layer <= this.maxLayer && !this.hiddenLayers.has(d.layer)
      const inRegion = !this.regionFilter || this.regionFilter.has(d.sid)
      const explicitlyHidden = this.hiddenSids != null && this.hiddenSids.has(d.sid)
      const gatedGenital = this.genitalsHidden && GENITAL_SIDS.has(d.sid)
      d.mesh.visible = visibleByLayer && inRegion && !explicitlyHidden && !gatedGenital
    }
    // X-ray bone outlines follow the mode through every state sync —
    // creation is idempotent, stale outlines are collected and disposed
    if (this.xrayOn) {
      this.addXrayEdges()
    } else if (this.hasXrayEdges) {
      this.removeXrayEdges()
    }
    this.dirty = true
    // labels always converge with the freshly computed visibility — a
    // selection landing mid scene-swap would otherwise keep a stale label
    // until the next interaction
    this.updateLabels()
  }

  /** Attach bone/cartilage edge outlines (X-ray mode): skeletal silhouettes
   *  read like a radiograph against the translucent tissue glass. Guarded
   *  by a vertex budget so giant real-mesh bones stay cheap. */
  private addXrayEdges() {
    for (const p of this.parts) {
      if (!p.mesh.visible) continue
      p.mesh.traverse((c) => {
        const m = c as THREE.Mesh
        if (!m.isMesh || m.userData.xrayEdges) return
        const tissue = m.userData.origTissue as string | undefined
        if (tissue !== "bone" && tissue !== "cartilage") return
        const positions = m.geometry.attributes.position
        if (!positions || positions.count > 120000) return
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), this.edgeLines)
        // outlines must never steal picks from the mesh surfaces
        edges.raycast = () => {}
        m.add(edges)
        m.userData.xrayEdges = edges
        this.hasXrayEdges = true
      })
    }
  }

  /** Detach and dispose every X-ray edge outline (only the per-mesh
   *  EdgesGeometry is disposed — the shared line material and the
   *  real-mesh geometry stay alive for the next scene). */
  private removeXrayEdges() {
    if (!this.hasXrayEdges) return
    const doomed: THREE.LineSegments[] = []
    for (const p of this.parts) {
      p.mesh.traverse((c) => {
        const edges = c.userData?.xrayEdges as THREE.LineSegments | undefined
        if (edges) {
          doomed.push(edges)
          delete c.userData.xrayEdges
        }
      })
    }
    for (const edges of doomed) {
      edges.parent?.remove(edges)
      edges.geometry.dispose()
    }
    this.hasXrayEdges = false
  }

  private updateLabels() {
    // hover label (anchored on the resolved geometry, named by the true sid) —
    // follows the labelsOn preference like the pin pool does
    if (this.labelsOn && this.hovered && this.hovered !== this.selected) {
      const anchor = this.anchorOfSid(this.hovered)
      if (anchor && this.anyPartVisible(this.resolveSid(this.hovered))) {
        this.hoverLabel.position.copy(anchor)
        this.hoverLabel.element.textContent = this.nameOf(this.hovered)
        this.hoverLabel.visible = true
        this.hoverLabel.element.onclick = () => this.events.onLabelClick?.(this.hovered ?? '')
        this.hoverLabel.element.style.pointerEvents = 'auto'
      } else {
        this.hoverLabel.visible = false
      }
    } else {
      this.hoverLabel.visible = false
    }
    // selection label — INDEPENDENT of the labelsOn preference: a live
    // selection always carries its callout (the LABELS switch owns the pin
    // pool and hover label, never the selection callout). Hidden geometry
    // (e.g. the other sex's organs under a one-sex body model) must not
    // float a label over empty space.
    if (this.selected) {
      const resolved = this.resolveSid(this.selected)
      const anchor = this.anchorOfSid(this.selected)
      if (anchor && this.anyPartVisible(resolved)) {
        this.selLabel.position.copy(anchor)
        // the naming-distinction contract: a tissue-level structure shown on
        // a REPRESENTATIVE host bone/organ (osteon, osteocytes, osteoclasts…
        // all carried by the femur) names BOTH itself and its host, so the
        // different things that share one mesh never read as the same thing
        const ownName = this.nameOf(this.selected)
        this.selLabel.element.textContent = resolved !== this.selected
          ? `${ownName}  ·  on ${this.nameOf(resolved)}`
          : ownName
        this.selLabel.visible = true
      } else {
        this.selLabel.visible = false
      }
    } else {
      this.selLabel.visible = false
    }
  }

  /** The parts of a RAW sid INCLUDING its part-of children AND the family of
   *  its focus-proxy resolution — selecting a parent structure (the sternum,
   *  the heart, the kidney) must span every mesh of its constituent parts
   *  (the manubrium and xiphoid process, the chambers and valves, the
   *  pyramids and calyces), and a parent whose own id carries no mesh (the
   *  heart on the chamber-modelled bundle) must still highlight its WHOLE
   *  family, not only the one chamber its proxy resolves to — the "whole
   *  bone / whole organ" highlight contract. */
  private familyPartsOf(raw: string): Part[] {
    const family = new Set<string>(familySidsOf(raw))
    for (const member of familySidsOf(this.resolveSid(raw))) {
      family.add(member)
    }
    const collected: Part[] = []
    for (const sid of family) {
      const parts = this.bySid.get(sid)
      if (parts) collected.push(...parts)
    }
    return collected
  }

  /** The world-space anchor of a raw sid's whole family — the box center of
   *  the preferred (male-body) meshes across the sid, its part-of children
   *  and its proxy resolution's family. A micro structure proxied onto a
   *  whole-body surface anchors at the SAME canonical teaching region the
   *  camera frames (the hand / the palm / the forearm / the chest), so its
   *  callout never floats over the proxy box's pelvis-biased center. */
  private anchorOfSid(raw: string): THREE.Vector3 | null {
    return this.microSurfaceAnchorOf(raw)?.anchor ?? anchorOf(this.preferBodyParts(this.familyPartsOf(raw)))
  }

  /** True when any geometry of the sid (or its part-of family) is currently
   *  visible (labels of hidden structures — the other sex's organs, filtered
   *  regions — are suppressed so they never float over empty space). */
  private anyPartVisible(sid: string): boolean {
    const family = familySidsOf(sid)
    for (const member of family) {
      const parts = this.bySid.get(member)
      if (parts && parts.some((p) => p.mesh.visible)) return true
    }
    return false
  }

  /** Throttled entry point for the render loop — re-declutter the pin pool
   *  only when the view state actually moved, at most once per ~150 ms. */
  private maybeRebuildPins() {
    // mid-motion layouts skip the DOM probes — they owe one settled rebuild
    // once the camera rests, even when the view state signature stops moving
    // (a still-held pointer keeps the frame "in motion" cheaply idle) (3D-14)
    const key = this.pinStateKey()
    const owesSettle = this.pinsOweSettle && !this.frameInMotion
    if (key === this.pinKey && !owesSettle) return
    if (performance.now() - this.pinLastRebuild < 150) {
      // throttled — keep the frame loop alive so the settled layout still
      // gets its final re-declutter after the damping tail ends
      this.dirty = true
      return
    }
    this.rebuildPinPool()
  }

  /** Signature of everything the pin layout depends on — camera framing,
   *  viewport size, selection/hover, layer, clip, x-ray, sex and region
   *  state. */
  private pinStateKey(): string {
    // camera framing: position plus orbit target, rounded against float noise
    const p = this.camera.position
    const t = this.controls.target
    return [
      Math.round(p.x * 100),
      Math.round(p.y * 100),
      Math.round(p.z * 100),
      Math.round(t.x * 100),
      Math.round(t.y * 100),
      Math.round(t.z * 100),
      this.host.clientWidth,
      this.host.clientHeight,
      this.selected ?? "",
      this.hovered ?? "",
      this.maxLayer,
      // the explicit layer overrides (LAY-08) move parts out of the pin pool
      // exactly like the depth peel does — a toggled layer re-declutters
      [...this.hiddenLayers].sort((a, b) => a - b).join(","),
      // the clip position moves anchors in and out of the cut region — a
      // changed cut must re-declutter even when the camera holds (3D-06)
      Math.round(this.clipLast * 1000),
      this.xrayOn ? 1 : 0,
      this.sexMode,
      this.regionFilter?.size ?? -1,
      this.parts.length,
      this.sceneVersion,
      this.hostInteractive() ? 1 : 0,
    ].join("|")
  }

  /** True when the host currently accepts pointer events — a pre-reveal or
   *  covered canvas must not run the overlay occlusion test on its pins. */
  private hostInteractive(): boolean {
    return getComputedStyle(this.host).pointerEvents !== "none"
  }

  /** Rebuild the persistent pin pool: collect every visible structure, rank
   *  the candidates (hot > projected size > camera-facing), then keep the
   *  best-budgeted, non-overlapping set on screen. */
  private rebuildPinPool() {
    // the pool only lives while labels are on
    if (!this.labelsOn) return
    this.pinLastRebuild = performance.now()
    // the layout below is built from exactly this view state signature
    this.pinKey = this.pinStateKey()
    const w = this.host.clientWidth || 800
    const h = this.host.clientHeight || 600
    const cameraDir = this.camera.getWorldDirection(new THREE.Vector3())
    // the styled hover/selection labels reserve their anchors first — a pin
    // must never duplicate or crowd the is-active label of the same structure.
    // Only the SELECTED/HOVERED sid itself is hot (its styled callout owns the
    // anchor); the rest of the part-of family stays pin-eligible AND the pool
    // keeps the full decluttered crowd — the LABELS switch must always have a
    // visible effect (the dead-toggle defect: a selected structure whose
    // family carries no other geometry used to leave the pool empty, so
    // toggling LABELS on showed nothing at all).
    const hotResolved = new Set<string>()
    if (this.selected) hotResolved.add(this.resolveSid(this.selected))
    if (this.hovered) hotResolved.add(this.resolveSid(this.hovered))
    const candidates: PinCandidate[] = []
    const seen = new Set<string>()
    const box = new THREE.Box3()
    // the host's viewport rect maps host-space pin points to real coordinates
    const hostRect = this.host.getBoundingClientRect()
    const hostVisible = hostRect.width > 0 && hostRect.height > 0
    // the overlay occlusion test only applies to an interactive canvas at
    // rest — while the camera moves (drag, focus tween, damping) candidates
    // are treated as clear and the pool re-declutters once it settles (3D-14)
    const hostClear = hostVisible && this.hostInteractive() && !this.frameInMotion
    this.pinsOweSettle = this.frameInMotion
    // The selection's part-of family ranks FIRST (its pins win the budget and
    // sit closest to the callout), then the usual decluttered crowd fills the
    // rest — clicking a part and toggling LABELS always shows labels.
    const selectedFamily = this.selected ? familySidsOf(this.resolveSid(this.selected)) : null
    for (const p of this.parts) {
      // hidden geometry (layer-hidden, region-filtered, other sex's organs,
      // interior-without-xray) never earns a pin — the applyAll state rules
      if (!p.mesh.visible) continue
      // one candidate per structure — all its parts share a single anchor
      if (seen.has(p.sid)) continue
      seen.add(p.sid)
      const group = this.preferBodyParts(this.bySid.get(p.sid) ?? [p])
      box.makeEmpty()
      for (const q of group) box.expandByObject(q.mesh)
      const anchor = box.getCenter(new THREE.Vector3())
      // a structure whose anchor the cross-section cut away must not float
      // a pin over the empty cut-away space (3D-06)
      if (this.clipPlane.distanceToPoint(anchor) < 0) continue
      const projected = anchor.clone().project(this.camera)
      // anchors behind the camera or outside the clip frustum never show
      if (projected.z < -1 || projected.z > 1) continue
      const sx = ((projected.x + 1) / 2) * w
      const sy = ((1 - projected.y) / 2) * h
      // anchors fully off screen never earn a pin
      if (sx < 0 || sx > w || sy < 0 || sy > h) continue
      // screen-space footprint — the projected bbox reach sizes the pin
      let reachPx = 0
      const corner = new THREE.Vector3()
      for (let dx = -1; dx <= 1; dx += 2) {
        for (let dy = -1; dy <= 1; dy += 2) {
          for (let dz = -1; dz <= 1; dz += 2) {
            corner.set(dx ? box.max.x : box.min.x, dy ? box.max.y : box.min.y, dz ? box.max.z : box.min.z).project(this.camera)
            const cx = ((corner.x + 1) / 2) * w
            const cy = ((1 - corner.y) / 2) * h
            reachPx = Math.max(reachPx, Math.hypot(cx - sx, cy - sy))
          }
        }
      }
      const name = this.nameOf(p.sid)
      // camera-facing anchors win ties — the dot product favors structures
      // squarely in the view axis over grazing side structures
      const facing = cameraDir.dot(anchor.clone().sub(this.camera.position).normalize())
      const hot = hotResolved.has(p.sid)
      // the selection's own part-of family outranks the crowd (its pins sit
      // beside the callout first) without emptying the pool of everyone else
      const inFamily = selectedFamily != null && selectedFamily.has(p.sid)
      candidates.push({
        sid: p.sid,
        name,
        anchor,
        sx,
        sy,
        // estimated pin rectangle — ~7 px per character plus padding
        w: name.length * 7 + 20,
        hot,
        // the DOM occlusion probe runs only for ranked, at-rest candidates
        probe: hostClear,
        // priority: the selected family first, then projected size, then facing
        score: reachPx * 2 + 240 * Math.max(0, facing) + (hot ? 1e9 : 0) + (inFamily ? 1e8 : 0),
      })
    }
    // greedy placement in priority order — drop every candidate whose
    // rectangle would overlap an already-placed label
    candidates.sort((a, b) => b.score - a.score)
    // the DOM occlusion probe (elementFromPoint) forces a synchronous
    // layout — cap it to the top 24 ranked candidates per rebuild; the rest
    // are assumed clear, and hot candidates never need the probe (3D-14)
    const probeBudget = 24
    let probed = 0
    const ranked: PinCandidate[] = []
    for (const c of candidates) {
      if (!c.probe || c.hot || probed >= probeBudget) {
        ranked.push(c)
        continue
      }
      probed += 1
      // the floating control strip may cover the canvas bottom — an anchor
      // whose screen point is claimed by another overlay (toolbar, banner)
      // never earns a pin, so every placed pin stays visible and clickable
      if (this.pinPointIsClear(hostRect.left + c.sx, hostRect.top + c.sy)) {
        ranked.push(c)
      }
    }
    const placed: PinRect[] = []
    const keep = new Map<string, PinCandidate>()
    for (const c of ranked) {
      const rect: PinRect = { x0: c.sx - c.w / 2, y0: c.sy - 10, x1: c.sx + c.w / 2, y1: c.sy + 10 }
      if (c.hot) {
        // the styled label owns this anchor — reserve the space, no pin twin
        placed.push(rect)
        continue
      }
      // the budget caps the on-screen label count
      if (keep.size >= this.pinBudget) break
      if (placed.some((r) => rectsOverlap(r, rect))) continue
      placed.push(rect)
      keep.set(c.sid, c)
    }
    // sync the live pool with the kept set — existing pins are reused in
    // place (no DOM churn, no animation restart), new ones are added and
    // dropped ones are removed
    for (const [sid, obj] of [...this.pinPool]) {
      const next = keep.get(sid)
      if (next) {
        // anchors are static in world space — the copy is cheap insurance
        obj.position.copy(next.anchor)
        continue
      }
      this.scene.remove(obj)
      this.pinPool.delete(sid)
    }
    for (const c of keep.values()) {
      if (this.pinPool.has(c.sid)) continue
      // a fresh pin — the same click contract as the hover label
      const obj = makePin(c.sid, c.name, (sid) => this.events.onLabelClick?.(sid))
      obj.position.copy(c.anchor)
      this.scene.add(obj)
      this.pinPool.set(c.sid, obj)
    }
    // a render is needed whenever the pool changed so new elements attach
    this.dirty = true
  }

  /** Drop every persistent pin — scene.remove detaches the DOM elements
   *  synchronously so the OFF toggle settles within a frame. */
  private clearPinPool() {
    for (const obj of this.pinPool.values()) {
      this.scene.remove(obj)
    }
    this.pinPool.clear()
    // the section annotation pins belong to the outgoing scene's geometry —
    // drop them with the pool; the store re-feeds them on the next sync and
    // the rebuild re-anchors onto the incoming scene (SEC-ANN-01)
    for (const pin of this.sectionPins) {
      this.scene.remove(pin)
    }
    this.sectionPins = []
    // no pool, no owed settle — a cleared pool must never force frames (3D-14)
    this.pinsOweSettle = false
    // a render is needed so the detached DOM actually disappears — without
    // the dirty flag the on-demand loop never draws the empty label layer
    this.dirty = true
  }

  /** True when nothing else claims the pin's screen point: with the label
   *  layer hidden for the query, the topmost element there must be the WebGL
   *  canvas (the floating control strip and other overlays claim their own
   *  points instead). */
  private pinPointIsClear(px: number, py: number): boolean {
    // points outside the viewport cannot be judged — keep the candidate
    if (px < 0 || py < 0 || px > innerWidth || py > innerHeight) return true
    // the label layer hides itself for the hit test — a pin never occludes
    // its own anchor (its own pill would otherwise always answer the query)
    const dom = this.labelRenderer.domElement
    const prevVisibility = dom.style.visibility
    dom.style.visibility = "hidden"
    const hit = document.elementFromPoint(px, py)
    dom.style.visibility = prevVisibility
    // nothing hit (edge of the viewport) — the point cannot be judged
    if (!hit) return true
    // whatever sits above the host at that point is either the WebGL canvas
    // or a label — anything else (toolbar, banner) occludes the pin anchor
    return this.host.contains(hit)
  }

  /** On-demand render loop: a frame is drawn only when the camera moved,
   *  an animation is running, particles are attached, or state changed. An
   *  idle viewer costs (almost) nothing — no continuous GPU burn. */
  private loop = () => {
    // THRE-TRIM companion guard: if the GL context is already dead but the
    // webglcontextlost event has not been dispatched yet (or was lost while
    // this tab was backgrounded), stop the loop and surface the recovery
    // affordance NOW instead of letting a render call touch the dead context
    // (the null-info-log .trim() crash inside three's diagnostics). The
    // WebGPU backend has no isContextLost — its device loss surfaces through
    // the backend's own device-lost handler instead.
    if (!this.disposed && this.renderer instanceof THREE.WebGLRenderer && this.renderer.getContext().isContextLost()) {
      this.disposed = true
      this.dirty = false
      cancelAnimationFrame(this.raf)
      this.events.onContextLost?.()
      return
    }
    this.raf = requestAnimationFrame(this.loop)
    if (this.focusAnim) {
      const k = Math.min(1, (performance.now() - this.focusAnim.start) / this.focusAnim.duration)
      // ease-in-out cubic — the flight departs and settles gently, matching
      // the two-beat cinematic arc (pull back, then dolly in)
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
      // quadratic Bezier: from -> apex -> to (the pull-back arc)
      const a = this.focusAnim.from.clone().lerp(this.focusAnim.apex, e)
      const b = this.focusAnim.apex.clone().lerp(this.focusAnim.to, e)
      this.camera.position.copy(a.lerp(b, e))
      this.controls.target.lerpVectors(this.focusAnim.tFrom, this.focusAnim.tTo, e)
      this.dirty = true
      if (k >= 1) this.focusAnim = null
    }
    // the living atlas beats every frame while armed (the heartbeat, the
    // valve flutter, the descending pulse wave)
    if (this.living) {
      this.stepLiving(performance.now())
      this.dirty = true
    }
    // controls.update() returns true while damping / auto-rotate still move
    const controlsMoving = this.controls.update()
    if (controlsMoving) this.dirty = true
    // the motion state of THIS frame gates the pin occlusion probes — and
    // when motion just ended, the pool owes one settled, probe-pass rebuild
    // so the dirty-frame path reaches it (3D-14)
    this.frameInMotion = this.pointerDown || this.focusAnim != null || controlsMoving
    if (!this.frameInMotion && this.pinsOweSettle) this.dirty = true
    // particles only force frames while actually visible (flow playing)
    const hasAnimatedExtras = this.extra.children.some((c) => c.visible)
    if (!this.dirty && !hasAnimatedExtras) return
    this.dirty = false
    // persistent pins ride the dirty-frame path — re-decluttered while
    // frames draw, throttled to ~150 ms so orbiting stays cheap
    if (this.labelsOn) this.maybeRebuildPins()
    this.renderFrame()
    this.labelRenderer.render(this.scene, this.camera)
  }
}

/** Fixed exclusion set for the sex-mode reframe: the fitted mammary glands
 *  are a chest feature whose fitted position sits far outside the pelvic
 *  volume — including them in the framing box zooms the camera out to a
 *  mostly-empty view (Task 9). */
const MAMMARY_EXCLUDE = new Set<string>(["mammary-glands"])

/** True when the user asked for reduced motion (OS setting or the in-app toggle). */
function reduceMotionActive(): boolean {
  if (typeof window === 'undefined') return false
  if (document.documentElement.classList.contains('al-reduce-motion')) return true
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/* ---------- helpers ---------- */

function findSid(o: THREE.Object3D | null): string | null {
  while (o) {
    if (typeof o.userData?.sid === 'string') return o.userData.sid
    o = o.parent
  }
  return null
}

function setMat(root: THREE.Object3D, mat: THREE.Material) {
  root.traverse((c) => {
    const m = c as THREE.Mesh
    if (m.isMesh) m.material = mat
  })
}

function restoreMat(root: THREE.Object3D) {
  root.traverse((c) => {
    const m = c as THREE.Mesh
    if (!m.isMesh) return
    // authored materials (the detailed eye assembly) return to their own
    // look after a highlight or x-ray pass instead of a shared tissue
    const custom = m.userData.customMat as THREE.Material | undefined
    if (custom) {
      m.material = custom
      return
    }
    if (typeof m.userData.origTissue === 'string') {
      m.material = tissueMaterial(m.userData.origTissue as never)
    }
  })
}

function anchorOf(parts?: Part[]): THREE.Vector3 | null {
  if (!parts || parts.length === 0) return null
  const box = new THREE.Box3()
  for (const p of parts) box.expandByObject(p.mesh)
  return box.getCenter(new THREE.Vector3())
}

/** The pure world-anchor core of worldPositionOfSid — the bbox center of a
 *  part family in world space after every group transform. Exported so the
 *  headless anchor tests run the REAL anchor math (a full SceneManager needs
 *  a live WebGL context and cannot be constructed in the node test runner). */
export function WorldAnchorOfParts(parts?: Part[]): THREE.Vector3 | null {
  return anchorOf(parts)
}

/** Project a world point through a perspective camera into CSS pixel
 *  coordinates — the pure core of screenProjectionOfSid. visible reports the
 *  frustum half (NDC z inside -1..1, the pin pool's behind-camera
 *  convention); the manager adds the cross-section plane and mesh-visibility
 *  halves on top. Exported for the same headless reason as WorldAnchorOfParts. */
export function ProjectAnchorToScreen(world: THREE.Vector3, camera: THREE.PerspectiveCamera, width: number, height: number): { x: number; y: number; visible: boolean } {
  const projected = world.clone().project(camera)
  const inFrustum = projected.z >= -1 && projected.z <= 1
  return {
    x: ((projected.x + 1) / 2) * width,
    y: ((1 - projected.y) / 2) * height,
    visible: inFrustum,
  }
}

function makeLabel(cls: string, text: string): CSS2DObject {
  const el = document.createElement('div')
  el.className = cls
  el.textContent = text
  const obj = new CSS2DObject(el)
  return obj
}

/** A screen-space rectangle used for pin decluttering. */
interface PinRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** A visible structure competing for one persistent pin slot. */
interface PinCandidate {
  sid: string
  name: string
  anchor: THREE.Vector3
  sx: number
  sy: number
  w: number
  hot: boolean
  /** whether the DOM occlusion probe applies to this candidate (3D-14) */
  probe: boolean
  score: number
}

/** AABB overlap between two estimated label rectangles. */
function rectsOverlap(a: PinRect, b: PinRect): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
}

/** Build one persistent pin label — the click routes through onLabelClick
 *  with the same contract as the hover label. */
function makePin(sid: string, text: string, onClick: (sid: string) => void): CSS2DObject {
  // the pin element: small text, pointer cursor, hidden from the a11y tree
  const el = document.createElement("div")
  el.className = "al-label al-label-pin"
  el.textContent = text
  el.setAttribute("aria-hidden", "true")
  // the pin is clickable like the hover label despite the aria-hidden flag
  el.style.cursor = "pointer"
  el.style.pointerEvents = "auto"
  el.onclick = () => onClick(sid)
  return new CSS2DObject(el)
}

/* ——— PATHOLOGY-02: the pure staging math ————————————————————————————————
 * Exported at module scope so the determinism tests assert the exact
 * interpolation the manager applies, headless: given (kind, stage) the
 * staged geometry is fully determined. */

/** The atheroma severity profile (stage 0..1, clamped): plaque radius rides
 *  ×0.35..×1.35 of the mid-stage size, opacity fades in from 35%, the lipid
 *  core's emissive glow only wakes above stage 0.66 (the mature-plaque
 *  band), and the per-wall count factor crosses exactly 1.0 at the 0.5
 *  default — so the classic staging reproduces the original 2–3 plaques per
 *  wall segment while a drag of the slider thins or densifies the field
 *  around the SAME seeded positions. */
export function AtheromaStageProfile(stage: number): { radiusScale: number; opacity: number; emissive: number; countFactor: number } {
  const s = THREE.MathUtils.clamp(stage, 0, 1)
  return {
    radiusScale: 0.35 + s,
    opacity: 0.35 + 0.65 * s,
    emissive: s > 0.66 ? ((s - 0.66) / 0.34) * 0.9 : 0,
    countFactor: 0.6 + 0.8 * s,
  }
}

/** The hypertrophy severity profile (stage 0..1, clamped): the ventricular
 *  resting scale interpolates ×1.0..×1.28 (the classic pressure-overload
 *  enlargement bracket) and the wall tint factor deepens the working-
 *  myocardium red with the same stage. */
export function HypertrophyStageProfile(stage: number): { ventricleScale: number; wallTint: number } {
  const s = THREE.MathUtils.clamp(stage, 0, 1)
  return {
    ventricleScale: 1.0 + 0.28 * s,
    wallTint: s,
  }
}

/** The fallback user-label color when a feed entry carries none — the same
 *  brand coral the highlight picker leads with. */
const DEFAULT_USER_LABEL_COLOR = "#e8604c"

/** Build one persistent USER label pill (CUST-LBL): a small colored dot + a
 *  text span inside the shared al-label chrome. The whole affordance is
 *  inline-styled — the stylesheet has no al-label-user rules and user
 *  content must not depend on new CSS landing first. The dot carries the
 *  label color verbatim, and the --label-color custom property rides the
 *  element so any future stylesheet can theme from it. The click routes
 *  through onLabelClick with the same contract as every other label. */
function makeUserLabel(sid: string, text: string, color: string, onClick: (sid: string) => void): CSS2DObject {
  const el = document.createElement("div")
  el.className = "al-label al-label-user"
  el.setAttribute("aria-hidden", "true")
  el.style.display = "inline-flex"
  el.style.alignItems = "center"
  el.style.gap = "4px"
  el.style.cursor = "pointer"
  // the base al-label chrome is pointer-events none — user labels are
  // clickable like the pins, so the inline override wins
  el.style.pointerEvents = "auto"
  el.style.setProperty("--label-color", color)
  const dot = document.createElement("span")
  dot.setAttribute("aria-hidden", "true")
  dot.style.width = "7px"
  dot.style.height = "7px"
  dot.style.borderRadius = "50%"
  dot.style.flexShrink = "0"
  dot.style.backgroundColor = color
  dot.style.boxShadow = `0 0 0 2px color-mix(in srgb, ${color} 32%, transparent)`
  const span = document.createElement("span")
  span.textContent = text
  el.append(dot, span)
  el.onclick = () => onClick(sid)
  return new CSS2DObject(el)
}
