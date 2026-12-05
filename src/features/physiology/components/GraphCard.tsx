import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Download, Maximize2, Minimize2, Minus, Plus, RotateCcw, X } from "lucide-react"
import type uPlot from "uplot"
import { Card } from "@/components/ui/card"
import { Tip } from "@/components/ui/tooltip"
import { ModalPortal } from "@/components/common/ModalPortal"
import { StageToolButton, useBootstrapModal, useStageFullscreen } from "@/components/common/PanZoomStage"
import { UPlotChart } from "@/physiology-engine/chart"
import type { GraphSpec } from "@/physiology-engine/graphs"
import { pngDataUrlWithDpi } from "@/lib/pngDpi"
import { useThemeStore } from "@/stores/theme"
import { cn } from "@/lib/utils"

/** The in-shelf chart height — the figures read as true study plots, not
 *  thumbnails (the user asked for taller figures again: the pressure ladder
 *  and friends carry real vertical resolution for their gradients — raised
 *  from 360 to 460px so a ladder's steepest-drop segment reads at a glance
 *  and stacked fraction labels never crowd). */
const CARD_HEIGHT = 460

/** The enlarged live-viewer chart's pixel height — a real study surface. */
const VIEWER_HEIGHT = 640

/** The chrome the fullscreen chart subtracts from the viewport (the card's
 *  own header + toolbar row + padding). */
const FULLSCREEN_CHROME_PX = 176

/**
 * GraphCard — a live experiment graph in the studio section design: a titled
 * header carrying the graph's controls, the uPlot chart in the body — all on
 *  the engraved al-lab-card chrome.
 *
 * - "Live view" promotes the card to a TRUE OS FULLSCREEN via the Fullscreen
 *   API — the SAME live, interactive uPlot stays mounted (drag horizontally
 *   to zoom the x axis, hover to read exact values) and the toolbar's zoom
 *   in / out / reset buttons scale the x domain precisely, on the whole
 *   screen. Where the API is unavailable (embedded webviews), the Bootstrap
 *   modal viewer takes over as the fallback.
 * - "PNG" composites the chart's own canvases (plus a typeset title band and
 *   the surface background) into a downloadable image at the DPI configured
 *   in Settings → General → Export — the pHYs chunk stamps the density into
 *   the file itself, so print pipelines size it correctly.
 */
