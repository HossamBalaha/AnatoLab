/**
 * ImageSizer — the intelligent image-height calculation engine behind the
 * atlas' dynamic image sizing (Task 12).
 *
 * Diagrams and real figures historically rendered inside fixed-height
 * containers (h-[280px] / h-[380px]), cropping tall artwork like a full
 * kidney or heart illustration. This utility computes the optimal stage
 * height for an image from:
 *   - its natural aspect ratio (width / height),
 *   - the live container width (responsive to the viewport),
 *   - its content category (diagrams need more room than icons),
 *   - and viewport constraints (never taller than 80 % of the viewport).
 *
 * Formula: optimalHeight = clamp(containerWidth / imageAspectRatio) with
 * per-kind minimums and a viewport-fraction maximum, so the original aspect
 * ratio is ALWAYS preserved and never stretched or distorted.
 */

/** The image content categories the sizer understands. */
export type ImageKind = "diagram" | "figure" | "icon" | "thumbnail"

/** Per-kind sizing rules — minimums follow the task-12 specification. */
const RULES: Record<ImageKind, { minHeight: number; fixed?: number; fallbackAspect: number }> = {
  // Anatomical diagrams (kidney, heart…) need large height for readability —
  // 640 keeps tall artwork comfortably readable at typical widths (raised
  // from 560: the study stages read noticeably taller by request).
  diagram: { minHeight: 640, fallbackAspect: 4 / 3 },
  // Real anatomical photographs need large height — 480 from 400 so the
  // figure stages read as large study plates, not thumbnails.
  figure: { minHeight: 480, fallbackAspect: 3 / 4 },
  // Small icons are always fixed at 64 px.
  icon: { minHeight: 64, fixed: 64, fallbackAspect: 1 },
  // Preview thumbnails are always fixed at 200 px.
  thumbnail: { minHeight: 200, fixed: 200, fallbackAspect: 16 / 9 },
}

/** Default viewport cap — study stages may claim up to 88 % of the
 *  viewport (raised from 80 %: the 2D diagram and figure plates are the
 *  page's primary content and deserve the taller stage). */
const DEFAULT_VIEWPORT_FRACTION = 0.88

/** Hard ceiling regardless of viewport — guards degenerate tall artwork. */
const ABSOLUTE_MAX_HEIGHT = 1600

/** Cache of computed heights so repeated renders never recompute. */
const heightCache = new Map<string, number>()

/** Build the cache key for one sizing problem (width bucketed to 16 px so continuous resize drags cannot grow the map unboundedly). */
function cacheKey(naturalWidth: number, naturalHeight: number, containerWidth: number, kind: ImageKind, minOverride?: number, maxOverride?: number, verticalMargin?: number): string {
  // Bucket the container width — the height answer barely moves inside one bucket.
  const widthBucket = Math.round(containerWidth / 16) * 16
  // Overrides participate in the key so a custom clamp can never leak a stale cached height.
  return `${kind}:${naturalWidth}x${naturalHeight}:${widthBucket}:${minOverride ?? "-"}:${maxOverride ?? "-"}:${verticalMargin ?? "-"}`
}

/** Read the current viewport height, tolerating non-window environments. */
export function viewportHeight(): number {
  // Server-side or test environments lack a window — fall back to a common desktop height.
  if (typeof window === "undefined" || typeof window.innerHeight !== "number" || window.innerHeight <= 0) {
    return 900
  }
  return window.innerHeight
}

/** The maximum height an image may occupy, honoring explicit overrides first. */
export function maxStageHeight(maxHeightPx?: number, viewportFraction: number = DEFAULT_VIEWPORT_FRACTION): number {
  // An explicit pixel override always wins outright.
  if (maxHeightPx != null && Number.isFinite(maxHeightPx) && maxHeightPx > 0) {
    return maxHeightPx
  }
  // Otherwise cap at a fraction of the viewport, then a hard ceiling.
  const byViewport = viewportHeight() * viewportFraction
  // The task-12 global minimum: no stage below 300 px even on tiny viewports;
  // fixed kinds like icons/thumbnails are exempt via their explicit fixed rules.
  return Math.min(ABSOLUTE_MAX_HEIGHT, Math.max(300, byViewport))
}

/** The minimum height an image of this kind should ever occupy. */
export function minStageHeight(kind: ImageKind, minHeightPx?: number): number {
  // An explicit pixel override always wins outright.
  if (minHeightPx != null && Number.isFinite(minHeightPx) && minHeightPx > 0) {
    return minHeightPx
  }
  return RULES[kind].minHeight
}

/**
 * calculateOptimalHeight — the core sizing function.
 *
 * @param naturalWidth  intrinsic image width in px (0 when unknown yet)
 * @param naturalHeight intrinsic image height in px (0 when unknown yet)
 * @param containerWidth current container width in px the image must fit into
 * @param kind           content category driving the sizing rules
 * @param opts           optional { minHeight, maxHeight, verticalMarginFraction } overrides
 * @returns the optimal display height in px, already clamped
 */
