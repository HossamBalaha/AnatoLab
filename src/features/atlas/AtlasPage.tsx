import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { Tab } from "bootstrap"
import { toast } from "sonner"
import {
  AlertTriangle, Boxes, Compass, Image as ImageIcon, Images, ListTree,
  PanelLeftClose, PanelLeftOpen, RotateCcw, type LucideIcon,
} from "lucide-react"
import { AtlasBreadcrumbs } from "./components/AtlasBreadcrumbs"
import { AtlasControls } from "./components/AtlasControls"
import { BodySilhouette } from "./components/BodySilhouette"
import { FiguresPanel } from "./components/FiguresPanel"
import { AtlasSelectionCard } from "./components/AtlasSelectionCard"
import { isStudyTool, type StudyTool } from "./components/StudyTools"
import { StructureList, type StructureSort } from "./components/StructureList"
import { SystemNav } from "./components/SystemNav"
import { REGIONS, byRegion, type RegionEntry } from "./regions"
import { MouseHints } from "@/components/common/MouseHints"
import { RealDiagramViewer } from "@/components/common/RealDiagramViewer"
import { Viewer3D } from "@/components/common/Viewer3D"
import { AtlasExtensionLayer } from "@/components/common/AtlasExtensionLayer"
import { CranialNerveTracer } from "./components/CranialNerveTracer"
import { ComparativePanel } from "./ComparativePanel"
import { SurgicalGuidesPanel } from "./components/SurgicalGuidesPanel"
import { AnnounceFocus } from "@/lib/a11y/focusAnnouncer"
import { ModelLoadChip } from "@/components/common/ModelLoadChip"
import { FadeIn, SwitchTransition, TabIndicator } from "@/components/common/Transitions"
import {
  SkeletonAtlasSystem,
  Skeleton3DViewer,
  Skeleton2DDiagram,
  SkeletonRegionView,
  SkeletonRealFigures,
  SkeletonStructureDetails,
} from "@/components/common/skeleton/SkeletonVariants"
import {
  SkeletonBlock,
  useLoadGate,
} from "@/components/common/skeleton/SkeletonLoader"
import { LoadingKeys, useLoadingStore } from "@/stores/LoadingStore"
// The global navigation loading board (Bug 3b) — every navigation episode
// (system, region, structure, tab) begins there BEFORE the content changes.
import {
  NAVIGATION_SKELETONS,
  beginNavigation,
  settleNavigation,
  useNavigationGate,
  useNavigationStore,
} from "@/stores/NavigationStore"
import type { FigureMeta } from "@/components/common/FigureViewer"
import { loadFigures, loadSystem, loadAnatomyOnly, structureByIdGlobal } from "@/content/loader"
import { openRouteNewTab } from "@/lib/newTab"
import { cn, isSystemId, SYSTEMS, whenPageSettled, type SystemId } from "@/lib/utils"
import { prefetchRealBody } from "@/three/loaders/bodyparts"
import { useProgressStore } from "@/stores/progress"
import { useThemeStore } from "@/stores/theme"
import { useSurfaceScope, useViewerStore } from "@/stores/viewer"
import { isGenitalSid } from "@/three/sex"
import { useNihModelStore } from "@/stores/nihModel"
import { ageAllowsSensitive, systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { nihTitleOf, isWholeBodySpecimen, nihModelById } from "@/three/loaders/nih"
import { NIH_SYSTEM_BY_GROUP } from "@/features/atlas/components/ModelSourceSwitcher"
import { buildHero, buildSystem } from "@/three/registry"
import { dropAgeSensitiveSids } from "@/three/sensitiveFilter"
import { buildEyesScene, EYE_STUDY_SIDS } from "@/three/builders/EyesScene"
import type { SceneManager } from "@/three/scene/SceneManager"

/* the age-sensitive sid drop now lives in the shared three/sensitiveFilter —
 * the atlas body mode, the explorer whole body and the NIH specimen path
 * all filter through the same content-threshold helper */

/** 2D diagram shown inside the viewer fallback when WebGL is unavailable */
const FALLBACK_DIAGRAM: Record<SystemId, string> = {
  skeletal: "vertebral-column",
  muscular: "muscles-anterior",
  nervous: "nervous-system-map",
  cardiovascular: "vascular-map",
  respiratory: "respiratory-map",
  digestive: "digestive-map",
  urinary: "urinary-tract",
  endocrine: "endocrine-map",
  lymphatic: "lymphatic-map",
  integumentary: "skin-layers",
  reproductive: "reproductive-female",
}

const SORT_KEY = "al-atlas-sort"

/** The three workspace views — the active one lives in the ?tab= URL param.
 *  (The old Details and Clinical tabs are gone: their reading content moved
 *  to the dedicated Overview and Clinical pages, and the interactive study
 *  surfaces that used to hijack the Details pane now run on the Overview
 *  tab, beside its own live 3D body — see the redirect below.) */
const VIEW_TABS = ["model", "diagram", "figures"] as const
type ViewTab = (typeof VIEW_TABS)[number]

function isViewTab(v: string | null | undefined): v is ViewTab {
  return v != null && (VIEW_TABS as readonly string[]).includes(v)
}

/** Tab bar metadata: one lucide icon per view. */
const TAB_META: { id: ViewTab; icon: LucideIcon }[] = [
  { id: "model", icon: Boxes },
  { id: "diagram", icon: ImageIcon },
  { id: "figures", icon: Images },
]

/** Quick-stat fields, quick-jump systems and bedside starters — these tables
 *  moved to their own pages with the overview/clinical content they drive
 *  (src/features/overview/OverviewPage.tsx + src/features/clinical/ClinicalPage.tsx). */

/* —————————————————— skeleton layouts (Task 11) —————————————————— */

/**
 * TabSkeleton — the pane-shaped skeleton variant for a view-tab switch: the
 * freshly-activated pane renders its own layout skeleton (Bug 2a tab half).
 * Delegates to the named SkeletonVariants so every transition uses exactly
 * one library of layout-matched placeholders (Task 4).
 */
function TabSkeleton({ tab }: { tab: ViewTab }) {
  // The tab variant delegates to the pane-shaped layout for the target tab.
  return paneSkeletonFor(tab)
}

/**
 * The structure-detail skeleton — delegates to the named
 * SkeletonStructureDetails variant (title, badges, key-fact lines and
 * deep-dive section blocks). Mirrors the InfoPanel card so the swap never
 * shifts the layout.
 */
function StructureSkeleton() {
  return <SkeletonStructureDetails />
}

/**
 * TabGateOverlay — covers a pane during the tab-activation gate with the
 * pane-shaped skeleton, then cross-fades away (300 ms) once the gate
 * retires. The overlay is aria-hidden and click-through: purely decorative
 * cover, it must never swallow pointer events aimed at the pane beneath.
 */
function TabGateOverlay({ active, skeleton }: { active: boolean; skeleton: React.ReactNode }) {
  // Keep the overlay mounted through its fade-out before unmounting.
  const [mounted, setMounted] = useState(active)
  useEffect(() => {
    if (active) {
      // Activation mounts the overlay immediately.
      setMounted(true)
      return
    }
    // Retirement keeps the overlay exactly one fade-out duration longer.
    const timer = setTimeout(() => setMounted(false), 300)
    return () => clearTimeout(timer)
  }, [active])
  if (!mounted) {
    return null
  }
  return (
    <div
      className={cn(
        "al-tabgate pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-2xl bg-surface/95 backdrop-blur-[1px]",
        !active && "al-skel-fade-out",
      )}
      aria-hidden="true"
    >
      <div className="grid h-full w-full place-items-center p-4 sm:p-6">
        <div className="w-full max-w-2xl">{skeleton}</div>
      </div>
    </div>
  )
}

/**
 * RegionSkeleton — delegates to the named SkeletonRegionView variant
 * (Bug 3a): the region pill row, the structure-tree column and the model
 * canvas field — the shapes the workspace carries, shimmering while the
 * region filter and the camera reframe settle.
 */
function RegionSkeleton({ sidebarOpen }: { sidebarOpen: boolean }) {
  // The named variant renders the pills + tree + canvas shapes; the sidebar
  // column hides entirely while the sidebar is collapsed.
  return <SkeletonRegionView sidebarOpen={sidebarOpen} />
}

/**
 * RegionGateOverlay — covers the WHOLE workspace (tree + viewer) during the
 * region-switch gate with the RegionSkeleton, then cross-fades away
 * (300 ms) once the gate retires (Bug 3a). Click-through and busy-marked:
 * aria-busy announces the switch to assistive tech while the overlay holds.
 */
function RegionGateOverlay({ active, sidebarOpen }: { active: boolean; sidebarOpen: boolean }) {
  const { t } = useTranslation()
  // Keep the overlay mounted through its fade-out before unmounting.
  const [mounted, setMounted] = useState(active)
  useEffect(() => {
    if (active) {
      // Activation mounts the overlay immediately.
      setMounted(true)
      return
    }
    // Retirement keeps the overlay exactly one fade-out duration longer.
    const timer = setTimeout(() => setMounted(false), 300)
    return () => clearTimeout(timer)
  }, [active])
  if (!mounted) {
    return null
  }
  return (
    <div
      className={cn(
        "al-regiongate pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-2xl bg-surface/97 backdrop-blur-[2px]",
        !active && "al-skel-fade-out",
      )}
      aria-busy={active}
    >
      <div className="h-full w-full p-4 sm:p-6">
        <RegionSkeleton sidebarOpen={sidebarOpen} />
      </div>
      {/* the shared status announcement for the region gate */}
      <span className="sr-only" role="status" aria-live="polite">
        {active ? t("atlas.loadRegion") : ""}
      </span>
    </div>
  )
}

/**
 * RegionCardsGate — covers the region CARDS row during the region-switch gate
 * (SKL-13): the workspace's RegionGateOverlay only reaches the grid below,
 * so without this cover the live region cards stay visible above it and the
 * user sees two stacked pill rows while the gate holds. Skeleton card shapes
 * (silhouette block + label + count lines, built from SkeletonBlock) mirror
 * the real row while the episode holds, then the cover cross-fades away
 * (300 ms) together with the workspace gate. Click-through and busy-marked,
 * exactly like RegionGateOverlay.
 */
function RegionCardsGate({ active }: { active: boolean }) {
  // Keep the overlay mounted through its fade-out before unmounting.
  const [mounted, setMounted] = useState(active)
  useEffect(() => {
    if (active) {
      // Activation mounts the overlay immediately.
      setMounted(true)
      return
    }
    // Retirement keeps the overlay exactly one fade-out duration longer.
    const timer = setTimeout(() => setMounted(false), 300)
    return () => clearTimeout(timer)
  }, [active])
  if (!mounted) {
    return null
  }
  return (
    <div
      className={cn(
        "al-regiongate pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-2xl bg-surface/97 backdrop-blur-[2px]",
        !active && "al-skel-fade-out",
      )}
      aria-busy={active}
    >
      {/* one skeleton card per real card — the "All" card plus one per region. */}
      <div className="grid h-full grid-cols-3 content-start gap-2.5 p-2.5 sm:grid-cols-5 lg:grid-cols-9">
        {Array.from({ length: 1 + REGIONS.length }).map((_, i) => (
          <div
            key={`region-card-skel-${i}`}
            className="grid gap-1.5 rounded-2xl border border-line p-2.5"
            aria-hidden="true"
          >
            {/* the silhouette placeholder — a tall shimmer block. */}
            <SkeletonBlock className="mx-auto h-16 w-14 rounded-xl" delay={i * 40} />
            {/* the label line. */}
            <SkeletonBlock className="h-2.5 w-3/4 justify-self-center rounded-full" delay={i * 40 + 20} />
            {/* the count line. */}
            <SkeletonBlock className="h-2 w-1/3 justify-self-center rounded-full" delay={i * 40 + 40} />
          </div>
        ))}
      </div>
    </div>
  )
}

/**
 * NavigationAnnouncer — the ONE global sr-only live region for every
 * navigation episode (Bug 3b): system, region, structure and tab switches
 * each announce their pre-added i18n line while their gate holds.
 */
function NavigationAnnouncer() {
  // Subscribe to the global navigation board — one gate at a time.
  const gate = useNavigationGate()
  const { t } = useTranslation()
  if (gate.kind === "idle") {
    // Nothing navigating — no announcement to make.
    return null
  }
  return (
    <span className="sr-only" role="status" aria-live="polite">
      {t(NAVIGATION_SKELETONS[gate.kind].labelKey)}
    </span>
  )
}

/**
 * The pane-shaped skeleton for one view tab — used both by the activation
 * gate and by the workspace skeleton while a system's content resolves.
 * Delegates to the named SkeletonVariants (Task 4): Skeleton3DViewer for the
 * model pane, Skeleton2DDiagram for the diagram pane, SkeletonRealFigures
 * for the figures pane, SkeletonStructureDetails for the reading panes.
 */
function paneSkeletonFor(tab: ViewTab): React.ReactNode {
  switch (tab) {
    case "model":
      // The 3D model pane — the shimmering canvas field plus the floating
      // controls strip the live pane will carry, so the skeleton shape
      // matches the arriving layout edge to edge.
      return <Skeleton3DViewer />
    case "diagram":
      // The 2D diagram pane — the toolbar row and the aspect-reserved
      // illustration placeholder beneath it.
      return <Skeleton2DDiagram />
    case "figures":
      // The real-figures pane — a grid of media cards.
      return <SkeletonRealFigures />
    default:
      // The details pane — the structure skeleton.
      return <StructureSkeleton />
  }
}

/**
 * AtlasLoadError — the retryable system-load failure card (Task 11 error
 * handling): a red-tinted skeleton block in the system's error language,
 * explaining the failure and offering the retry affordance. The loading
 * watchdog flips here after MAX_SYSTEM_LOAD_MS and hard fetch failures
 * land here directly; retry re-runs the bundle load through the store.
 */
function AtlasLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      className="al-skel-error grid min-h-[420px] place-items-center rounded-2xl border border-danger/25 p-6 text-center"
      role="alert"
    >
      <div className="grid justify-center gap-3">
        <AlertTriangle className="mx-auto size-10 text-danger" aria-hidden />
        <div className="grid gap-1">
          <p className="text-lg font-black text-ink">{t("common.error")}</p>
          <p className="text-sm text-ink-soft">{t("common.loadSlow")}</p>
        </div>
        <button
          type="button"
          className="btn btn-soft btn-lg d-inline-flex align-items-center justify-content-center gap-2 mx-auto"
          onClick={onRetry}
        >
          <RotateCcw className="size-4" aria-hidden />
          {t("common.retry")}
        </button>
        {/* screen readers hear the failure the moment it surfaces */}
        <span className="sr-only" role="status" aria-live="polite">
          {t("common.error")}
        </span>
      </div>
    </div>
  )
}