export function GraphCard({
  spec,
  index,
  topic,
  playhead,
  onSeek,
  refreshKey,
  height = CARD_HEIGHT,
  className,
}: {
  spec: GraphSpec
  /** the graph's ordinal in the lab — used for the export filename */
  index: number
  /** the lab topic slug — used for the export filename */
  topic: string
  playhead?: number | null
  onSeek?: (x: number, y: number) => void
  refreshKey?: number
  /** the shelf chart's pixel height (the enlarged viewer stays 520) */
  height?: number
  className?: string
}) {
  const { t } = useTranslation()
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const viewerWrapRef = useRef<HTMLDivElement | null>(null)
  // the inline (shelf) chart instance — the fullscreen toolbar drives it
  const inlineUpRef = useRef<uPlot | null>(null)
  // the modal viewer's chart instance — the fallback toolbar drives it
  const viewerUpRef = useRef<uPlot | null>(null)
  const [viewerOpen, setViewerOpen] = useState(false)
  const modalRef = useBootstrapModal(viewerOpen, () => setViewerOpen(false))
  // the configured export density (Settings → General → Export)
  const exportDpi = useThemeStore((s) => s.exportDpi)
  // TRUE OS fullscreen for the whole card — the inline chart grows to the
  // viewport and keeps its live zoom/x-domain state (the modal stays as the
  // fallback where the Fullscreen API is unavailable)
  const fs = useStageFullscreen<HTMLDivElement>()

  /** The chart height while the card owns the whole screen — tracks the
   *  viewport through enter/leave and window resizes. */
  const [fsHeight, setFsHeight] = useState(VIEWER_HEIGHT)
  useEffect(() => {
    if (!fs.fullscreen) return
    // measure once on enter, then follow window resizes while live
    const measure = () => setFsHeight(Math.max(320, window.innerHeight - FULLSCREEN_CHROME_PX))
    measure()
    window.addEventListener("resize", measure)
    return () => {
      window.removeEventListener("resize", measure)
    }
  }, [fs.fullscreen])

  /** The expand control: OS fullscreen first, the modal viewer as fallback. */
  const toggleFullscreen = () => {
    if (fs.fullscreen) {
      fs.exit()
      return
    }
    if (!fs.enter()) {
      setZoomDomain(null)
      setViewerOpen(true)
    }
  }

  /** the full x extent of the graph's own data — the zoom bounds */
  const fullDomain = useMemo<[number, number] | null>(() => {
    const xs = spec.data[0]
    if (!Array.isArray(xs) || xs.length === 0) return null
    let lo = Infinity
    let hi = -Infinity
    for (const x of xs) {
      if (typeof x === "number" && Number.isFinite(x)) {
        if (x < lo) lo = x
        if (x > hi) hi = x
      }
    }
    return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : null
  }, [spec])

  /** the zoom state — null = the full extent (the default view) */
  const [zoomDomain, setZoomDomain] = useState<[number, number] | null>(null)

  /** the enlarged live chart spec — taller, and carrying the zoom domain */
  const viewerSpec = useMemo(() => {
    const opts = { ...spec.opts, height: VIEWER_HEIGHT } as Record<string, unknown>
    const domain = zoomDomain
    if (domain && fullDomain) {
      opts.scales = {
        ...((spec.opts as Record<string, unknown>).scales ?? {}),
        x: { min: domain[0], max: domain[1], time: false },
      }
    }
    return { ...spec, opts } as GraphSpec
  }, [spec, zoomDomain, fullDomain])

  /** the fullscreen inline chart's spec — the SAME zoom domain as the modal
   *  viewer, at the measured viewport height (the shelf keeps its own spec) */
  const fsSpec = useMemo(() => {
    const opts = { ...spec.opts, height: fsHeight } as Record<string, unknown>
    if (zoomDomain && fullDomain) {
      opts.scales = {
        ...((spec.opts as Record<string, unknown>).scales ?? {}),
        x: { min: zoomDomain[0], max: zoomDomain[1], time: false },
      }
    }
    return { ...spec, opts } as GraphSpec
  }, [spec, zoomDomain, fullDomain, fsHeight])

  /** Scale the current x domain around its centre, clamped to the data extent. */
  const zoomBy = useCallback(
    (factor: number, base: uPlot | null) => {
      if (!base || !fullDomain) return
      // read the CURRENT window from the live chart (drag-zoom may have moved it)
      const cur: [number, number] = [
        base.scales.x?.min ?? fullDomain[0],
        base.scales.x?.max ?? fullDomain[1],
      ]
      const mid = (cur[0] + cur[1]) / 2
      let half = ((cur[1] - cur[0]) / 2) * factor
      // clamp the span so we never leave the data's own extent
      half = Math.min(half, (fullDomain[1] - fullDomain[0]) / 2)
      let lo = mid - half
      let hi = mid + half
      if (lo < fullDomain[0]) {
        lo = fullDomain[0]
        hi = Math.min(fullDomain[1], lo + half * 2)
      }
      if (hi > fullDomain[1]) {
        hi = fullDomain[1]
        lo = Math.max(fullDomain[0], hi - half * 2)
      }
      setZoomDomain([lo, hi])
    },
    [fullDomain],
  )

  /** Composite one chart wrapper into a PNG data URL — the chart's own
   *  canvases are copied in DOM order onto an offscreen canvas that also
   *  carries the title band and the app's surface background, at the
   *  configured export DPI (Settings → General → Export), and the pHYs
   *  chunk stamps that density into the file itself. Returns null when the
   *  chart has not painted yet. */
  const composePng = useCallback((wrapper: HTMLDivElement | null, title: string): string | null => {
    if (!wrapper) return null
    const canvases = Array.from(wrapper.querySelectorAll("canvas"))
    if (canvases.length === 0) return null
    const rect = wrapper.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return null
    // the title band: one line above the chart, matching the card typography
    const band = 30
    // the export scale follows the configured DPI (96 CSS px ≈ 1 inch)
    const scale = Math.max(1, exportDpi / 96)
    const out = document.createElement("canvas")
    out.width = Math.round(rect.width * scale)
    out.height = Math.round((rect.height + band) * scale)
    const ctx = out.getContext("2d")
    if (!ctx) return null
    // the surface color the graph actually sits on
    const styles = getComputedStyle(document.documentElement)
    const surface = styles.getPropertyValue("--surface").trim() || "#ffffff"
    const ink = styles.getPropertyValue("--ink").trim() || "#1c231c"
    ctx.scale(scale, scale)
    ctx.fillStyle = surface
    ctx.fillRect(0, 0, rect.width, rect.height + band)
    ctx.fillStyle = ink
    ctx.font = "600 12px system-ui, sans-serif"
    ctx.fillText(title, 10, 19, rect.width - 20)
    // every canvas lands at its own viewport offset, in DOM order
    for (const canvas of canvases) {
      const r = canvas.getBoundingClientRect()
      ctx.drawImage(canvas, r.left - rect.left, r.top - rect.top + band, r.width, r.height)
    }
    // stamp the configured density into the file metadata
    return pngDataUrlWithDpi(out.toDataURL("image/png"), exportDpi)
  }, [exportDpi])

  /** Download the composited PNG (the lab slug + the density in the filename). */
  const downloadPng = useCallback(
    (fromViewer: boolean) => {
      const wrapper = fromViewer ? viewerWrapRef.current : wrapRef.current
      const dataUrl = composePng(wrapper, spec.title)
      if (!dataUrl) {
        toast.error(t("physio.graphExportEmpty"))
        return
      }
      const a = document.createElement("a")
      a.href = dataUrl
      a.download = `anatolab-${topic}-graph-${index + 1}-${exportDpi}dpi.png`
      a.click()
      toast.success(t("physio.graphExported"))
    },
    [composePng, index, topic, spec.title, exportDpi, t],
  )

  /** The zoom/export console — shared by the fullscreen toolbar and the
   *  fallback modal's toolbar; `base` picks the live chart either surface. */
  const renderConsole = (base: () => uPlot | null) => (
    <div className="al-stage-console d-flex align-items-center justify-content-center gap-1">
      <StageToolButton label={t("physio.graphZoomOut")} onClick={() => zoomBy(1.6, base())}>
        <Minus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("physio.graphZoomIn")} onClick={() => zoomBy(0.625, base())}>
        <Plus className="size-4" />
      </StageToolButton>
      <StageToolButton label={t("physio.graphResetView")} onClick={() => setZoomDomain(null)}>
        <RotateCcw className="size-4" />
      </StageToolButton>
      <StageToolButton label={`${t("physio.graphExportPng")} (${exportDpi} DPI)`} onClick={() => downloadPng(false)}>
        <Download className="size-4" />
      </StageToolButton>
    </div>
  )

  return (
    <Card
      ref={fs.wrapRef}
      className={cn("al-graph-card al-lab-card overflow-hidden rounded-2xl", className)}
    >
      {/* the titled header — the graph's control cluster rides in it */}
      <div className="flex items-center gap-2 border-b border-line/70 bg-bg-soft/40 px-3.5 py-2">
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-ink-soft" title={spec.title}>
          {spec.title}
        </p>
        <Tip
          label={fs.fullscreen ? t("diagram.exitFullscreen") : t("physio.graphOpenViewer")}
          hint={t("physio.graphViewerHint")}
        >
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fs.fullscreen ? t("diagram.exitFullscreen") : t("physio.graphOpenViewer")}
            title={fs.fullscreen ? t("diagram.exitFullscreen") : t("physio.graphOpenViewer")}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
          >
            {fs.fullscreen ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
            <span className="hidden sm:inline">
              {fs.fullscreen ? t("diagram.exitFullscreen") : t("physio.graphOpenViewerShort")}
            </span>
          </button>
        </Tip>
        <Tip label={`${t("physio.graphExportPng")} (${exportDpi} DPI)`} hint={t("settings.export.dpi.hint")}>
          <button
            type="button"
            onClick={() => downloadPng(false)}
            aria-label={`${t("physio.graphExportPng")} (${exportDpi} DPI)`}
            title={`${t("physio.graphExportPng")} — ${exportDpi} ${t("settings.export.dpiUnit")}`}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
          >
            <Download className="size-3.5" aria-hidden />
            <span className="hidden sm:inline">{t("physio.graphExportPngShort")}</span>
          </button>
        </Tip>
      </div>
      <div ref={wrapRef} className="al-lab-graphbody p-2.5">
        <UPlotChart
          spec={fs.fullscreen ? fsSpec : spec}
          height={fs.fullscreen ? fsHeight : height}
          playhead={playhead}
          onSeek={onSeek}
          refreshKey={refreshKey}
          onReady={(u) => {
            inlineUpRef.current = u
          }}
        />
      </div>
      {/* the fullscreen console — the SAME live chart, zoomed on screen */}
      {fs.fullscreen && renderConsole(() => inlineUpRef.current)}

      {/* ——— the fallback LIVE VIEWER (where the Fullscreen API is
              unavailable) — the real interactive chart in a Bootstrap modal:
              drag horizontally to zoom the x axis, hover to read exact
              values, and the toolbar scales / resets the x domain ——— */}
      <ModalPortal>
        <div className="modal fade" tabIndex={-1} ref={modalRef} aria-hidden="true">
          <div className="modal-dialog modal-xl modal-dialog-centered">
            <div className="modal-content">
              <div className="modal-header">
                <h2 className="modal-title fs-6 text-truncate d-flex align-items-center gap-2">
                  <span className="badge rounded-pill text-bg-primary">{t("physio.graphViewerLive")}</span>
                  {spec.title}
                </h2>
                <button
                  type="button"
                  className="btn btn-soft btn-sm px-2"
                  aria-label={t("diagram.exitFullscreen")}
                  onClick={() => setViewerOpen(false)}
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="modal-body">
                {viewerOpen && (
                  <>
                    {/* the live chart wrapper — the PNG export reads its canvases */}
                    <div ref={viewerWrapRef} className="p-1">
                      <UPlotChart
                        spec={viewerSpec}
                        height={VIEWER_HEIGHT}
                        onReady={(u) => {
                          viewerUpRef.current = u
                        }}
                      />
                    </div>
                    {/* the handling toolbar — zoom the x domain, reset, export */}
                    {renderConsole(() => viewerUpRef.current)}
                    <p className="text-center mb-0 pt-2 small text-ink-faint">
                      {t("physio.graphViewerHint")}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </ModalPortal>
    </Card>
  )
}
