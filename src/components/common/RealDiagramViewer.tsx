import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Expand, ExternalLink, Frame, Info, Maximize2, Minimize2, Minus, Plus, RotateCcw, RefreshCw, X } from "lucide-react"
import { ModalPortal } from "@/components/common/ModalPortal"
import { usePlateSrc } from "@/components/common/DynamicImage"
import type { DiagramHotspot, RealDiagram } from "@/lib/diagrams"
import {
  diagramFileUrl,
  diagramManifestFailed,
  loadDiagramManifest,
  resolveDiagramFor,
} from "@/lib/diagrams"
import { minStageHeight } from "@/lib/ImageSizer"
import {
  PanZoomStage,
  StageToolButton,
  useBootstrapModal,
  useStageFullscreen,
  type PanZoomStageHandle,
  type PanZoomState,
} from "@/components/common/PanZoomStage"
import { SkeletonGate, SkeletonImage, useLoadGate } from "@/components/common/skeleton/SkeletonLoader"
import { LoadingKeys, useLoadingStore } from "@/stores/LoadingStore"
import { cn } from "@/lib/utils"

/**
 * RealDiagramViewer — the atlas 2D Diagram tab viewer for the 62 real,
 * openly-licensed medical illustrations catalogued in `public/data/diagrams.json`.
 * Resolves the best diagram for the selected structure (structure mapping →
 * system default → legacy key), then studies it on a shared PanZoomStage
 * with counter-scaled hotspot pins, fullscreen and a full attribution modal.
 */

/** Skeleton shown while the diagram manifest is still resolving — reserves
 *  the study footprint so nothing shifts when the real illustration lands. */
export function RealDiagramLoading({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <div className={cn("min-w-0", className)} role="status" aria-live="polite">
      {/* The reservation uses the diagram kind floor (IMG-01) so the skeleton
          never under-reserves against the settled stage's 500 px minimum. */}
      <SkeletonImage kind="diagram" minHeight={minStageHeight("diagram")} className="w-full" label={t("common.loading")} />
    </div>
  )
}

/**
 * Hotspot pin layer rendered INSIDE the PanZoomStage transform wrapper, so
 * the pins pan and zoom with the image while staying a constant on-screen
 * size: each pin is counter-scaled by `1 / (fit * scale)`.
 */
export function RealDiagramPinLayer({
  hotspots,
  activeSid,
  onHotspotClick,
  fit,
  scale,
}: {
  hotspots: DiagramHotspot[]
  /** the structure id to highlight (the selected structure). */
  activeSid?: string | null
  /** called with the hotspot's structure id when a pin is clicked. */
  onHotspotClick?: (sid: string) => void
  /** contain-fit factor from the stage render-prop state. */
  fit: number
  /** user zoom factor from the stage render-prop state. */
  scale: number
}) {
  // counter-scale keeps every pin exactly 20 CSS px on screen, whatever the zoom
  const pinScale = 1 / Math.max(fit * scale, 0.0001)
  return (
    <>
      {hotspots.map((h, idx) => (
        <span
          key={`${h.sid ?? h.label}-${idx}`}
          className="absolute block"
          style={{
            left: `${h.x}%`,
            top: `${h.y}%`,
            transform: `translate(-50%, -50%) scale(${pinScale})`,
          }}
        >
          <button
            type="button"
            className={cn("al-hotspot", h.sid != null && h.sid === activeSid && "is-active")}
            aria-label={h.label}
            onClick={() => {
              if (h.sid) {
                onHotspotClick?.(h.sid)
              }
            }}
          >
            <span className="al-hotspot-tip">{h.label}</span>
          </button>
        </span>
      ))}
    </>
  )
}

/**
 * RealDiagramPane — the full toolbar + stage + attribution viewer for an
 * already-resolved RealDiagram. Shared by RealDiagramViewer (atlas Diagram
 * tab), DiagramViewer's real-image path and the FiguresPanel gallery cards.
 *
 * `size="study"` (default) enables the dynamic height engine: the stage
 * computes its height from the artwork's aspect ratio (diagram minimum
 * 500 px, 80 vh cap, zoom-aware growth, Fit / 1:1 toolbar commands).
 * `size="gallery"` keeps the fixed card height for gallery thumbnails.
 */
