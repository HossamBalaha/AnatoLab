import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import i18n from 'i18next'
import { useSearchParams } from "react-router-dom"
import { LinkNewTab } from "@/components/common/LinkNewTab"
import { toast } from "sonner"
import {
  Bone, Bookmark, Brain, ChevronsDownUp, ChevronsUpDown, ChevronDown, ChevronLeft, ChevronRight,
  Crosshair, Eye, EyeOff, Expand, Focus, Layers, Link2, ListTree, Maximize2, Minimize2,
  PanelLeftClose, RotateCcw, Search, Sparkles, X,
} from "lucide-react"
import { Viewer3D } from "@/components/common/Viewer3D"
import { BodyModelCell, LayersCell } from "@/features/atlas/components/AtlasControls"
import { buildTierPlan, type TierNode } from "@/features/atlas/components/StructureList"
import { AskAiMenu, SearchOnlineMenu } from "@/components/common/ResearchMenu"
import { ModelLoadChip } from "@/components/common/ModelLoadChip"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { SYSTEM_ICONS } from "@/features/atlas/components/SystemNav"
import { REGIONS } from "@/features/atlas/regions"
import { loadSystem } from "@/content/loader"
import { SYSTEMS, cn, whenPageSettled, type SystemId } from "@/lib/utils"
import { prefetchRealBody } from "@/three/loaders/bodyparts"
import { buildHero, buildSystem } from "@/three/registry"
import { dropAgeSensitiveSids } from "@/three/sensitiveFilter"
import { ageAllowsSensitive, systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore } from "@/stores/progress"
import { LoadingKeys } from "@/stores/LoadingStore"
import { useViewerStore, useSurfaceScope, LAYER_NAMES } from "@/stores/viewer"
import { isGenitalSid } from "@/three/sex"
import { MouseHints } from "@/components/common/MouseHints"
import type { Structure } from "@/types/content"
import type { SceneManager } from "@/three/scene/SceneManager"

/**
 * ExplorerPage — the fullscreen, chrome-free 3D anatomy studio: one
 * whole-body real-mesh stage and a hierarchical "Build the body" structure
 * tree that assembles the figure layer by layer.
 *
 * THE TREE (the hierarchical layering system): four main headings — the
 * anatomy's own assembly order, deep to superficial (Skeleton → Deep organs
 * → Muscles → Skin & surface). Under each heading the subheadings cascade
 * to the deepest structural levels: the single-system layers group their
 * structures by body region (Skeleton → Head & Neck → the skull bones →
 * the parts of each bone), the organ layer groups by organ system. Every
 * node of the tree — full structures, inner parts and inner-inner parts
 * alike — carries its own eye toggle, so the model is sculpted piece by
 * piece (hide the pelvis, show one muscle, add the skin back) and the
 * "build to here" control on each layer heading assembles every layer up to
 * and including it in one click.
 *
 * Everything stays bidirectionally connected: clicking a 3D organ selects
 * it, expands its branch of the tree, glides its row into view and opens
 * the details card; clicking a tree row flies the camera onto the organ.
 */

/** The parse of the ?cat= URL param — a SYSTEM deep link (the focused
 *  system model swap); the region cards left the rail with the categories
 *  panel, so region deep links resolve to the whole-body studio. */
function parseSystemCat(raw: string | null): SystemId | null {
  if (raw == null) return null
  const [kind, id] = raw.split(":")
  if (kind === "system" && SYSTEMS.includes(id as SystemId)) return id as SystemId
  return null
}

/** One build layer of the "Build the body" system — the ordered dissection
 *  layer the whole body is assembled from, each carrying the systems that
 *  build it (skeleton first, then the organs, then the muscles wrapping
 *  them, then the skin sealing the figure). */
interface BuildStep {
  id: string
  labelKey: string
  icon: typeof Bone
  systems: SystemId[]
}

/** The ordered build ladder — anatomy's own assembly order, deep to
 *  superficial: skeleton → deep organs → muscles → skin. */
const BUILD_STEPS: BuildStep[] = [
  {
    id: "skeleton",
    labelKey: "explorer.buildSkeleton",
    icon: Bone,
    systems: ["skeletal"],
  },
  {
    id: "organs",
    labelKey: "explorer.buildOrgans",
    icon: Brain,
    // the reproductive system rides the organ layer too (age-gated by the
    // entry filter): its meshes, the male-tract supplement and the female
    // supplement (uterus, tubes, ovaries, vagina, vulva, mammary glands)
    // ALL live on the whole-body stage — without their rows here, a
    // "hide everything" pass left those parts standing alone on the canvas
    // (the "some parts are still remaining" defect)
    systems: ["cardiovascular", "respiratory", "digestive", "urinary", "endocrine", "lymphatic", "nervous", "reproductive"],
  },
  {
    id: "muscles",
    labelKey: "explorer.buildMuscles",
    icon: Sparkles,
    systems: ["muscular"],
  },
  {
    id: "skin",
    labelKey: "explorer.buildSkin",
    icon: Layers,
    systems: ["integumentary"],
  },
]

/** One entry of the flat structure pool — a structure plus its system. */
interface PoolEntry {
  structure: Structure
  system: SystemId
}

/** The hierarchical tree node vocabulary of the Build-the-Body rail:
 *  a layer heading, a subheading group (a region or an organ system), a
 *  part-of family (a parent structure with its inner parts), or a plain
 *  selectable structure row. */
type BuildNode =
  | { kind: "layer"; key: string; step: BuildStep; children: BuildNode[] }
  | { kind: "group"; key: string; label: string; system: SystemId | null; children: BuildNode[] }
  | { kind: "family"; key: string; parent: Structure; system: SystemId; children: BuildNode[] }
  | { kind: "row"; sid: string; s: Structure; system: SystemId }

/** The region card a structure belongs to (the REGIONS includes match). */
function regionCardOf(structure: Structure): string | null {
  const region = REGIONS.find((r) => r.includes.includes(structure.region))
  return region?.id ?? null
}

/** The display label of a region card id — I18N-REGION: the label reads
 *  the active UI language through the atlas.region.<id>.label keys, with
 *  the authored English label as the fallback so nothing regresses. */
function regionLabelOf(regionId: string): string {
  const region = REGIONS.find((r) => r.id === regionId)
  if (region == null) return regionId
  return i18n.t(`atlas.region.${region.id}.label`, { defaultValue: region.label })
}

/** Map a tier plan (the partOf family plan) onto build nodes. */
function tierPlanToNodes(plan: TierNode[], system: SystemId, prefix: string): BuildNode[] {
  return plan.map((node) => {
    if (node.kind === "row") {
      return { kind: "row", sid: node.s.id, s: node.s, system } satisfies BuildNode
    }
    return {
      kind: "family",
      key: `${prefix}:${node.parent.id}`,
      parent: node.parent,
      system,
      children: tierPlanToNodes(node.children, system, `${prefix}:${node.parent.id}`),
    } satisfies BuildNode
  })
}

/** Build the whole hierarchical tree from the flat structure pool. */
function buildTree(pool: PoolEntry[], layerKey: string): BuildNode[] {
  const layerNodes: BuildNode[] = []
  for (const step of BUILD_STEPS) {
    // The layer's own structures, age-gated to the systems it declares.
    const entries = pool.filter((e) => step.systems.includes(e.system))
    let children: BuildNode[] = []
    if (step.systems.length === 1) {
      // A single-system layer (skeleton, muscles, skin) groups by body region.
      const byRegion = new Map<string, PoolEntry[]>()
      for (const entry of entries) {
        const card = regionCardOf(entry.structure)
        const key = card ?? "other"
        const arr = byRegion.get(key) ?? []
        arr.push(entry)
        byRegion.set(key, arr)
      }
      // The region subheadings in the canonical REGIONS order, then stragglers.
      const orderedIds = REGIONS.map((r) => r.id).filter((id) => byRegion.has(id))
      const extraIds = Array.from(byRegion.keys()).filter((id) => !orderedIds.includes(id)).sort()
      children = [...orderedIds, ...extraIds].map((regionId) => {
        const regionEntries = byRegion.get(regionId) ?? []
        const groupKey = `${layerKey}:${step.id}:r:${regionId}`
        const plan = buildTierPlan(regionEntries.map((e) => e.structure), groupKey)
        return {
          kind: "group",
          key: groupKey,
          label: regionId === "other" ? "Other" : regionLabelOf(regionId),
          system: step.systems[0] ?? null,
          children: tierPlanToNodes(plan, step.systems[0] ?? "skeletal", groupKey),
        } satisfies BuildNode
      })
    } else {
      // The multi-system organ layer groups by organ system.
      children = step.systems.map((systemId) => {
        const systemEntries = entries.filter((e) => e.system === systemId)
        const groupKey = `${layerKey}:${step.id}:s:${systemId}`
        const plan = buildTierPlan(systemEntries.map((e) => e.structure), groupKey)
        return {
          kind: "group",
          key: groupKey,
          label: systemId.replace(/-/g, " "),
          system: systemId,
          children: tierPlanToNodes(plan, systemId, groupKey),
        } satisfies BuildNode
      })
    }
    layerNodes.push({
      kind: "layer",
      key: `${layerKey}:${step.id}`,
      step,
      children,
    })
  }
  return layerNodes
}