/**
 * SystemSkeleton — the system-switching skeleton variant: delegates to the
 * named SkeletonAtlasSystem with the ACTIVE tab's pane shape injected, so the
 * whole workspace (sidebar tree + tab bar + the pane's skeleton) renders in
 * shimmering gray while the new system's content resolves (Task 4 wiring).
 */
function SystemSkeleton({ tab, sidebarOpen }: { tab: ViewTab; sidebarOpen: boolean }) {
  const { t } = useTranslation()
  return (
    <SkeletonAtlasSystem
      sidebarOpen={sidebarOpen}
      paneIsModel={tab === "model"}
      pane={paneSkeletonFor(tab)}
      announcement={t("common.loading")}
    />
  )
}

/* ——————————————————————————————————————————————————————————————
 * The old whole-body overview card and the clinical starters card moved to
 * their own dedicated pages: the depth ladder, live stats, quick jumps and
 * the study-tool launchers live on the Overview tab, and the bedside
 * starters + the case desk live on the Clinical tab. The atlas workspace
 * itself stays a pure study instrument — 3D model, 2D diagram, real
 * figures — with every interactive study surface in the floating sheet. */

export function AtlasPage() {
  const { t } = useTranslation()
  // the atlas claims its OWN 3D surface — a structure picked in the explorer
  // or on the home hero never bleeds in here, and returning to the atlas
  // restores its own last selection (the per-view history contract)
  useSurfaceScope("atlas")
  const { system: rawSystem, structure: rawStructure } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const v = useViewerStore()
  // the live per-layer visibility override set (the toolbar's body-layer
  // chips) — one subscription drives BOTH the canvas and the tree filters
  const hiddenLayers = v.hiddenLayers
  // the external-genitalia gate (INIT-01) — the tree mirrors the canvas gate
  const genitalsHidden = v.genitalsHidden
  const flashcards = useProgressStore((s) => s.flashcards)
  const mgr = useRef<SceneManager | null>(null)
  const filterRef = useRef<HTMLInputElement | null>(null)
  const tablistRef = useRef<HTMLUListElement>(null)
  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof loadSystem>>>(null)
  const [bodyEntries, setBodyEntries] = useState<RegionEntry[] | null>(null)
  const [filter, setFilter] = useState("")
  const [figures, setFigures] = useState<FigureMeta[]>([])
  // the body-model preference (both / female / male) rides the theme store
  // so the 3D scene, the 2D diagram default and future surfaces stay in sync
  const bodyModel = useThemeStore((s) => s.bodyModel)
  // the structure-tree sidebar starts open on desktop and closed on phones —
  // the toggle (PanelLeftOpen/Close) flips it in both directions
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1024px)").matches
      : true,
  )
  const [activeRegion, setActiveRegion] = useState<string | null>(null)
  // NOTE: the structure tree has no follow-the-selection latch — it MIRRORS
  // the live 3D context instead: the region card (or the system route)
  // scopes BOTH the canvas and the tree, and the toolbar's body-layer chips
  // (hiddenLayers) filter the tree's rows exactly like they hide the
  // meshes (the bidirectional layer contract, LAY-09). One source of truth
  // per filter — canvas and tree can never disagree about what is on stage.
  // ——— the study tools now live on the Overview tab (STUDY-TAB): every
  // interactive study surface — the guided tour, the SR study path, the
  // circuit tracer, the dermatome chart, the clinical case walk, the
  // embryology timeline, the kinesiology lab, the authoring desk and the
  // structure reading card — runs beside its own live 3D body THERE. The
  // params are still read here for ONE reason: every legacy deep link
  // (?study=…, ?case=…, ?tour=1, ?path=1) redirects to the new home so old
  // shared links keep working (see the redirect in the render below).
  const studyParam = searchParams.get("study")
  const caseParam = searchParams.get("case")
  const legacyToolParam =
    searchParams.get("tour") === "1" ? "tour" : searchParams.get("path") === "1" ? "path" : null
  const redirectTool: StudyTool | null = isStudyTool(studyParam)
    ? studyParam
    : isStudyTool(legacyToolParam)
      ? legacyToolParam
      : null
  // the NIH 3D model-source switcher state — while a public-domain NIH
  // specimen owns the canvas, the badge shows its provenance
  const nihActive = useNihModelStore((s) => s.active)
  const nihSetActive = useNihModelStore((s) => s.setActive)
  const nihName = nihActive != null
    ? (nihTitleOf(`nih-${nihActive}`) ?? nihModelById(nihActive)?.title ?? null)
    : null
  // bumped when the SceneManager attaches — re-renders the toolbar so its
  // buttons are wired to the real manager instead of a stale null
  const [mgrVersion, setMgrVersion] = useState(0)
  // CN-TRACE: the cranial-nerve tracer panel floats over the model pane —
  // the toolbar's launcher opens it, its own close/Esc collapses it
  const [cnTracerOpen, setCnTracerOpen] = useState(false)
  const [sort, setSort] = useState<StructureSort>(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(SORT_KEY) : null
    return saved === "az" || saved === "mastery" || saved === "region" ? saved : "region"
  })

  useEffect(() => {
    try {
      localStorage.setItem(SORT_KEY, sort)
    } catch {
      /* private mode */
    }
  }, [sort])

  /** body mode: the static /atlas/body route (no :system param), the
   *  /atlas/:system route with 'body', or /atlas/body/:structure */
  const bodyMode = rawSystem == null || rawSystem === "body"
  /** eye mode: the dedicated /atlas/eyes study view — the nervous bundle's
   *  eye structures on the focused two-globe scene */
  const eyeMode = rawSystem === "eyes"
  const system = !bodyMode && !eyeMode && isSystemId(rawSystem ?? "") ? (rawSystem as SystemId) : null

  // ——— the confirmed age gates the age-sensitive systems (the entry
  // interview asked once before the app's content): a gated system route
  // redirects to the whole-body overview, and the gated systems' structures
  // never join the whole-body browsing entries under a non-adult age
  const confirmedAge = useAgeGateStore((s) => s.age)
  const ageGateAllowsSystem = systemAllowedByAge(system, confirmedAge)
  const allowedSystems = useMemo(
    () => SYSTEMS.filter((s) => systemAllowedByAge(s, confirmedAge)),
    [confirmedAge],
  )

  // a gated system route (a deep link, the browser history) redirects to
  // the whole-body overview until an adult age is confirmed — the gate owns
  // the whole surface, not just the visible navigation
  useEffect(() => {
    if (system != null && !ageGateAllowsSystem) {
      navigate("/atlas/body", { replace: true })
    }
  }, [system, ageGateAllowsSystem, navigate])

  // the whole-body source preference — 'hra' opens the atlas on the
  // runtime-downloaded NIH 3D reference body for the chosen sex; 'core'
  // keeps the lightweight offline AnatoLab Core Atlas
  const atlasBodySource = useThemeStore((s) => s.atlasBodySource)

  // ——— the whole-body real-mesh PREFETCH (the atlas-speed fix, content-first) —
  // The ~2.3 MB of body GLBs and the models manifest start streaming only
  // AFTER the page's own CONTENT has landed (body mode: every system's
  // bundle; a system route: that system's bundle) — the app shell, the
  // route chunk and the anatomy JSONs land FIRST, then the meshes stream
  // in the background (the user asked for exactly this order: load the page,
  // then the model — the viewer keeps its skeleton loader the whole time).
  // Gating on the CONTENT (not just page-idle) also keeps the 11-GLB body
  // sweep from stealing bandwidth from the bundle JSONs the workspace
  // skeleton is waiting on — the old race starved the content fetches on
  // slow links and flipped honest loads into the watchdog error card.
  // contentReady flips true once the mode's bundles are in state — the
  // prefetch rides the SAME transition that reveals the workspace. A live
  // NIH/HRA specimen owns the canvas meanwhile, so its group's real bundle
  // is NOT swept (the viewer suspends the core upgrade while a specimen is
  // active — streaming it too would only burn bandwidth "multiple times").
  const contentReady = bodyMode ? bodyEntries != null : bundle != null
  useEffect(() => {
    if (!contentReady) return
    if (useNihModelStore.getState().active != null) return
    const systems = system != null && !bodyMode && !eyeMode ? [system] : allowedSystems
    let alive = true
    void whenPageSettled().then(() => {
      if (alive && useNihModelStore.getState().active == null) prefetchRealBody(systems)
    })
    return () => {
      alive = false
    }
  }, [contentReady, bodyMode, eyeMode, system, allowedSystems])

  // ——— the NIH model-source follows the view, not the session (the "switch
  // back to the general atlas" behaviour): a picked organ specimen meshes
  // ONE system, so whenever the route lands on a view its group does not
  // back (another system, the whole-body browser, the eye study view), the
  // specimen steps aside and the general AnatoLab Core Atlas loads again —
  // the previous behaviour kept the heart specimen hijacking every page.
  // The whole-body HRA reference bodies are the exception: they mesh every
  // system, so they OWN the whole-body atlas view (and only it — a system
  // route returns to that system's focused atlas).
  useEffect(() => {
    if (nihActive == null) return
    // resolve the specimen's group → system coverage
    const modelSystem = nihModelById(nihActive)?.group
    if (isWholeBodySpecimen(nihActive)) {
      // the whole-body specimens live on the whole-body atlas view only
      if (!bodyMode || eyeMode) nihSetActive(null)
    } else {
      const covers = modelSystem != null ? NIH_SYSTEM_BY_GROUP[modelSystem] : undefined
      // a system route keeps only the specimen that meshes THAT system; body
      // mode and the eye study view always return to the general atlas
      const applies = system != null && covers === system
      if (!applies) nihSetActive(null)
    }
    // the nih store flips its epoch on every change — this effect re-runs on
    // route context changes only (the user's own picks re-run it harmlessly:
    // a pick that applies clears without touching the fresh specimen)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, bodyMode, eyeMode])

  // ——— the atlas's default 3D body: the runtime-downloaded NIH/HRA
  // reference body for the chosen sex (3d.nih.gov 3DPX-021022 male /
  // 3DPX-020992 female) whenever the source preference says so. 'both' keeps
  // the lightweight side-by-side Core Atlas teaching view (two ~56 MB bodies
  // is not a reasonable automatic download). A manually picked organ
  // specimen is respected — the auto-activation only swaps whole bodies.
  // Under the content-threshold age the female reference body (whose skin
  // mesh carries the breast region) never auto-loads — the male reference
  // body stands in until an adult age is confirmed.
  const adultAge = ageAllowsSensitive(confirmedAge)
  const effectiveBodyModel = adultAge ? bodyModel : "male"
  const nihBodyWanted = bodyMode && !eyeMode && atlasBodySource === "hra" && effectiveBodyModel !== "both"
    ? (effectiveBodyModel === "male" ? "3DPX-021022" : "3DPX-020992")
    : null
  useEffect(() => {
    // an organ specimen the user picked owns the canvas — leave it alone
    if (nihActive != null && !isWholeBodySpecimen(nihActive)) return
    // 'both' (or the core-source preference) clears whatever whole body is
    // live so the Core Atlas both-view returns
    if (nihBodyWanted == null) {
      if (nihActive != null) nihSetActive(null)
      return
    }
    if (nihActive !== nihBodyWanted) nihSetActive(nihBodyWanted)
    // the nih store's epoch makes every setActive re-render this effect; the
    // equal-id guard keeps it from looping
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nihBodyWanted, nihActive])

  // ——— the NIH specimen owns the WHOLE workspace, not just the canvas ———
  // While a public-domain specimen is live, (1) a structure selection made
  // on the atlas meshes is released (its rows, pins and reading panes would
  // describe meshes that are no longer on stage), and (2) the READING tabs
  // (2D diagram, real figures, details, clinical) follow the specimen's own
  // system, so the workspace stays coherent — a Normal Heart specimen pairs
  // with the cardiovascular diagram and figures, never with a stale body
  // overview or the previous system's gallery.
  const nihSystem: SystemId | null = useMemo(() => {
    if (nihActive == null) return null
    const group = nihModelById(nihActive)?.group
    const mapped = group != null ? NIH_SYSTEM_BY_GROUP[group] : undefined
    return mapped ?? null
    // the bundled catalog is static — the active id alone drives the mapping
     
  }, [nihActive])
  useEffect(() => {
    if (nihActive == null) return
    // release a stale atlas selection (and its :structure URL param) so the
    // reading panes fall back to the specimen's system content — the region
    // and the active view tab survive the release
    if (useViewerStore.getState().selected != null) {
      v.select(null)
      const base = bodyMode ? "/atlas/body" : eyeMode ? "/atlas/eyes" : `/atlas/${system}`
      const qs = new URLSearchParams(searchParams)
      const search = qs.toString()
      navigate(search ? `${base}?${search}` : base, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nihActive])
  /** the system whose content the reading tabs carry — the route's system,
   *  or the live NIH specimen's own system while one owns the 3D view */
  const readingSystem: SystemId | null = nihSystem ?? (eyeMode ? "nervous" : system)

  // the active view tab is the URL — validated, defaulted to the 3D model
  const tabParam = searchParams.get("tab")
  const activeTab: ViewTab = isViewTab(tabParam) ? tabParam : "model"
  // fresh-at-render view-tab identity — the tab gate's settle timer reads the
  // newest tab instead of a stale closure value
  const activeTabRef = useRef(activeTab)
  activeTabRef.current = activeTab

  // real-figure manifest (WebGL fallback + the Figures tab badge) — ONE
  // shared cached fetch for the whole atlas (DATA-08); a failure degrades to
  // an empty list and the figures pane's retry affordance re-runs the loader.
  useEffect(() => {
    let alive = true
    loadFigures().then((list) => {
      if (alive) setFigures(list ?? [])
    })
    return () => {
      alive = false
    }
  }, [])

  // ——— skeleton gates (Task 11 + the Bug 2a / Bug 3b fixes) ————
  // the tab gate covers the freshly-activated pane with its skeleton shape
  const [gateTab, setGateTab] = useState<ViewTab | null>(null)
  // the detail gate holds the structure skeleton while the camera focuses
  const [detailPhase, setDetailPhase] = useState<"loaded" | "loading">("loaded")
  // the global navigation board (Bug 3b) — one gate at a time for system /
  // region / structure / tab switches, retired by the store's minimum hold
  const navGate = useNavigationGate()

  // ——— the render-derived structure gate (Bug 2a fix) ————
  // The gated-sid ref holds the structure whose reading panes are REVEALED;
  // the phase flips DURING the render that observes the selection change, so
  // the skeleton commits in the same paint as the navigation — the new
  // InfoPanel / diagram can never paint a frame before their skeleton.
  const gatedSidRef = useRef<string | null>(v.selected)
  if (v.selected !== gatedSidRef.current) {
    if (v.selected == null) {
      // deselecting shows the empty state immediately — no gate at all
      gatedSidRef.current = null
      if (detailPhase !== "loaded") {
        setDetailPhase("loaded")
      }
    } else if (detailPhase !== "loading") {
      // a selection gates the reading panes while the camera flies to the
      // structure (450 ms in the SceneManager) and the diagram resolves
      setDetailPhase("loading")
    }
  }
  useEffect(() => {
    if (detailPhase !== "loading") {
      return
    }
    // the gate holds a minimum 300 ms — long enough to read as intentional,
    // short enough to never feel like waiting
    const timer = setTimeout(() => {
      // settle with the FRESHEST selection — a rapid re-selection re-arms
      gatedSidRef.current = useViewerStore.getState().selected
      setDetailPhase("loaded")
      // retire the global structure episode so the announcer goes quiet
      if (useNavigationStore.getState().gate.kind === "structure") {
        settleNavigation()
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [detailPhase, v.selected])

  // ——— the render-derived tab gate (Bug 2a tab half) ————
  // The gated-tab ref holds the view tab whose panes are REVEALED; URL-driven
  // activation (deep link, back/forward) flips the gate during the render
  // that observes the tab change, and Bootstrap's 'show.bs.tab' event — which
  // fires BEFORE the pane transition starts — flips it synchronously for
  // click activation (the listener effect below).
  // A FRESH workspace mount seeds the baseline WITHOUT gating: the workspace
  // skeleton just finished covering the bundle load with the same tab shapes,
  // so re-gating the first pane read as the model loading a SECOND time (the
  // "eye model is loading twice" defect — SystemSkeleton → tab gate → model).
  const gatedTabRef = useRef<ViewTab | null>(null)
  if (gatedTabRef.current == null) {
    // the first observation of a mounted workspace — record, never gate
    gatedTabRef.current = activeTab
  } else if (activeTab !== gatedTabRef.current && gateTab !== activeTab) {
    setGateTab(activeTab)
  }
  useEffect(() => {
    if (gateTab == null) {
      return
    }
    // the gate holds for 300 ms — the documented NAVIGATION_SKELETONS.tab
    // floor: long enough to read as intentional, short enough to never feel
    // like waiting
    const timer = setTimeout(() => {
      gatedTabRef.current = activeTabRef.current
      setGateTab(null)
      // retire the global tab episode so the announcer goes quiet
      if (useNavigationStore.getState().gate.kind === "tab") {
        settleNavigation()
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [gateTab])

  // ——— the system-switch loading gate (Task 11) ————
  // the bundle load is registered on the global loading store so the
  // skeleton phase, the 5000 ms watchdog and the retry affordance all come
  // from ONE board instead of ad-hoc local state
  const sysKey = LoadingKeys.system(eyeMode ? "eyes" : (system ?? "body"))
  const sysGate = useLoadGate(sysKey)
  // the minimum-hold release flag — false from every switch start until the
  // hold elapses, so the workspace skeleton can never flash
  const [holdDone, setHoldDone] = useState(false)
  // ——— the render-derived route gate (system half of Bug 3b) ————
  // settledRoute holds the route whose workspace content has been REVEALED;
  // a route change (SystemNav chip click, deep link, back/forward) flips the
  // workspace skeleton in the VERY render that observes the change — the
  // previous system's workspace can never repaint over the navigation.
  const routeKey = bodyMode ? "body" : eyeMode ? "eyes" : (system ?? "body")
  const [settledRoute, setSettledRoute] = useState<string | null>(null)
  // the data-layer loading state: the bundle entry loads AND the minimum
  // hold runs; the watchdog/fetch error phase swaps in the retryable card
  const dataLoading = sysGate.phase === "loading" || !holdDone
  // the derived skeleton phase: loading while the data layer loads OR the
  // route differs from the settled one (the first render of a navigation
  // change) — no lagging effect, so no one-frame content flash (Bug 2a)
  const loading = dataLoading || settledRoute !== routeKey
  const systemError = sysGate.phase === "error"

  // load content: one system, or every system for region browsing
  // (the skeleton holds a minimum 240 ms — long enough to read as an
  // intentional transition, short enough to never feel like waiting — and a
  // watchdog turns a hung fetch into a retryable error. The ceiling is
  // mode-aware: body mode sweeps ELEVEN bundles in parallel, which on a
  // slow link takes far longer than one system — the old flat 5 s ceiling
  // flipped honest whole-body loads into the error card; single-system
  // routes keep the tight 5 s watchdog.)
  const MIN_SYSTEM_HOLD_MS = 240
  const MAX_SYSTEM_LOAD_MS = bodyMode ? 20000 : 5000
  // the bundle-load effect's mount pass marker — the first run per mount
  // must NOT wipe the per-surface selection restore (see the pass logic below)
  const freshMountPass = useRef(true)
  useEffect(() => {
    let alive = true
    // stamp the switch start so the skeleton hold can be enforced
    const startedAt = performance.now()
    // freeze this episode's route so the settle stamps the right key even if
    // the route flips again mid-flight
    const episodeRoute = routeKey
    const store = useLoadingStore.getState()
    // register the bundle load on the global board — the watchdog flips a
    // hung fetch to the retryable error card after MAX_SYSTEM_LOAD_MS
    store.begin(sysKey, { timeoutMs: MAX_SYSTEM_LOAD_MS })
    // the FIRST pass per mount skips the selection reset — a fresh arrival
    // honors the surface-scope restore (the atlas's own remembered pick);
    // genuine in-page system switches (and every later pass) keep the full
    // "the selection does not survive a scene switch" contract
    if (freshMountPass.current) {
      freshMountPass.current = false
    } else {
      v.reset()
    }
    // mirror the switch on the global navigation board (Bug 3b) — the system
    // kind drives the shared announcement while the workspace gate holds
    beginNavigation("system", episodeRoute, NAVIGATION_SKELETONS.system.minMs)
    // re-arm the minimum hold for this switching episode
    setHoldDone(false)
    setFilter("")
    setBodyEntries(null)
    setBundle(null)
    setActiveRegion(null)
    // commit the end of the loading phase, honoring the minimum skeleton time
    const finish = () => {
      // a watchdog error that resolved late is cleared by re-entering and
      // completing the entry — succeed alone is a no-op in the error phase,
      // so the late-landing bundle must not stay stuck behind the error card
      store.begin(sysKey)
      store.succeed(sysKey)
      // retire the global system episode (announcer + navigation tracking)
      if (useNavigationStore.getState().gate.kind === "system") {
        settleNavigation()
      }
      // never flash: keep the workspace skeleton visible for the minimum hold
      const wait = Math.max(0, MIN_SYSTEM_HOLD_MS - (performance.now() - startedAt))
      window.setTimeout(() => {
        if (alive) {
          setHoldDone(true)
          // record the route whose content is live — the render that first
          // sees the data ready AND this stamp reveals the workspace
          setSettledRoute(episodeRoute)
        }
      }, wait)
    }
    if (bodyMode) {
      // the ANATOMY-ONLY sweep (the workspace-load order the user asked for):
      // skeleton → the explorer + tabs structure → the model streaming behind
      // its own loading chip. The tree needs structures, not quiz decks — the
      // anatomy-only fetch cuts the cold-cache payload from ~7.4 MB (eleven
      // anatomy + eleven quiz JSONs) to ~2.1 MB, so the workspace structure
      // reveals several times sooner, and every settled system reports
      // progress on the loading board so the watchdog forgives an honest
      // slow stream instead of flipping the retryable error card.
      let settledSystems = 0
      const total = allowedSystems.length
      Promise.all(
        allowedSystems.map((s) =>
          loadAnatomyOnly(s)
            .catch(() => null)
            .then((anatomy) => {
              // a settled system advances the sweep — the watchdog re-arms on
              // every progress event, so only a stream that truly stalls fails
              settledSystems += 1
              store.setProgress(sysKey, settledSystems / Math.max(1, total))
              return anatomy
            }),
        ),
      ).then((files) => {
        if (!alive) return
        const entries: RegionEntry[] = []
        for (const anatomy of files) {
          if (!anatomy) continue
          for (const structure of anatomy.structures) {
            entries.push({ structure, system: anatomy.system as SystemId })
          }
        }
        setBodyEntries(entries)
        finish()
      })
      return () => {
        alive = false
      }
    }
    // the Eyes study view rides the nervous bundle, filtered to the eye
    // structures the focused two-globe scene actually carries
    if (eyeMode) {
      loadSystem("nervous")
        .then((b) => {
          if (!alive) return
          setBundle(b)
          finish()
        })
        .catch(() => {
          if (!alive) {
            return
          }
          store.fail(sysKey, "content")
          setHoldDone(true)
        })
      return () => {
        alive = false
      }
    }
    if (!system) {
      finish()
      return
    }
    loadSystem(system).then((b) => {
      if (!alive) return
      setBundle(b)
      finish()
    }).catch(() => {
      // a hard fetch failure surfaces the retryable error card (Task 11)
      if (!alive) return
      store.fail(sysKey, "content")
      // release the hold so the error card replaces the skeleton promptly
      setHoldDone(true)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, bodyMode, eyeMode, sysKey, sysGate.attempt])

  // deep link / selection sync (system mode AND body mode) — the FIRST pass
  // per mount honors the surface-scope selection restore (the atlas's own
  // remembered pick): arriving without a :structure keeps it on stage; every
  // later pass keeps the full URL-sync contract (back/forward, in-page hops)
  const deepLinkSyncedRef = useRef(false)
  useEffect(() => {
    // the deep-link camera focus timer is OWNED by this effect run (NAV-06) —
    // every early return hands back the same cleanup so a swapped scene or a
    // superseded selection can never receive a stale focus flight.
    let focusTimer: number | null = null
    const clearFocusTimer = () => {
      if (focusTimer != null) {
        window.clearTimeout(focusTimer)
      }
    }
    const focusOnStructure = (sid: string) => {
      focusTimer = window.setTimeout(() => {
        // fire only into the live scene while the selection is still current.
        if (mgr.current != null && useViewerStore.getState().selected === sid) {
          mgr.current.focusOn(sid)
        }
      }, 120)
    }
    if (bodyMode) {
      if (!bodyEntries) return clearFocusTimer
      if (rawStructure && rawStructure !== v.selected) {
        // a specimen structure (an HRA node or a single-organ sid) holds its
        // selection too — the reading panes fall back to the overview while
        // the 3D highlight and label keep working
        const exists = bodyEntries.some((e) => e.structure.id === rawStructure)
          || rawStructure.startsWith("hra-") || rawStructure.startsWith("nih-") || rawStructure === "heart"
        if (exists) {
          v.select(rawStructure)
          focusOnStructure(rawStructure)
        } else {
          navigate("/atlas/body", { replace: true })
        }
      } else if (!rawStructure && v.selected != null && deepLinkSyncedRef.current) {
        // a LATER pass whose URL dropped the :structure param — deselect (the
        // mount pass is owned by the surface-scope restore, so the atlas's
        // own remembered selection survives the round trip through views)
        v.select(null)
      }
      return clearFocusTimer
    }
    if (!bundle) return clearFocusTimer
    // a system switch leaves the PREVIOUS system's bundle in state for one
    // render (the reload effect clears it in the same commit) — syncing a
    // :structure against that stale bundle would wrongly strip it from the
    // URL, so only sync once the bundle matches the route's system
    if (!eyeMode && bundle.system !== system) return clearFocusTimer
    if (eyeMode && bundle.system !== "nervous") return clearFocusTimer
    // the eye tree only carries the eye subset — a foreign sid must strip
    if (rawStructure && rawStructure !== v.selected) {
      const pool = eyeMode
        ? bundle.anatomy.structures.filter((s) => EYE_STUDY_SIDS.includes(s.id))
        : bundle.anatomy.structures
      const exists = pool.some((s) => s.id === rawStructure)
        || rawStructure.startsWith("hra-") || rawStructure.startsWith("nih-") || rawStructure === "heart"
      if (exists) {
        v.select(rawStructure)
        focusOnStructure(rawStructure)
      } else {
        navigate(eyeMode ? "/atlas/eyes" : `/atlas/${system}`, { replace: true })
      }
    } else if (!rawStructure && v.selected != null && deepLinkSyncedRef.current) {
      v.select(null)
    }
    // the mount pass has now completed — later passes keep the full sync
    // contract (an explicit deselection clears the URL param itself)
    deepLinkSyncedRef.current = true
    return clearFocusTimer
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawStructure, bundle, bodyEntries, system, eyeMode])

  // the workspace exchange key — system switches, the loading skeleton and
  // the retryable error card swap through SwitchTransition (fade out + slide
  // in from the right).
  // Computed BEFORE the effects that depend on it (the Bootstrap tab
  // activation effect re-runs when the workspace content truly mounts).
  const wsKey = systemError
    ? "ws-error"
    : loading
      ? "ws-skeleton"
      : // the eye study view owns its OWN workspace identity — sharing the
        // body route's key made the SwitchTransition treat an eyes↔body
        // hop as a same-child no-op, so the eyes pane remount choreography
        // replayed its loading pass twice on arrival
        `ws-${bodyMode ? "body" : eyeMode ? "eyes" : (system ?? "body")}${activeRegion ? "-" + activeRegion : ""}`

  /* ——— Bootstrap tab plumbing ————————————————————————————————
   * Bootstrap's data-api drives the panes (click + keyboard for free);
   * React owns the URL: every shown tab is mirrored into ?tab= so the
   * browser back button, reloads and shared links all restore the view.
   * All five panes stay mounted — Bootstrap only hides inactive ones with
   * CSS, so the 3D scene, camera and selection survive tab switches. */
  // the listener lives on the DOCUMENT, not the tablist: the tab bar only
  // mounts after `loading` clears, and a ref-based effect attached during
  // the loading placeholder would silently miss it (show/shown bubble)
  useEffect(() => {
    // 'show.bs.tab' fires BEFORE Bootstrap starts the pane transition — the
    // interception point where the tab gate commits synchronously, so the
    // skeleton overlay mounts before ANY pane content can paint (Bug 2a).
    const onShow = (e: Event) => {
      const id = (e.target as HTMLElement)?.id?.replace("atlas-tab-", "")
      if (!isViewTab(id)) return
      // flip the global navigation board first (Bug 3b) — announcement +
      // tracking — then the pane gate, both inside the event's batch
      beginNavigation("tab", id, NAVIGATION_SKELETONS.tab.minMs)
      setGateTab(id)
    }
    const onShown = (e: Event) => {
      const id = (e.target as HTMLElement)?.id?.replace("atlas-tab-", "")
      if (!isViewTab(id)) return
      setSearchParams(
        (prev) => {
          if (prev.get("tab") === id) return prev
          const next = new URLSearchParams(prev)
          next.set("tab", id)
          return next
        },
        { replace: true },
      )
    }
    document.addEventListener("show.bs.tab", onShow)
    document.addEventListener("shown.bs.tab", onShown)
    return () => {
      document.removeEventListener("show.bs.tab", onShow)
      document.removeEventListener("shown.bs.tab", onShown)
    }
  }, [setSearchParams])

  // activate the URL's tab (mount, deep link, back/forward navigation);
  // Bootstrap no-ops when the tab is already active — `loading` re-runs
  // this once the tab bar exists so deep links land on the right pane; the
  // wsKey dependency re-runs it once the workspace content ACTUALLY mounts
  // (SwitchTransition's mode="wait" defers the real tab bar ~300 ms past
  // the loading flip)
  useEffect(() => {
    const btn = tablistRef.current?.querySelector<HTMLButtonElement>(`#atlas-tab-${activeTab}`)
    if (!btn) return
    Tab.getOrCreateInstance(btn).show()
  }, [activeTab, loading, wsKey])

  const nameOf = useCallback((sid: string) => {
    // NIH 3D specimens resolve through their manifest title
    const nih = nihTitleOf(sid)
    if (nih) return nih
    const g = structureByIdGlobal(sid)
    return g ? g.structure.name.en : sid.replace(/-/g, " ")
  }, [])

  const build = useMemo(() => {
    if (bodyMode) {
      // the procedural hero composite mirrors the age-filtered real-body
      // merge — the gated meshes never render, even as the loading template.
      // confirmedAge is a REAL dep (not a stale getState() read): the gate's
      // confirmation swaps the template, and Viewer3D's real-body sweep
      // re-arms on the build change so the merged body reloads WITH the
      // reproductive system the confirmation just unlocked (the stale read
      // left the whole-body atlas without it until a manual reload).
      const adult = ageAllowsSensitive(confirmedAge)
      return () => (adult ? buildHero() : dropAgeSensitiveSids(buildHero()))
    }
    // the dedicated eye study scene — two detailed globes + the chiasm
    if (eyeMode) return () => buildEyesScene()
    const target: SystemId = system ?? "skeletal"
    return () => buildSystem(target)
  }, [system, bodyMode, eyeMode, confirmedAge])

  // fresh-at-call-time view state — structure selection must never lose the
  // active tab to a stale closure (tour stops fire right after mount, before
  // the ?tab= deep-link navigation has landed)
  const viewStateRef = useRef({ tab: activeTab })
  viewStateRef.current = { tab: activeTab }

  const selectStructure = useCallback(
    (sid: string, source?: "canvas" | "ui") => {
      // Unified selection contract (LABEL SYNC): the selection sequence is
      // IDENTICAL for every source — a left-tree row, a 3D mesh pick, a
      // diagram hotspot, a tour stop or a starter card all (1) fly the
      // camera to the structure's bounding-box framing, (2) highlight the
      // mesh family (the whole bone/organ, parts included), (3) surface the
      // floating 3D callout label anchored on the mesh family's world
      // centroid (the callout is selection-driven and independent of the
      // toolbar's LABELS switch, which owns the persistent pin pool), and
      // (4) expand + scroll the left tree to the active row and refresh the
      // reading panes.
      void source
      // ——— the canvas↔tree link (the bidirectional fix): a pick that came
      // from the 3D canvas must never land in a hidden sidebar — the rail
      // re-opens itself so the tree's narrowing + scroll + flash are
      // actually VISIBLE. Tree-driven picks keep the rail as the user left
      // it (they are already looking at it).
      if (source === "canvas" && !sidebarOpen) {
        setSidebarOpen(true)
      }
      // Flip the structure navigation gate BEFORE the selection lands
      // (Bug 2a) — the store flip and the zustand selection change commit in
      // the SAME React batch, so the skeleton paints with the content change,
      // never a frame after it.
      beginNavigation("structure", sid, NAVIGATION_SKELETONS.structure.minMs)
      // the camera focus (~450 ms) and the diagram resolution run behind the
      // gate; retire the episode through the store's minimum-hold path
      settleNavigation()
      v.select(sid)
      // the finer-grained a11y focus feed: the polite live region says WHICH
      // structure landed (not just "loading…") and the sign-language PiP
      // follows the same debounced event
      AnnounceFocus(sid, nameOf(sid))
      mgr.current?.focusOn(sid)
      // keep the region query and the active view tab, so the 3D stays
      // region-filtered while the pick survives the URL rewrite
      const qs = new URLSearchParams()
      if (activeRegion) qs.set("region", activeRegion)
      const tab = viewStateRef.current.tab
      if (tab !== "model") qs.set("tab", tab)
      const search = qs.toString()
      const base = bodyMode ? `/atlas/body/${sid}` : eyeMode ? `/atlas/eyes/${sid}` : `/atlas/${system}/${sid}`
      navigate(search ? `${base}?${search}` : base, { replace: true })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [system, bodyMode, activeRegion, sidebarOpen],
  )

  const onPick = (sid: string | null) => {
    if (sid) {
      // the pick came FROM THE 3D CANVAS — the same unified selection
      // contract as a left-tree row (zoom + highlight + callout label)
      selectStructure(sid, "canvas")
      return
    }
    // A background click (null hit) deselects (3D-09) — clear the live
    // selection and strip the deep-link param together: the sync effect only
    // re-runs on bundle/bodyEntries changes, so the URL keeps the stale
    // :structure unless this navigation removes it explicitly.
    if (v.selected == null) return
    v.select(null)
    // the deselection drops the focused callout label along with the
    // selection (the SceneManager shows the callout only while a selection
    // is live) — the region and the active tab all survive
    const qs = new URLSearchParams()
    if (activeRegion) qs.set("region", activeRegion)
    const tab = viewStateRef.current.tab
    if (tab !== "model") qs.set("tab", tab)
    const search = qs.toString()
    const base = bodyMode ? "/atlas/body" : eyeMode ? "/atlas/eyes" : `/atlas/${system}`
    navigate(search ? `${base}?${search}` : base, { replace: true })
  }

  // region filtering (body mode)
  const regionGroups = useMemo(
    () => (bodyEntries ? byRegion(bodyEntries) : null),
    [bodyEntries],
  )
  /** per-system SM-2 due counts (body mode pills) — spaced repetition made
   *  visible exactly where you study */
  const dueBySystem = useMemo(() => {
    const map: Record<string, number> = {}
    if (!bodyEntries) return map
    const today = new Date().toISOString().slice(0, 10)
    for (const e of bodyEntries) {
      const f = flashcards[e.structure.id]
      if (f && f.due <= today) map[e.system] = (map[e.system] ?? 0) + 1
    }
    return map
  }, [flashcards, bodyEntries])
  const activeStructures: RegionEntry["structure"][] = useMemo(() => {
    // the tree MIRRORS the live 3D context (LAY-09, the bidirectional layer
    // contract): every structure of a HIDDEN depth class leaves the tree the
    // SAME moment its meshes leave the canvas — hide the muscles and the
    // Muscles tier vanishes from the rail too, so the tree can never list a
    // structure the canvas refuses to render (and a hidden-layer pick can
    // never re-appear highlighted).
    const layerVisible = (s: RegionEntry["structure"]) =>
      !hiddenLayers.includes(s.layer) && !(genitalsHidden && isGenitalSid(s.id))
    if (bodyMode) {
      if (!regionGroups) return []
      const entries: RegionEntry[] = activeRegion ? regionGroups.get(activeRegion) ?? [] : (bodyEntries ?? [])
      return entries.map((e) => e.structure).filter(layerVisible)
    }
    // the eye study view carries the nervous bundle's eye subset
    if (eyeMode) {
      return (bundle?.anatomy.structures ?? []).filter((s) => EYE_STUDY_SIDS.includes(s.id) && layerVisible(s))
    }
    return (bundle?.anatomy.structures ?? []).filter(layerVisible)
  }, [bodyMode, eyeMode, regionGroups, activeRegion, bodyEntries, bundle, hiddenLayers, genitalsHidden])

  const selectedEntry: RegionEntry | null = useMemo(() => {
    if (!v.selected) return null
    if (bodyMode && bodyEntries) {
      return bodyEntries.find((e) => e.structure.id === v.selected) ?? null
    }
    if (!bundle) return null
    // the eye tree carries the nervous bundle's eye subset
    const pool = eyeMode
      ? bundle.anatomy.structures.filter((s) => EYE_STUDY_SIDS.includes(s.id))
      : bundle.anatomy.structures
    const structure = pool.find((s) => s.id === v.selected)
    return structure ? { structure, system: bundle.system } : null
  }, [v.selected, bodyMode, eyeMode, bodyEntries, bundle])

  const applyRegion = useCallback((regionId: string | null, syncUrl = true) => {
    // Flip the region navigation gate BEFORE the region filter lands (Bug 3a)
    // — the store flip, the region state change and the selection clear all
    // commit in the SAME React batch, so the RegionSkeleton paints with the
    // region change, never a frame after it (and never with NO skeleton).
    beginNavigation("region", regionId ?? "all", NAVIGATION_SKELETONS.region.minMs)
    // The region filter + camera reframe are synchronous — retire the
    // episode through the store's minimum-hold path (300 ms) so the gate
    // covers the exchange, then it cross-fades out (300 ms).
    settleNavigation()
    setActiveRegion(regionId)
    v.select(null)
    if (syncUrl) {
      // the region lives in the URL (?region=…) — region views are deep-
      // linkable, shareable and survive a reload; the active tab survives too
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (regionId) next.set("region", regionId)
          else next.delete("region")
          return next
        },
        { replace: true },
      )
    }
    if (regionId == null) {
      mgr.current?.setRegionFilter(null)
      return
    }
    const region = REGIONS.find((r) => r.id === regionId)
    if (!region || !regionGroups) return
    const sids = new Set((regionGroups.get(regionId) ?? []).map((e) => e.structure.id))
    mgr.current?.setRegionFilter(sids)
  }, [regionGroups, v, setSearchParams])

  // ——— the region filter follows the manager (the bidirectional heal) ———
  // A region card clicked while the 3D manager was still mounting (or while
  // the real-mesh upgrade was in flight) used to lose its 3D half:
  // applyRegion's one-shot setRegionFilter hit a null manager and the tree
  // narrowed alone — the canvas kept showing the whole body. Re-applying the
  // LIVE region whenever the manager attaches or the pools land heals both
  // races; the equal-set guard keeps a selection made in between intact
  // (the explorer page has run the same heal since its category filter
  // landed).
  useEffect(() => {
    const m = mgr.current
    if (m == null || activeRegion == null || !regionGroups) return
    const sids = new Set((regionGroups.get(activeRegion) ?? []).map((e) => e.structure.id))
    if (sids.size === 0) return
    const live = m.getRegionFilter()
    if (live != null && live.size === sids.size && [...sids].every((sid) => live.has(sid))) return
    m.setRegionFilter(sids)
  }, [activeRegion, regionGroups, mgrVersion])

  // restore the region from the URL once the body bundle is loaded (deep
  // link / reload) — the study-tool params (?study=/?case=/?tour=1/?path=1)
  // never reach this far: the render-phase redirect below carries them to
  // the Overview tab before the workspace resolves
  useEffect(() => {
    if (!bodyMode || !bodyEntries || !regionGroups) return
    const qRegion = searchParams.get("region")
    if (qRegion && qRegion !== activeRegion) {
      if (REGIONS.some((r) => r.id === qRegion)) applyRegion(qRegion, false)
    } else if (!qRegion && activeRegion) {
      applyRegion(null, false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, bodyEntries, regionGroups, bodyMode])

  // ---------- render ----------
  if (!bodyMode && !eyeMode && !system) {
    return <Navigate to="/atlas/body" replace />
  }

  // ——— the legacy study-deep-link redirect (STUDY-TAB): the study tools
  // live on the Overview tab now, beside its own live 3D body — a stale
  // ?study=… / ?case=… / ?tour=1 / ?path=1 link that still points at the
  // atlas bounces there so every link ever shared keeps opening the tool
  // it named (a ?study=read link that carried a :structure keeps the
  // structure by mapping it onto the Overview's ?read= param)
  if (redirectTool != null || caseParam != null || legacyToolParam != null) {
    const qs = new URLSearchParams()
    if (redirectTool != null) qs.set("study", redirectTool)
    const readSid =
      searchParams.get("read") ??
      (redirectTool === "read" && rawStructure ? rawStructure : null)
    if (readSid != null) qs.set("read", readSid)
    if (caseParam != null) qs.set("case", caseParam)
    const search = qs.toString()
    return <Navigate to={search ? `/overview?${search}` : "/overview"} replace />
  }

  const systemFigures = readingSystem ? figures.filter((f) => f.systems?.includes(readingSystem)) : []
  const selectedStructure = selectedEntry?.structure ?? null

  // the 3D model load gate this workspace streams — the SAME chip the
  // explorer's top bar carries renders it in the header below, so the atlas
  // reports its model load with the identical live behavior (spinner +
  // streamed percentage + retry). The eye study view carries no real mesh
  // (its detailed globes build procedurally), so no chip renders there.
  const modelLoadKey =
    nihActive != null
      ? LoadingKeys.model3d(`nih-${nihActive}`)
      : bodyMode
        ? LoadingKeys.model3d("body")
        : eyeMode || system == null
          ? null
          : LoadingKeys.model3d(system)

  const title = bodyMode
    ? (activeRegion
      ? t(`atlas.region.${activeRegion}.label`, { defaultValue: REGIONS.find((r) => r.id === activeRegion)?.label ?? activeRegion })
      : t("atlas.bodyTitle"))
    : eyeMode
      ? t("atlas.eyesTitle")
      : (system ?? "").replace(/-/g, " ")

  const shownCount = loading || systemError
    ? 0
    : activeStructures.length

  // the labels contract for the 3D viewer: NO override is passed — the
  // toolbar LABELS switch always drives the persistent pin pool, and the
  // selection callout label is independent inside the SceneManager (a live
  // selection always carries its floating callout, so clicking a part names
  // it even with labels OFF, and toggling LABELS always shows/hides the pool
  // — the dead-toggle-while-selected defect).

  // the 3D model pane keeps a definite viewport-derived height so the WebGL
  // canvas always has a large, stable render surface (a canvas without a
  // definite height collapses to zero); the height is sized for the canvas
  // PLUS the control bar that now sits beneath it; every reading pane grows
  // naturally and the PAGE owns the vertical scrollbar instead (Task 1)
  const modelPaneHeight = "lg:h-[max(42rem,calc(100vh-13rem))]"

  return (
    <section className="mx-auto max-w-[112rem] px-4 py-6 sm:px-6">
      {/* ——— header: location line + title + the universal print control ——— */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4">
        <div className="min-w-0">
          <AtlasBreadcrumbs system={eyeMode ? "eyes" : system} structureName={selectedStructure?.name.en ?? null} />
          <h1 className="flex flex-wrap items-center gap-3 pt-1 text-3xl font-black capitalize tracking-tight">
            {title}
            {/* structure-count badge — skeletons while the system resolves */}
            {loading || systemError ? (
              <SkeletonBlock className="h-6 w-28 self-center rounded-full" aria-hidden />
            ) : (
              <span
                className="badge rounded-pill text-bg-primary self-center px-2.5 py-1 text-[0.6875rem]"
                style={{ lineHeight: 1.4 }}
              >
                {shownCount} {t("common.structures")}
              </span>
            )}
            {/* the model-load chip — the SAME live 3D loading readout the
                explorer's top bar carries (spinner + streamed % + retry);
                one shared component, one loading behavior for every 3D surface */}
            {modelLoadKey != null && <ModelLoadChip loadKey={modelLoadKey} className="h-8 px-2.5" />}
          </h1>
          <p className="pt-1 text-sm text-ink-soft">
            {bodyMode ? t("atlas.bodyHint") : t("atlas.pageHint")}
          </p>
        </div>
      </div>

      {/* ——— the global navigation announcer (Bug 3b) — one sr-only live
          region for system / region / structure / tab navigation episodes ——— */}
      <NavigationAnnouncer />

      {/* ——— persistent system navigation (every mode) ——— */}
      <div className="pb-4">
        <SystemNav activeSystem={eyeMode ? "eyes" : system} dueCounts={dueBySystem} />
      </div>

      {/* ——— region cards (body mode) — fade in once the body bundle lands;
          the relative wrapper carries the region-cards gate overlay (SKL-13)
          so the live cards are COVERED — not stacked under the workspace
          gate's skeleton pill row — while a region episode holds ——— */}
      {bodyMode && !loading && !systemError && (
        <div className="relative pb-4">
          <FadeIn
            className="grid grid-cols-3 gap-2.5 sm:grid-cols-5 lg:grid-cols-9"
            role="group"
            aria-label={t("atlas.regionsLabel")}
          >
          {/* All — the whole body */}
          <button
            onClick={() => applyRegion(null)}
            aria-pressed={activeRegion == null}
            className={cn(
              "group grid gap-1.5 rounded-2xl border p-2.5 text-center transition-all",
              activeRegion == null
                ? "border-primary bg-primary-soft shadow-sm"
                : "border-line bg-surface hover:border-primary/60",
            )}
          >
            <BodySilhouette
              highlight={["head", "chest", "abdomen", "pelvis", "armL", "armR", "legL", "legR"]}
              className="mx-auto h-16"
            />
            <span className={cn("text-[0.6875rem] font-black", activeRegion == null ? "text-[color:color-mix(in_srgb,var(--primary)_55%,var(--ink))]" : "text-ink")}>
              {t("atlas.regionAll")}
            </span>
            <span className="text-[0.5625rem] font-bold text-ink-faint">{bodyEntries?.length ?? 0}</span>
          </button>
          {REGIONS.map((r) => {
            const count = regionGroups?.get(r.id)?.length ?? 0
            const active = activeRegion === r.id
            return (
              <button
                key={r.id}
                onClick={() => applyRegion(r.id)}
                aria-pressed={active}
                title={t(`atlas.region.${r.id}.blurb`, { defaultValue: r.blurb })}
                className={cn(
                  "group grid gap-1.5 rounded-2xl border p-2.5 text-center transition-all",
                  active
                    ? "border-primary bg-primary-soft shadow-sm"
                    : "border-line bg-surface hover:border-primary/60",
                )}
              >
                <BodySilhouette highlight={r.silhouette} className="mx-auto h-16 opacity-80" />
                <span className={cn("text-[0.6875rem] font-black leading-tight", active ? "text-primary" : "text-ink")}>
                  {t(`atlas.region.${r.id}.label`, { defaultValue: r.label })}
                </span>
                <span className="text-[0.5625rem] font-bold text-ink-faint">{count}</span>
              </button>
            )
          })}
          </FadeIn>
          {/* the region-cards half of the region gate (SKL-13) — skeleton card
              shapes cover the live row while the region episode holds */}
          <RegionCardsGate active={navGate.kind === "region"} />
        </div>
      )}

      {/* ——— workspace: persistent structure sidebar + tabbed main ———
       *  System switches and the loading skeleton exchange through the
       *  SwitchTransition: the outgoing workspace fades out while sliding
       *  left, the incoming one slides in from the right (Task 13). */}
      {/* The relative wrapper pins the region-switch gate overlay (Bug 3a)
       *  over the WHOLE workspace — tree + viewer — while a region filter and
       *  the camera reframe settle. */}
      <div className="relative">
      <SwitchTransition
        swapKey={wsKey}
        direction="right"
        className={cn(
          "grid grid-cols-[minmax(0,1fr)] items-start gap-4",
          sidebarOpen && activeTab === "model" ? "lg:grid-cols-[17.5rem_minmax(0,1fr)]" : "lg:grid-cols-[minmax(0,1fr)]",
        )}
      >
        {systemError ? (
          // the retryable error card — the watchdog or a failed fetch lands
          // here; retry re-runs the bundle load through the loading store
          <AtlasLoadError onRetry={sysGate.retry} />
        ) : loading ? (
          <SystemSkeleton tab={activeTab} sidebarOpen={sidebarOpen && activeTab === "model"} />
        ) : (
          <>
        {/* left sidebar — the structure tree (collapsible; open on lg+ by
            default, a full-width block on mobile where it stacks below).
            THE 3D MODEL TAB ONLY: the Explorer rail is the atlas view's
            navigation instrument — on the four reading tabs (2D diagram, real
            figures, details, clinical) it has no job, so it steps aside and
            the reading pane takes the full width.
            On lg+ the sidebar is sticky with its OWN intentional internal
            scrolling (the tree is the one component allowed to own a
            scrollbar — Task 1) while the page scrolls past it naturally. */}
        {activeTab === "model" && (
        <aside
          id="atlas-sidebar"
          aria-label={t("atlas.sidebar.title")}
          className={cn(
            "flex min-h-0 min-w-0 flex-col gap-2 max-lg:order-2 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]",
            !sidebarOpen && "hidden",
          )}
        >
          {/* card header — explorer title + the collapse toggle */}
          <div className="card">
            <div className="card-body d-flex align-items-center justify-content-between gap-2 py-2">
              <span className="d-flex min-w-0 items-center gap-2 text-xs font-black uppercase tracking-wider text-ink-soft">
                <ListTree className="size-4 shrink-0 text-primary" aria-hidden />
                <span className="truncate">{t("atlas.sidebar.title")}</span>
              </span>
              <span className="d-flex shrink-0 items-center gap-1.5">
                {/* the bookmarks collection now lives in the global top bar,
                    right beside the search — reachable from every view */}
                <button
                  type="button"
                  className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                  onClick={() => setSidebarOpen(false)}
                  aria-controls="atlas-sidebar"
                  aria-expanded={sidebarOpen}
                  title={t("atlas.sidebar.hide")}
                >
                  <PanelLeftClose className="size-4 shrink-0" aria-hidden />
                  <span className="d-none d-xl-inline">{t("atlas.sidebar.hide")}</span>
                </button>
              </span>
            </div>
          </div>
          {/* an NIH 3D specimen owns the canvas — the atlas tree has no
              meshes for it, so the rail explains the swap instead of listing
              structures whose rows can never highlight (the cleared list) */}
          {nihActive != null ? (
            <div className="card">
              <div className="card-body grid content-start gap-3 p-4">
                <span className="d-inline-flex items-center gap-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                  <Boxes className="size-4 shrink-0 text-primary" aria-hidden />
                  {t("atlas.sidebar.specimenTitle")}
                </span>
                <p className="mb-0 text-sm leading-relaxed text-ink-soft">
                  {t("atlas.sidebar.specimenNote", { name: nihName ?? nihActive })}
                </p>
                <button
                  type="button"
                  className="btn btn-soft d-inline-flex align-items-center justify-content-center gap-2"
                  onClick={() => { useThemeStore.getState().setPref("atlasBodySource", "core"); nihSetActive(null) }}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  {t("atlas.source.backToAtlas")}
                </button>
              </div>
            </div>
          ) : (
          <StructureList
            structures={activeStructures}
            selected={v.selected}
            onSelect={selectStructure}
            nameFilter={filter}
            onFilter={setFilter}
            filterRef={filterRef}
            sort={sort}
            onSort={setSort}
            heading={
              bodyMode
                ? activeRegion
                  ? `${t(`atlas.region.${activeRegion}.label`, { defaultValue: REGIONS.find((r) => r.id === activeRegion)?.label ?? "" })} · ${activeStructures.length}`
                  : t("atlas.bodyAllStructures")
                : undefined
            }
            scopeChip={
              activeRegion
                ? {
                    label: `${t(`atlas.region.${activeRegion}.label`, { defaultValue: REGIONS.find((r) => r.id === activeRegion)?.label ?? "" })} · ${activeStructures.length}`,
                    actionLabel: t("atlas.regionShowAll"),
                    // widening the region scope walks BOTH the canvas and the
                    // tree back to the whole body — one context, one click
                    onClear: () => applyRegion(null),
                  }
                : hiddenLayers.length > 0
                  ? {
                      // the layer-scope chip: the tree is narrowed BY the
                      // toolbar's hidden depth classes exactly like the canvas
                      // is — the chip explains it and restores all layers
                      label: t("atlas.listLayerScoped", { count: hiddenLayers.length }),
                      actionLabel: t("atlas.layers.showAll"),
                      onClear: () => useViewerStore.getState().clearHiddenLayers(),
                    }
                  : undefined
            }
            className="min-h-0 max-h-[32rem] flex-1 lg:max-h-none"
          />
          )}
        </aside>
        )}

        {/* main — the five view tabs. The column keeps min-w-0 so the grid
            can never squeeze it under usable width. The 3D model pane keeps
            the definite viewport height (a WebGL canvas needs one); the four
            reading panes grow to their natural content height so the PAGE
            scrolls — no inner pane scrollbars (Task 1). */}
        <div className="flex min-w-0 flex-col gap-3">
          {/* tab bar row — view tabs + the sidebar toggle (always visible
              while the sidebar is collapsed, so it can always come back) */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-0 flex-1 lg:flex-initial">
              <ul
                ref={tablistRef}
                className="nav nav-tabs al-atlas-viewtabs min-w-0"
                role="tablist"
                aria-label={t("atlas.tabs.label")}
              >
                {TAB_META.map(({ id, icon: Icon }) => (
                  <li className="nav-item" key={id} role="presentation">
                    <button
                      type="button"
                      id={`atlas-tab-${id}`}
                      className={cn("nav-link", activeTab === id && "active")}
                      data-bs-toggle="tab"
                      data-bs-target={`#atlas-pane-${id}`}
                      role="tab"
                      aria-controls={`atlas-pane-${id}`}
                      aria-selected={activeTab === id}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden />
                      {t(`atlas.tabs.${id}`)}
                      {id === "figures" && systemFigures.length > 0 && (
                        <span className="badge rounded-pill bg-primary-soft text-primary ms-1">
                          {systemFigures.length}
                        </span>
                      )}
                      {/* the sliding underline glides between tabs (Task 13) */}
                      {activeTab === id && <TabIndicator />}
                    </button>
                  </li>
                ))}
              </ul>
              {/* mobile-only fade — hints the tab strip scrolls sideways */}
              <span aria-hidden className="al-scrollfade lg:hidden" />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {/* the study-tools launcher — the tools live on the Overview tab
                  now, beside their own live 3D body; the cross-feature jump
                  opens in a new tab so the atlas place survives (NEW-TAB-01) */}
              <button
                type="button"
                className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5 whitespace-nowrap"
                onClick={() =>
                  openRouteNewTab('/overview') || navigate('/overview')
                }
              >
                <Compass className="size-4 shrink-0" aria-hidden />
                {t("atlas.study.picker")}
              </button>
              {!sidebarOpen && activeTab === "model" && (
                <button
                  type="button"
                  className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                  onClick={() => setSidebarOpen(true)}
                  aria-controls="atlas-sidebar"
                  aria-expanded={sidebarOpen}
                >
                  <PanelLeftOpen className="size-4 shrink-0" aria-hidden />
                  {t("atlas.sidebar.show")}
                </button>
              )}
            </div>
          </div>

          {/* the panes — the three view panes all stay mounted (Bootstrap hides
              the inactive ones). Only the 3D model pane owns a definite
              height (its canvas needs one); the reading panes size to their
              content and the page naturally scrolls. */}
          <div className="grid min-w-0 flex-1 grid-cols-1 items-stretch gap-3">
          <div className="tab-content d-flex flex-column flex-1 relative min-w-0">
            {/* ——— 3D model ——— */}
            <div
              className={cn(
                "tab-pane fade al-atlas-tabpane al-atlas-tabpane-3d relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card",
                "h-[540px] sm:h-[620px]",
                modelPaneHeight,
                activeTab === "model" && "active show",
              )}
              id="atlas-pane-model"
              role="tabpanel"
              aria-labelledby="atlas-tab-model"
              aria-busy={gateTab === "model"}
            >
              {/* the canvas stage owns the flexible upper area — the control
                  panel lives BELOW it in the flow, not overlaid on the model,
                  so nothing ever covers the anatomy */}
              <div className="relative min-h-0 flex-1">
                {/* the tab-activation skeleton gate — shimmer over the stage */}
                <TabGateOverlay active={gateTab === "model"} skeleton={<TabSkeleton tab="model" />} />
                <Viewer3D
                  build={build}
                  nameOf={nameOf}
                  onPick={onPick}
                  onReady={(m) => {
                    mgr.current = m
                    setMgrVersion((n) => n + 1)
                    // shareable deep links may carry a camera preset
                    // (?view=front|back|left|right|superior|inferior) — apply
                    // it once, on the first mount of the viewer
                    const cam = searchParams.get("view")
                    const preset = cam == null ? null : (
                      cam === "front" || cam === "anterior" ? "anterior"
                        : cam === "back" || cam === "posterior" ? "posterior"
                          : cam === "left" ? "left"
                            : cam === "right" ? "right"
                              : cam === "superior" ? "superior"
                                : cam === "inferior" ? "inferior"
                                  : null
                    )
                    if (preset) {
                      // let the initial scene settle first, then fly
                      window.setTimeout(() => mgr.current?.setViewPreset(preset), 600)
                    }
                  }}
                  className="h-full w-full"
                  fallbackDiagram={eyeMode ? "eye-optics" : system ? FALLBACK_DIAGRAM[system] : undefined}
                  fallbackFigure={systemFigures[0]}
                  realFor={bodyMode || eyeMode ? undefined : (system ?? undefined)}
                  realBody={bodyMode || undefined}
                  nih
                />
                {/* the atlas 3D overlay extensions (SURG-01 / FETAL-3D /
                    VAR-01 / LYMPH-MAP) attach to the manager's extra group —
                    no canvas of their own, only the sr-only status line */}
                <AtlasExtensionLayer
                  mgr={mgr.current}
                  system={eyeMode ? null : system}
                />
                {/* CN-TRACE: the cranial-nerve tracer panel floats over the
                    model pane while open */}
                <CranialNerveTracer
                  manager={mgr.current}
                  open={cnTracerOpen}
                  onClose={() => setCnTracerOpen(false)}
                  system={system}
                />
                {/* the NIH 3D specimen badge — while a public-domain NIH model
                    owns the canvas, its provenance rides on top with a one-tap
                    return to the atlas meshes */}
                {nihActive != null && (
                  <span className="absolute left-3 top-3 z-10 d-inline-flex max-w-[min(24rem,80%)] items-center gap-1.5 rounded-full border border-primary/40 bg-surface/90 px-3 py-1 text-xs font-bold text-ink shadow-card backdrop-blur-sm">
                    <Boxes className="size-3.5 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0 truncate">
                      NIH 3D · {nihName ?? nihActive}
                    </span>
                    <button
                      type="button"
                      onClick={() => { useThemeStore.getState().setPref("atlasBodySource", "core"); nihSetActive(null) }}
                      className="ml-1 shrink-0 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-bold text-primary-ink transition-transform hover:scale-105"
                    >
                      {t("atlas.source.backToAtlas")}
                    </button>
                  </span>
                )}
                {v.clip < 0.98 && (
                  <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-ink/85 px-3 py-1 text-xs font-bold text-bg">
                    {t("atlas.cutActive")}
                  </span>
                )}
                {/* subtle, dismissible mouse-control hints over the canvas —
                    the chip rides the TOP edge now (the bottom corner belongs
                    to the model pane's content) */}
                <MouseHints />
              </div>
              {/* the viewer control panel — a solid bar BENEATH the live
                  preview (it used to float over the canvas bottom, hiding the
                  pelvis and legs behind wrapped chip rows); full width, wraps
                  its cells on narrow screens */}
              <div className="shrink-0 border-t border-line bg-surface/92 p-2 backdrop-blur-md">
                <AtlasControls
                  key={mgrVersion}
                  manager={mgr.current}
                  system={eyeMode ? null : system}
                  onScreenshot={() => toast.success(t("atlas.shotDone"))}
                  onOpenCnTracer={() => setCnTracerOpen(true)}
                  onToggleLayerOverride={(layer) => {
                    const viewer = useViewerStore.getState()
                    // hiding a depth class that carries the live selection
                    // dismisses the highlight with it (EXP-12, the
                    // hide-also-deselects contract) — the deselection follows
                    // the background-click contract so the :structure deep
                    // link can never resurrect it
                    if (
                      !viewer.hiddenLayers.includes(layer) &&
                      viewer.selected != null &&
                      selectedStructure?.layer === layer
                    ) {
                      onPick(null)
                    }
                    viewer.toggleLayer(layer)
                  }}
                />
              </div>
            </div>

            {/* ——— 2D diagram (tabbable — arrow keys scroll the artwork) ——— */}
            <div
              className={cn(
                "tab-pane fade al-atlas-tabpane relative flex-1",
                activeTab === "diagram" && "active show",
              )}
              id="atlas-pane-diagram"
              role="tabpanel"
              tabIndex={0}
              aria-labelledby="atlas-tab-diagram"
              aria-busy={gateTab === "diagram" || detailPhase === "loading"}
            >
              {/* the tab-activation skeleton gate — shimmer over the pane */}
              <TabGateOverlay active={gateTab === "diagram"} skeleton={<TabSkeleton tab="diagram" />} />
              {/* the stage column — natural flow: the diagram renders at its
                  computed dynamic height (aspect-driven) and the PAGE scrolls
                  when the artwork is taller than the viewport (Task 1/2).
                  The pane keeps its min-height so the layout never collapses;
                  the loading transition itself belongs to RealDiagramViewer's
                  internal SkeletonGate, which re-begins on every sid change
                  and shows a proper skeleton immediately (SKL-05) — no
                  transparent empty hole above it. */}
              <div className="flex min-h-[440px] flex-col p-3">
                {selectedStructure ? (
                  <RealDiagramViewer
                    sid={v.selected}
                    system={readingSystem ?? undefined}
                    legacyKey={selectedStructure.diagram}
                    sex={bodyModel}
                    onHotspotClick={selectStructure}
                    className="w-full min-w-0"
                  />
                ) : readingSystem ? (
                  <RealDiagramViewer
                    system={readingSystem}
                    legacyKey={eyeMode ? "eye-optics" : undefined}
                    sex={bodyModel}
                    onHotspotClick={selectStructure}
                    className="w-full min-w-0"
                  />
                ) : (
                  // body mode, nothing selected — the whole-body overview
                  // diagram with a pick hint above it, so the tab never sits empty
                  <div className="grid content-start gap-2">
                    <p className="m-0 text-sm text-ink-soft">{t("atlas.bodyDiagram.hint")}</p>
                    <RealDiagramViewer
                      legacyKey="skeleton-whole"
                      title={t("atlas.bodyDiagram.title")}
                      sex={bodyModel}
                      onHotspotClick={selectStructure}
                      className="w-full min-w-0"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* ——— real figures (tabbable — arrow keys scroll the card grid) ——— */}
            <div
              className={cn(
                "tab-pane fade al-atlas-tabpane relative flex-1",
                activeTab === "figures" && "active show",
              )}
              id="atlas-pane-figures"
              role="tabpanel"
              tabIndex={0}
              aria-labelledby="atlas-tab-figures"
              aria-busy={gateTab === "figures"}
            >
              {/* the tab-activation skeleton gate — shimmer over the pane */}
              <TabGateOverlay active={gateTab === "figures"} skeleton={<TabSkeleton tab="figures" />} />
              {readingSystem ? (
                <div className="al-atlas-reading p-3 sm:p-4">
                  <FiguresPanel system={readingSystem} />
                  {/* the comparative anatomy study table (the systems with an
                      authored entry) + the surgical procedure step-through */}
                  <ComparativePanel system={readingSystem} className="pt-6" />
                  <SurgicalGuidesPanel className="pt-6" />
                </div>
              ) : (
                // body mode with no specimen — the all-systems gallery: every
                // figure grouped by system with section headers, so the tab
                // carries real content before any system is picked
                <div className="al-atlas-reading p-3 sm:p-4">
                  <FiguresPanel system="all" />
                </div>
              )}
            </div>

            {/* the floating selection card — pinned over the ACTIVE pane's
                top-right corner on every tab (model, diagram, figures alike):
                the structure's name, latin, system, summary, bookmark and
                research cluster, with the reading action opening the full
                card on the Overview tab (ATLAS-CARD) */}
            {selectedStructure && nihActive == null && (
              <AtlasSelectionCard
                structure={selectedStructure}
                system={selectedEntry?.system ?? readingSystem ?? system ?? "skeletal"}
                onClear={() => onPick(null)}
                onOpenDetails={() =>
                  openRouteNewTab(`/overview?read=${selectedStructure.id}`)
                }
              />
            )}
          </div>
          </div>
        </div>
          </>
        )}
      </SwitchTransition>
      {/* ——— the region-switch gate (Bug 3a) — the RegionSkeleton covering the
          whole workspace (tree + viewer + pills shapes) while the region
          filter and the camera reframe settle, cross-fading out (300 ms)
          once the navigation gate settles. ——— */}
      <RegionGateOverlay active={navGate.kind === "region"} sidebarOpen={sidebarOpen} />
      </div>
    </section>
  )
}
