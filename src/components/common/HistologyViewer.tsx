import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ExternalLink, Microscope, Minimize2, Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react"
import { ModalPortal } from "@/components/common/ModalPortal"
import {
  PanZoomStage,
  StageToolButton,
  useBootstrapModal,
  useStageFullscreen,
  type PanZoomStageHandle,
  type PanZoomState,
} from "@/components/common/PanZoomStage"
import { cn } from "@/lib/utils"
import { PlateForSlide } from "@/lib/histologyPlates"

/** One virtual-microscopy slide from the histology library
 *  (public/data/histology.json). The plate hot-links straight from its
 *  original website (Wikimedia Commons) — nothing is stored in the repo. */
export interface HistologySlide {
  id: string
  title: string
  /** the histologic stain, shown like a slide label ("H&E", "Nissl") */
  stain?: string
  /** the objective power, shown like a slide label ("400×") */
  magnification?: string
  systems: string[]
  /** atlas structure ids this slide illustrates — the deepRef microanatomy
   *  cards resolve their slide through this list */
  structures: string[]
  /** the hot-link URL (Commons Special:FilePath) — the slide's ONLY source */
  url: string
  credit: string
  license: string
  sourceName: string
  sourceUrl: string
  width: number
  height: number
  /** reproductive plates stay behind the 18+ content threshold */
  ageSensitive?: boolean
}

/**
 * HistologyViewer — the virtual-microscopy stage for the deepRef microanatomy
 * cards (HST-01). The slide reads exactly like a real microscope: the plate
 * sits on a dark field stage, wheel/pinch/drag pans and zooms up to 8×
 * (the objective), a live magnification badge reads the current power, and
 * the slide label (stain + original magnification) rides under the stage
 * with the full source credit and the link to the original file. The plate
 * itself hot-links from its original website — a dead remote substitutes
 * the vendored ORIGINAL schematic plate (the offline pack, HISTO-PACK)
 * before the stage's retry card ever shows, keeping the stage functional
 * offline without copying any licensed artwork.
 */
export function HistologyViewer({
  slide,
  className,
}: {
  slide: HistologySlide
  className?: string
}) {
  const { t } = useTranslation()
  // the vendored offline pack (HISTO-PACK): when the hot-linked micrograph
  // fails, the in-repo schematic plate substitutes — an ORIGINAL drawing,
  // never a copy, so the license surface stays exactly what it was
  const plate = PlateForSlide(slide.id)
  const [packActive, setPackActive] = useState(false)
  const stageRef = useRef<PanZoomStageHandle>(null)
  const fullStageRef = useRef<PanZoomStageHandle>(null)
  const [full, setFull] = useState(false)
  const modalRef = useBootstrapModal(full, () => setFull(false))
  const fs = useStageFullscreen<HTMLDivElement>()

  const toggleFullscreen = () => {
    if (fs.fullscreen) {
      fs.exit()
      return
    }
    if (!fs.enter()) setFull(true)
  }

  /** The slide label — stain and authored magnification, like a real slide's
   *  corner label (kept in LTR inside the Arabic UI: Latin staining terms). */
  const slideLabel =
    [slide.stain, slide.magnification].filter(Boolean).join(" · ") || undefined

  /** The magnification badge — the live zoom power reads like an objective. */
  const magBadge = (st: PanZoomState) => (
    <span className="al-figzoom" dir="ltr">
      <Microscope className="mr-1 inline size-3" aria-hidden />
      {Math.round(st.fit * st.scale * 100)}%
    </span>
  )

  const renderStage = (isFull: boolean) => (
    <PanZoomStage
      ref={isFull ? fullStageRef : stageRef}
      src={slide.url}
      fallbackSrc={plate?.url}
      onFallbackUsed={() => setPackActive(true)}
      alt={slide.title}
      stageLabel={`${slide.title} — ${t("histo.stageLabel")}`}
      maxHeightClass={isFull ? "h-[72vh]" : undefined}
      overlay={(st) => (
        <>
          {magBadge(st)}
          {packActive && (
            <span className="al-figzoom !static absolute left-2 top-2 m-0" role="status">
              {t("histo.platePackBadge")}
            </span>
          )}
        </>
      )}
      className={isFull ? undefined : "al-histo-stage"}
    />
  )

  const toolbar = (ref: React.RefObject<PanZoomStageHandle | null>) => (
    <>
      <StageToolButton label={t("figures.zoomOut")} onClick={() => ref.current?.zoomOut()}>
        <Minus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.zoomIn")} onClick={() => ref.current?.zoomIn()}>
        <Plus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("figures.reset")} onClick={() => ref.current?.reset()}>
        <RotateCcw className="size-4" />
      </StageToolButton>
    </>
  )

  return (
    <div ref={fs.wrapRef} className={cn("al-histopane min-w-0", className)}>
      {/* the slide header — title + the specimen chip */}
      <div className="d-flex align-items-center justify-content-between gap-2 pb-2">
        <span className="text-truncate small fw-bold text-uppercase tracking-wider text-ink-faint">
          {t("histo.stageTitle")}
        </span>
        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          {toolbar(stageRef)}
          <StageToolButton
            label={fs.fullscreen || full ? t("figures.exitFullscreen") : t("figures.fullscreen")}
            onClick={toggleFullscreen}
          >
            {fs.fullscreen || full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </StageToolButton>
        </div>
      </div>

      {renderStage(false)}

      {/* the slide label rail — stain · magnification · credit · the source */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 pt-2">
        <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">
          <span className="font-bold text-ink-soft" dir="ltr">
            {slide.stain ?? t("histo.slideLabel")}
          </span>
          {slideLabel && slideLabel !== slide.stain ? <span dir="ltr"> · {slide.magnification}</span> : null}
          {" · "}
          {slide.credit} · {slide.license}
        </p>
        <a
          href={slide.sourceUrl}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] font-bold text-primary transition-colors hover:text-accent"
        >
          {t("figures.viewOriginal")}
          <ExternalLink className="size-3" />
        </a>
      </div>

      {/* fullscreen console — the same slide at its own zoom, portalled */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={modalRef} aria-hidden="true">
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6">{slide.title}</h2>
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
                <div className="al-stage-console d-flex align-items-center justify-content-center gap-1 pt-2">
                  {toolbar(fullStageRef)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
    </div>
  )
}
