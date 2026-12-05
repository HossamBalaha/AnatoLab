import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  ChevronsRight, LayoutGrid, Lock, Maximize2, Minus, Play, Plus, SkipBack, SkipForward, Square, Unlock, X,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { FlowDiagram, type FlowDiagramHandle } from "@/components/common/FlowDiagram"
import { useStageFullscreen } from "@/components/common/PanZoomStage"
import type { FlowGraphSpec } from "@/physiology-engine/diagrams"
import { cn } from "@/lib/utils"

/**
 * FlowDiagramCard — the study card that frames an interactive process graph:
 * the diagram study card's chrome (title row, toolbar, footer with a legend)
 * around the React Flow engine. The console carries the FULL precision
 * instrument set over the graph:
 *
 *   - zoom out / live percentage / zoom in — tactile steps with a badge;
 *   - fit view — the whole cascade back inside the viewport;
 *   - focus selection — glide onto the highlighted node;
 *   - the step-by-step FOLLOW walk — back / play-pause / forward advance the
 *     highlight through the flow's own reading order, the viewport gliding
 *     onto each beat (the guided walkthrough through the cascade);
 *   - re-layout (re-run dagre and refit after hand-tuned drags);
 *   - a node lock (freeze accidental drags);
 *   - fullscreen (the whole card expands in place, so one graph instance
 *     keeps its zoom and highlight state). Escape leaves the expanded
 *     overlay first.
 */

/** The node kind legend entries — kind class + the label shown. */
const KIND_LEGEND: [string, string][] = [
  ["event", "event"],
  ["process", "process"],
  ["factor", "molecule"],
  ["signal", "signal"],
  ["structure", "structure"],
  ["outcome", "outcome"],
  ["control", "control"],
]

