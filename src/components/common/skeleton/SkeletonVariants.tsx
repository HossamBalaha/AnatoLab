import { cn } from "@/lib/utils"
import type { ReactNode } from "react"
import {
  SkeletonBlock,
  SkeletonCanvas,
  SkeletonCard,
  SkeletonImage,
  SkeletonText,
  SkeletonTree,
} from "@/components/common/skeleton/SkeletonLoader"

/**
 * SkeletonVariants — the named, layout-matched skeleton variants for every
 * atlas transition. Each variant is a small composition of the
 * SkeletonLoader atoms that visually mirrors the incoming content so a
 * skeleton → content swap never shifts the layout. Every wrapper is
 * aria-hidden: the gates and live-region announcers own the accessible
 * status reporting, the skeletons themselves are pure decoration.
 */

/** The number of workspace view tabs a skeleton pill row sketches. */
const TAB_COUNT = 5
/** The number of region pills a region-switch skeleton row carries. */
const REGION_PILL_COUNT = 8
/** The number of key-fact lines a structure-details skeleton sketches. */
const KEY_FACT_LINES = 4
/** The number of square control buttons a viewer-controls strip sketches. */
const SQUARE_BUTTON_COUNT = 4
/** The stagger between successive skeleton groups in milliseconds. */
const GROUP_STAGGER_MS = 80

/* —————————————————————— workspace variants —————————————————————— */

/**
 * SkeletonAtlasSystem — the whole-workspace skeleton for a system switch:
 * the sidebar tree card + tree body, the view-tab pill row and the active
 * tab pane's skeleton shape. Mirrors the live workspace grid — including
 * the model pane's definite height — so the exchange from skeleton →
 * workspace is pixel-stable. The pane content is injectable so the atlas
 * can hand it the exact tab-shaped skeleton (Task 4 wiring).
 */
export function SkeletonAtlasSystem({
  sidebarOpen = true,
  pane,
  paneIsModel = false,
  announcement,
  className,
}: {
  /** Whether the structure-tree sidebar renders (mirrors the live toggle). */
  sidebarOpen?: boolean
  /** Injected pane skeleton — when omitted the model-shaped default renders. */
  pane?: ReactNode
  /** Whether the pane carries the definite 3D-viewer height (model tab). */
  paneIsModel?: boolean
  /** Optional sr-only loading announcement carried inside the skeleton. */
  announcement?: string
  /** Classes merged onto the main column (the sidebar supplies its own). */
  className?: string
}) {
  // The variant renders a FRAGMENT — its sidebar and main column are sibling
  // grid items, matching the live workspace grid exactly (the parent owns the
  // grid-template; a single root div would collapse into the first column).
  return (
    <>
      {/* the skeleton sidebar — the explorer card header plus the tree body,
          sticky like the live sidebar so the skeleton tracks the page scroll */}
      {sidebarOpen && (
        <aside className="flex min-h-0 min-w-0 flex-col gap-2 max-lg:order-2 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)]">
          <div className="card">
            <div className="card-body d-flex align-items-center gap-2 py-2">
              <SkeletonBlock className="h-3.5 w-3.5 rounded-sm" />
              <SkeletonBlock className="al-skel-line h-3 w-28 rounded-full" />
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-hidden rounded-2xl">
            <SkeletonTree className="h-full" />
          </div>
        </aside>
      )}
      {/* the skeleton main column — the tab pill row over the tab pane */}
      <div className={cn("flex min-w-0 flex-col gap-3", className)}>
        <ul className="nav nav-tabs al-atlas-viewtabs min-w-0">
          {Array.from({ length: TAB_COUNT }).map((_, i) => (
            <li className="nav-item" key={i} role="presentation">
              <span className="nav-link d-inline-flex align-items-center gap-1.5">
                <SkeletonBlock className="size-4 rounded" delay={i * GROUP_STAGGER_MS} />
                <SkeletonBlock className="al-skel-line h-3 w-20 rounded" delay={i * GROUP_STAGGER_MS + 40} />
              </span>
            </li>
          ))}
        </ul>
        {/* the skeleton tab pane — the injected tab shape, or the default
            canvas-shaped model pane carrying the definite viewport height
            (sized for the canvas PLUS the control bar beneath it) */}
        <div
          className={cn(
            "relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card",
            paneIsModel || !pane ? "min-h-[540px] lg:h-[max(42rem,calc(100vh-13rem))]" : "min-h-[440px]",
          )}
        >
          <div
            className={cn(
              "flex flex-col p-4",
              paneIsModel || !pane ? "h-full min-h-[460px]" : "min-h-[440px]",
            )}
          >
            <div className={cn("w-full max-w-3xl", !paneIsModel && pane && "mx-auto")}>
              {pane ?? <Skeleton3DViewer />}
            </div>
          </div>
          {/* the caller's sr-only status announcement rides inside the skeleton */}
          {announcement ? (
            <span className="sr-only" role="status" aria-live="polite">
              {announcement}
            </span>
          ) : null}
        </div>
      </div>
    </>
  )
}

