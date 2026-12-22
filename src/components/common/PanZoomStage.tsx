import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react"
import { useTranslation } from "react-i18next"
import { Modal } from "bootstrap"
import { AlertTriangle, ExternalLink, RotateCcw } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { calculateOptimalHeight, heightForZoom, maxStageHeight as stageHeightCap, type ImageKind } from "@/lib/ImageSizer"
import { useMotionSafe } from "@/components/common/Transitions"
import { cn } from "@/lib/utils"

/**
 * PanZoomStage — the shared contain-fit pan & zoom stage for real figures
 * and real diagrams. The stage clips (`overflow: hidden` — horizontal
 * overflow of the layout is impossible); the artwork is rendered at its
 * natural pixel size inside a wrapper transformed by
 * `translate(offset) scale(fit * scale)`, so 100 % zoom always means "the
 * whole artwork fits the stage".
 *
 * Interactions: left-click drag to pan (pointer capture on the stage; the
 * offset is clamped so the artwork can never be flung off-stage — IMG-04),
 * ctrl/cmd + mouse-wheel zoom anchored at the cursor (plain wheels scroll
 * the page — IMG-06), two-finger pinch zoom, +/-/0 keys while focused, and
 * double-click or a manual double tap on touch (IMG-16) to reset. A
 * ResizeObserver keeps the contain-fit factor fresh, and a `minWidth`
 * legibility floor can keep the artwork from shrinking into illegibility
 * on narrow stages.
 *
 * Dynamic height (Task 12): pass `imageKind` and the stage COMPUTES its
 * height from the artwork's aspect ratio and the live container width
 * (per-kind minimums, 80 vh cap, zoom-aware growth), transitioning
 * smoothly instead of sitting at a hardcoded class. The decode state shows
 * a shimmer skeleton that cross-fades into the artwork.
 */

/** Transform state handed to the children/overlay render props. */
export interface PanZoomState {
  /** user zoom multiplier — 1 means the artwork exactly contain-fits. */
  scale: number
  /** contain-fit factor (natural px → stage px) at scale 1. */
  fit: number
  /** pan offset in stage pixels. */
  offset: { x: number; y: number }
}

/** Imperative controls exposed to the parent toolbar via a ref (React 19 ref-as-prop). */
export interface PanZoomStageHandle {
  reset: () => void
  zoomIn: () => void
  zoomOut: () => void
  /** Fit to container — reset the zoom AND restore the computed optimal height. */
  fitToContainer: () => void
  /** Original size — render the artwork at 100 % scale inside a natural-height stage. */
  originalSize: () => void
  /** Genuinely re-fetch the artwork through a cache-busting URL (SKL-16). */
  reload: () => void
}

export interface PanZoomStageProps {
  /** image URL to study. */
  src: string
  /** a local substitute shown when the primary source fails (the vendored
   *  offline pack) — when unset the failure card stays the only fallback. */
  fallbackSrc?: string
  /** fires once when the fallback substitution takes over (the parent shows
   *  the honest "schematic plate" badge from this signal). */
  onFallbackUsed?: () => void
  /** alt text — doubles as the stage's default accessible label. */
  alt: string
  /** legibility floor: never render the artwork narrower than this many CSS px (never upscales). */
  minWidth?: number
  /** padding kept around the artwork when contain-fitting (default 24). */
  fitPadding?: number
  /** height class for the stage element, e.g. "h-[380px]" or "h-[72vh]" (default "h-[380px]"). */
  maxHeightClass?: string
  /** accessible label override for the focusable stage. */
  stageLabel?: string
  /** called after the built-in double-click reset. */
  onDoubleClickReset?: () => void
  /** bump this number to reset the view from the parent (imperative alternative to the ref handle). */
  resetSignal?: number
  /** bump this number to genuinely re-fetch the artwork (the proactive Reload button). */
  reloadSignal?: number
  /** render prop inside the transformed wrapper — content pans and zooms with the image (hotspot pins). */
  children?: (state: PanZoomState) => ReactNode
  /** render prop as a fixed layer inside the stage — content stays put (zoom badge). */
  overlay?: (state: PanZoomState) => ReactNode
  /** extra classes for the stage element (applied after maxHeightClass so heights can be overridden). */
  className?: string
  /** content category — when set, the stage height becomes dynamic (computed, not hardcoded). */
  imageKind?: ImageKind
  /** pixel floor override for the dynamic height (defaults come from the kind rules). */
  minStageHeight?: number
  /** pixel ceiling override for the dynamic height (default is 80 % of the viewport). */
  maxStageHeight?: number
  /** visible label for the decode skeleton (defaults to the generic loading text). */
  skeletonLabel?: string
  /** manifest-declared natural size — lets the stage reserve its computed height BEFORE decode (IMG-02). */
  naturalSize?: { width: number; height: number }
  /** load the artwork with priority (eager + high fetch priority) — above-the-fold study stages (IMG-17). */
  priority?: boolean
  /** the zoom the stage OPENS at, as a fraction of the artwork's NATURAL
   *  size (the badge value) — e.g. 0.25 opens at “25 %”, an overview-first
   *  reading of a large plate. Undefined keeps the contain-fit default
   *  (100 % = the whole artwork fills the stage). Applied once per artwork;
   *  the Fit / 1:1 toolbar commands still behave exactly as before. */
  initialBadge?: number
  /** vertical breathing-room fraction — the opening zoom keeps
   *  `verticalMargin` of the stage height empty ABOVE and BELOW the
   *  artwork (default 0.15 ≈ 15 % each side), scaled dynamically from the
   *  image's own size. 0 disables the breathing room (edge-to-edge fit). */
  verticalMargin?: number
  /** imperative controls: { reset, zoomIn, zoomOut, fitToContainer, originalSize }. */
  ref?: Ref<PanZoomStageHandle>
}