export function FlowDiagramCard({
  spec,
  hotId,
  onNodeClick,
  title,
  className,
}: {
  spec: FlowGraphSpec
  hotId?: string | null
  onNodeClick?: (sid: string) => void
  title?: string
  className?: string
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [locked, setLocked] = useState(false)
  const [relayoutKey, setRelayoutKey] = useState(0)
  // The follow-mode play state (auto-advance) — mirrored here for the button
  // face while the engine owns the walk cursor.
  const [following, setFollowing] = useState(false)
  // The imperative console over the graph (zoom / fit / focus / follow).
  const flowRef = useRef<FlowDiagramHandle>(null)
  // TRUE OS fullscreen on top of the in-place overlay: the expand control
  // promotes the card through the Fullscreen API (the fixed-inset overlay
  // stays as the fallback where the API is unavailable); leaving OS
  // fullscreen — Escape hits the browser first — collapses the overlay too
  const fs = useStageFullscreen<HTMLDivElement>()

  /** Collapse the expanded overlay and leave OS fullscreen with it. */
  const collapse = () => {
    setExpanded(false)
    fs.exit()
  }

  // Expand: the in-place overlay first, then the OS promotion on top.
  const expand = () => {
    setExpanded(true)
    fs.enter()
  }

  // The follow-mode controls: play toggles the auto-advance walk, the skip
  // buttons step one beat at a time (each reports its beat to the button face).
  const toggleFollow = () => {
    // Starting the walk from a standstill advances the first beat.
    if (!following) {
      flowRef.current?.followStep()
    }
    setFollowing(!following)
  }
  const followBack = () => {
    flowRef.current?.followBack()
  }
  const followForward = () => {
    flowRef.current?.followStep()
  }

  // The OS-exit watchdog: leaving fullscreen (Escape, the browser UI)
  // collapses the overlay in the same beat, so one graph instance keeps
  // its zoom and highlight state through every path
  const wasFsRef = useRef(false)
  useEffect(() => {
    if (wasFsRef.current && !fs.fullscreen && expanded) {
      setExpanded(false)
    }
    wasFsRef.current = fs.fullscreen
  }, [fs.fullscreen, expanded])

  // Escape leaves the expanded overlay; the page behind it stops scrolling.
  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") collapse()
    }
    window.addEventListener("keydown", onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      window.removeEventListener("keydown", onKey)
      document.body.style.overflow = prevOverflow
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded])

  return (
    <div
      ref={fs.wrapRef}
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card",
        // The expanded overlay rides above every page layer, inset like a dialog.
        expanded && "fixed inset-3 z-[1040] sm:inset-6",
        // While the OS owns the screen, the card fills it edge to edge.
        fs.fullscreen && "!inset-0 rounded-none border-0",
        className,
      )}
      role="group"
      aria-label={title ?? spec.title}
    >
      {/* card header — the graph title and credit on the left, the graph
          console on the right: follow · zoom · focus · relayout · lock ·
          fullscreen · close. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="min-w-[12rem] flex-1">
          <p className="truncate text-sm font-bold text-ink">{title ?? spec.title}</p>
          <p className="truncate pt-0.5 text-[0.625rem] font-semibold text-ink-faint">
            {t("diagram.flowCredit")}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {/* the step-by-step follow cluster — back / play-pause / forward */}
          <div
            className="flex items-center gap-0.5 rounded-xl border border-line bg-bg-soft/60 p-0.5"
            role="group"
            aria-label={t("diagram.followLabel")}
          >
            <CardToolButton label={t("diagram.followBack")} onClick={followBack}>
              <SkipBack className="size-3.5" />
            </CardToolButton>
            <CardToolButton
              label={following ? t("diagram.followPause") : t("diagram.followPlay")}
              onClick={toggleFollow}
              active={following}
            >
              {following ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
            </CardToolButton>
            <CardToolButton label={t("diagram.followNext")} onClick={followForward}>
              <SkipForward className="size-3.5" />
            </CardToolButton>
          </div>
          {/* the zoom cluster — out / fit / focus / in */}
          <div
            className="flex items-center gap-0.5 rounded-xl border border-line bg-bg-soft/60 p-0.5"
            role="group"
            aria-label={t("diagram.zoomGroup")}
          >
            <CardToolButton label={t("diagram.zoomOut")} onClick={() => flowRef.current?.zoomOut()}>
              <Minus className="size-3.5" />
            </CardToolButton>
            <CardToolButton label={t("diagram.fit")} onClick={() => flowRef.current?.fitView()}>
              <ChevronsRight className="size-3.5 rotate-45" />
            </CardToolButton>
            <CardToolButton label={t("diagram.focusSelection")} onClick={() => flowRef.current?.focusSelection()}>
              <span className="al-flow-focus-glyph" aria-hidden />
            </CardToolButton>
            <CardToolButton label={t("diagram.zoomIn")} onClick={() => flowRef.current?.zoomIn()}>
              <Plus className="size-3.5" />
            </CardToolButton>
          </div>
          {/* the layout cluster — relayout / lock / fullscreen / close */}
          <div className="flex items-center gap-0.5 rounded-xl border border-line bg-bg-soft/60 p-0.5">
            <CardToolButton label={t("diagram.relayout")} onClick={() => setRelayoutKey((k) => k + 1)}>
              <LayoutGrid className="size-3.5" />
            </CardToolButton>
            <CardToolButton
              label={locked ? t("diagram.unlock") : t("diagram.lock")}
              onClick={() => setLocked((v) => !v)}
              active={locked}
            >
              {locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}
            </CardToolButton>
            <CardToolButton label={t("diagram.fullscreen")} onClick={expand}>
              <Maximize2 className="size-3.5" />
            </CardToolButton>
            {expanded && (
              <CardToolButton label={t("diagram.exitFullscreen")} onClick={collapse}>
                <X className="size-3.5" />
              </CardToolButton>
            )}
          </div>
        </div>
      </div>

      {/* the graph — a comfortable study height inline, the whole remaining
          viewport when expanded */}
      <div className={cn("min-h-0 p-3", expanded ? "flex-1" : "h-[26rem] sm:h-[30rem]")}>
        <FlowDiagram
          ref={flowRef}
          spec={spec}
          hotId={hotId}
          onNodeClick={onNodeClick}
          locked={locked}
          relayoutKey={relayoutKey}
          className="h-full"
        />
      </div>

      {/* footer — the interaction hint + the kind colour key */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
        <p className="mb-0 text-[0.6875rem] text-ink-faint">{t("diagram.flowHint")}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {KIND_LEGEND.map(([kind, label]) => (
            <span
              key={kind}
              className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-faint"
            >
              <span aria-hidden className={cn("al-flow-swatch", `al-flow-swatch-${kind}`)} />
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/** A compact header tool button — the diagram console twin. */
function CardToolButton({
  label,
  onClick,
  active,
  children,
}: {
  label: string
  onClick: () => void
  active?: boolean
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          title={label}
          onClick={onClick}
          className={cn(
            "grid size-7 place-items-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
            active
              ? "bg-primary text-primary-ink"
              : "text-ink-soft hover:bg-surface-2 hover:text-primary",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
