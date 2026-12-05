import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Expand, Frame, Maximize2, Minimize2, Minus, Plus, RotateCcw, RefreshCw, X } from "lucide-react"
import { ModalPortal } from "@/components/common/ModalPortal"
import type { RealDiagram } from "@/lib/diagrams"
import { loadDiagramManifest, resolveDiagramKey } from "@/lib/diagrams"
import { getFlowGraph } from "@/physiology-engine/diagrams"
import { DiagramCard } from "@/components/common/DiagramCard"
import { FlowDiagramCard } from "@/components/common/FlowDiagramCard"
import { RealDiagramLoading, RealDiagramPane } from "@/components/common/RealDiagramViewer"
import { useBootstrapModal, useStageFullscreen } from "@/components/common/PanZoomStage"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/**
 * DiagramViewer — the polished way to study a diagram. Keys that resolve
 * through the real-diagram manifest (legacy aliases such as
 * "kidney-nephron", or direct real ids) render the real openly-licensed
 * illustration via RealDiagramPane; process-chart keys carrying an authored
 * flow-graph spec render the interactive React Flow graph (FlowDiagramCard);
 * the remaining physiology schematics (eye-optics, sarcomere, …) keep the
 * original interactive SVG pipeline with wheel zoom, drag to pan, a toolbar
 * and a Bootstrap-modal fullscreen.
 */

/** The zoom floor — zooming out may shrink the diagram to 25% of its fit
 *  size (a viewer must reduce the image when you zoom out); 8× is the
 *  readability ceiling for the dense process charts. */
const MIN_SCALE = 0.25
const MAX_SCALE = 8
/** The toolbar step — a tactile 25% per click, like a document reader. */
const ZOOM_STEP = 1.25
/** Minimum diagram overlap kept inside the frame when clamping pan (IMG-05). */
const PAN_OVERLAP_PX = 80

export function DiagramViewer({
  diagram,
  hotId,
  onRegionClick,
  title,
  className,
}: {
  diagram: string
  hotId?: string | null
  onRegionClick?: (sid: string) => void
  title?: string
  className?: string
}) {
  const { t } = useTranslation()
  // undefined = manifest still loading · null = legacy SVG · object = real image
  const [real, setReal] = useState<RealDiagram | null | undefined>(undefined)
  // The authored interactive process-graph spec behind this key, if any.
  const graph = getFlowGraph(diagram)

  useEffect(() => {
    let alive = true
    setReal(undefined)
    loadDiagramManifest()
      .then(() => {
        if (alive) {
          setReal(resolveDiagramKey(diagram))
        }
      })
      .catch(() => {
        if (alive) {
          setReal(null)
        }
      })
    return () => {
      alive = false
    }
  }, [diagram])

  // real-image path — the shared pane (its own toolbar, pins, per-diagram
  // credit, external source link and fullscreen) framed in the same study
  // card chrome the legacy path renders, so every diagram card reads as one
  // component across the app
  if (real) {
    return (
      <div
        className={cn(
          "min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card",
          className,
        )}
      >
        <RealDiagramPane
          diagram={real}
          title={title}
          activeSid={hotId}
          onHotspotClick={onRegionClick}
          className="min-w-0 p-3"
        />
      </div>
    )
  }

  // the manifest decides between real image, flow graph and SVG — show a
  // stub until it has
  if (real === undefined) {
    return <RealDiagramLoading className={className} />
  }

  // process-graph path — keys with an authored spec render the interactive
  // React Flow graph (drag, zoom, minimap, animated flow, step highlight)
  if (graph) {
    return (
      <FlowDiagramCard
        spec={graph}
        hotId={hotId}
        onNodeClick={onRegionClick}
        title={title ?? graph.title}
        className={className}
      />
    )
  }

  return (
    <LegacyDiagramViewer
      diagram={diagram}
      hotId={hotId}
      onRegionClick={onRegionClick}
      title={title}
      className={className}
      labels={{
        zoomIn: t("diagram.zoomIn"),
        zoomOut: t("diagram.zoomOut"),
        fit: t("diagram.fit"),
        originalSize: t("diagram.originalSize"),
        reset: t("diagram.reset"),
        reload: t("diagram.reload"),
        reloadDone: t("diagram.reloadDone"),
        fullscreen: t("diagram.fullscreen"),
        exitFullscreen: t("diagram.exitFullscreen"),
        fallbackTitle: t("diagram.title"),
        credit: t("diagram.credit"),
        hint: t("diagram.hint"),
      }}
    />
  )
}