export function RealDiagramPane({
  diagram,
  title,
  activeSid,
  onHotspotClick,
  className,
  maxHeightClass,
  size = "study",
}: {
  /** the resolved real diagram to display. */
  diagram: RealDiagram
  /** toolbar title override (defaults to the diagram's own title). */
  title?: string
  /** the structure id whose pin should glow (defaults to nothing). */
  activeSid?: string | null
  onHotspotClick?: (sid: string) => void
  className?: string
  /** stage height class (default "h-[380px]") — fixed contexts only. */
  maxHeightClass?: string
  /** "study" enables dynamic height; "gallery" keeps the fixed card height. */
  size?: "study" | "gallery"
}) {
  const { t } = useTranslation()
  const stageRef = useRef<PanZoomStageHandle>(null)
  const fullStageRef = useRef<PanZoomStageHandle>(null)
  const [full, setFull] = useState(false)
  const [attribution, setAttribution] = useState(false)
  // The proactive reload signal — bumping it makes the stage genuinely
  // re-fetch the artwork through a cache-busting URL (SKL-16).
  const [reloadSignal, setReloadSignal] = useState(0)
  const fullModalRef = useBootstrapModal(full, () => setFull(false))
  const attributionModalRef = useBootstrapModal(attribution, () => setAttribution(false))
  // TRUE OS fullscreen for the whole pane (toolbar + stage + credit): the
  // Fullscreen API promotes this very wrapper so the ONE mounted stage
  // keeps its zoom, pan and decoded artwork — the Bootstrap modal below is
  // only the fallback for environments where the API is unavailable
  const fs = useStageFullscreen<HTMLDivElement>()
  /** The expand control: OS fullscreen when the API serves it, the modal
   *  console otherwise; the same button leaves either mode again. */
  const toggleFullscreen = () => {
    if (fs.fullscreen) {
      fs.exit()
      return
    }
    if (!fs.enter()) setFull(true)
  }

  // Hot-link sourcing (IMG-HL) with the opt-in offline cache (PLATE-CACHE-01):
  // the student's downloaded copy wins when cached, the Commons hotlink from
  // the manifest stands otherwise — nothing is stored in the repo. A dead
  // remote surfaces the stage's own retry card (open-source link + reload),
  // never a bundled local copy.
  const stageSrc = usePlateSrc(diagramFileUrl(diagram))

  const hotspots = diagram.hotspots ?? []
  const heading = title ?? diagram.title

  // Manifest-declared dimensions (IMG-02) — memoized so the stage's pre-decode
  // height effect does not re-run on every pane render. Zeroed dimensions make
  // the stage's sizer fall back to the diagram kind's typical aspect ratio.
  const naturalSize = useMemo(
    () =>
      diagram.width > 0 && diagram.height > 0
        ? { width: diagram.width, height: diagram.height }
        : { width: 0, height: 0 },
    [diagram.width, diagram.height],
  )

  const zoomBadge = (st: PanZoomState) => (
    <span className="al-figzoom">{Math.round(st.fit * st.scale * 100)}%</span>
  )

  /** The pins for a stage render-prop — shared by the inline and fullscreen stages. */
  const pins = (st: PanZoomState) =>
    hotspots.length > 0 ? (
      <RealDiagramPinLayer
        hotspots={hotspots}
        activeSid={activeSid}
        onHotspotClick={onHotspotClick}
        fit={st.fit}
        scale={st.scale}
      />
    ) : null

  /** The stage — reused inline and inside the fullscreen modal (independent zoom states).
   *  Study mode activates the dynamic height engine; gallery and fullscreen keep fixed classes.
   *  The inline STUDY stage OPENS AT THE FIT (the whole plate contain-fitted,
   *  exactly the Fit toolbar command's state — reserved BEFORE the artwork
   *  decodes through the manifest's declared size, so the fitted height is
   *  already standing when the image lands): the old 75 %-of-natural opening
   *  cropped the plate on arrival and made every session start by hunting
   *  for the Fit button. The fullscreen console and the gallery thumbnails
   *  keep the contain-fit opening likewise (they are explicit inspect
   *  actions). */
  const renderStage = (isFull: boolean) => (
    <PanZoomStage
      ref={isFull ? fullStageRef : stageRef}
      src={stageSrc}
      alt={diagram.title}
      stageLabel={`${diagram.title} — ${t("diagram.dragHint")}`}
      maxHeightClass={isFull ? "h-[72vh]" : maxHeightClass}
      imageKind={isFull ? undefined : size === "study" ? "diagram" : undefined}
      naturalSize={naturalSize}
      priority={!isFull && size === "study"}
      skeletonLabel={`${t("common.loading")} ${diagram.title}`}
      overlay={zoomBadge}
      reloadSignal={reloadSignal}
    >
      {pins}
    </PanZoomStage>
  )

  /** The proactive reload — genuinely re-fetches the artwork (cache-busting)
   *  and confirms with a toast so the button always feels like it did something. */
  const reloadArtwork = () => {
    setReloadSignal((n) => n + 1)
    toast.success(t("diagram.reloadDone"))
  }

  /** The credit line — reused under the inline stage and inside the fullscreen modal. */
  const creditRow = (
    <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">
      <span className="font-bold text-ink-soft">{t("figures.credit")}:</span> {diagram.credit} ·{" "}
      {diagram.license}
    </p>
  )

  /** The fullscreen control row — the modal's OWN toolbar bound to the
   *  fullscreen stage handle, so every zoom control works while expanded. */
  const fullToolbar = (
    <div className="al-stage-console d-flex align-items-center justify-content-center gap-1">
      <StageToolButton label={t("diagram.zoomOut")} onClick={() => fullStageRef.current?.zoomOut()}>
        <Minus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("diagram.zoomIn")} onClick={() => fullStageRef.current?.zoomIn()}>
        <Plus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("diagram.reset")} onClick={() => fullStageRef.current?.reset()}>
        <RotateCcw className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("diagram.fit")} onClick={() => fullStageRef.current?.fitToContainer()}>
        <Frame className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("diagram.originalSize")} onClick={() => fullStageRef.current?.originalSize()}>
        <Expand className="size-4" />
      </StageToolButton>
    </div>
  )

  return (
    <div ref={fs.wrapRef} className={cn("al-figpane min-w-0", className)}>
      {/* toolbar */}
      <div className="d-flex align-items-center justify-content-between gap-2 pb-2">
        <div className="d-flex align-items-center gap-2 min-w-0">
          <span className="text-truncate small fw-bold text-uppercase tracking-wider text-ink-faint">
            {heading}
          </span>
          <span
            className="badge rounded-pill bg-primary-soft text-primary text-uppercase flex-shrink-0"
            title={diagram.sourceName}
          >
            {t("diagram.real")}
          </span>
        </div>
        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          <StageToolButton label={t("diagram.zoomOut")} onClick={() => stageRef.current?.zoomOut()}>
            <Minus className="size-4" />
          </StageToolButton>
          <StageToolButton label={t("diagram.zoomIn")} onClick={() => stageRef.current?.zoomIn()}>
            <Plus className="size-4" />
          </StageToolButton>
          <StageToolButton label={t("diagram.reset")} onClick={() => stageRef.current?.reset()}>
            <RotateCcw className="size-4" />
          </StageToolButton>
          {/* Fit to container — reset the zoom AND restore the optimal height. */}
          <StageToolButton label={t("diagram.fit")} onClick={() => stageRef.current?.fitToContainer()}>
            <Frame className="size-4" />
          </StageToolButton>
          {/* Original size — the artwork at 100 % scale in a natural-height stage. */}
          <StageToolButton label={t("diagram.originalSize")} onClick={() => stageRef.current?.originalSize()}>
            <Expand className="size-4" />
          </StageToolButton>
          {/* Reload image — genuinely re-fetch the artwork on demand (SKL-16). */}
          <StageToolButton label={t("diagram.reload")} onClick={reloadArtwork}>
            <RefreshCw className="size-4" />
          </StageToolButton>
          <StageToolButton
            label={fs.fullscreen || full ? t("diagram.exitFullscreen") : t("diagram.fullscreen")}
            onClick={toggleFullscreen}
          >
            {fs.fullscreen || full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </StageToolButton>
        </div>
      </div>

      {/* pan/zoom stage with counter-scaled hotspot pins */}
      {renderStage(false)}

      {/* interaction + pins hint */}
      <p className="mb-0 pt-2 text-[0.6875rem] text-ink-faint">
        {t("diagram.dragHint")}
        {hotspots.length > 0 ? ` · ${t("diagram.hotspots")}` : ""}
      </p>

      {/* credit row + view original + attribution */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
        {creditRow}
        <div className="d-flex align-items-center gap-2 flex-shrink-0">
          <a
            href={diagram.sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1 text-[0.6875rem] font-bold text-primary transition-colors hover:text-accent"
          >
            {t("diagram.viewOriginal")}
            <ExternalLink className="size-3" />
          </a>
          <button
            type="button"
            className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1"
            onClick={() => setAttribution(true)}
          >
            <Info className="size-3.5" />
            {t("diagram.attribution")}
          </button>
        </div>
      </div>

      {/* fullscreen — a Bootstrap modal carrying the same diagram at its own
          zoom, portalled to body (ancestor transforms broke its fixed
          positioning), with its own control row for the modal's stage */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={fullModalRef} aria-hidden="true">
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6">{heading}</h2>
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
                <div className="pt-2">{creditRow}</div>
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>

      {/* attribution — full credit, license and source of the illustration,
          portalled to body so the modal centers on the true viewport */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={attributionModalRef} aria-hidden="true">
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6">{t("diagram.attribution")}</h2>
                <button
                  type="button"
                  className="btn btn-soft btn-sm px-2"
                  aria-label={t("common.close")}
                  onClick={() => setAttribution(false)}
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="modal-body">
                <h3 className="h6 fw-bold">{diagram.title}</h3>
                {diagram.sourceTitle && (
                  <p className="small text-ink-faint">{diagram.sourceTitle}</p>
                )}
                <dl className="row small mb-0">
                  <dt className="col-sm-3 text-ink-soft">{t("figures.credit")}</dt>
                  <dd className="col-sm-9">{diagram.credit}</dd>
                  <dt className="col-sm-3 text-ink-soft">{t("diagram.license")}</dt>
                  <dd className="col-sm-9">{diagram.license}</dd>
                  <dt className="col-sm-3 text-ink-soft">{t("figures.source")}</dt>
                  <dd className="col-sm-9">
                    <span className="d-block">{diagram.sourceName}</span>
                    <a
                      href={diagram.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="d-inline-flex align-items-center gap-1 small font-bold"
                    >
                      {t("diagram.viewOriginal")}
                      <ExternalLink className="size-3" />
                    </a>
                  </dd>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  )
}

/**
 * RealDiagramViewer — resolve the best real diagram for a structure and
 * study it. Shows a tiny loading stub while the manifest loads; returns
 * null when nothing resolves so the parent can render its own empty state.
 */
export function RealDiagramViewer({
  sid,
  system,
  legacyKey,
  sex,
  activeSid,
  title,
  onHotspotClick,
  className,
}: {
  /** selected structure id — the most specific resolution input. */
  sid?: string | null
  /** current system id — fallback resolution input. */
  system?: string | null
  /** structure.diagram legacy key — extra fallback input. */
  legacyKey?: string | null
  /** body-model selection forwarded by the atlas so the reproductive system
   *  default follows the female/male toggle. */
  sex?: "both" | "female" | "male"
  /** the structure id whose hotspot pin should glow (defaults to sid). */
  activeSid?: string | null
  /** toolbar title override (defaults to the diagram's own title). */
  title?: string
  onHotspotClick?: (sid: string) => void
  className?: string
}) {
  const [diagram, setDiagram] = useState<RealDiagram | null | undefined>(undefined)
  // One loading-store key scopes the manifest resolution to this view — sex
  // included so a female/male switch re-resolves the reproductive default.
  const scopeKey = `${sid ?? "-"}:${system ?? "-"}:${legacyKey ?? "-"}:${sex ?? "-"}`
  const gate = useLoadGate(LoadingKeys.diagram(scopeKey))

  useEffect(() => {
    let alive = true
    const store = useLoadingStore.getState()
    const key = LoadingKeys.diagram(scopeKey)
    // Register the resolution on the global board (8 s watchdog, retryable).
    store.begin(key, { timeoutMs: 8000 })
    setDiagram(undefined)
    loadDiagramManifest()
      .then(() => {
        if (!alive) {
          return
        }
        // A failed manifest fetch surfaces the retryable error skeleton.
        if (diagramManifestFailed()) {
          store.fail(key, "manifest")
          setDiagram(null)
          return
        }
        setDiagram(resolveDiagramFor({ sid, system, legacyKey, sex }))
        store.succeed(key)
      })
      .catch(() => {
        if (alive) {
          store.fail(key, "manifest")
          setDiagram(null)
        }
      })
    return () => {
      alive = false
    }
  }, [sid, system, legacyKey, scopeKey, gate.attempt, sex])

  // a failed (or timed-out) resolution surfaces the retryable error skeleton
  if (gate.phase === "error") {
    return (
      <SkeletonGate
        phase="error"
        errorMessage={gate.message}
        onRetry={gate.retry}
        className={className}
        minMs={300}
        skeleton={<SkeletonImage kind="diagram" minHeight={minStageHeight("diagram")} className="h-full w-full" />}
      >
        <span />
      </SkeletonGate>
    )
  }
  // undefined = the manifest is still loading — gate with a layout-matched
  // skeleton. A still-idle store entry counts as loading here (SKL-07): the
  // first paint of a new resolution runs before begin() stamps the board, so
  // the gate must already shimmer instead of showing neither layer.
  if (diagram === undefined) {
    const gatePhase = gate.phase === "idle" ? "loading" : gate.phase
    return (
      <SkeletonGate
        phase={gatePhase}
        errorMessage={gate.message}
        onRetry={gate.retry}
        className={className}
        minMs={300}
        skeleton={<SkeletonImage kind="diagram" minHeight={minStageHeight("diagram")} className="h-full w-full" />}
      >
        <span />
      </SkeletonGate>
    )
  }
  // null = nothing resolved — the parent renders its own empty state
  if (!diagram) {
    return null
  }
  return (
    <SkeletonGate
      phase={gate.phase}
      errorMessage={gate.message}
      onRetry={gate.retry}
      className={className}
      minMs={300}
      skeleton={<SkeletonImage kind="diagram" minHeight={minStageHeight("diagram")} className="h-full w-full" />}
    >
      <RealDiagramPane
        diagram={diagram}
        title={title}
        activeSid={activeSid ?? sid}
        onHotspotClick={onHotspotClick}
        className={className}
      />
    </SkeletonGate>
  )
}
