import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Expand, ExternalLink, Frame, Maximize2, Minimize2, Minus, Plus, RotateCcw, RefreshCw, X } from "lucide-react"
import { ModalPortal } from "@/components/common/ModalPortal"
import { usePlateSrc } from "@/components/common/DynamicImage"
import {
  PanZoomStage,
  StageToolButton,
  useBootstrapModal,
  useStageFullscreen,
  type PanZoomStageHandle,
  type PanZoomState,
} from "@/components/common/PanZoomStage"
import { asset, cn } from "@/lib/utils"

export interface FigureMeta {
  id: string
  file: string
  /** remote Wikimedia Commons hotlink URL — preferred when present. */
  url?: string
  title: string
  license: string
  credit: string
  sourceName: string
  sourceUrl: string
  systems?: string[]
}

/**
 * FigureViewer — study a real anatomical figure: wheel/pinch zoom anchored
 * at the cursor, drag to pan, a live zoom badge, fullscreen (Bootstrap
 * modal with its own independent zoom), and the full source credit with a
 * link to the original (license + author + Wikimedia Commons page). The
 * stage clips, so a figure can never push a horizontal scrollbar into the
 * layout.
 *
 * The inline stage runs the dynamic height engine (Task 12): the stage
 * height is computed from the figure's aspect ratio (figure minimum 400 px,
 * 80 vh cap, zoom-aware growth) with Fit / 1:1 toolbar commands.
 */