/**
 * SkeletonRegionView — the region-switch skeleton: the region pill row, the
 * structure-tree card and the model canvas field. Mirrors the shapes the
 * workspace carries while a region filter and the camera reframe settle.
 */
export function SkeletonRegionView({
  sidebarOpen = true,
  className,
}: {
  /** Whether the structure-tree sidebar renders (mirrors the live toggle). */
  sidebarOpen?: boolean
  /** Classes merged onto the root wrapper. */
  className?: string
}) {
  return (
    <div
      className={cn(
        "grid h-full w-full gap-4",
        sidebarOpen && "lg:grid-cols-[17.5rem_minmax(0,1fr)]",
        className,
      )}
      aria-hidden
    >
      {/* the tree column — the explorer card header over the filtered tree */}
      {sidebarOpen && (
        <div className="grid content-start gap-2 max-lg:hidden">
          <div className="card">
            <div className="card-body d-flex align-items-center gap-2 py-2">
              <SkeletonBlock className="h-3.5 w-3.5 rounded-sm" />
              <SkeletonBlock className="al-skel-line h-3 w-28 rounded-full" />
            </div>
          </div>
          <SkeletonTree groups={4} rowsPerGroup={3} className="min-h-0" />
        </div>
      )}
      {/* the main column — the region pill row over the model canvas field */}
      <div className="grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {Array.from({ length: REGION_PILL_COUNT }).map((_, i) => (
            <SkeletonBlock key={i} className="h-6 w-20 rounded-full" delay={i * 50} />
          ))}
        </div>
        <SkeletonCanvas />
      </div>
    </div>
  )
}

/**
 * SkeletonStructureDetails — the structure-details reading pane skeleton: a
 * title, latin and badge lines, two paragraph blocks, the key-fact lines and
 * two section cards. Mirrors the InfoPanel reading card so the swap never
 * shifts the layout.
 */
export function SkeletonStructureDetails({ className }: { className?: string }) {
  return (
    <div className={cn("grid gap-4", className)} aria-hidden>
      {/* the header block — name, latin subline and the badge pill pair */}
      <div className="grid gap-2">
        <SkeletonBlock className="al-skel-line h-7 w-2/3 rounded-lg" />
        <SkeletonBlock className="al-skel-line h-4 w-1/3 rounded-full" delay={100} />
        <div className="flex items-center gap-1.5 pt-1">
          <SkeletonBlock className="h-5 w-20 rounded-full" delay={100} />
          <SkeletonBlock className="h-5 w-16 rounded-full" delay={200} />
        </div>
      </div>
      {/* the summary and function paragraphs */}
      <SkeletonText lines={3} stagger={100} />
      <SkeletonText lines={2} stagger={100} />
      {/* the key-fact lines — a heading stub plus short labeled rows */}
      <div className="grid gap-1.5">
        <SkeletonBlock className="al-skel-line h-3.5 w-24 rounded-full" delay={100} />
        {Array.from({ length: KEY_FACT_LINES }).map((_, i) => (
          <div key={i} className="flex items-center gap-2">
            <SkeletonBlock className="size-1.5 rounded-full" delay={i * 100} />
            <SkeletonBlock
              className="al-skel-line h-3.5 flex-1 rounded-full"
              delay={i * 100 + 50}
              style={{ maxWidth: `${85 - i * 8}%` }}
            />
          </div>
        ))}
      </div>
      {/* the deep-dive section cards */}
      <div className="grid gap-2">
        <SkeletonCard rows={2} />
        <SkeletonCard rows={2} />
      </div>
    </div>
  )
}

/* —————————————————————— pane variants —————————————————————— */

/**
 * Skeleton3DViewer — the 3D model pane skeleton: a shimmer canvas field
 * (the flexible stage) plus a controls strip BENEATH it, mirroring the live
 * pane's below-canvas AtlasControls bar (the controls moved out of the
 * canvas — nothing floats over the model any more). Compact mode keeps its
 * original contract: an absolute canvas overlay for a caller-owned relative
 * parent, without any strip of its own.
 */