/** Collect every leaf structure id under a node (the eye-toggle scope). */
function descendantSids(node: BuildNode, out: Set<string> = new Set()): Set<string> {
  if (node.kind === "row") {
    out.add(node.sid)
    return out
  }
  if (node.kind === "family") {
    out.add(node.parent.id)
  }
  for (const child of node.children) {
    descendantSids(child, out)
  }
  return out
}

/** Collect every collapsible node key under a node (the collapse-all book). */
function descendantKeys(node: BuildNode, out: string[] = []): string[] {
  if (node.kind === "row") {
    return out
  }
  out.push(node.key)
  for (const child of node.children) {
    descendantKeys(child, out)
  }
  return out
}

/** Map every leaf sid to its ancestor keys (the selection auto-expand plan). */
function sidAncestorsOf(nodes: BuildNode[], trail: string[] = [], out: Map<string, string[]> = new Map()): Map<string, string[]> {
  for (const node of nodes) {
    if (node.kind === "row") {
      out.set(node.sid, [...trail])
      continue
    }
    if (node.kind === "family") {
      out.set(node.parent.id, [...trail])
    }
    sidAncestorsOf(node.children, [...trail, node.key], out)
  }
  return out
}

export function ExplorerPage() {
  const { t } = useTranslation()
  // the explorer claims its OWN 3D surface — the selection made here never
  // bleeds into the home hero or the atlas, and returning to the explorer
  // restores this studio's own last selection (the per-view history contract)
  useSurfaceScope("explorer")
  const [searchParams, setSearchParams] = useSearchParams()
  const v = useViewerStore()
  // the external-genitalia gate (INIT-01) — reactive so the tree's effective
  // visibility recomputes the moment the Genitals chip flips
  const genitalsHidden = useViewerStore((s) => s.genitalsHidden)
  // the live per-layer visibility override set (the shared body-layer chips)
  // — one subscription drives BOTH the canvas and the tree filters (LAY-09)
  const hiddenLayers = v.hiddenLayers
  const mgr = useRef<SceneManager | null>(null)
  const [mgrVersion, setMgrVersion] = useState(0)
  const railRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const shellRef = useRef<HTMLDivElement>(null)

  // ——— content state: every system's structures, loaded in parallel ———
  const [entries, setEntries] = useState<PoolEntry[] | null>(null)
  const [contentFailed, setContentFailed] = useState(false)

  // ——— view state ———
  // the confirmed age gates the age-sensitive branch of the tree (deep links
  // included) and the whole-body hero fallback alike
  const confirmedAge = useAgeGateStore((s) => s.age)
  const [systemCat, setSystemCat] = useState<SystemId | null>(() => {
    const parsed = parseSystemCat(searchParams.get("cat"))
    return parsed != null && systemAllowedByAge(parsed, useAgeGateStore.getState().age) ? parsed : null
  })
  const [search, setSearch] = useState("")
  // the hidden-structure set — the ONE visibility engine of the build tree
  // (layer eyes, group eyes, family eyes and row eyes all compose here)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  // the collapsed-branch book of the tree (keys of collapsed headings)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  // the rail starts open on desktop and closed on phones — on a small
  // viewport the 3D stage owns the screen until the user asks for the tree
  const [railOpen, setRailOpen] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 1024px)").matches
      : true,
  )
  const [fullscreen, setFullscreen] = useState(false)

  // ——— the shared 3D load gate ———
  // The gate follows the ACTIVE model target: a system deep link streams that
  // system's focused real mesh; everything else streams the whole-body sweep.
  // The shared ModelLoadChip subscribes to this very key, so the top bar's
  // load-state chip and the viewer's skeleton canvas always agree.
  const modelLoadKey = LoadingKeys.model3d(systemCat ?? "body")

  // the content bundles load first; the whole-body real mesh then streams
  // once the CONTENT has landed (the content-first order keeps the eleven
  // GLBs from stealing bandwidth from the bundle JSONs the tree waits on).
  useEffect(() => {
    let alive = true
    Promise.all(SYSTEMS.map((s) => loadSystem(s).catch(() => null))).then((bundles) => {
      if (!alive) return
      const rows: PoolEntry[] = []
      let any = false
      for (const b of bundles) {
        if (!b) continue
        any = true
        for (const structure of b.anatomy.structures) {
          rows.push({ structure, system: b.system })
        }
      }
      // the content threshold prunes the age-sensitive systems' structures
      // from the tree and the model under a non-adult confirmed age — their
      // meshes never load, so their rows never list
      const visible = ageAllowsSensitive(useAgeGateStore.getState().age)
        ? rows
        : rows.filter((e) => stepOfSystem(e.system) != null && !isAgeSensitiveBranch(e.system))
      if (any) setEntries(visible)
      else if (alive) setContentFailed(true)
      // the content landed — NOW warm the whole-body GLB cache (the
      // meshes stream behind the content, never competing with it)
      if (any) {
        void whenPageSettled().then(() => {
          if (alive) prefetchRealBody(SYSTEMS)
        })
      }
    })
    return () => {
      alive = false
    }
  }, [])

  // ——— the hierarchical tree (the Build-the-Body plan) ———
  const tree = useMemo(() => buildTree(entries ?? [], "bt"), [entries])
  // every leaf's ancestor keys — the selection auto-expand plan
  const sidAncestors = useMemo(() => sidAncestorsOf(tree), [tree])
  // every collapsible key in the tree — the collapse-all book
  const allKeys = useMemo(() => {
    const keys: string[] = []
    for (const node of tree) descendantKeys(node, keys)
    return keys
  }, [tree])
  // the default collapse plan on a fresh tree: the layer headings stand
  // open, their immediate subheadings start folded (the tree reads as a
  // chapter index; Expand All opens every branch)
  useEffect(() => {
    if (tree.length === 0) return
    setCollapsed(() => {
      const folded = new Set<string>()
      for (const layer of tree) {
        if (layer.kind !== "layer") continue
        for (const child of layer.children) {
          if (child.kind === "row") continue
          folded.add(child.key)
        }
      }
      return folded
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree.length > 0])

  // ——— the search matches — name / latin / id / summary contains, capped
  //  for the rail. The summary half matters: the heart, for one, is modelled
  //  as its chambers, and "heart" only matches through the prose. ———
  const searchRows = useMemo<PoolEntry[]>(() => {
    const q = search.trim().toLowerCase()
    if (q.length === 0) return []
    return (entries ?? [])
      .filter(
        (e) =>
          e.structure.name.en.toLowerCase().includes(q) ||
          e.structure.latin.en.toLowerCase().includes(q) ||
          e.structure.id.includes(q) ||
          e.structure.summary.en.toLowerCase().includes(q),
      )
      .sort((a, b) => a.structure.name.en.localeCompare(b.structure.name.en))
      .slice(0, 80)
  }, [search, entries])

  const selectedEntry = useMemo(
    () => (v.selected != null ? (entries ?? []).find((e) => e.structure.id === v.selected) ?? null : null),
    [v.selected, entries],
  )

  // ——— hidden structures follow the manager ———
  useEffect(() => {
    mgr.current?.setHiddenSids(hidden.size > 0 ? hidden : null)
  }, [hidden, mgrVersion])

  // ——— the pool index — the sid → entry map every composed visibility
  //     read resolves through (the depth class a structure carries decides
  //     whether the deck's body-layer chip hides it too) ———
  const poolById = useMemo(() => {
    const map = new Map<string, PoolEntry>()
    for (const entry of entries ?? []) map.set(entry.structure.id, entry)
    return map
  }, [entries])

  /** A structure is effectively hidden when EITHER visibility engine hid it:
   *  the Build-the-body per-sid eye (the `hidden` set) or the shared
   *  body-layer depth chips (the viewer store's `hiddenLayers`). Both the
   *  tree's eye states and the deck's occupancy chips compose from this one
   *  read, so the two surfaces can never disagree about what is on stage. */
  const effectiveHidden = useCallback(
    (sid: string) => {
      if (hidden.has(sid)) return true
      // the external-genitalia gate (INIT-01) — a gated genital structure
      // reads hidden here exactly like the per-sid eyes and the depth chips
      if (genitalsHidden && isGenitalSid(sid)) return true
      const layer = poolById.get(sid)?.structure.layer
      return layer != null && hiddenLayers.includes(layer)
    },
    [hidden, hiddenLayers, poolById, genitalsHidden],
  )

  // ——— the system deep link: a MODEL SWAP, not an in-place filter ———
  // A ?cat=system:… deep link swaps the canvas to that system's focused
  // real-mesh model with the full loading choreography: the current model is
  // dismissed on the same paint, the skeleton canvas (spinner + streamed
  // progress) owns the pane until the other model is actually ready, then it
  // loads in — while the rail, the deck and the rest of the view stay live
  // around it (the two-part reveal: the overall view first, the model second).
  const applySystemCat = useCallback(
    (next: SystemId | null, syncUrl = true) => {
      setSystemCat(next)
      // the selection does not survive a scene switch — the focused context
      // clears the focus
      v.select(null)
      if (syncUrl) {
        setSearchParams(
          (prev) => {
            const params = new URLSearchParams(prev)
            if (next == null) params.delete("cat")
            else params.set("cat", `system:${next}`)
            // the selection never survives a scene switch — drop its param
            // in the SAME write (two setSearchParams calls in one tick each
            // compute from the same stale URL and the last one would
            // resurrect this param)
            params.delete("sel")
            return params
          },
          { replace: true },
        )
      }
      const m = mgr.current
      if (m == null) return
      // the system scene swap does the narrowing — the region filter must
      // never hide parts of the freshly loaded focused system model
      if (m.getRegionFilter() != null) m.setRegionFilter(null, false)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setSearchParams],
  )

  // ——— the unified selection contract (the tree ↔ 3D link) ———
  const selectStructure = useCallback((sid: string) => {
    useViewerStore.getState().select(sid)
    mgr.current?.focusOn(sid)
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.set("sel", sid)
        return params
      },
      { replace: true },
    )
  }, [setSearchParams])

  const clearSelection = useCallback(() => {
    useViewerStore.getState().select(null)
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.delete("sel")
        return params
      },
      { replace: true },
    )
  }, [setSearchParams])

  const onPick = useCallback(
    (sid: string | null) => {
      if (sid) {
        selectStructure(sid)
        return
      }
      if (useViewerStore.getState().selected != null) clearSelection()
    },
    [selectStructure, clearSelection],
  )

  // ——— deep links: ?cat= and ?sel= restore the shared state ———
  // The FIRST sync per mount honors the surface restore (this studio's own
  // remembered selection, restored by useSurfaceScope): arriving without a
  // ?sel keeps it on stage instead of wiping it — the explorer's own history
  // survives the round trip through other views. Later runs (in-page URL
  // changes, the browser back/forward) keep the full sync contract.
  const firstSyncRef = useRef(true)
  useEffect(() => {
    if (entries == null) return
    const qCat = parseSystemCat(searchParams.get("cat"))
    const qCatAllowed = qCat != null && systemAllowedByAge(qCat, useAgeGateStore.getState().age) ? qCat : null
    if ((qCatAllowed ?? null) !== systemCat) {
      applySystemCat(qCatAllowed, false)
    }
    const qSel = searchParams.get("sel")
    if (qSel && qSel !== v.selected) {
      const exists = entries.some((e) => e.structure.id === qSel)
      if (exists) {
        v.select(qSel)
        window.setTimeout(() => {
          if (mgr.current != null && useViewerStore.getState().selected === qSel) {
            mgr.current.focusOn(qSel)
          }
        }, 120)
      }
    } else if (!qSel && v.selected != null && !firstSyncRef.current) {
      // a later URL change dropped the selection param — deselect (the
      // surface-scope restore owns the mount pass)
      v.select(null)
    }
    firstSyncRef.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, entries])

  // ——— the selection expands its branch: a 3D pick opens every collapsed
  //     heading between the tree root and the selected row ———
  useEffect(() => {
    if (v.selected == null) return
    const ancestors = sidAncestors.get(v.selected)
    if (ancestors == null || ancestors.length === 0) return
    setCollapsed((prev) => {
      let changed = false
      const next = new Set(prev)
      for (const key of ancestors) {
        if (next.has(key)) {
          next.delete(key)
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [v.selected, sidAncestors])

  // ——— the rail follows the selection: the glide (the 3D → tree half of
  //     the bidirectional link). The row glides to ~two rows from the rail's
  //     top edge. The pick FLASH is deliberately gone — the user asked for
  //     the row's background to change INSTANTLY when a part is picked to
  //     focus, with no background transition riding the rect or the eye —
  //     so this effect now only scrolls the picked row into context. ———
  useEffect(() => {
    if (v.selected == null || railRef.current == null) return
    const row = railRef.current.querySelector<HTMLButtonElement>(`button[data-sid="${CSS.escape(v.selected)}"]`)
    if (row == null) return
    // the listing's own scroll container parks the row third from the top
    const scroller = row.closest<HTMLElement>('[data-testid="explorer-listing"]')
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (scroller != null) {
      const scrollerTop = scroller.getBoundingClientRect().top
      const rowTop = row.getBoundingClientRect().top
      const currentOffset = rowTop - scrollerTop
      if (currentOffset < 24 || currentOffset > scroller.clientHeight - 48) {
        const target = Math.max(0, Math.min(scroller.scrollHeight - scroller.clientHeight, scroller.scrollTop + currentOffset - 72))
        scroller.scrollTo({ top: target, behavior: reduced ? 'auto' : 'smooth' })
      }
    } else {
      row.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
    }
  }, [v.selected, entries])

  // ——— Escape clears the selection (when not typing) ———
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = el != null && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
      if (e.key === "Escape" && !typing) {
        if (useViewerStore.getState().selected != null) clearSelection()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [clearSelection])

  // ——— fullscreen plumbing ———
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement != null)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement != null) {
      void document.exitFullscreen().catch(() => {})
      return
    }
    void shellRef.current?.requestFullscreen().catch(() => {
      toast.error(t("explorer.fullscreenDenied"))
    })
  }

  // ——— share: copy the deep link ———
  const share = async () => {
    const url = window.location.href
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t("explorer.shareDone"))
    } catch {
      // clipboard denied — the legacy path
      const field = document.createElement("input")
      field.value = url
      document.body.appendChild(field)
      field.select()
      try {
        document.execCommand("copy")
        toast.success(t("explorer.shareDone"))
      } catch {
        toast.error(t("explorer.shareFailed"))
      }
      field.remove()
    }
  }

  // ——— reset: the one-click clean slate ———
  const resetAll = () => {
    setSystemCat(null)
    useViewerStore.getState().select(null)
    setHidden(new Set())
    useViewerStore.getState().setIsolate(false)
    mgr.current?.setRegionFilter(null)
    mgr.current?.resetView()
    // ONE combined URL write — sequential setSearchParams calls in the same
    // tick each read the same stale params and the last would resurrect
    // what the first deleted
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        params.delete("cat")
        params.delete("sel")
        return params
      },
      { replace: true },
    )
    toast.success(t("explorer.resetDone"))
  }

  // ——— deck actions ———
  const centreSelection = () => {
    const m = mgr.current
    if (m == null) return
    if (useViewerStore.getState().selected != null) m.focusOn(useViewerStore.getState().selected!)
    else m.resetView()
  }

  const hideSelection = () => {
    const sid = useViewerStore.getState().selected
    if (sid == null) return
    const next = new Set(hidden)
    next.add(sid)
    setHidden(next)
    // hiding the selection also deselects it — the Hide contract, with the
    // gentle dismissal glide (EXP-15) instead of the pre-focus snap
    dismissSelection(sid)
    toast.success(t("explorer.hiddenDone", { name: nameOf(sid) }))
  }

  /** Dismiss the CURRENT selection because a hide engine removed its
   *  structure from the stage (EXP-12 + EXP-15): the highlight goes AND the
   *  camera glides gently off the dismissed part onto the visible anatomy
   *  around it — never the hard pre-focus snap a plain deselect performs,
   *  which used to yank the model back to the initial zoom mid-study. */
  const dismissSelection = useCallback(
    (sid: string) => {
      mgr.current?.dismissFocus(sid)
      clearSelection()
    },
    [clearSelection],
  )

  /** The hide-also-deselects contract (EXP-12): whenever a hide engine
   *  removes the CURRENTLY SELECTED structure from the stage — the per-sid
   * eye, a heading's scope, the build-to ladder or a depth chip — the
   * highlight goes with it. A hidden structure keeping its hot highlight
   * forced through the visibility gates read as "hidden but still
   * highlighted", exactly what the user reported. */
  const hideAlsoDeselects = useCallback(
    (sid: string | null) => {
      if (sid != null && useViewerStore.getState().selected === sid) {
        // the dismissal glide (EXP-15) rides the deselect — the camera eases
        // off the part that just hid instead of snapping to the old pose
        dismissSelection(sid)
      }
    },
    [dismissSelection],
  )

  const showAllHidden = () => {
    setHidden(new Set())
    toast.success(t("explorer.shownAll"))
  }

  /** Display name resolver — the same contract the atlas viewers use. */
  const nameOf = useCallback(
    (sid: string) => {
      const found = (entries ?? []).find((e) => e.structure.id === sid)
      return found ? found.structure.name.en : sid.replace(/-/g, " ")
    },
    [entries],
  )

  // ——— the universal eye-toggle engine ————————————————
  // Every tree node's eye composes through EFFECTIVE visibility — a
  // structure hidden by EITHER engine (the node's own per-sid eye OR the
  // deck's shared body-layer chip) counts as hidden: hiding a heading hides
  // every structure beneath it, showing it brings them all back, and a
  // partially hidden heading reports its mixed state. The tree headings and
  // the deck chips therefore always agree (the bidirectional layer
  // contract, LAY-09 — the body layers in the live view follow the
  // Build-the-body show/hide and vice versa).
  const eyeStateOf = useCallback(
    (node: BuildNode): "on" | "off" | "partial" => {
      const scope = descendantSids(node)
      let hiddenCount = 0
      for (const sid of scope) {
        if (effectiveHidden(sid)) hiddenCount++
      }
      if (hiddenCount === 0) return "on"
      if (hiddenCount >= scope.size) return "off"
      return "partial"
    },
    [effectiveHidden],
  )


  /** Toggle one single structure's visibility (the search rows' eyes). */
  const toggleSidHidden = useCallback(
    (sid: string) => {
      // the side effects (the dismissal glide + the toast) run OUTSIDE the
      // state updater — React may re-invoke updaters (StrictMode double
      // render), and a camera animation restarted mid-glide would stutter
      const willHide = !hidden.has(sid)
      if (willHide) {
        // hiding the selected structure dismisses its highlight too
        hideAlsoDeselects(sid)
        toast.success(t("explorer.hiddenOne", { name: nameOf(sid) }))
      } else {
        toast.success(t("explorer.shownOne", { name: nameOf(sid) }))
      }
      setHidden((prev) => {
        const next = new Set(prev)
        if (next.has(sid)) {
          next.delete(sid)
        } else {
          next.add(sid)
        }
        return next
      })
    },
    [hidden, nameOf, t, hideAlsoDeselects],
  )

  /** The depth classes a node's scope occupies — the bridge between the two
   *  visibility engines: showing a heading must ALSO unhide every shared
   *  body-layer chip its structures live under, or the show would visibly do
   *  nothing while the chip keeps the class hidden. */
  const scopeLayersOf = useCallback(
    (node: BuildNode): Set<number> => {
      const layers = new Set<number>()
      for (const sid of descendantSids(node)) {
        const layer = poolById.get(sid)?.structure.layer
        if (layer != null) layers.add(layer)
      }
      return layers
    },
    [poolById],
  )

  /** Toggle one node's whole visibility scope (the universal eye) — the
   *  bidirectional contract: hiding writes the per-sid set (the exact
   *  scope), and SHOWING lifts both the per-sid hiddens AND every shared
   *  body-layer chip the scope sits under, so the tree's eyes and the deck's
   *  chips can never fight over the same structure. */
  const toggleNodeHidden = useCallback(
    (node: BuildNode) => {
      const scope = descendantSids(node)
      const eye = eyeStateOf(node)
      setHidden((prev) => {
        const next = new Set(prev)
        if (eye === "on") {
          // a visible scope hides entirely — the layer-by-layer sculpt
          for (const sid of scope) next.add(sid)
          // a hidden scope that contains the live selection dismisses the
          // highlight with it (the hide-also-deselects contract, EXP-12)
          const live = useViewerStore.getState().selected
          if (live != null && scope.has(live)) hideAlsoDeselects(live)
        } else {
          // a hidden or mixed scope shows entirely
          for (const sid of scope) next.delete(sid)
        }
        return next
      })
      // the show half also lifts the shared body-layer chips this scope
      // occupies — the deck must agree that these classes are back
      if (eye !== "on") {
        const layers = scopeLayersOf(node)
        const live = useViewerStore.getState().hiddenLayers
        if (live.length > 0) {
          const kept = live.filter((l) => !layers.has(l))
          if (kept.length !== live.length) {
            // one write while the set actually narrows — the store's toggle
            // composes per class, so set the narrowed set directly
            useViewerStore.setState({ hiddenLayers: kept })
          }
        }
      }
      const label = node.kind === "layer"
        ? t(node.step.labelKey)
        : node.kind === "group"
          ? node.label
          : node.kind === "family"
            ? node.parent.name.en
            : node.s.name.en
      toast.success(
        eye === "on"
          ? t("explorer.hiddenOne", { name: label })
          : t("explorer.shownOne", { name: label }),
      )
    },
    // hideAlsoDeselects dismisses the selection a hidden scope contains
    // (the EXP-12/EXP-15 contract) inside the setHidden updater's closure
    [eyeStateOf, scopeLayersOf, t, hideAlsoDeselects],
  )

  /** Build every layer up to and INCLUDING this one — the true
   *  layer-by-layer progressive build (skeleton, then +organs, then
   *  +muscles, then +skin); every later layer hides via the per-sid set and
   *  every KEPT layer's shared body-layer chips lift, so building to a step
   *  always puts its whole prefix on stage. */
  const buildUpTo = useCallback(
    (step: BuildStep) => {
      const idx = BUILD_STEPS.findIndex((s) => s.id === step.id)
      // the later layers' whole scopes hide — the assembled prefix stays
      const laterSids = new Set<string>()
      const keptLayers = new Set<number>()
      for (let i = 0; i < BUILD_STEPS.length; i++) {
        const later = BUILD_STEPS[i]!
        for (const sys of later.systems) {
          for (const e of entries ?? []) {
            if (e.system !== sys) continue
            if (i > idx) laterSids.add(e.structure.id)
            else keptLayers.add(e.structure.layer)
          }
        }
      }
      setHidden(laterSids)
      // the ladder hides every LATER layer — a selection living in one of
      // them leaves with its layer (the hide-also-deselects contract, EXP-12,
      // with the gentle dismissal glide of EXP-15)
      const selectedSid = useViewerStore.getState().selected
      if (selectedSid != null && laterSids.has(selectedSid)) {
        dismissSelection(selectedSid)
      }
      // lift the shared body-layer chips the KEPT prefix occupies — a
      // "build to here" is an absolute composition, so no depth chip may
      // keep a kept layer hidden
      const live = useViewerStore.getState().hiddenLayers
      if (live.length > 0) {
        const kept = live.filter((l) => !keptLayers.has(l))
        if (kept.length !== live.length) {
          useViewerStore.setState({ hiddenLayers: kept })
        }
      }
      toast.success(t("explorer.buildUpToDone", { step: t(step.labelKey) }))
    },
    // dismissSelection rides the ladder's hide-also-deselects path (EXP-15)
    [entries, t, dismissSelection],
  )

  // ——— the expand/collapse engine ————————————————————
  /** Toggle one heading's branch (the per-section control). */
  const toggleBranch = useCallback((key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  /** Expand every branch of the tree (the global control). */
  const expandAll = useCallback(() => {
    setCollapsed(new Set())
  }, [])

  /** Collapse every branch of the tree (the global control). */
  const collapseAll = useCallback(() => {
    setCollapsed(new Set(allKeys))
  }, [allKeys])

  /** Expand exactly one heading's branch (the local Expand Section). */
  const expandSection = useCallback((key: string, node: BuildNode) => {
    // remove the heading's own key and every descendant key beneath it
    const scope = new Set([key, ...descendantKeys(node).slice(1)])
    setCollapsed((prev) => {
      const next = new Set(prev)
      for (const k of scope) next.delete(k)
      return next
    })
  }, [])

  /** Collapse exactly one heading's branch (the local Collapse Section). */
  const collapseSection = useCallback((key: string, node: BuildNode) => {
    // collapse the heading's own key AND its subheadings, keeping deeper
    // branches as they are (a section fold, not a whole-tree fold)
    const scope = new Set([key])
    if (node.kind !== "row") {
      for (const child of node.children) {
        if (child.kind !== "row") scope.add(child.key)
      }
    }
    setCollapsed((prev) => {
      const next = new Set(prev)
      for (const k of scope) next.add(k)
      return next
    })
  }, [])

  // the build readout — how many layers stand on stage and how many
  // structures that exposes (EFFECTIVE visibility — both engines counted)
  const buildSummary = useMemo(() => {
    const onStage = (entries ?? []).filter((e) => !effectiveHidden(e.structure.id))
    const layersOn = tree.filter((node) => node.kind === "layer" && eyeStateOf(node) !== "off").length
    return { layers: layersOn, total: BUILD_STEPS.length, count: onStage.length }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, hidden, hiddenLayers, entries])

  // ——— the shared body-layer chips — the deck's pool-aware occupancy ————
  // For every depth class: how many pool structures carry it, and how many
  // of those the Build-the-body eyes still show. The deck's LayersCell reads
  // this map, so its chips report exactly what the tree's per-structure eyes
  // composed (off when the class is empty on stage, amber-partial when some
  // of it shows) — the two surfaces share ONE visibility truth.
  const layerOccupancy = useMemo(() => {
    const occupancy: Record<number, { total: number; visible: number }> = {}
    for (let layer = 0; layer < LAYER_NAMES.length; layer++) {
      occupancy[layer] = { total: 0, visible: 0 }
    }
    for (const entry of entries ?? []) {
      const slot = occupancy[entry.structure.layer]
      if (slot == null) continue
      slot.total += 1
      if (!hidden.has(entry.structure.id)) slot.visible += 1
    }
    return occupancy
  }, [entries, hidden])

  /** The unified body-layer chip toggle — ONE write path for the deck:
   *  hiding adds the shared depth class; showing lifts the class AND clears
   *  every per-sid hide the Build-the-body eyes made inside it, so a chip
   *  that reads OFF always brings the whole class back when re-enabled. */
  const toggleBodyLayer = useCallback(
    (layer: number) => {
      const live = useViewerStore.getState().hiddenLayers
      if (live.includes(layer)) {
        // showing: lift the class and every per-sid hide inside it
        useViewerStore.setState({ hiddenLayers: live.filter((l) => l !== layer) })
        setHidden((prev) => {
          const next = new Set(prev)
          let changed = false
          for (const entry of entries ?? []) {
            if (entry.structure.layer === layer && next.delete(entry.structure.id)) changed = true
          }
          return changed ? next : prev
        })
        toast.success(t("explorer.shownOne", { name: t(`atlas.layers.${layer}.label`) }))
        return
      }
      // hiding: the shared depth class hides the whole class — and a live
      // selection INSIDE the class leaves with it (the highlight must never
      // outlive the structure it marks, EXP-12; the camera glides off the
      // dismissed part instead of snapping, EXP-15)
      const selectedSid = useViewerStore.getState().selected
      const selectedLayer = selectedSid != null ? poolById.get(selectedSid)?.structure.layer : undefined
      if (selectedLayer === layer && selectedSid != null) {
        dismissSelection(selectedSid)
      }
      useViewerStore.getState().toggleLayer(layer)
      toast.success(t("explorer.hiddenOne", { name: t(`atlas.layers.${layer}.label`) }))
    },
    [entries, t, poolById, dismissSelection],
  )

  /** The deck's Show-all — the absolute restore: every depth class lifts AND
   *  every per-sid hide clears, so the whole body returns to stage in one
   *  click from either surface. */
  const showAllBodyLayers = useCallback(() => {
    useViewerStore.getState().clearHiddenLayers()
    setHidden(new Set())
    toast.success(t("explorer.shownAll"))
  }, [t])

  // ——— the model-load deck readout ———
  // the shared ModelLoadChip renders the live gate directly (phase + streamed
  // percentage + retry), so this page no longer recomputes its own labels —
  // ONE component, the SAME loading vocabulary as the atlas header.

  // ——— the stable procedural build (the pre-real-mesh placeholder) ————
  // The identity must stay STABLE across re-renders: Viewer3D's build-swap
  // effect keys on it, and an inline arrow would re-run the effect on every
  // page render — each one swapping the freshly loaded real body back to
  // the procedural hero (the "model never shows up" trap). A system deep
  // link builds that system's focused procedural scene as the graceful
  // fallback; everything else keeps the whole-body hero composite, dropped
  // of its age-sensitive meshes under a non-adult confirmed age.
  const build = useMemo(
    () =>
      systemCat != null
        ? () => buildSystem(systemCat)
        : ageAllowsSensitive(confirmedAge)
          ? () => buildHero()
          : () => dropAgeSensitiveSids(buildHero()),
    [systemCat, confirmedAge],
  )

  return (
    <div
      ref={shellRef}
      className={cn(
        "relative flex flex-col overflow-hidden bg-surface-2/40",
        fullscreen ? "h-screen" : "h-[calc(100dvh-4rem)] min-h-[540px]",
      )}
      data-testid="explorer-shell"
    >
      {/* ——— the top command bar — the rail toggle, the title with its
          primary icon chip, the search field and the action chips (load
          state · bookmarks · share · reset · fullscreen) ——— */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/90 px-3 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setRailOpen((o) => !o)}
          className="grid size-9 shrink-0 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          aria-label={railOpen ? t("explorer.hideRail") : t("explorer.showRail")}
          aria-expanded={railOpen}
          title={railOpen ? t("explorer.hideRail") : t("explorer.showRail")}
        >
          {railOpen ? <ChevronLeft className="size-4" aria-hidden /> : <ListTree className="size-4" aria-hidden />}
        </button>
        <h1 className="hidden shrink-0 items-center gap-2 text-sm font-black uppercase tracking-wider text-ink-soft sm:flex">
          <span className="grid size-7 place-items-center rounded-lg bg-primary-soft text-primary">
            <Expand className="size-4" aria-hidden />
          </span>
          {t("explorer.title")}
        </h1>
        {/* the search field */}
        <div className="relative min-w-0 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            ref={searchRef}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && searchRows.length > 0) {
                selectStructure(searchRows[0]!.structure.id)
              }
            }}
            className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-8 text-sm font-semibold text-ink placeholder:font-normal placeholder:text-ink-faint focus:border-primary focus:outline-none"
            placeholder={t("explorer.searchPlaceholder")}
            aria-label={t("explorer.searchPlaceholder")}
          />
          {search.length > 0 && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-lg text-ink-faint hover:bg-surface-2 hover:text-ink"
              aria-label={t("common.clear")}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {/* the body-model selector — the SAME female / male / both control
              the atlas toolbar carries (Task 9's in-canvas mirror), so the
              studio never sends the user to Settings just to switch figures */}
          <BodyModelCell compact />
          {/* the model-load chip — the SAME live 3D loading readout the atlas
              header carries (spinner + streamed % + retry); one shared
              component, so both 3D surfaces report identical loading behavior */}
          <ModelLoadChip loadKey={modelLoadKey} />
          <button
            type="button"
            onClick={() => void share()}
            className="d-inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            title={t("explorer.shareHint")}
          >
            <Link2 className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">{t("explorer.share")}</span>
          </button>
          <button
            type="button"
            onClick={resetAll}
            className="d-inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            title={t("explorer.resetHint")}
          >
            <RotateCcw className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">{t("explorer.reset")}</span>
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="grid size-9 place-items-center rounded-xl border border-line bg-surface text-ink-soft transition-colors hover:border-primary hover:text-primary"
            aria-label={fullscreen ? t("explorer.exitFullscreen") : t("explorer.fullscreen")}
            title={fullscreen ? t("explorer.exitFullscreen") : t("explorer.fullscreen")}
          >
            {fullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
          </button>
        </div>
      </div>

      {/* ——— the body: rail + canvas ——— */}
      <div className="relative flex min-h-0 flex-1">
        {/* the left rail — the hierarchical "Build the body" structure tree */}
        <aside
          ref={railRef}
          aria-label={t("explorer.treeLabel")}
          className={cn(
            "flex min-h-0 w-[23rem] shrink-0 flex-col border-r border-line bg-surface/85 backdrop-blur-md max-lg:absolute max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:shadow-card",
            !railOpen && "hidden",
          )}
        >
          {/* the rail header — the build-the-body title chip (the wider rail
              keeps the full title on one line; the old w-80 truncated it) */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line bg-surface/70 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2 text-xs font-black uppercase tracking-wider text-ink-soft">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                <ListTree className="size-4" aria-hidden />
              </span>
              <span className="whitespace-nowrap">{t("explorer.buildTitle")}</span>
            </span>
            <button
              type="button"
              onClick={() => setRailOpen(false)}
              className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
              aria-label={t("explorer.hideRail")}
              title={t("explorer.hideRail")}
            >
              <PanelLeftClose className="size-4" aria-hidden />
            </button>
          </div>

          {/* the tree toolbar — the live context readout and the global
              Expand All / Collapse All controls */}
          <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-line/70 bg-surface/60 px-2.5 py-2">
            <p className="flex min-w-0 items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-widest text-primary">
              {search.trim().length > 0 ? (
                <>
                  <Search className="size-3 shrink-0" aria-hidden />
                  {t("explorer.searchResults", { count: searchRows.length })}
                </>
              ) : (
                <>
                  <Layers className="size-3 shrink-0" aria-hidden />
                  {/* the readout wraps instead of truncating — the full
                      "N structures on stage" count stays readable in every
                      locale and at every rail width (the old truncate cut
                      it to "698 STRUCT…") */}
                  <span className="min-w-0 leading-tight">{t("explorer.buildReadout", {
                    steps: buildSummary.layers,
                    total: buildSummary.total,
                    count: buildSummary.count,
                  })}</span>
                </>
              )}
            </p>
            <span className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={collapseAll}
                className="grid size-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
                aria-label={t("explorer.collapseAll")}
                title={t("explorer.collapseAll")}
              >
                <ChevronsDownUp className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={expandAll}
                className="grid size-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
                aria-label={t("explorer.expandAll")}
                title={t("explorer.expandAll")}
              >
                <ChevronsUpDown className="size-4" aria-hidden />
              </button>
            </span>
          </div>

          {/* the hierarchical structure tree — search results render flat,
              the full tree renders its cascading branches */}
          <div className="al-scroll-soft min-h-0 flex-1 overflow-y-auto p-2.5" data-testid="explorer-listing">
            {entries == null && !contentFailed ? (
              // the content skeleton — the tree's own loading state
              <div className="grid gap-1.5 p-1" role="status" aria-busy="true">
                <SkeletonBlock className="h-9 w-full rounded-xl" />
                {Array.from({ length: 9 }).map((_, i) => (
                  <SkeletonBlock key={i} className="h-10 w-full rounded-xl" delay={i * 40} />
                ))}
              </div>
            ) : contentFailed ? (
              <p className="p-4 text-sm text-ink-faint">{t("common.loadSlow")}</p>
            ) : search.trim().length > 0 ? (
              // the search view — every match as a flat eye-toggleable row
              <SearchRows
                rows={searchRows}
                selected={v.selected}
                onSelect={selectStructure}
                hidden={hidden}
                onToggleHidden={toggleSidHidden}
                hiddenLayers={hiddenLayers}
                emptyLabel={t("atlas.noMatch")}
              />
            ) : (
              <BuildTree
                nodes={tree}
                selected={v.selected}
                onSelect={selectStructure}
                collapsed={collapsed}
                onToggleBranch={toggleBranch}
                onExpandSection={expandSection}
                onCollapseSection={collapseSection}
                hidden={hidden}
                isEffectivelyHidden={effectiveHidden}
                eyeStateOf={eyeStateOf}
                onToggleHidden={toggleNodeHidden}
                onBuildUpTo={buildUpTo}
                hiddenLayers={hiddenLayers}
                emptyLabel={t("atlas.noMatch")}
              />
            )}
          </div>

          {/* the data provenance note — the footer line */}
          <p className="shrink-0 border-t border-line px-3 py-2 text-[0.5625rem] leading-relaxed text-ink-faint">
            {t("explorer.dataNote")}{" "}
            {/* NEW-TAB-01: the provenance jump opens in a new tab so the
                explorer tree the reader holds stays put */}
            <LinkNewTab to="/about" className="font-bold text-ink-soft underline underline-offset-2">
              {t("explorer.dataNoteLink")}
            </LinkNewTab>
          </p>
        </aside>

        {/* the 3D stage */}
        <div className="relative min-h-0 min-w-0 flex-1">
          {!railOpen && (
            <button
              type="button"
              onClick={() => setRailOpen(true)}
              className="absolute left-3 top-3 z-20 grid size-9 place-items-center rounded-xl border border-line bg-surface/90 text-ink-soft shadow-card backdrop-blur-sm transition-colors hover:border-primary hover:text-primary"
              aria-label={t("explorer.showRail")}
              title={t("explorer.showRail")}
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          )}
          <Viewer3D
            build={build}
            nameOf={nameOf}
            onPick={onPick}
            onReady={(m) => {
              mgr.current = m
              setMgrVersion((n) => n + 1)
            }}
            className="h-full w-full"
            realFor={systemCat ?? undefined}
            realBody={systemCat == null ? true : undefined}
          />

          {/* subtle, dismissible mouse-control hints over the canvas — the
              same teaching chip the atlas stage carries; it rides the TOP
              edge now (bottom-center belongs to the control deck), centered
              clear of the corner buttons and the floating details card */}
          <MouseHints />

          {/* the floating details card — the selection's home panel: the
              icon chip + name header, the system badge, the summary, the
              bookmark toggle and the primary actions */}
          {selectedEntry && (
            <DetailsCard
              entry={selectedEntry}
              onClear={clearSelection}
            />
          )}

          {/* ——— the bottom control deck ———————————————— */}
          <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center">
            <div
              className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-2xl border border-line bg-surface/92 px-2.5 py-2 shadow-card backdrop-blur-md"
              role="toolbar"
              aria-label={t("explorer.deckLabel")}
              data-testid="explorer-deck"
            >
              {/* the body-layer chips — the SAME control the atlas toolbar
                  carries (the bidirectional layer contract, LAY-09), wired to
                  the pool-aware occupancy so the chips mirror the tree's eyes
                  and both engines move together on every toggle */}
              <LayersCell
                availableLayers={null}
                occupancy={layerOccupancy}
                onToggleLayerOverride={toggleBodyLayer}
                onShowAllOverride={showAllBodyLayers}
                genitalsAvailable={(entries ?? []).some((e) => isGenitalSid(e.structure.id))}
              />

              {/* view presets — the labelled cell: the six standard
                  anatomical views (the four cardinal profiles plus the
                  superior / inferior polar views) */}
              <div className="flex items-center gap-1 rounded-full border border-line bg-surface-2/60 py-0.5 pl-2.5 pr-0.5" role="group" aria-label={t("explorer.views")}>
                <span className="text-[0.5625rem] font-black uppercase tracking-wider text-ink-faint">
                  {t("explorer.views")}
                </span>
                {(["anterior", "posterior", "left", "right", "superior", "inferior"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => mgr.current?.setViewPreset(view)}
                    className="rounded-full px-2.5 py-1 text-[0.625rem] font-black capitalize text-ink-soft transition-colors hover:bg-surface hover:text-primary"
                  >
                    {t(`explorer.view_${view}`)}
                  </button>
                ))}
              </div>

              {/* the selection readout + clear */}
              <span className="d-inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary-soft/50 px-2.5 py-1 text-[0.6875rem] font-bold text-primary" aria-live="polite">
                {t("explorer.selectedCount", { count: v.selected != null ? 1 : 0 })}
                {v.selected != null && (
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="rounded-full border border-primary/40 bg-surface px-2 py-0.5 text-[0.5625rem] font-black text-primary transition-colors hover:bg-primary hover:text-primary-ink"
                  >
                    {t("explorer.clearSelection")}
                  </button>
                )}
              </span>

              {/* centre / isolate / hide — icon cells with visible captions */}
              <div className="flex items-center gap-0.5" role="group" aria-label={t("explorer.actions")}>
                <DeckButton
                  onClick={centreSelection}
                  label={t("explorer.centre")}
                  icon={<Crosshair className="size-3.5" aria-hidden />}
                />
                <DeckButton
                  onClick={() => v.setIsolate(!v.isolate)}
                  label={t("atlas.isolate")}
                  icon={<Focus className="size-3.5" aria-hidden />}
                  active={v.isolate}
                  disabled={v.selected == null}
                />
                <DeckButton
                  onClick={hideSelection}
                  label={t("explorer.hide")}
                  icon={<EyeOff className="size-3.5" aria-hidden />}
                  disabled={v.selected == null}
                />
              </div>

              {/* the hidden readout + restore */}
              {hidden.size > 0 && (
                <span className="d-inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2/60 px-2 py-0.5 text-[0.625rem] font-bold text-ink-soft">
                  {t("explorer.hiddenCount", { count: hidden.size })}
                  <button
                    type="button"
                    onClick={showAllHidden}
                    className="rounded-full bg-primary px-2 py-0.5 text-[0.5625rem] font-black text-primary-ink transition-transform hover:scale-105"
                  >
                    {t("explorer.showAll")}
                  </button>
                </span>
              )}

            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The build layer a system belongs to (null = outside the ladder). */
function stepOfSystem(system: SystemId): BuildStep | null {
  return BUILD_STEPS.find((s) => s.systems.includes(system)) ?? null
}

/** Whether a system sits in the age-sensitive branch of the ladder. */
function isAgeSensitiveBranch(system: SystemId): boolean {
  return !systemAllowedByAge(system, useAgeGateStore.getState().age)
}

/** The floating details card — the selected structure's home panel. */
function DetailsCard({
  entry,
  onClear,
}: {
  entry: PoolEntry
  onClear: () => void
}) {
  const { t } = useTranslation()
  // the bookmark state rides the shared progress store.
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const toggleBookmark = useProgressStore((s) => s.toggleBookmark)
  const bookmarked = bookmarks.includes(entry.structure.id)
  const Icon = SYSTEM_ICONS[entry.system]
  return (
    <div
      className="absolute right-3 top-3 z-20 w-72 max-w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-card backdrop-blur-md"
      data-testid="explorer-details"
      role="region"
      aria-label={t("explorer.details")}
    >
      <div className="flex items-start gap-2.5 border-b border-line/60 bg-surface-2/40 px-3.5 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-ink">{entry.structure.name.en}</p>
          <p className="truncate text-xs italic text-ink-faint">{entry.structure.latin.en}</p>
        </div>
        {/* the bookmark toggle — saves this structure to the local collection */}
        <button
          type="button"
          onClick={() => {
            toggleBookmark(entry.structure.id)
            if (!bookmarked) {
              toast.success(t("atlas.bookmarksAdded"))
            }
          }}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
            bookmarked ? "text-amber hover:bg-amber/10" : "text-ink-faint hover:bg-surface-2 hover:text-ink",
          )}
          aria-label={bookmarked ? t("explorer.bookmarkRemove") : t("explorer.bookmark")}
          aria-pressed={bookmarked}
          title={bookmarked ? t("explorer.bookmarkRemove") : t("explorer.bookmark")}
        >
          {bookmarked ? <Bookmark className="size-4 fill-amber" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
        </button>
        <button
          type="button"
          onClick={onClear}
          className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
          aria-label={t("common.clear")}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      <div className="grid gap-2.5 px-3.5 py-3">
        <span className="w-fit rounded-full bg-primary-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-primary">
          {entry.system.replace(/-/g, " ")}
        </span>
        <p className="m-0 text-xs leading-relaxed text-ink-soft">
          {entry.structure.summary.en}
        </p>
        <LinkNewTab
          to={`/atlas/${entry.system}/${entry.structure.id}?study=read`}
          className="d-inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-ink shadow-sm transition-all hover:brightness-105"
        >
          <Focus className="size-3.5" aria-hidden />
          {t("explorer.openInAtlas")}
        </LinkNewTab>
        {/* the research cluster — the selected structure on the public web
            and in the AI study assistants */}
        <div className="grid grid-cols-2 gap-2">
          <SearchOnlineMenu
            name={entry.structure.name.en}
            latin={entry.structure.latin.en}
            className="h-8 w-full justify-center px-2 text-[0.6875rem]"
          />
          <AskAiMenu
            name={entry.structure.name.en}
            latin={entry.structure.latin.en}
            className="h-8 w-full justify-center px-2 text-[0.6875rem]"
          />
        </div>
      </div>
    </div>
  )
}

/** The flat search-results list — every match keeps its eye and selection. */
function SearchRows({
  rows,
  selected,
  onSelect,
  hidden,
  onToggleHidden,
  hiddenLayers,
  emptyLabel,
}: {
  rows: PoolEntry[]
  selected: string | null
  onSelect: (sid: string) => void
  hidden: Set<string>
  onToggleHidden: (sid: string) => void
  hiddenLayers: number[]
  emptyLabel: string
}) {
  const visible = rows.filter((e) => !hiddenLayers.includes(e.structure.layer))
  if (visible.length === 0) {
    return <p className="p-4 text-sm text-ink-faint">{emptyLabel}</p>
  }
  return (
    <ul className="grid gap-1">
      {visible.map((entry) => (
        <li key={entry.structure.id} className="flex">
          <BuildRow
            sid={entry.structure.id}
            name={entry.structure.name.en}
            latin={entry.structure.latin.en}
            system={entry.system}
            selected={selected === entry.structure.id}
            onSelect={onSelect}
            isHidden={hidden.has(entry.structure.id)}
            onToggleHidden={onToggleHidden}
          />
        </li>
      ))}
    </ul>
  )
}

/** The recursive Build-the-Body tree renderer. */
function BuildTree({
  nodes,
  selected,
  onSelect,
  collapsed,
  onToggleBranch,
  onExpandSection,
  onCollapseSection,
  hidden,
  isEffectivelyHidden,
  eyeStateOf,
  onToggleHidden,
  onBuildUpTo,
  hiddenLayers,
  emptyLabel,
  depth = 0,
}: {
  nodes: BuildNode[]
  selected: string | null
  onSelect: (sid: string) => void
  collapsed: Set<string>
  onToggleBranch: (key: string) => void
  onExpandSection: (key: string, node: BuildNode) => void
  onCollapseSection: (key: string, node: BuildNode) => void
  hidden: Set<string>
  /** the page's composed visibility read (per-sid eyes AND depth chips) */
  isEffectivelyHidden: (sid: string) => boolean
  eyeStateOf: (node: BuildNode) => "on" | "off" | "partial"
  onToggleHidden: (node: BuildNode) => void
  onBuildUpTo: (step: BuildStep) => void
  hiddenLayers: number[]
  emptyLabel: string
  depth?: number
}) {
  const { t } = useTranslation()
  if (nodes.length === 0) {
    return <p className="p-4 text-sm text-ink-faint">{emptyLabel}</p>
  }
  return (
    // the branch indentation grammar — clean, non-overlapping margins: a
    // deeper tier indents a clear step (ml-3.5) PAST its parent's box, the
    // guide line sits two pixels inside that step and every child row keeps
    // its own breathing room from the line (pl-2.5), with pt-1 separating a
    // heading from its first child so no rounded row box ever collides with
    // its parent's background edge (the "margins are overlapping" fix)
    <ul
      className={cn(
        "grid gap-1.5",
        depth > 0 && "ml-3.5 border-l-2 border-primary/20 pl-2.5 pt-1",
      )}
    >
      {nodes.map((node) => {
        if (node.kind === "row") {
          // the layer-depth contract hides a row whose depth class is off
          if (hiddenLayers.includes(node.s.layer)) {
            return null
          }
          return (
            <li key={node.sid} className="flex">
              <BuildRow
                sid={node.sid}
                name={node.s.name.en}
                latin={node.s.latin.en}
                system={node.system}
                selected={selected === node.sid}
                onSelect={onSelect}
                isHidden={hidden.has(node.sid)}
                onToggleHidden={() => onToggleHidden(node)}
              />
            </li>
          )
        }
        // every heading node: the layer main headings, the region/system
        // subheadings and the part-of families
        const isLayer = node.kind === "layer"
        const isFamily = node.kind === "family"
        const eye = eyeStateOf(node)
        const open = !collapsed.has(node.key)
        const label = isLayer
          ? t(node.step.labelKey)
          : node.kind === "group"
            ? node.label
            : node.parent.name.en
        const count = descendantSids(node).size
        const onStage = count - countHiddenOf(node, isEffectivelyHidden)
        const Icon = isLayer ? node.step.icon : null
        const systemIcon = node.kind === "group" && node.system != null ? SYSTEM_ICONS[node.system] : isFamily ? SYSTEM_ICONS[node.system] : null
        return (
          <li key={node.key}>
            <div
              className={cn(
                "flex items-center gap-1 rounded-xl",
                isLayer
                  ? "bg-surface-2/60"
                  : isFamily
                    ? "rounded-lg"
                    : "bg-surface/70",
                selected === (isFamily ? node.parent.id : null) && "bg-primary-soft",
              )}
            >
              {/* the branch chevron — the per-section Expand/Collapse control */}
              <button
                type="button"
                data-tree-toggle="true"
                onClick={() => onToggleBranch(node.key)}
                aria-expanded={open}
                aria-label={open ? t("explorer.collapseSection") : t("explorer.expandSection")}
                title={open ? t("explorer.collapseSection") : t("explorer.expandSection")}
                className="grid size-6 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-primary"
              >
                <ChevronDown
                  className={cn("size-3.5 transition-transform", !open && "-rotate-90")}
                  aria-hidden
                />
              </button>
              {/* the heading's own face — icon chip, label, live count */}
              <span
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-2 px-1.5 py-1.5",
                  isLayer ? "text-xs font-black uppercase tracking-wider text-ink" : "text-[0.6875rem] font-bold text-ink-soft",
                )}
              >
                {(Icon ?? systemIcon) != null && (
                  <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary" aria-hidden>
                    {(() => {
                      const HeadingIcon = (Icon ?? systemIcon) as typeof Bone
                      return <HeadingIcon className="size-3.5" />
                    })()}
                  </span>
                )}
                <span className={cn("min-w-0 truncate", eye === "off" && "text-ink-faint/70 line-through decoration-ink-faint/40")}>
                  {label}
                </span>
                <span className="shrink-0 rounded-full bg-surface-2/80 px-1.5 py-0.5 text-[0.5625rem] font-black tabular-nums text-ink-faint">
                  {onStage}
                </span>
                {eye === "partial" && (
                  <span className="shrink-0 rounded-full bg-amber-soft px-1.5 py-0.5 text-[0.5rem] font-black uppercase text-amber">
                    {t("explorer.sectionHiddenState")}
                  </span>
                )}
              </span>
              {/* the build-to-here control — layer headings only */}
              {isLayer && (
                <button
                  type="button"
                  onClick={() => onBuildUpTo(node.step)}
                  className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-primary-soft hover:text-primary"
                  aria-label={t("explorer.buildUpToLabel", { step: t(node.step.labelKey) })}
                  title={t("explorer.buildToHere")}
                >
                  <Layers className="size-3.5" aria-hidden />
                </button>
              )}
              {/* the universal eye — every heading hides or shows its whole scope */}
              <EyeButton eye={eye} onToggle={() => onToggleHidden(node)} isLayer={isLayer} />
            </div>
            {/* the branch — collapsed branches stay mounted but inert (NAV-04) */}
            <div className="al-collapse" data-open={open} inert={!open} aria-hidden={!open}>
              <div className="al-collapse-inner">
                <BuildTree
                  nodes={node.children}
                  selected={selected}
                  onSelect={onSelect}
                  collapsed={collapsed}
                  onToggleBranch={onToggleBranch}
                  onExpandSection={onExpandSection}
                  onCollapseSection={onCollapseSection}
                  hidden={hidden}
                  isEffectivelyHidden={isEffectivelyHidden}
                  eyeStateOf={eyeStateOf}
                  onToggleHidden={onToggleHidden}
                  onBuildUpTo={onBuildUpTo}
                  hiddenLayers={hiddenLayers}
                  emptyLabel={emptyLabel}
                  depth={depth + 1}
                />
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** One selectable structure row of the tree — the flat row grammar (icon
 *  chip + name + latin) plus the per-structure EYE toggle that hides or
 *  shows this single structure on the canvas. */
function BuildRow({
  sid,
  name,
  latin,
  system,
  selected,
  onSelect,
  isHidden,
  onToggleHidden,
}: {
  sid: string
  name: string
  latin: string
  system: SystemId
  selected: boolean
  onSelect: (sid: string) => void
  /** whether this structure is currently hidden on the canvas */
  isHidden: boolean
  /** toggle this single structure's visibility */
  onToggleHidden: (sid: string) => void
}) {
  const { t } = useTranslation()
  const Icon = SYSTEM_ICONS[system]
  return (
    <>
      {/* the label-rect holder — wraps ONLY the label rect (the row button
          that carries the name like "Frontal Lobe") and sizes it against the
          eye (show/hide) toggle that shares the row's <li>. The old pick
          flash rode this holder; the flash and every background transition
          on the pick are now gone entirely — the selected tint applies
          instantly on the rect itself. */}
      <div className="flex min-w-0 flex-1">
        <button
          type="button"
          data-sid={sid}
          onClick={() => onSelect(sid)}
          aria-pressed={selected}
          className={cn(
            // border-[1px] (never bare `border`): Bootstrap ships a .border
            // utility of the SAME name whose !important shorthand pins the
            // border color to --bs-border-color — it defeated every layered
            // border-color utility AND inline styles, which is why the first
            // EXP-16 cut still showed a ring. The arbitrary-width class does
            // not collide, so the color utilities below actually apply.
            // al-instant-pick kills the app-wide micro-transition on the row
            // and everything in it: the selected background tint applies
            // INSTANTLY on pick (the user asked for the background transition
            // on the rect/eye to be removed) — no fade rides the rect.
            "al-instant-pick flex min-w-0 w-full items-center gap-2.5 rounded-xl border-[1px] px-2.5 py-2 text-left text-sm",
            selected
              ? // the selection marks the row by BACKGROUND alone (EXP-16): the
                // old border-primary/50 ring drew a rounded outline around the
                // item — the user read it as an oval and asked for a plain
                // background tint instead. The border itself dissolves into the
                // fill so no ring can render.
                "border-primary-soft bg-primary-soft text-primary"
              : "border-transparent text-ink hover:border-line hover:bg-surface-2",
          )}
        >
        <span
          className={cn(
            // no transition here either — the system-icon chip swaps its
            // background instantly with the row's selected tint
            "grid size-8 shrink-0 place-items-center rounded-lg",
            selected ? "bg-primary/15" : "bg-surface-2/80",
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate font-semibold", isHidden && "text-ink-faint/70 line-through decoration-ink-faint/50")}>
            {name}
          </span>
          <span
            className={cn(
              "block truncate text-[0.6875rem] italic",
              selected ? "text-primary/70" : "text-ink-faint",
            )}
          >
            {latin}
          </span>
        </span>
        </button>
      </div>
      {/* the per-structure visibility eye — hides or shows this structure
          without touching the selection. The hidden state reads by ICON and
          COLOR alone (EXP-16 follow-up): no background tint and no
          transition of any kind ever rides the eye — it reacts by COLOR
          alone, and the selected background belongs to the rect row only. */}
      <button
        type="button"
        onClick={() => onToggleHidden(sid)}
        aria-pressed={isHidden}
        aria-label={isHidden ? t("explorer.showStructure", { name }) : t("explorer.hideStructure", { name })}
        title={isHidden ? t("explorer.showStructure", { name }) : t("explorer.hideStructure", { name })}
        className={cn(
          "grid size-8 shrink-0 place-items-center rounded-lg",
          // EXP-17: the hover background belongs to the rect row only — the
          // eye reacts by COLOR alone, so no hover:bg-* and no transition of
          // the background can ride the eye toggle.
          isHidden ? "text-primary" : "text-ink-faint hover:text-primary",
        )}
      >
        {isHidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </>
  )
}

/** The universal heading eye — full, partial and hidden states. */
function EyeButton({
  eye,
  onToggle,
  isLayer,
}: {
  eye: "on" | "off" | "partial"
  onToggle: () => void
  isLayer: boolean
}) {
  const { t } = useTranslation()
  const label =
    eye === "on"
      ? t("explorer.hideStructure", { name: t(isLayer ? "explorer.buildTitle" : "explorer.treeLabel") })
      : t("explorer.showStructure", { name: t(isLayer ? "explorer.buildTitle" : "explorer.treeLabel") })
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={eye === "off"}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg",
        // EXP-17: the hidden scope reads by ICON and COLOR alone — and the
        // hover background belongs to the rect row only, so the heading's
        // eye reacts by COLOR alone (no hover:bg-*, no transition-colors
        // riding the background).
        eye === "off" ? "text-primary" : eye === "partial" ? "text-amber hover:text-ink" : "text-ink-faint hover:text-primary",
      )}
    >
      {eye === "off" ? (
        <EyeOff className="size-4" aria-hidden />
      ) : (
        <span className="relative inline-grid place-items-center">
          <Eye className="size-4" aria-hidden />
          {eye === "partial" && (
            <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rotate-[-24deg] rounded bg-amber" aria-hidden />
          )}
        </span>
      )}
    </button>
  )
}

/** Count a node's currently hidden leaf structures — the predicate is the
 *  page's EFFECTIVE-visibility read (both engines: the per-sid eyes and the
 *  shared body-layer chips), so the heading's on-stage count always matches
 *  what the live view actually shows. */
function countHiddenOf(node: BuildNode, isHidden: (sid: string) => boolean): number {
  const scope = descendantSids(node)
  let count = 0
  for (const sid of scope) {
    if (isHidden(sid)) count++
  }
  return count
}

/** One compact deck action button. */
function DeckButton({
  onClick,
  label,
  icon,
  active,
  disabled,
}: {
  onClick: () => void
  label: string
  icon: React.ReactNode
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "grid size-8 place-items-center rounded-lg transition-colors",
        active
          ? "bg-primary text-primary-ink"
          : "text-ink-soft hover:bg-surface-2 hover:text-primary",
        disabled && "cursor-not-allowed opacity-40 hover:bg-transparent hover:text-ink-soft",
      )}
    >
      {icon}
    </button>
  )
}