export function FigureViewer({
  figure,
  className,
}: {
  figure: FigureMeta
  className?: string
}) {
  const { t } = useTranslation()
  const stageRef = useRef<PanZoomStageHandle>(null)
  const fullStageRef = useRef<PanZoomStageHandle>(null)
  const [full, setFull] = useState(false)
  // The proactive reload signal — bumping it makes the stage genuinely
  // re-fetch the figure through a cache-busting URL (SKL-16).
  const [reloadSignal, setReloadSignal] = useState(0)
  const modalRef = useBootstrapModal(full, () => setFull(false))
  // TRUE OS fullscreen for the whole figure pane (toolbar + stage + credit)
  // — the Bootstrap modal stays as the fallback where the API is unavailable
  const fs = useStageFullscreen<HTMLDivElement>()
  /** The expand control: OS fullscreen first, the modal console as fallback. */
  const toggleFullscreen = () => {
    if (fs.fullscreen) {
      fs.exit()
      return
    }
    if (!fs.enter()) setFull(true)
  }

  // Hot-link sourcing (IMG-HL) with the opt-in offline cache (PLATE-CACHE-01):
  // the student's own downloaded copy wins when cached, the Commons hotlink
  // stands otherwise; the plates are never stored in the repo. A dead remote
  // surfaces the stage's own retry card (open-source link + reload), never a
  // bundled local copy. The `file` field stays a provenance record only.
  const stageSrc = usePlateSrc(figure.url ?? asset(figure.file))

  // zoom percentage badge — identical in the inline stage and the fullscreen modal
  const zoomBadge = (st: PanZoomState) => (
    <span className="al-figzoom">{Math.round(st.fit * st.scale * 100)}%</span>
  )

  /** The stage itself — reused inline and inside the fullscreen modal (independent zoom states).
   *  The inline stage activates the dynamic height engine; fullscreen keeps its 72 vh class. */
  const renderStage = (isFull: boolean) => (
    <PanZoomStage
      ref={isFull ? fullStageRef : stageRef}
      src={stageSrc}
      alt={figure.title}
      stageLabel={`${figure.title} — ${t("figures.dragHint")}`}
      maxHeightClass={isFull ? "h-[72vh]" : undefined}
      imageKind={isFull ? undefined : "figure"}
      skeletonLabel={`${t("common.loading")} ${figure.title}`}
      overlay={zoomBadge}
      reloadSignal={reloadSignal}
    />
  )

  /** The proactive reload — genuinely re-fetches the figure (cache-busting)
   *  and confirms with a toast so the button always feels like it did something. */
  const reloadFigure = () => {
    setReloadSignal((n) => n + 1)
    toast.success(t("figures.reloadDone"))
  }

  /** The fullscreen control row — the modal's OWN toolbar bound to the
   *  fullscreen stage handle, so zoom actually works while expanded (the
   *  inline buttons behind the backdrop used to drive the hidden inline
   *  stage, leaving fullscreen unzoomable from its controls). */
  const fullToolbar = (
    <div className="al-stage-console d-flex align-items-center justify-content-center gap-1">
      <StageToolButton label={t("figures.zoomOut")} onClick={() => fullStageRef.current?.zoomOut()}>
        <Minus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.zoomIn")} onClick={() => fullStageRef.current?.zoomIn()}>
        <Plus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.reset")} onClick={() => fullStageRef.current?.reset()}>
        <RotateCcw className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.fit")} onClick={() => fullStageRef.current?.fitToContainer()}>
        <Frame className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.originalSize")} onClick={() => fullStageRef.current?.originalSize()}>
        <Expand className="size-4" />
      </StageToolButton>
    </div>
  )

  return (
    <div ref={fs.wrapRef} className={cn("al-figpane min-w-0", className)}>
      {/* toolbar */}
      <div className="d-flex align-items-center justify-content-between gap-2 pb-2">
        <span className="text-truncate small fw-bold text-uppercase tracking-wider text-ink-faint">
          {figure.title}
        </span>
        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          <StageToolButton label={t("figures.zoomOut")} onClick={() => stageRef.current?.zoomOut()}>
            <Minus className="size-4" />
          </StageToolButton>
          <StageToolButton label={t("figures.zoomIn")} onClick={() => stageRef.current?.zoomIn()}>
            <Plus className="size-4" />
          </StageToolButton>
          <StageToolButton label={t("figures.reset")} onClick={() => stageRef.current?.reset()}>
            <RotateCcw className="size-4" />
          </StageToolButton>
          {/* Fit to container — reset the zoom AND restore the optimal height. */}
          <StageToolButton label={t("figures.fit")} onClick={() => stageRef.current?.fitToContainer()}>
            <Frame className="size-4" />
          </StageToolButton>
          {/* Original size — the artwork at 100 % scale in a natural-height stage. */}
          <StageToolButton label={t("figures.originalSize")} onClick={() => stageRef.current?.originalSize()}>
            <Expand className="size-4" />
          </StageToolButton>
          {/* Reload image — genuinely re-fetch the figure on demand (SKL-16). */}
          <StageToolButton label={t("figures.reload")} onClick={reloadFigure}>
            <RefreshCw className="size-4" />
          </StageToolButton>
          <StageToolButton
            label={fs.fullscreen || full ? t("figures.exitFullscreen") : t("figures.fullscreen")}
            onClick={toggleFullscreen}
          >
            {fs.fullscreen || full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </StageToolButton>
        </div>
      </div>

      {/* pan/zoom stage — contain-fits the figure and clips all overflow */}
      {renderStage(false)}

      {/* credit line */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        <p className="text-[0.6875rem] leading-relaxed text-ink-faint">
          <span className="font-bold text-ink-soft">{t("figures.credit")}:</span> {figure.credit} ·{" "}
          {figure.license}
        </p>
        <a
          href={figure.sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] font-bold text-primary transition-colors hover:text-accent"
        >
          {t("figures.viewOriginal")}
          <ExternalLink className="size-3" />
        </a>
      </div>

      {/* fullscreen — a Bootstrap modal carrying the same figure at its own
          zoom, portalled to body so ancestor transforms cannot break the
          fixed positioning, with its own control row for the modal's stage */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={modalRef} aria-hidden="true">
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6">{figure.title}</h2>
                <button
                  type="button"
                  className="btn btn-soft btn-sm px-2"
                  aria-label={t("diagram.exitFullscreen")}
                  onClick={() => setFull(false)}
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="modal-body">
                {renderStage(true)}
                {fullToolbar}
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  )
}