/** Zoom floor — the artwork may shrink to 25% of contain-fit (zooming out
 *  REDUCES the image on screen, as a viewer should), but never further so it
 *  cannot vanish into a dot; combined with the pan clamp it stays findable. */
const MIN_SCALE = 0.25
const MAX_SCALE = 8
const DEFAULT_PAD = 24
/** The default vertical breathing-room fraction — the opening zoom keeps
 *  ~15 % empty space above and below the artwork, dynamically scaled from
 *  the image's own size (the user's dynamic-zoom request). */
const DEFAULT_VERTICAL_MARGIN = 0.15
const DEFAULT_HEIGHT_CLASS = "h-[380px]"
const ZOOM_STEP = 1.25
const WHEEL_STEP = 1.15
/** Minimum artwork overlap kept inside the stage when clamping pan (IMG-04). */
const PAN_OVERLAP_PX = 80
/** Double-tap window in milliseconds for the touch reset gesture (IMG-16). */
const DOUBLE_TAP_MS = 300
/** Double-tap travel tolerance in pixels, tap and pair alike (IMG-16). */
const DOUBLE_TAP_PX = 24

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))

export function PanZoomStage({
  src,
  fallbackSrc,
  onFallbackUsed,
  alt,
  minWidth,
  fitPadding,
  maxHeightClass,
  stageLabel,
  onDoubleClickReset,
  resetSignal,
  reloadSignal,
  children,
  overlay,
  className,
  imageKind,
  minStageHeight,
  maxStageHeight,
  skeletonLabel,
  naturalSize,
  priority,
  initialBadge,
  verticalMargin,
  ref,
}: PanZoomStageProps) {
  const { t } = useTranslation()
  const stageRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)
  // transform state { scale, x, y } — one object so wheel/pinch updates stay atomic
  const [view, setView] = useState<{ scale: number; x: number; y: number }>({ scale: 1, x: 0, y: 0 })
  const [fit, setFit] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  // Cache-busting retry counter (SKL-16): bumping it re-fetches the artwork.
  const [retryCount, setRetryCount] = useState(0)
  // React state (not a ref!) so the grab/grabbing cursor actually repaints
  const [grabbing, setGrabbing] = useState(false)
  // dynamic-height layer (Task 12): the computed optimal stage height in px.
  const [dynamicHeight, setDynamicHeight] = useState<number | null>(null)
  // whether the decode skeleton has fully cross-faded away.
  const [skeletonGone, setSkeletonGone] = useState(false)
  // the last observed stage width — only real WIDTH changes re-fit/re-height.
  const lastWidthRef = useRef(0)
  // debounced trailing edge for resize-driven height recomputation.
  const heightDebounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  // rAF handle guarding height writes to the next frame.
  const heightFrame = useRef<number | null>(null)
  // height transitions animate only when the user allows motion.
  const motionSafe = useMotionSafe()

  // refs mirroring the transform state for the native event handlers
  const viewRef = useRef(view)
  const fitRef = useRef(fit)
  const naturalRef = useRef<{ w: number; h: number } | null>(null)
  const pointersRef = useRef(new Map<number, { x: number; y: number }>())
  const dragRef = useRef<{ startX: number; startY: number; offX: number; offY: number } | null>(null)
  const pinchRef = useRef<{ startDist: number; startScale: number; imgX: number; imgY: number } | null>(null)
  // The pointerdown anchor for tap-vs-drag discrimination (IMG-16).
  const tapDownRef = useRef<{ x: number; y: number } | null>(null)
  // The last clean tap for the manual double-tap detector (IMG-16).
  const lastTapRef = useRef<{ t: number; x: number; y: number } | null>(null)

  // The offline substitution (HISTO-PACK): once the primary source failed
  // AND a local fallback exists, the stage swaps to it — the swap is sticky
  // for the slide's lifetime (a later retry re-fetches the primary only
  // after the component re-mounts with a clean state).
  const [usingFallback, setUsingFallback] = useState(false)
  const fallbackNotified = useRef(false)
  const effectiveSrc = usingFallback && fallbackSrc != null ? fallbackSrc : src
  // The effective artwork URL (SKL-16): a retry appends a cache-busting
  // parameter so the img element genuinely re-fetches instead of replaying
  // the failed cache entry.
  const fetchSrc = retryCount > 0 ? `${effectiveSrc}${effectiveSrc.includes("?") ? "&" : "?"}retry=${retryCount}` : effectiveSrc

  /** Sync the dynamic stage height to the current zoom level. rAF-guarded
   *  for smooth interaction updates; `immediate` commits synchronously so the
   *  pre-decode seed (IMG-02) lands before the first paint with zero shift. */
  const syncDynamicHeight = useCallback(
    (scaleOverride?: number, immediate = false) => {
      // Fixed-height stages never touch the height layer.
      if (imageKind == null) {
        return
      }
      const el = stageRef.current
      // The decoded measurement wins; before decode the manifest's declared
      // size stands in (IMG-02) — zeroed dimensions make the sizer fall back
      // to the kind's typical aspect ratio.
      const size = naturalRef.current ?? (naturalSize != null ? { w: naturalSize.width, h: naturalSize.height } : null)
      if (!el || !size) {
        return
      }
      // The optimal height comes from the sizing engine (aspect + width + kind),
      // carrying the vertical breathing-room fraction so the stage reserves
      // the ~15 % empty bands above and below the artwork.
      const base = calculateOptimalHeight(size.w, size.h, el.clientWidth, imageKind, {
        minHeight: minStageHeight,
        maxHeight: maxStageHeight,
        verticalMarginFraction: verticalMargin ?? DEFAULT_VERTICAL_MARGIN,
      })
      // Zoom-aware growth: the stage grows a capped amount as the user zooms in.
      const final = heightForZoom(base, scaleOverride ?? viewRef.current.scale, imageKind, {
        minHeight: minStageHeight,
        maxHeight: maxStageHeight,
      })
      // Coalesce interactive writes to the next animation frame for smoothness.
      if (immediate) {
        // The pre-decode seed commits before paint so no 380 px frame shows (IMG-02).
        if (heightFrame.current != null) {
          cancelAnimationFrame(heightFrame.current)
          heightFrame.current = null
        }
        setDynamicHeight(final)
        return
      }
      if (heightFrame.current != null) {
        cancelAnimationFrame(heightFrame.current)
      }
      heightFrame.current = requestAnimationFrame(() => setDynamicHeight(final))
    },
    [imageKind, minStageHeight, maxStageHeight, naturalSize, verticalMargin],
  )

  /** Clamp the pan offset (IMG-04): the artwork must keep at least
   *  min(PAN_OVERLAP_PX, 25 % of its rendered size) overlapping the stage on
   *  each axis, so a drag or pinch can never fling it fully out of view. */
  const clampOffset = useCallback((x: number, y: number, scale: number) => {
    const el = stageRef.current
    const size = naturalRef.current
    // Without a stage box or artwork size there is nothing to clamp against.
    if (!el || !size) {
      return { x, y }
    }
    // The artwork's rendered footprint at the requested zoom.
    const k = fitRef.current * scale
    const w = size.w * k
    const h = size.h * k
    // The demanded overlap per axis — never more than a quarter of the artwork.
    const overlapX = Math.min(PAN_OVERLAP_PX, w * 0.25)
    const overlapY = Math.min(PAN_OVERLAP_PX, h * 0.25)
    // The artwork is stage-centered, so each axis allows a symmetric window.
    const halfX = (el.clientWidth + w) / 2
    const halfY = (el.clientHeight + h) / 2
    const loX = overlapX - halfX
    const hiX = halfX - overlapX
    const loY = overlapY - halfY
    const hiY = halfY - overlapY
    // A degenerate (empty) window falls back to the centered offset.
    const nextX = loX > hiX ? 0 : Math.min(hiX, Math.max(loX, x))
    const nextY = loY > hiY ? 0 : Math.min(hiY, Math.max(loY, y))
    return { x: nextX, y: nextY }
  }, [])

  /** Apply a full transform update, mirroring it into the handler ref first.
   *  The pan offset is clamped (IMG-04) so the artwork always stays anchored. */
  const applyView = useCallback(
    (next: { scale: number; x: number; y: number }) => {
      // Clamp the pan so the artwork can never leave the stage entirely (IMG-04).
      const clamped = clampOffset(next.x, next.y, next.scale)
      // Skip the object copy when the requested offset already satisfies the clamp.
      const settled = clamped.x === next.x && clamped.y === next.y ? next : { ...next, x: clamped.x, y: clamped.y }
      // A zoom change also resizes the dynamic stage height.
      const scaleChanged = viewRef.current.scale !== settled.scale
      viewRef.current = settled
      setView(settled)
      if (scaleChanged) {
        syncDynamicHeight(settled.scale)
      }
    },
    [clampOffset, syncDynamicHeight],
  )

  const markLoaded = useCallback(
    (w: number, h: number) => {
      naturalRef.current = { w, h }
      setLoaded(true)
      // First height computation happens the moment the natural size exists.
      syncDynamicHeight(1)
    },
    [syncDynamicHeight],
  )

  // whether the initialBadge zoom was applied for the CURRENT artwork —
  // reset on every src change so a new plate re-opens at its configured zoom
  const initialBadgeApplied = useRef(false)

  /** Contain-fit with breathing room: the artwork keeps `verticalMargin` of
   *  the stage height empty above and below, dynamically from its own size —
   *  fixed stages bound the contain-fit against their hardcoded height,
   * dynamic stages against their computed height, so a viewport-capped
   * stage keeps the same ~15 % bands as a growing one. A minWidth floor may
   * still enlarge it (legibility wins over breathing room). */
  const recomputeFit = useCallback(() => {
    const el = stageRef.current
    const size = naturalRef.current
    if (!el || !size) {
      return
    }
    const pad = fitPadding ?? DEFAULT_PAD
    // the vertical breathing-room fraction, clamped to a sane band
    const margin = Math.min(0.45, Math.max(0, verticalMargin ?? DEFAULT_VERTICAL_MARGIN))
    const verticalFraction = 1 - 2 * margin
    let f = Math.min(1, (el.clientWidth - pad) / size.w)
    // both stage families bound the fit vertically so the artwork never
    // fills more than (1 - 2×margin) of the stage height
    f = Math.min(f, (verticalFraction * (el.clientHeight - pad)) / size.h)
    if (minWidth != null && size.w > 0) {
      // legibility floor — never narrower than minWidth, never an upscale
      f = Math.max(f, Math.min(minWidth / size.w, 1))
    }
    f = f > 0 && Number.isFinite(f) ? f : 1
    fitRef.current = f
    setFit(f)
    // the configured opening zoom — applied exactly once per artwork, right
    // after the first real fit: scale so the badge reads initialBadge (a
    // fraction of natural size), clamped to the same floor/ceiling as manual
    // zooming, centered in the stage
    if (initialBadge != null && !initialBadgeApplied.current) {
      initialBadgeApplied.current = true
      const target = clampScale(initialBadge / f)
      if (target !== 1) {
        applyView({ scale: target, x: 0, y: 0 })
      }
    }
  }, [fitPadding, minWidth, initialBadge, verticalMargin, applyView])

  /** Zoom by a factor keeping the image point under (cx, cy) fixed (stage-center coordinates). */
  const zoomAt = useCallback(
    (cx: number, cy: number, factor: number) => {
      const v = viewRef.current
      const k = fitRef.current * v.scale
      const nextScale = clampScale(v.scale * factor)
      if (nextScale === v.scale) {
        return
      }
      const k2 = fitRef.current * nextScale
      const px = (cx - v.x) / k
      const py = (cy - v.y) / k
      applyView({ scale: nextScale, x: cx - px * k2, y: cy - py * k2 })
    },
    [applyView],
  )

  const resetView = useCallback(() => {
    applyView({ scale: 1, x: 0, y: 0 })
  }, [applyView])

  /** Fit to container — reset the zoom and restore the optimal dynamic height. */
  const fitToContainer = useCallback(() => {
    resetView()
    syncDynamicHeight(1)
  }, [resetView, syncDynamicHeight])

  /** Original size — the artwork renders at 100 % scale in a natural-height stage. */
  const originalSize = useCallback(() => {
    const size = naturalRef.current
    if (!size) {
      return
    }
    // fit * scale = 1 → the artwork renders at exactly its natural pixels.
    const target = clampScale(1 / fitRef.current)
    applyView({ scale: target, x: 0, y: 0 })
    if (imageKind != null) {
      // A natural-height stage, floored at 240 px so tiny icons stay usable
      // and clamped to the viewport cap / hard ceiling (IMG-07) so a tall
      // artwork can never overflow the page.
      const naturalStage = Math.min(stageHeightCap(maxStageHeight), Math.max(240, size.h))
      if (heightFrame.current != null) {
        cancelAnimationFrame(heightFrame.current)
      }
      heightFrame.current = requestAnimationFrame(() => setDynamicHeight(naturalStage))
    }
  }, [applyView, imageKind, maxStageHeight])

  const zoomIn = useCallback(() => {
    zoomAt(0, 0, ZOOM_STEP)
  }, [zoomAt])

  const zoomOut = useCallback(() => {
    zoomAt(0, 0, 1 / ZOOM_STEP)
  }, [zoomAt])

  useImperativeHandle(
    ref,
    () => ({
      reset: resetView,
      zoomIn,
      zoomOut,
      fitToContainer,
      originalSize,
      // The proactive reload: bump the cache-busting counter so the img
      // element genuinely re-fetches the artwork (SKL-16).
      reload: () => {
        setRetryCount((n) => n + 1)
      },
    }),
    [resetView, zoomIn, zoomOut, fitToContainer, originalSize],
  )

  /** A pointer position in stage-center coordinates. */
  const relativeToCenter = useCallback((clientX: number, clientY: number) => {
    const el = stageRef.current
    if (!el) {
      return { x: 0, y: 0 }
    }
    const rect = el.getBoundingClientRect()
    return { x: clientX - rect.left - rect.width / 2, y: clientY - rect.top - rect.height / 2 }
  }, [])

  /** Anchor a two-pointer pinch on the current midpoint. */
  const beginPinch = useCallback(() => {
    const points = Array.from(pointersRef.current.values())
    if (points.length < 2) {
      return
    }
    const [a, b] = points
    const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
    const mid = relativeToCenter((a.x + b.x) / 2, (a.y + b.y) / 2)
    const v = viewRef.current
    const k = fitRef.current * v.scale
    pinchRef.current = {
      startDist: dist,
      startScale: v.scale,
      // image-space point under the initial midpoint — it must stay under the fingers
      imgX: (mid.x - v.x) / k,
      imgY: (mid.y - v.y) / k,
    }
  }, [relativeToCenter])

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // never hijack presses on interactive overlays (hotspot pins, links, badges)
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) {
      return
    }
    // for mice, only the left button pans
    if (e.pointerType === "mouse" && e.button !== 0) {
      return
    }
    // capture on the stage itself so drags survive leaving the artwork —
    // guarded: capture can legitimately fail (synthetic events, a pointer
    // already released) and must never break the drag it serves
    try {
      stageRef.current?.setPointerCapture(e.pointerId)
    } catch {
      /* capture is best-effort — the drag still tracks via pointermove */
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointersRef.current.size === 1) {
      dragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        offX: viewRef.current.x,
        offY: viewRef.current.y,
      }
      // Remember the down anchor for tap-vs-drag discrimination (IMG-16).
      tapDownRef.current = { x: e.clientX, y: e.clientY }
      setGrabbing(true)
    } else if (pointersRef.current.size === 2) {
      dragRef.current = null
      // A second pointer ends any pending tap — this gesture is a pinch (IMG-16).
      tapDownRef.current = null
      beginPinch()
    }
  }

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) {
      return
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const points = Array.from(pointersRef.current.values())
    if (points.length >= 2 && pinchRef.current) {
      const [a, b] = points
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const mid = relativeToCenter((a.x + b.x) / 2, (a.y + b.y) / 2)
      const pinch = pinchRef.current
      const nextScale = clampScale((pinch.startScale * dist) / pinch.startDist)
      const k2 = fitRef.current * nextScale
      applyView({ scale: nextScale, x: mid.x - pinch.imgX * k2, y: mid.y - pinch.imgY * k2 })
      return
    }
    const drag = dragRef.current
    if (drag && points.length === 1) {
      applyView({
        scale: viewRef.current.scale,
        x: drag.offX + (e.clientX - drag.startX),
        y: drag.offY + (e.clientY - drag.startY),
      })
    }
  }

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.delete(e.pointerId)) {
      return
    }
    const points = Array.from(pointersRef.current.values())
    if (points.length < 2) {
      pinchRef.current = null
    }
    if (points.length === 1) {
      // a finger survived the pinch — re-anchor a plain drag on it
      const [rest] = points
      dragRef.current = { startX: rest.x, startY: rest.y, offX: viewRef.current.x, offY: viewRef.current.y }
    } else if (points.length === 0) {
      dragRef.current = null
      setGrabbing(false)
    }
    // Touch reset gesture (IMG-16): double-click is unreliable under
    // touch-action, so two clean taps within 300 ms and 24 px reset the view.
    if (e.pointerType !== "mouse" && tapDownRef.current != null) {
      // A clean tap barely traveled from its pointerdown anchor — drags never count.
      const traveled = Math.hypot(e.clientX - tapDownRef.current.x, e.clientY - tapDownRef.current.y)
      tapDownRef.current = null
      if (traveled < DOUBLE_TAP_PX && !(e.target as HTMLElement).closest("button, a, input, select, textarea")) {
        const now = performance.now()
        const last = lastTapRef.current
        if (last != null && now - last.t < DOUBLE_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < DOUBLE_TAP_PX) {
          // A confirmed double tap consumes the recorded tap.
          lastTapRef.current = null
          resetView()
          onDoubleClickReset?.()
        } else {
          // Remember this tap as the potential first half of a double tap.
          lastTapRef.current = { t: now, x: e.clientX, y: e.clientY }
        }
      }
    }
  }

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, a")) {
      return
    }
    resetView()
    onDoubleClickReset?.()
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "+" || e.key === "=") {
      e.preventDefault()
      zoomIn()
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault()
      zoomOut()
    } else if (e.key === "0") {
      e.preventDefault()
      resetView()
    }
  }

  // wheel zoom anchored at the cursor — native listener so preventDefault
  // works; plain wheels bubble so the page keeps scrolling (IMG-06)
  useEffect(() => {
    const el = stageRef.current
    if (!el) {
      return
    }
    const onWheel = (e: WheelEvent) => {
      // Only ctrl/cmd rolls zoom — a plain wheel must scroll the page (IMG-06).
      if (!(e.ctrlKey || e.metaKey)) {
        return
      }
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left - rect.width / 2
      const cy = e.clientY - rect.top - rect.height / 2
      zoomAt(cx, cy, e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP)
    }
    el.addEventListener("wheel", onWheel, { passive: false })
    return () => {
      el.removeEventListener("wheel", onWheel)
    }
  }, [zoomAt])

  // keep the contain-fit factor fresh on stage resize and natural-size load;
  // only genuine WIDTH changes re-run the (debounced) height computation
  useEffect(() => {
    const el = stageRef.current
    if (!el) {
      return
    }
    // Remember the initial width so mount-time observation is not mistaken for a resize.
    lastWidthRef.current = el.clientWidth
    recomputeFit()
    const ro = new ResizeObserver(() => {
      // The fit factor is cheap math — refresh it on every observation.
      recomputeFit()
      // The dynamic height layer only reacts to real width changes.
      if (el.clientWidth !== lastWidthRef.current) {
        lastWidthRef.current = el.clientWidth
        if (heightDebounce.current != null) {
          clearTimeout(heightDebounce.current)
        }
        heightDebounce.current = setTimeout(() => syncDynamicHeight(), 300)
      }
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (heightDebounce.current != null) {
        clearTimeout(heightDebounce.current)
      }
    }
  }, [recomputeFit, loaded, syncDynamicHeight])

  // a new artwork starts from a clean slate — layout-phase so the reset and
  // the pre-decode height reservation (IMG-02) both land BEFORE the first
  // paint; with a declared natural size the optimal height is computed
  // immediately (zero 380 px frame), otherwise the height layer clears
  // until the decode delivers the real dimensions
  useLayoutEffect(() => {
    setLoaded(false)
    setFailed(false)
    setSkeletonGone(false)
    naturalRef.current = null
    initialBadgeApplied.current = false
    applyView({ scale: 1, x: 0, y: 0 })
    if (imageKind != null && naturalSize != null) {
      // Pre-decode reservation (IMG-02): the declared size drives the sizer
      // now — zeroed dimensions fall back to the kind's typical aspect ratio.
      syncDynamicHeight(1, true)
    } else {
      setDynamicHeight(null)
    }
    // a cached image can already be complete before React attaches onLoad
    const img = imgRef.current
    if (img?.complete && img.naturalWidth > 0) {
      markLoaded(img.naturalWidth, img.naturalHeight)
    }
  }, [fetchSrc, applyView, markLoaded, imageKind, naturalSize, syncDynamicHeight])

  // cross-fade the decode skeleton away shortly after the artwork lands
  useEffect(() => {
    if (!loaded) {
      return
    }
    const timer = setTimeout(() => setSkeletonGone(true), 300)
    return () => {
      clearTimeout(timer)
    }
  }, [loaded])

  // release the rAF guard on unmount
  useEffect(
    () => () => {
      if (heightFrame.current != null) {
        cancelAnimationFrame(heightFrame.current)
      }
    },
    [],
  )

  // resetSignal: bump the number to reset the view from the parent
  const lastResetSignal = useRef(resetSignal)
  useEffect(() => {
    if (resetSignal != null && resetSignal !== lastResetSignal.current) {
      lastResetSignal.current = resetSignal
      resetView()
    }
  }, [resetSignal, resetView])

  // reloadSignal: bump the number to genuinely re-fetch the artwork from the
  // parent (the toolbar's Reload button) — a cache-busting retry that also
  // clears any failed state so the decode skeleton owns the stage again.
  const lastReloadSignal = useRef(reloadSignal)
  useEffect(() => {
    if (reloadSignal != null && reloadSignal !== lastReloadSignal.current) {
      lastReloadSignal.current = reloadSignal
      setFailed(false)
      setSkeletonGone(false)
      setRetryCount((n) => n + 1)
    }
  }, [reloadSignal])

  const k = fit * view.scale
  const state: PanZoomState = { scale: view.scale, fit, offset: { x: view.x, y: view.y } }

  // Dynamic stages override the class height with the computed inline height.
  const stageStyle: React.CSSProperties = {
    cursor: "grab",
    ...(dynamicHeight != null
      ? { height: dynamicHeight, transition: motionSafe ? "height 300ms cubic-bezier(0.4, 0, 0.2, 1)" : undefined }
      : {}),
  }

  return (
    <div
      ref={stageRef}
      tabIndex={0}
      aria-label={stageLabel ?? alt}
      aria-busy={!skeletonGone && !failed}
      className={cn(
        "al-figstage grid place-content-center place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        maxHeightClass ?? DEFAULT_HEIGHT_CLASS,
        imageKind != null && "al-stage-dynamic",
        grabbing && "is-grabbing",
        className,
      )}
      style={stageStyle}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
    >
      {/* decode skeleton — shimmers over the reserved footprint, cross-fades away */}
      {!skeletonGone && !failed && (
        <div
          className={cn(
            "al-stage-skel absolute inset-0 z-[2] grid place-items-center",
            loaded && "al-skel-fade-out",
          )}
          aria-hidden="true"
        >
          <SkeletonBlock className="absolute inset-0" />
          <span className="relative z-10 d-flex align-items-center gap-2 text-xs font-semibold text-ink-soft">
            <span className="spinner-border spinner-border-sm" aria-hidden="true" />
            {skeletonLabel ?? t("common.loading")}
          </span>
        </div>
      )}
      {failed && (
        <div className="absolute inset-0 z-[2] grid place-items-center p-4 text-center" role="alert">
          <div className="grid max-w-md place-items-center gap-2">
            <AlertTriangle className="size-6 text-danger" aria-hidden />
            <span className="text-xs font-bold text-ink">{t("diagram.loadFailed")}</span>
            <span className="min-w-0 max-w-full truncate text-xs text-ink-soft" title={alt}>
              {alt}
            </span>
            {/* the artwork's own source URL — shown verbatim so it can be
                read and copied, and opened externally when the app cannot
                load the image (the user can always reach the artwork itself) */}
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
                setSkeletonGone(false)
                setRetryCount((n) => n + 1)
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              {t("diagram.reloadImage")}
            </button>
          </div>
        </div>
      )}
      {/* fade (and subtly scale) the whole artwork in once loaded */}
      <div className={cn("al-content-in", loaded && "al-content-play")}>
        <div
          className="relative"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${k})`,
            transformOrigin: "center center",
          }}
        >
          <img
            ref={imgRef}
            src={fetchSrc || undefined}
            alt={alt}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            draggable={false}
            onLoad={(e) => {
              markLoaded(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)
            }}
            onError={() => {
              // the vendored pack substitutes before the failure card shows
              if (!usingFallback && fallbackSrc != null) {
                setUsingFallback(true)
                setFailed(false)
                setSkeletonGone(false)
                if (!fallbackNotified.current) {
                  fallbackNotified.current = true
                  onFallbackUsed?.()
                }
                return
              }
              setFailed(true)
            }}
            className="block max-w-none"
          />
          {typeof children === "function" ? children(state) : null}
        </div>
      </div>
      {typeof overlay === "function" ? (
        <div className="pointer-events-none absolute inset-0 z-[3]">{overlay(state)}</div>
      ) : null}
    </div>
  )
}

/** Bootstrap-soft icon button with a radix tooltip — the shared toolbar atom for every stage. */
export function StageToolButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          onClick={onClick}
          className={cn(
            "btn btn-soft btn-sm d-inline-flex align-items-center justify-content-center px-2",
            className,
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Create a Bootstrap Modal instance once for a rendered
 * `<div className="modal fade">` and drive it from React state. Returns the
 * ref to put on the modal div. `onClose` fires whenever the modal gets
 * hidden (escape key, backdrop click or the parent calling it closed), so
 * React state stays in sync with the DOM.
 */
export function useBootstrapModal(open: boolean, onClose: () => void) {
  const el = useRef<HTMLDivElement | null>(null)
  const instance = useRef<Modal | null>(null)
  // keep the latest callback without re-creating the modal instance
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const node = el.current
    if (!node) {
      return
    }
    instance.current = new Modal(node, { backdrop: true, keyboard: true, focus: true })
    const onHide = () => onCloseRef.current()
    node.addEventListener("hidden.bs.modal", onHide)
    return () => {
      node.removeEventListener("hidden.bs.modal", onHide)
      instance.current?.dispose()
      instance.current = null
    }
  }, [])

  useEffect(() => {
    if (open) {
      instance.current?.show()
    } else {
      instance.current?.hide()
    }
  }, [open])

  return el
}

/**
 * useStageFullscreen — promote a wrapper element to a TRUE OS fullscreen via
 * the Fullscreen API (the shared primitive behind every diagram / figure /
 * graph viewer's expand control). The promoted element keeps its ONE mounted
 * stage — zoom, pan and decoded artwork survive the transition; the stage's
 * ResizeObserver re-fits the content live. Viewers pair this with the
 * `.al-figpane:fullscreen` / `.al-graph-card:fullscreen` CSS (full-viewport
 * flex layout) and keep their Bootstrap modal purely as the FALLBACK for
 * environments where the API is unavailable or denied (embedded webviews).
 *
 * `enter()` returns false when the API path is unavailable so the caller can
 * fall back; a runtime rejection (user denied) still returns true — the
 * fullscreenchange listener keeps `fullscreen` honest either way.
 */
export function useStageFullscreen<T extends HTMLElement>() {
  const wrapRef = useRef<T | null>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const supported = typeof document !== "undefined" && typeof document.fullscreenEnabled === "boolean"
    ? document.fullscreenEnabled
    : false

  // track enter/leave from ANY source (the button, Escape, the OS)
  useEffect(() => {
    const onFsChange = () => {
      setFullscreen(document.fullscreenElement === wrapRef.current)
    }
    document.addEventListener("fullscreenchange", onFsChange)
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange)
    }
  }, [])

  // request OS fullscreen for the wrapper; false when the API cannot serve it
  const enter = useCallback((): boolean => {
    const el = wrapRef.current
    if (!el || typeof el.requestFullscreen !== "function" || !supported) {
      return false
    }
    // the promise rejects when the user or the environment denies — surface
    // nothing (the modal fallback stays untouched in that case)
    void el.requestFullscreen().catch(() => undefined)
    return true
  }, [supported])

  // leave OS fullscreen again (no-op when nothing is promoted)
  const exit = useCallback(() => {
    if (document.fullscreenElement != null) {
      void document.exitFullscreen().catch(() => undefined)
    }
  }, [])

  return { wrapRef, fullscreen, enter, exit, supported }
}