export function Skeleton3DViewer({
  compact = false,
  className,
}: {
  /** Overlay the canvas absolutely over a relative parent instead of
   *  reserving a definite block in flow. */
  compact?: boolean
  /** Classes merged onto the root wrapper. */
  className?: string
}) {
  // Compact mode overlays a running viewer — no definite height, no strip.
  if (compact) {
    return <SkeletonCanvas compact className={className} />
  }
  return (
    <div
      className={cn(
        "flex h-[540px] flex-col overflow-hidden rounded-2xl border border-line bg-surface sm:h-[620px]",
        className,
      )}
      aria-hidden
    >
      {/* the shimmer canvas field — the 3D viewport being loaded, owning the
          flexible stage exactly like the live pane (SKL-12) */}
      <div className="relative min-h-0 flex-1">
        <SkeletonCanvas />
      </div>
      {/* the controls strip — a solid bar below the canvas field, mirroring
          the live pane's below-canvas AtlasControls (border-separated) */}
      <div className="shrink-0 border-t border-line/70 bg-surface-2/60 p-3">
        <div className="flex flex-wrap items-center gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div className="flex min-w-40 items-center gap-3" key={i}>
              <SkeletonBlock className="size-4 rounded" delay={i * GROUP_STAGGER_MS} />
              <div className="grid flex-1 gap-1.5">
                <SkeletonBlock
                  className="al-skel-line h-2.5 w-20 rounded-full"
                  delay={i * GROUP_STAGGER_MS + 40}
                />
                <SkeletonBlock className="h-1.5 w-full rounded-full" delay={i * GROUP_STAGGER_MS + 80} />
              </div>
            </div>
          ))}
          {/* the square button cluster — isolate / rotate / x-ray / shot */}
          <div className="flex items-center gap-1.5">
            {Array.from({ length: SQUARE_BUTTON_COUNT }).map((_, i) => (
              <SkeletonBlock className="size-8 rounded-lg" delay={i * 60 + 120} key={i} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Skeleton2DDiagram — the 2D diagram pane skeleton: the toolbar row (a
 * title pill plus the square zoom-control cluster) over the
 * aspect-reserved illustration placeholder.
 */
export function Skeleton2DDiagram({ className }: { className?: string }) {
  return (
    <div className={cn("grid gap-2", className)} aria-hidden>
      {/* the toolbar row — the title pill and badge over the square buttons */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <SkeletonBlock className="al-skel-line h-3 w-40 rounded-full" />
          <SkeletonBlock className="h-4 w-14 rounded-full" delay={60} />
        </div>
        <div className="flex items-center gap-1.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <SkeletonBlock key={i} className="size-7 rounded-md" delay={i * 50 + 80} />
          ))}
        </div>
      </div>
      {/* the aspect-reserved illustration placeholder */}
      <SkeletonImage kind="diagram" minHeight={460} className="w-full" />
    </div>
  )
}

/**
 * SkeletonRealFigures — the real-figures pane skeleton: a two-column grid
 * of media cards, each reserving a tall media block for the arriving
 * photographic plate or medical illustration.
 */
export function SkeletonRealFigures({ className }: { className?: string }) {
  return (
    <div className={cn("row row-cols-1 row-cols-md-2 g-4 mx-0", className)} aria-hidden>
      {Array.from({ length: 2 }).map((_, i) => (
        // Each gallery column reserves one tall media card.
        <div className="col" key={i}>
          <SkeletonCard rows={2} media mediaHeight={360} />
        </div>
      ))}
    </div>
  )
}

/* —————————————————————— settings variant —————————————————————— */

/**
 * SkeletonSettingsPanel — the settings-shaped skeleton: rows of settings
 * groups, each a label line plus a control line (a 2.5rem-high pill row or
 * a toggle line), staggered 80 ms so the groups cascade in. Used to hold
 * async settings content — notably the speech-engine voice list — without
 * shifting the layout when the real rows land.
 */
export function SkeletonSettingsPanel({
  groups = 6,
  className,
}: {
  /** Number of label + control row groups to sketch (default 6). */
  groups?: number
  /** Classes merged onto the root wrapper. */
  className?: string
}) {
  return (
    <div className={cn("grid gap-4", className)} aria-hidden>
      {Array.from({ length: groups }).map((_, g) => (
        // One settings group per iteration — a label line over a control line.
        <div key={g} className="grid gap-2">
          {/* the label line — the setting's caption */}
          <SkeletonBlock
            className="al-skel-line h-3 rounded-full"
            delay={g * GROUP_STAGGER_MS}
            style={{ width: `${36 - (g % 3) * 6}%` }}
          />
          {/* the control line — a pill row on even groups, a toggle on odd */}
          {g % 2 === 0 ? (
            <div className="flex h-10 items-center gap-1 rounded-xl border border-line bg-surface p-1">
              {Array.from({ length: 3 }).map((__, p) => (
                <SkeletonBlock
                  key={p}
                  className="h-6 w-14 rounded-lg"
                  delay={g * GROUP_STAGGER_MS + p * 40 + 40}
                />
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3">
              <SkeletonBlock className="al-skel-line h-2.5 w-32 rounded-full" delay={g * GROUP_STAGGER_MS + 40} />
              <SkeletonBlock className="h-5 w-9 rounded-full" delay={g * GROUP_STAGGER_MS + 80} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