/** The original interactive-SVG pipeline for the physiology process charts. */
function LegacyDiagramViewer({
  diagram,
  hotId,
  onRegionClick,
  title,
  className,
  labels,
}: {
  diagram: string
  hotId?: string | null
  onRegionClick?: (sid: string) => void
  title?: string
  className?: string
  labels: {
    zoomIn: string
    zoomOut: string
    fit: string
    originalSize: string
    reset: string
    reload: string
    reloadDone: string
    fullscreen: string
    exitFullscreen: string
    fallbackTitle: string
    credit: string
    hint: string
  }
}) {
  const [scale, setScale] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [full, setFull] = useState(false)
  // The proactive reload signal — bumping it re-fetches the schematic SVG
  // through the retry counter the DiagramCard path already owns (IMG-03).
  const [reloadSignal, setReloadSignal] = useState(0)
  // React state (not a ref!) so the grab/grabbing cursor actually repaints
  const [grabbing, setGrabbing] = useState(false)
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  const frameRef = useRef<HTMLDivElement | null>(null)
  const frameBigRef = useRef<HTMLDivElement | null>(null)
  // The transformed content wrappers — measured for the pan clamp (IMG-05).
  const contentRef = useRef<HTMLDivElement | null>(null)
  const contentBigRef = useRef<HTMLDivElement | null>(null)
  // Two-pointer pinch state (IMG-12) — the distance ratio drives the scale.
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ startDist: number; startScale: number; px: number; py: number } | null>(null)
  // Mirrors of the live transform so the stable zoomBy closure reads fresh
  // values without re-subscribing the wheel listener on every zoom step.
  const scaleRef = useRef(scale)
  const offsetRef = useRef(offset)
  scaleRef.current = scale
  offsetRef.current = offset
  const modalRef = useBootstrapModal(full, () => setFull(false))
  // TRUE OS fullscreen for the whole viewer card (header + frame + footer):
  // the Fullscreen API promotes this very wrapper, the ONE mounted inline
  // frame keeps the shared zoom/pan transform, and the Bootstrap modal
  // below stays as the fallback where the API is unavailable
  const fs = useStageFullscreen<HTMLDivElement>()
  /** The expand control: OS fullscreen first, the modal console as fallback. */
  const toggleFullscreen = () => {
    if (fs.fullscreen) {
      fs.exit()
      return
    }
    if (!fs.enter()) setFull(true)
  }

  /** The live frame element — the fullscreen modal swaps the refs. */
  const activeFrame = useCallback(() => {
    return full ? frameBigRef.current : frameRef.current
  }, [full])

  /** The live transformed content wrapper — measured for the pan clamp. */
  const activeContent = useCallback(() => {
    return full ? contentBigRef.current : contentRef.current
  }, [full])

  /** Clamp the pan offset (IMG-05): the scaled diagram must keep at least
   *  min(PAN_OVERLAP_PX, 25 % of its rendered size) inside the frame on each
   *  axis, so a drag can never fling it fully out of view. */
  const clampOffset = useCallback(
    (x: number, y: number, s: number) => {
      const frame = activeFrame()
      const content = activeContent()
      // Without geometry there is nothing to clamp against.
      if (!frame || !content) {
        return { x, y }
      }
      // The rendered footprint at the requested scale (origin top-left).
      const w = content.offsetWidth * s
      const h = content.offsetHeight * s
      // The demanded overlap per axis — never more than a quarter of the diagram.
      const overlapX = Math.min(PAN_OVERLAP_PX, w * 0.25)
      const overlapY = Math.min(PAN_OVERLAP_PX, h * 0.25)
      // The window each axis allows: the right/bottom edge must stay inside,
      // the left/top edge must not pass the far side.
      const loX = overlapX - w
      const hiX = frame.clientWidth - overlapX
      const loY = overlapY - h
      const hiY = frame.clientHeight - overlapY
      // A degenerate (empty) window falls back to the top-left corner.
      const nextX = loX > hiX ? 0 : Math.min(hiX, Math.max(loX, x))
      const nextY = loY > hiY ? 0 : Math.min(hiY, Math.max(loY, y))
      return { x: nextX, y: nextY }
    },
    [activeFrame, activeContent],
  )

  // a new diagram starts from a clean slate
  useEffect(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [diagram])

  const reset = useCallback(() => {
    setScale(1)
    setOffset({ x: 0, y: 0 })
  }, [])

  /** Fit — back to the contain-fit default (100%) from wherever the user
   *  roamed, including any sub-fit shrink. */
  const fit = useCallback(() => {
    reset()
  }, [reset])

  /** 1:1 — the diagram's authored SVG footprint: the artwork at its
   *  intrinsic pixel width, the closest a generated process chart has to an
   *  "original size". */
  const originalSize = useCallback(() => {
    const content = activeContent()
    const svg = content?.querySelector("svg") as SVGSVGElement | null
    const frame = activeFrame()
    if (!content || !svg || !frame) {
      reset()
      return
    }
    // the authored viewBox width in CSS pixels (the inlined SVG fills its
    // container, so the intrinsic width comes from the viewBox).
    const viewBox = svg.viewBox.baseVal
    const intrinsic = viewBox && viewBox.width > 0 ? viewBox.width : svg.clientWidth || content.offsetWidth
    // scale so the rendered width equals the authored width.
    const target = Math.min(MAX_SCALE, Math.max(MIN_SCALE, intrinsic / Math.max(1, content.offsetWidth)))
    setScale(target)
    setOffset({ x: 0, y: 0 })
  }, [activeContent, activeFrame, reset])

  /** Zoom by a factor anchored at the frame CENTER (IMG-11): the content
   *  point under the center stays under the center across the zoom, and the
   *  resulting offset is clamped to the frame bounds (IMG-05). Reads the
   *  transform through refs so the callback identity stays stable. */
  const zoomBy = useCallback(
    (factor: number) => {
      const frame = activeFrame()
      const s = scaleRef.current
      const o = offsetRef.current
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s * factor))
      // A clamped no-change zoom keeps the current view untouched.
      if (next === s) {
        return
      }
      // Anchor the zoom at the frame center: the content point under the
      // center maps back under the center at the new scale.
      let nx = o.x
      let ny = o.y
      if (frame) {
        const cx = frame.clientWidth / 2
        const cy = frame.clientHeight / 2
        const ratio = next / s
        nx = cx - ratio * (cx - o.x)
        ny = cy - ratio * (cy - o.y)
      }
      // The pan clamp keeps the diagram anchored inside the frame (IMG-05).
      const clamped = clampOffset(nx, ny, next)
      setScale(next)
      setOffset(clamped)
    },
    [activeFrame, clampOffset],
  )

  // wheel zoom on whichever frame is live (inline + fullscreen modal) —
  // plain wheels bubble so the page keeps scrolling (IMG-06)
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      // Only ctrl/cmd rolls zoom — a plain wheel must scroll the page (IMG-06).
      if (!(e.ctrlKey || e.metaKey)) {
        return
      }
      e.preventDefault()
      zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)
    }
    const els = [frameRef.current, frameBigRef.current].filter(Boolean) as HTMLDivElement[]
    for (const el of els) {
      el.addEventListener("wheel", onWheel, { passive: false })
    }
    return () => {
      for (const el of els) {
        el.removeEventListener("wheel", onWheel)
      }
    }
  }, [zoomBy, full, diagram])

  /** Begin a two-pointer pinch (IMG-12): record the start distance, the start
   *  scale and the content point under the midpoint so it stays put. */
  const beginPinch = useCallback(() => {
    const pts = Array.from(pointers.current.values())
    if (pts.length < 2) {
      return
    }
    const frame = activeFrame()
    const rect = frame?.getBoundingClientRect()
    // Without a frame rect the pinch cannot anchor — ignore the gesture.
    if (!rect) {
      return
    }
    const [a, b] = pts
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
    const midX = (a.x + b.x) / 2 - rect.left
    const midY = (a.y + b.y) / 2 - rect.top
    // The content point (untransformed coordinates) under the initial midpoint.
    pinch.current = {
      startDist: dist,
      startScale: scale,
      px: (midX - offset.x) / scale,
      py: (midY - offset.y) / scale,
    }
  }, [activeFrame, scale, offset])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) {
      return
    }
    // capture on the frame itself so drags survive leaving the diagram
    e.currentTarget.setPointerCapture?.(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      // A single pointer begins a plain drag.
      drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
      setGrabbing(true)
    } else if (pointers.current.size === 2) {
      // A second pointer upgrades the gesture to a pinch (IMG-12).
      drag.current = null
      beginPinch()
    }
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) {
      return
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const pts = Array.from(pointers.current.values())
    if (pts.length >= 2 && pinch.current) {
      // Pinch zoom (IMG-12): the distance ratio drives the scale while the
      // recorded midpoint content point stays under the fingers.
      const frame = activeFrame()
      const rect = frame?.getBoundingClientRect()
      if (!rect) {
        return
      }
      const [a, b] = pts
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const p = pinch.current
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (p.startScale * dist) / p.startDist))
      const midX = (a.x + b.x) / 2 - rect.left
      const midY = (a.y + b.y) / 2 - rect.top
      // Midpoint anchored: the initial content point maps back under the live midpoint.
      const clamped = clampOffset(midX - next * p.px, midY - next * p.py, next)
      setScale(next)
      setOffset(clamped)
      return
    }
    if (!drag.current) {
      return
    }
    // Plain drag — clamped so the diagram stays anchored inside the frame (IMG-05).
    const clamped = clampOffset(
      drag.current.ox + (e.clientX - drag.current.x),
      drag.current.oy + (e.clientY - drag.current.y),
      scale,
    )
    setOffset(clamped)
  }
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(e.pointerId)) {
      return
    }
    const remaining = pointers.current.size
    if (remaining < 2) {
      // Fewer than two pointers — the pinch is over.
      pinch.current = null
    }
    if (remaining === 1) {
      // A finger survived the pinch — re-anchor a plain drag on it.
      const [rest] = Array.from(pointers.current.values())
      drag.current = { x: rest.x, y: rest.y, ox: offset.x, oy: offset.y }
    } else if (remaining === 0) {
      drag.current = null
      setGrabbing(false)
    }
  }

  /** The proactive reload — bumps the signal so the DiagramCard pipeline
   *  genuinely re-fetches the schematic, and confirms with a toast. */
  const reloadDiagram = useCallback(() => {
    setReloadSignal((n) => n + 1)
    setScale(1)
    setOffset({ x: 0, y: 0 })
    toast.success(labels.reloadDone)
  }, [labels.reloadDone])

  /** The pan/zoom frame — reused inline (natural height under a generous
   *  80 vh cap, IMG-10) and in the fullscreen modal. */
  const frame = (isFull: boolean) => (
    <div
      ref={isFull ? frameBigRef : frameRef}
      className={cn(
        "al-svg-frame relative touch-pan-y select-none overflow-hidden rounded-xl border border-line bg-surface",
        isFull ? "h-[75vh]" : "max-h-[80vh]",
      )}
      style={{ cursor: grabbing ? "grabbing" : "grab" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        ref={isFull ? contentBigRef : contentRef}
        className={cn("origin-top-left p-3", !grabbing && "transition-transform duration-100 ease-out")}
        style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})` }}
      >
        {/* reloadSignal rides the key so a bump remounts the card and its
            fetch effect — the genuine re-fetch path for the schematic SVG */}
        <DiagramCard
          key={`${diagram}-${reloadSignal}`}
          diagram={diagram}
          hotId={hotId}
          onRegionClick={onRegionClick}
          className="w-full"
        />
      </div>
    </div>
  )

  return (
    <div
      ref={fs.wrapRef}
      className={cn(
        "al-figpane min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card",
        className,
      )}
    >
      {/* card header — the diagram title and its attribution on the left,
          the advanced zoom console on the right: − / live percentage / + /
          fit / 1:1 / reset / fullscreen. Zooming out now REDUCES the diagram
          (the floor is 25% of fit), so every control behaves like a proper
          document reader. */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="min-w-[12rem] flex-1">
          <p className="truncate text-sm font-bold text-ink">{title ?? labels.fallbackTitle}</p>
          <p className="truncate pt-0.5 text-[0.625rem] font-semibold text-ink-faint">
            {labels.credit}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-0.5 rounded-xl border border-line bg-bg-soft/60 p-0.5">
          <ToolbarButton label={labels.zoomOut} onClick={() => zoomBy(1 / ZOOM_STEP)}>
            <Minus className="size-3.5" />
          </ToolbarButton>
          <span
            className="min-w-[2.75rem] text-center font-mono text-[0.6875rem] font-bold tabular-nums text-ink-soft"
            aria-live="off"
          >
            {Math.round(scale * 100)}%
          </span>
          <ToolbarButton label={labels.zoomIn} onClick={() => zoomBy(ZOOM_STEP)}>
            <Plus className="size-3.5" />
          </ToolbarButton>
          <span aria-hidden className="mx-0.5 h-4 w-px bg-line" />
          <ToolbarButton label={labels.fit} onClick={fit}>
            <Frame className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton label={labels.originalSize} onClick={originalSize}>
            <Expand className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton label={labels.reset} onClick={reset}>
            <RotateCcw className="size-3.5" />
          </ToolbarButton>
          {/* Reload image — genuinely re-fetch the schematic on demand. */}
          <ToolbarButton label={labels.reload} onClick={reloadDiagram}>
            <RefreshCw className="size-3.5" />
          </ToolbarButton>
          <ToolbarButton
            label={fs.fullscreen || full ? labels.exitFullscreen : labels.fullscreen}
            onClick={toggleFullscreen}
          >
            {fs.fullscreen || full ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </ToolbarButton>
        </div>
      </div>

      {/* pan/zoom frame */}
      <div className="p-3">{frame(false)}</div>

      {/* footer — the interaction hint + the tissue color key */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3">
        <p className="mb-0 text-[0.6875rem] text-ink-faint">{labels.hint}</p>
        <DiagramLegend />
      </div>

      {/* fullscreen — a Bootstrap modal carrying the same diagram at the
          shared zoom, portalled to body (the lab stage's transform ancestors
          used to break the modal's fixed positioning) and carrying its own
          zoom console bound to the same shared transform */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={modalRef} aria-hidden="true">
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6">{title ?? labels.fallbackTitle}</h2>
                <button
                  type="button"
                  className="btn btn-soft btn-sm px-2"
                  aria-label={labels.exitFullscreen}
                  onClick={() => setFull(false)}
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="modal-body">
                {frame(true)}
                {/* the fullscreen console — identical controls, same shared zoom */}
                <div className="al-stage-console flex items-center justify-center gap-0.5">
                  <ToolbarButton label={labels.zoomOut} onClick={() => zoomBy(1 / ZOOM_STEP)}>
                    <Minus className="size-3.5" />
                  </ToolbarButton>
                  <span className="min-w-[2.75rem] text-center font-mono text-[0.6875rem] font-bold tabular-nums text-ink-soft">
                    {Math.round(scale * 100)}%
                  </span>
                  <ToolbarButton label={labels.zoomIn} onClick={() => zoomBy(ZOOM_STEP)}>
                    <Plus className="size-3.5" />
                  </ToolbarButton>
                  <span aria-hidden className="mx-0.5 h-4 w-px bg-line" />
                  <ToolbarButton label={labels.fit} onClick={fit}>
                    <Frame className="size-3.5" />
                  </ToolbarButton>
                  <ToolbarButton label={labels.originalSize} onClick={originalSize}>
                    <Expand className="size-3.5" />
                  </ToolbarButton>
                  <ToolbarButton label={labels.reset} onClick={reset}>
                    <RotateCcw className="size-3.5" />
                  </ToolbarButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  )
}

/** A compact header tool button — the Tailwind twin of the stage's
 *  StageToolButton, sized for the diagram card header row. */
function ToolbarButton({
  label,
  onClick,
  children,
}: {
  /** accessible name + tooltip text. */
  label: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={onClick}
          className="grid size-7 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Tissue color key shared by all generated diagrams. */
function DiagramLegend() {
  const items: [string, string][] = [
    ["--al-diag-art-line", "arteries"],
    ["--al-diag-ven-line", "veins"],
    ["--al-diag-bone-line", "bone"],
    ["--al-diag-mus-line", "muscle"],
    ["--al-diag-ner-line", "nerve"],
    ["--al-diag-organ", "organs"],
  ]
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {items.map(([v, label]) => (
        <span key={label} className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-faint">
          <span
            aria-hidden
            className="inline-block size-2.5 rounded-full border border-black/10"
            style={{ background: `var(${v}, #999)` }}
          />
          {label}
        </span>
      ))}
    </div>
  )
}