export function calculateOptimalHeight(
  naturalWidth: number,
  naturalHeight: number,
  containerWidth: number,
  kind: ImageKind,
  opts?: { minHeight?: number; maxHeight?: number; verticalMarginFraction?: number },
): number {
  // Resolve the clamps once: explicit overrides, per-kind minimum, viewport cap.
  const minimum = minStageHeight(kind, opts?.minHeight)
  const maximum = Math.max(minimum, maxStageHeight(opts?.maxHeight))

  // Fixed-height kinds (icons, thumbnails) ignore geometry entirely.
  const fixed = RULES[kind].fixed
  if (fixed != null) {
    return Math.min(maximum, Math.max(minimum, fixed))
  }

  // Key the cache for this exact problem and reuse any previous answer.
  const key = cacheKey(naturalWidth, naturalHeight, containerWidth, kind, opts?.minHeight, opts?.maxHeight, opts?.verticalMarginFraction)
  const cached = heightCache.get(key)
  if (cached != null) {
    return cached
  }

  // Degenerate container (mounting, hidden pane) — serve the kind minimum.
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) {
    return minimum
  }

  // Degenerate image dimensions (not decoded yet) — assume the kind's typical aspect.
  let aspect = RULES[kind].fallbackAspect
  if (Number.isFinite(naturalWidth) && Number.isFinite(naturalHeight) && naturalWidth > 0 && naturalHeight > 0) {
    aspect = naturalWidth / naturalHeight
  }

  // The core formula: preserve the aspect ratio at the container width.
  let optimal = containerWidth / aspect

  // The vertical breathing-room allowance (the 2D study stages keep ~15%
  // empty space above and below the artwork, dynamically from the image's
  // own size): the stage grows so the contain-fitted artwork fills only
  // (1 - 2×margin) of its height. The artwork's displayed height at
  // fit-to-width is measured from its own natural size (never upscaled),
  // so small images keep their margins without inflating the stage.
  const margin = opts?.verticalMarginFraction
  if (margin != null && Number.isFinite(margin) && margin > 0) {
    const fitWidthScale = naturalWidth > 0 ? Math.min(1, containerWidth / naturalWidth) : 1
    const displayedHeight = fitWidthScale * (naturalHeight > 0 ? naturalHeight : optimal)
    optimal = displayedHeight / Math.max(0.1, 1 - Math.min(0.45, 2 * margin))
  }

  // Extreme aspect ratios: ultra-wide strips would otherwise collapse to nothing.
  if (optimal < minimum * 0.25) {
    // Ultra-wide artwork — keep a readable band instead of a sliver.
    optimal = minimum * 0.25
  }
  if (optimal > ABSOLUTE_MAX_HEIGHT * 1.5) {
    // Ultra-tall artwork — stop before the page becomes a scroll marathon.
    optimal = ABSOLUTE_MAX_HEIGHT * 1.5
  }

  // Apply the final clamp so every result lands between min and max.
  const final = Math.min(maximum, Math.max(minimum, optimal))

  // Memoize for the next render with identical inputs.
  heightCache.set(key, final)
  return final
}

/**
 * Estimate the aspect ratio of an image BEFORE it decodes, so a placeholder
 * can reserve the right space and prevent layout shift.
 *
 * @param kind  content category (drives the assumed aspect)
 * @param hint  optional known aspect (from a manifest width/height pair)
 */
export function estimateAspectRatio(kind: ImageKind, hint?: number): number {
  // A caller-provided hint (manifest metadata) always wins.
  if (hint != null && Number.isFinite(hint) && hint > 0) {
    return hint
  }
  return RULES[kind].fallbackAspect
}

/** How much the stage height may grow per unit of user zoom (Task 12 zoom integration). */
export const ZOOM_EXPANSION_FACTOR = 0.45

/**
 * Zoom-aware height: when the user zooms INTO an image the stage grows so the
 * zoomed content has room to breathe, then settles at a capped multiple.
 *
 * @param baseHeight the optimal height computed at scale 1
 * @param scale      the user's zoom multiplier (1 = fit)
 */
export function heightForZoom(baseHeight: number, scale: number, kind: ImageKind, opts?: { minHeight?: number; maxHeight?: number }): number {
  // Zooming below 1 shrinks the artwork but never shrinks the stage below the
  // optimum; the growth cap is 2× (IMG-09) so the zoom control's 2× ceiling
  // is never truncated by the old 1.5× cap and the artwork never letterboxes.
  const growth = Math.max(1, Math.min(1 + (scale - 1) * ZOOM_EXPANSION_FACTOR, 2))
  // Fixed-height kinds never grow with zoom.
  const target = RULES[kind].fixed != null ? RULES[kind].fixed! : baseHeight * growth
  // Re-clamp against the viewport cap so an extreme zoom cannot overflow the page.
  const maximum = maxStageHeight(opts?.maxHeight)
  return Math.min(maximum, target)
}

/** Purge the height cache (used by tests and theme switches that change widths). */
export function clearImageSizerCache(): void {
  heightCache.clear()
}
