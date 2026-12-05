import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { useTranslation } from "react-i18next"
import { AlertTriangle, ExternalLink, Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react"
import { SkeletonImage } from "@/components/common/skeleton/SkeletonLoader"
import {
  calculateOptimalHeight,
  estimateAspectRatio,
  heightForZoom,
  type ImageKind,
} from "@/lib/ImageSizer"
import { useMotionSafe } from "@/components/common/Transitions"
import { cn } from "@/lib/utils"
import { cachedPlateSrc } from "@/lib/plateCache"
import { ModalPortal } from "@/components/common/ModalPortal"
import {
  PanZoomStage,
  StageToolButton,
  useBootstrapModal,
  type PanZoomStageHandle,
} from "@/components/common/PanZoomStage"

/** The shared zoom-out floor for the keyboard and wheel paths (IMG-15). */
const MIN_USER_SCALE = 0.5

/**
 * usePlateSrc — the offline-first plate resolver (PLATE-CACHE-01): the
 * student's opt-in plate cache wins when it holds the URL (a local blob,
 * zero network), the remote hot-link stands otherwise. The previous blob
 * URL is revoked on every swap; a null remote keeps the empty string so
 * the engine's own failure card owns the dead end.
 */
export function usePlateSrc(remote: string): string {
  // the FIRST paint renders the remote hot-link synchronously — starting at
  // '' mounted <img src=""> (the React empty-src warning, and the browser
  // re-downloads the whole page as the image source); the cached blob URL,
  // when the plate cache holds one, swaps in as soon as it resolves
  const [src, setSrc] = useState(remote)
  useEffect(() => {
    if (remote == null || remote.length === 0) {
      setSrc("")
      return
    }
    setSrc(remote)
    let alive = true
    let owned = ""
    void cachedPlateSrc(remote).then((blob) => {
      if (!alive) {
        if (blob) URL.revokeObjectURL(blob)
        return
      }
      if (blob != null) {
        owned = blob
        setSrc(blob)
      }
    })
    return () => {
      alive = false
      if (owned) URL.revokeObjectURL(owned)
    }
  }, [remote])
  return src
}

/**
 * DynamicImage — the intelligent image component (Task 12).
 *
 * Renders an image whose height is COMPUTED, not hardcoded:
 *   1. before decode it reserves space from the expected aspect ratio
 *      (kind defaults or a caller hint) — zero layout shift;
 *   2. on decode it measures the natural size, asks the ImageSizer for the
 *      optimal height (container width ÷ aspect ratio, per-kind minimums,
 *      80vh cap) and transitions to it smoothly (300 ms);
 *   3. on container resize it recomputes through a debounced ResizeObserver;
 *   4. keyboard users can zoom (+/-) and reset (0 or Enter) the display
 *      height directly, mirroring the mouse zoom affordance.
 *
 * The image always keeps `object-fit: contain` — never stretched, never
 * distorted — with a letterbox backdrop filling any empty band.
 */
export function DynamicImage({
  src,
  alt,
  kind = "figure",
  minHeight,
  maxHeight,
  aspectHint,
  className,
  imgClassName,
  priority = false,
  overlay,
  onMeasured,
  fallbackSrc,
}: {
  /** Image URL to render. */
  src: string
  /** Alt text — required for accessibility. */
  alt: string
  /** Content category driving the sizing rules. */
  kind?: ImageKind
  /** Optional pixel floor override (defaults come from the kind rules). */
  minHeight?: number
  /** Optional pixel ceiling override (default is 80 % of the viewport). */
  maxHeight?: number
  /** Known aspect ratio hint (manifest width / height) for pre-load space. */
  aspectHint?: number
  /** Classes for the outer wrapper. */
  className?: string
  /** Classes layered onto the img element itself. */
  imgClassName?: string
  /** Load with priority (no lazy attribute) — above-the-fold hero artwork. */
  priority?: boolean
  /** Optional overlay layer above the artwork (hotspot pins) — stays put at constant size. */
  overlay?: React.ReactNode
  /** Notifies the parent of the natural dimensions once decoded. */
  onMeasured?: (width: number, height: number) => void
  /** Offline fallback URL — a load failure swaps to this local asset exactly
   *  once before the hard failure state surfaces (remote-first loading). */
  fallbackSrc?: string
}) {
  const { t } = useTranslation()
  // Whether the artwork has decoded and its natural size is known.
  const [loaded, setLoaded] = useState(false)
  // Whether the artwork failed to load entirely.
  const [failed, setFailed] = useState(false)
  // Cache-busting retry counter (SKL-16): bumping it re-fetches the artwork.
  const [retryCount, setRetryCount] = useState(0)
  // Whether the expand (fullscreen study) console is open (IMG-EXPAND): the
  // top-right maximize affordance is a REAL button — it opens the artwork on
  // the shared PanZoomStage inside a modal-xl console, exactly the viewer the
  // histology stage uses, instead of a decorative icon.
  const [expanded, setExpanded] = useState(false)
  const expandStageRef = useRef<PanZoomStageHandle>(null)
  const expandModalRef = useBootstrapModal(expanded, () => setExpanded(false))
  // Whether the primary source already failed over to the local fallback —
  // the swap happens exactly once, never ping-ponging back (remote-first).
  const [usedFallback, setUsedFallback] = useState(false)
  // Natural pixel dimensions captured from the decoded image.
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  // The currently applied display height in px.
  const [displayHeight, setDisplayHeight] = useState<number | null>(null)
  // The user's keyboard zoom multiplier over the optimal height.
  const [userScale, setUserScale] = useState(1)
  // The live wrapper width feeding the sizing engine.
  const [containerWidth, setContainerWidth] = useState<number | null>(null)
  // Whether the decode skeleton has fully cross-faded away.
  const [skeletonGone, setSkeletonGone] = useState(false)
  // Whether height transitions may animate (disabled under reduced motion).
  const motionSafe = useMotionSafe()

  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  // The effective artwork URL (SKL-16): a retry appends a cache-busting
  // parameter so the img element genuinely re-fetches instead of replaying
  // the failed cache entry. The local fallback replaces the primary source
  // once it has failed over (remote-first with an offline escape hatch).
  const effectiveSrc = usedFallback && fallbackSrc != null ? fallbackSrc : src
  const fetchSrc = retryCount > 0 ? `${effectiveSrc}${effectiveSrc.includes("?") ? "&" : "?"}retry=${retryCount}` : effectiveSrc
  // Debounce handle for resize-driven recomputation.
  const resizeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // rAF handle guarding height writes to the next frame.
  const frameRef = useRef<number | null>(null)

  /** Apply a new display height through requestAnimationFrame for smoothness. */
  const commitHeight = useCallback((next: number) => {
    // Coalesce writes to the next animation frame — never mid-layout.
    if (frameRef.current != null) {
      cancelAnimationFrame(frameRef.current)
    }
    frameRef.current = requestAnimationFrame(() => {
      setDisplayHeight(next)
    })
  }, [])

  /** Recompute the optimal height from everything currently known. */
  const recomputeHeight = useCallback(
    (widthOverride?: number, scaleOverride?: number) => {
      // Without a measured container there is nothing to fit yet.
      const width = widthOverride ?? containerWidth
      if (width == null || width <= 0) {
        return
      }
      // Zoom integration: the stage grows with the user zoom, capped.
      const base = calculateOptimalHeight(
        natural?.width ?? 0,
        natural?.height ?? 0,
        width,
        kind,
        { minHeight, maxHeight },
      )
      const final = heightForZoom(base, scaleOverride ?? userScale, kind, { minHeight, maxHeight })
      commitHeight(final)
    },
    [containerWidth, natural, kind, minHeight, maxHeight, userScale, commitHeight],
  )

  // Synchronous first measure on mount — the debounced observer below only
  // commits width ~300 ms after mount, which would leave an initial window
  // with NO reserved height (a visible layout shift); reading the wrapper
  // width before the first paint closes that reservation window with zero
  // layout shift. Subsequent width changes still flow through the observer.
  useLayoutEffect(() => {
    // Prefer the precise border-box rect; fall back to the client width.
    const w = wrapperRef.current?.getBoundingClientRect().width || wrapperRef.current?.clientWidth || 0
    if (w > 0) {
      // Committing synchronously (before first paint) reserves the height immediately.
      setContainerWidth(w)
    }
  }, [])

  // Observe the wrapper width — debounced 300 ms per the task specification.
  useEffect(() => {
    const el = wrapperRef.current
    if (el == null || typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver((entries) => {
      // Read the latest width from the observer entry.
      const next = entries[0]?.contentRect.width ?? 0
      if (next > 0) {
        // Kill any pending trailing update before scheduling the new one.
        if (resizeTimer.current != null) {
          clearTimeout(resizeTimer.current)
        }
        resizeTimer.current = setTimeout(() => {
          setContainerWidth(next)
        }, 300)
      }
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      if (resizeTimer.current != null) {
        clearTimeout(resizeTimer.current)
      }
    }
  }, [])

  // A new primary source resets every piece of measured state.
  useEffect(() => {
    setLoaded(false)
    setFailed(false)
    setSkeletonGone(false)
    setNatural(null)
    setUserScale(1)
    // A cached image may already be complete before React attaches onLoad.
    const img = imgRef.current
    if (img?.complete && img.naturalWidth > 0) {
      setNatural({ width: img.naturalWidth, height: img.naturalHeight })
      setLoaded(true)
    }
  }, [fetchSrc])

  // A fresh primary source re-arms the local-fallback swap — the reset lives
  // on `src` (not fetchSrc) so flipping to the fallback never loops back.
  useEffect(() => {
    setUsedFallback(false)
  }, [src])

  // Cross-fade the decode skeleton away shortly after the artwork lands.
  useEffect(() => {
    if (!loaded) {
      return
    }
    const timer = setTimeout(() => setSkeletonGone(true), 300)
    return () => {
      clearTimeout(timer)
    }
  }, [loaded])

  // Recompute whenever the inputs to the optimal height change.
  useEffect(() => {
    recomputeHeight()
  }, [recomputeHeight])

  // Release the rAF guard on unmount.
  useEffect(
    () => () => {
      if (frameRef.current != null) {
        cancelAnimationFrame(frameRef.current)
      }
    },
    [],
  )

  /** Keyboard zoom: + / − adjust the display height, 0 / Enter resets. */
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "+" || e.key === "=") {
      // Zooming in grows the display height up to a 2× ceiling.
      e.preventDefault()
      const next = Math.min(2, userScale * 1.25)
      setUserScale(next)
      recomputeHeight(undefined, next)
    } else if (e.key === "-" || e.key === "_") {
      // Zooming out shrinks the display height down to the shared floor (IMG-15).
      e.preventDefault()
      const next = Math.max(MIN_USER_SCALE, userScale / 1.25)
      setUserScale(next)
      recomputeHeight(undefined, next)
    } else if (e.key === "0" || e.key === "Enter") {
      // Resetting returns to the computed optimum.
      e.preventDefault()
      setUserScale(1)
      recomputeHeight(undefined, 1)
    }
  }

  /** Wheel zoom: rolling the wheel grows or shrinks the display height (Task 12 zoom integration).
   *  Plain wheels bubble so the page keeps scrolling — only ctrl/cmd rolls
   *  zoom (IMG-06). Bound natively with { passive: false } so preventDefault actually works. */
  useEffect(() => {
    const el = wrapperRef.current
    if (!el) {
      return
    }
    const handler = (e: WheelEvent) => {
      // Only ctrl/cmd rolls zoom — a plain wheel must scroll the page (IMG-06).
      if (!(e.ctrlKey || e.metaKey)) {
        return
      }
      // Only vertical wheels drive the height; horizontal rolls pass through.
      if (e.deltaY === 0) {
        return
      }
      e.preventDefault()
      // Rolling up zooms in (up to 2×), rolling down zooms out to the same
      // shared floor as the keyboard path (IMG-15).
      const next = e.deltaY < 0 ? Math.min(2, userScale * 1.15) : Math.max(MIN_USER_SCALE, userScale / 1.15)
      if (next === userScale) {
        return
      }
      setUserScale(next)
      recomputeHeight(undefined, next)
    }
    el.addEventListener("wheel", handler, { passive: false })
    return () => {
      el.removeEventListener("wheel", handler)
    }
  }, [userScale, recomputeHeight])

  // The pre-decode placeholder reserves the expected footprint.
  const placeholderAspect = estimateAspectRatio(kind, aspectHint ?? (natural ? natural.width / natural.height : undefined))

  // The artwork's contain-fit rect inside the wrapper (IMG-08): overlays
  // (hotspot pins) must anchor to the artwork bounds, not the letterboxed
  // container box, so percent positions track the artwork itself.
  const artworkRect = useMemo(() => {
    // Before decode there is no artwork geometry to anchor to yet.
    if (natural == null || containerWidth == null) {
      return null
    }
    const boxW = containerWidth
    const boxH = displayHeight ?? 0
    if (boxW <= 0 || boxH <= 0 || natural.width <= 0 || natural.height <= 0) {
      return null
    }
    // object-contain: the artwork fits the tighter axis and centers on the other.
    const s = Math.min(boxW / natural.width, boxH / natural.height)
    const w = natural.width * s
    const h = natural.height * s
    return { left: (boxW - w) / 2, top: (boxH - h) / 2, width: w, height: h }
  }, [natural, containerWidth, displayHeight])

  // The image mounts UNCONDITIONALLY so the decode actually starts — only
  // the visual reveal (and the skeleton overlay) are gated on `loaded`.
  return (
    <>
    <div
      ref={wrapperRef}
      className={cn("al-dynimg relative min-w-0 overflow-hidden rounded-xl border border-line bg-surface-2", className)}
      tabIndex={0}
      role="img"
      aria-label={alt}
      aria-busy={!loaded && !failed}
      onKeyDown={onKeyDown}
    >
      {/* Screen-reader politeness for the decode lifecycle. */}
      <span className="sr-only" role="status" aria-live="polite">
        {loaded ? alt : failed ? t("common.error") : t("common.loading")}
      </span>

      {/* The artwork — always mounted; fades and scales in once decoded. */}
      <div className={cn("al-content-in relative", loaded && "al-content-play")}>
        <img
          ref={imgRef}
          src={fetchSrc || undefined}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={(e) => {
            // Capture the natural dimensions the moment they exist.
            const img = e.currentTarget
            setNatural({ width: img.naturalWidth, height: img.naturalHeight })
            setLoaded(true)
            onMeasured?.(img.naturalWidth, img.naturalHeight)
          }}
          onError={() => {
            // A failure with a fallback available swaps to the local asset
            // exactly once before surfacing the hard failure state.
            if (fallbackSrc != null && !usedFallback) {
              setUsedFallback(true)
              return
            }
            setFailed(true)
          }}
          className={cn("al-dynimg-img block w-full object-contain", imgClassName)}
          style={{
            height: displayHeight ?? undefined,
            transition: motionSafe ? "height 300ms cubic-bezier(0.4, 0, 0.2, 1), opacity 300ms ease" : "none",
          }}
        />
        {/* Letterbox band fills any contain-fit gap below the artwork. */}
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-full bg-surface-2" style={{ zIndex: -1 }} />
        {/* Optional overlay layer (hotspot pins) — anchored to the artwork's
            contain-fit rect so percent positions track the artwork, not the
            letterboxed container (IMG-08). */}
        {overlay != null && (
          <div
            className="absolute"
            style={
              artworkRect != null
                ? { left: artworkRect.left, top: artworkRect.top, width: artworkRect.width, height: artworkRect.height }
                : { inset: 0 }
            }
          >
            {overlay}
          </div>
        )}
      </div>

      {/* The decode skeleton overlay — covers the reserved footprint, cross-fades away. */}
      {!skeletonGone && !failed && (
        <div
          className={cn("al-stage-skel absolute inset-0 z-[2] grid place-items-center", loaded && "al-skel-fade-out")}
          aria-hidden="true"
        >
          <SkeletonImage
            kind={kind}
            aspectHint={placeholderAspect}
            minHeight={displayHeight ?? minHeight}
            maxHeight={maxHeight}
            label={alt}
            className="h-full w-full"
          />
        </div>
      )}

      {/* The failure state — a readable explanation with the artwork's own
          source URL (openable externally) and a Retry affordance that
          re-fetches through a cache-busting URL (SKL-16). */}
      {failed && (
        <div className="absolute inset-0 z-[2] grid min-h-[200px] place-items-center p-4 text-center" role="alert">
          <div className="grid max-w-md place-items-center gap-2">
            <AlertTriangle className="size-6 text-danger" aria-hidden />
            <span className="text-xs font-bold text-ink">{t("common.error")}</span>
            <span className="text-xs text-ink-soft">{alt}</span>
            {/* the artwork's own source URL — shown verbatim so it can be read
                and copied, and opened externally when the app cannot load it */}
            <code
              className="max-w-full truncate rounded-lg border border-line bg-surface-2/60 px-2 py-1 font-mono text-[0.625rem] text-ink-faint"
              title={fetchSrc}
            >
              {fetchSrc}
            </code>
            <a
              href={fetchSrc}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[0.6875rem] font-bold text-primary transition-colors hover:border-primary"
            >
              <ExternalLink className="size-3 shrink-0" aria-hidden />
              <span className="truncate">{t("diagram.openSource")}</span>
            </a>
            <button
              type="button"
              className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
              onClick={() => {
                // Bump the cache-busting counter so the artwork genuinely re-fetches (SKL-16).
                setFailed(false)
                setRetryCount((n) => n + 1)
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t("diagram.reloadImage")}
            </button>
          </div>
        </div>
      )}

      {/* Keyboard affordances: a small reset chip appears when zoomed. */}
      {loaded && userScale !== 1 && (
        <button
          type="button"
          className="al-figzoom pointer-events-auto"
          aria-label={t("figures.reset")}
          onClick={() => {
            setUserScale(1)
            recomputeHeight(undefined, 1)
          }}
        >
          <RotateCcw className="size-3" aria-hidden />
          {Math.round(userScale * 100)}%
        </button>
      )}

      {/* The working expand affordance (IMG-EXPAND): the top-right maximize
          button opens the artwork's fullscreen study console — a modal with
          the shared PanZoomStage (drag to pan, ctrl+wheel / pinch to zoom,
          toolbar + keyboard) — instead of the old decorative icon. */}
      {loaded && (
        <button
          type="button"
          className="pointer-events-auto absolute right-2 top-2 z-[3] rounded-full border border-line bg-surface/90 p-1.5 text-ink-faint shadow-sm backdrop-blur-sm transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          aria-label={t("figures.fullscreen")}
          title={t("figures.fullscreen")}
          onClick={() => setExpanded(true)}
        >
          <Maximize2 className="size-3.5" aria-hidden />
        </button>
      )}
    </div>

    {/* The fullscreen study console (IMG-EXPAND): the artwork re-mounted on
        the shared PanZoomStage inside a modal-xl, with the same zoom toolbar
        the histology stage carries — the expand button above opens it. */}
    <ModalPortal>
      <div className="modal fade" tabIndex={-1} ref={expandModalRef} aria-hidden="true">
        <div className="modal-dialog modal-xl modal-dialog-centered">
          <div className="modal-content">
            <div className="modal-header">
              <h2 className="modal-title fs-6 text-truncate">{alt}</h2>
              <button
                type="button"
                className="btn btn-soft btn-sm px-2"
                aria-label={t("diagram.exitFullscreen")}
                onClick={() => setExpanded(false)}
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="modal-body">
              <PanZoomStage
                ref={expandStageRef}
                src={effectiveSrc}
                alt={alt}
                maxHeightClass="h-[72vh]"
                naturalSize={natural ?? undefined}
              />
              <div className="al-stage-console d-flex align-items-center justify-content-center gap-1 pt-2">
                <StageToolButton label={t("figures.zoomOut")} onClick={() => expandStageRef.current?.zoomOut()}>
                  <Minus className="size-4" />
                </StageToolButton>
                <StageToolButton label={t("figures.zoomIn")} onClick={() => expandStageRef.current?.zoomIn()}>
                  <Plus className="size-4" />
                </StageToolButton>
                <StageToolButton label={t("figures.reset")} onClick={() => expandStageRef.current?.reset()}>
                  <RotateCcw className="size-4" />
                </StageToolButton>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
    </>
  )
}
