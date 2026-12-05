import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { AlertTriangle, RotateCcw } from "lucide-react"
import { useLoadingStore, type LoadPhase } from "@/stores/LoadingStore"
import { estimateAspectRatio, minStageHeight, type ImageKind } from "@/lib/ImageSizer"
import { cn } from "@/lib/utils"

/**
 * SkeletonLoader — the multi-layer skeleton loading system (Task 11).
 *
 * One library of layout-matched placeholder atoms (text, image, tree, canvas,
 * card) plus `SkeletonGate`, the orchestrating wrapper that:
 *   - shows a skeleton matching the incoming content's layout,
 *   - enforces a minimum display time (300 ms default) to prevent flashes,
 *   - fails over to an error skeleton with a retry button after a timeout,
 *   - cross-fades skeleton → content (300 ms out / 300 ms in) with zero
 *     layout shift, and
 *   - announces busy/ready states to assistive technology (aria-busy,
 *     aria-live="polite").
 *
 * Every skeleton is visually distinct from real content: flat gray tones,
 * shimmer sweep, no readable text.
 */

/** Minimum skeleton display time — prevents sub-perceptual flashes. */
const MIN_SKELETON_MS = 300
/** Cross-fade duration shared by the skeleton fade-out and content fade-in. */
const FADE_MS = 300

/* ——————————————————————————— atoms ——————————————————————————— */

/**
 * SkeletonBlock — the shimmer atom every other skeleton is built from.
 * Decorative by nature: aria-hidden so screen readers skip the noise.
 */
export function SkeletonBlock({
  className,
  style,
  delay = 0,
}: {
  className?: string
  style?: React.CSSProperties
  /** Stagger offset in ms — each element shimmers 80 ms after its predecessor. */
  delay?: number
}) {
  // The animation-delay drives the staggered pulse rhythm.
  return <span aria-hidden className={cn("al-skel", className)} style={{ animationDelay: `${delay}ms`, ...style }} />
}

/**
 * SkeletonText — a paragraph-shaped placeholder of one or more lines.
 * Widths vary per line (and the last line is shorter) so the block reads as
 * prose rather than as a ladder.
 */
export function SkeletonText({
  lines = 3,
  lineHeight = "0.875rem",
  className,
  stagger = 80,
}: {
  /** Number of visual lines to render. */
  lines?: number
  /** CSS height of each line. */
  lineHeight?: string
  className?: string
  /** Per-line pulse stagger in ms. */
  stagger?: number
}) {
  // Pre-compute the width profile: full, full, …, shorter tail.
  const widths = useMemo(() => {
    const profile: string[] = []
    for (let i = 0; i < lines; i += 1) {
      profile.push(i === lines - 1 ? "72%" : `${88 - (i % 3) * 10}%`)
    }
    return profile
  }, [lines])
  return (
    <div className={cn("grid gap-2", className)} aria-hidden>
      {widths.map((w, i) => (
        // Each line is a block with its own stagger delay.
        <SkeletonBlock key={i} delay={i * stagger} className="al-skel-line" style={{ width: w, height: lineHeight }} />
      ))}
    </div>
  )
}

/**
 * SkeletonImage — an image placeholder that reserves the expected aspect
 * ratio, so the real image never shifts the layout when it decodes.
 */
export function SkeletonImage({
  kind = "figure",
  aspectHint,
  minHeight = 380,
  maxHeight,
  className,
  label,
}: {
  /** Content category — drives the assumed aspect ratio before metadata arrives. */
  kind?: ImageKind
  /** Known aspect ratio (manifest width / height) when available. */
  aspectHint?: number
  /** Minimum reserved height in px. */
  minHeight?: number
  /** Maximum reserved height in px. */
  maxHeight?: number
  className?: string
  /** Optional visible caption (e.g. "Loading kidney diagram…"). */
  label?: string
}) {
  // Assume the category's typical aspect ratio before anything decodes.
  const aspect = estimateAspectRatio(kind, aspectHint)
  // The reserved height floors at the kind minimum (IMG-13) — diagram 500,
  // figure 400 — capped by any explicit max so the real artwork never lands
  // taller than the placeholder that reserved its space.
  const reserved = Math.min(maxHeight ?? Infinity, Math.max(minHeight, minStageHeight(kind)))
  return (
    <div
      className={cn("al-skel-img relative overflow-hidden", className)}
      style={{ aspectRatio: `${aspect}`, minHeight: reserved }}
      role="img"
      aria-label={label ?? "Loading image"}
    >
      {/* A soft gradient band keeps the placeholder obviously unfinished. */}
      <SkeletonBlock className="absolute inset-0" />
      {label != null && (
        <span className="absolute inset-x-0 bottom-2 mx-auto w-fit rounded-full bg-surface/85 px-3 py-1 text-[0.6875rem] font-bold text-ink-soft">
          {label}
        </span>
      )}
    </div>
  )
}

/**
 * SkeletonTree — the left-sidebar structure-tree placeholder: a search chip,
 * group headers with counts, and indented structure rows, all pulsing.
 */
export function SkeletonTree({
  groups = 5,
  rowsPerGroup = 4,
  className,
}: {
  /** Number of collapsible region groups to sketch. */
  groups?: number
  /** Structure rows sketched under each group header. */
  rowsPerGroup?: number
  className?: string
}) {
  return (
    <div className={cn("grid gap-2", className)} aria-hidden>
      {/* Search input skeleton row. */}
      <SkeletonBlock className="al-skel-line h-8 rounded-lg" />
      {Array.from({ length: groups }).map((_, g) => (
        <div key={g} className="grid gap-1.5 rounded-xl border border-line/70 p-2">
          {/* Group header: caret + region name + count chip. */}
          <div className="flex items-center gap-2">
            <SkeletonBlock className="size-3.5 rounded-sm" delay={g * 60} />
            <SkeletonBlock className="al-skel-line h-3 flex-1 rounded-full" delay={g * 60 + 40} />
            <SkeletonBlock className="h-3 w-8 rounded-full" delay={g * 60 + 80} />
          </div>
          {/* Structure rows: mastery dot + name + latin subline. */}
          {Array.from({ length: rowsPerGroup }).map((__, r) => (
            <div key={r} className="flex items-center gap-2 pl-4">
              <SkeletonBlock className="size-1.5 rounded-full" delay={(g * rowsPerGroup + r) * 60 + 120} />
              <SkeletonBlock className="al-skel-line h-4 flex-1 rounded-md" delay={(g * rowsPerGroup + r) * 60 + 160} style={{ maxWidth: `${70 - r * 8}%` }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}

/**
 * SkeletonCanvas — the 3D / 2D viewer placeholder: a shimmering canvas field,
 * a spinner, the model name being loaded and an optional progress percentage.
 */
export function SkeletonCanvas({
  label,
  sublabel,
  progress,
  className,
  compact = false,
}: {
  /** Primary label — the model or view being loaded. */
  label?: ReactNode
  /** Secondary line — what is happening right now. */
  sublabel?: ReactNode
  /** Progress fraction in 0..1 when the loader can report it. */
  progress?: number
  className?: string
  /** Compact variant overlays a running canvas without hiding its frame. */
  compact?: boolean
}) {
  const { t } = useTranslation()
  // Only show the percentage when the loader actually streams numbers.
  const hasProgress = progress != null && Number.isFinite(progress) && progress > 0
  return (
    <div
      className={cn("al-skel-canvas grid place-items-center", compact ? "absolute inset-0 z-20" : "h-full w-full", className)}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      {/* The shimmering backdrop mimics the future canvas area. */}
      <SkeletonBlock className="absolute inset-0" />
      <div className="relative z-10 grid place-items-center gap-3 px-4 text-center">
        {/* Spinner + primary label. */}
        <span className="d-flex align-items-center gap-2 text-sm font-bold text-ink-soft">
          <span className="spinner-border spinner-border-sm text-primary" aria-hidden="true" />
          {label ?? t("common.loading")}
        </span>
        {/* Secondary context line. */}
        {sublabel != null && <span className="text-xs text-ink-faint">{sublabel}</span>}
        {/* Determinate progress bar with percentage. */}
        {hasProgress && (
          <span className="flex w-40 flex-col items-center gap-1">
            <span className="al-skel-progress h-1.5 w-full overflow-hidden rounded-full">
              <span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round((progress as number) * 100)}%` }} />
            </span>
            <span className="text-[0.6875rem] font-black tabular-nums text-primary">{Math.round((progress as number) * 100)}%</span>
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * SkeletonCard — a card-shaped placeholder (gallery cards, info cards):
 * optional media block, heading, and a few body lines.
 */
export function SkeletonCard({
  rows = 3,
  media = false,
  mediaHeight = 200,
  className,
}: {
  /** Body text lines to sketch. */
  rows?: number
  /** Whether to sketch a media area above the body. */
  media?: boolean
  /** Height of the media area in px. */
  mediaHeight?: number
  className?: string
}) {
  return (
    <div className={cn("card", className)} aria-hidden>
      <div className="card-body grid gap-3">
        {/* Media area first when present. */}
        {media && <SkeletonBlock className="rounded-xl" style={{ height: mediaHeight }} />}
        {/* Heading line. */}
        <SkeletonBlock className="al-skel-line h-5 w-2/3 rounded-md" />
        {/* Body lines. */}
        <SkeletonText lines={rows} lineHeight="0.75rem" />
      </div>
    </div>
  )
}

/* —————————————————————— the gate —————————————————————— */

/** The strictly one-way machine a gate episode walks through.
 *  IDLE → LOADING → FADING → DONE per episode; the machine can only run
 *  forward, so a late-arriving loading flip can never regress a reveal. */
type GateStage = "idle" | "loading" | "fading" | "done"

/**
 * SkeletonGate — the transition orchestrator. Wrap async content in it and
 * hand it a matching skeleton: the gate renders the skeleton while loading
 * (respecting the minimum display time), cross-fades into the content when
 * it lands, and swaps to a red-tinted error skeleton with a retry button
 * when the load fails or times out.
 *
 * Hardened against races (Bug 2a): the machine is strictly
 * IDLE → LOADING → FADING → DONE.
 *   - LOADING: the skeleton layer is display:block opacity:1 and the real
 *     content is NOT mounted (display:none-equivalent — nothing of the
 *     content exists in the DOM to flash a frame early).
 *   - FADING: the cross-fade — the skeleton animates to opacity 0 while the
 *     freshly mounted content fades in (300 ms both ways).
 *   - DONE: the skeleton unmounts entirely (display:none) and the content
 *     owns the footprint.
 * A "loading" flip that arrives INSIDE the fade window cannot regress the
 * reveal — the window closes on the LATEST phase, so only a flip that still
 * holds after 300 ms re-arms the skeleton (a genuine new episode). A settle
 * is idempotent: once the machine left LOADING it cannot re-enter it for the
 * same episode.
 */
export function SkeletonGate({
  phase,
  errorMessage,
  onRetry,
  retryLabel,
  minMs = MIN_SKELETON_MS,
  skeleton,
  children,
  className,
  contentClassName,
}: {
  /** Live phase from the loading store (or a local equivalent). */
  phase: LoadPhase
  /** Optional error detail from the producer. */
  errorMessage?: string | null
  /** Called when the user activates the retry affordance. */
  onRetry?: () => void
  /** Accessible label for the retry button. */
  retryLabel?: string
  /** Minimum display time of the skeleton in ms. */
  minMs?: number
  /** The layout-matched skeleton element(s). */
  skeleton: ReactNode
  /** The real content — mounted only once revealed. */
  children: ReactNode
  /** Classes for the gating wrapper element. */
  className?: string
  /** Classes layered onto the content wrapper for fine positioning. */
  contentClassName?: string
}) {
  const { t } = useTranslation()
  // The gate machine stage — derived ONCE per episode from the initial phase
  // so a gate born already loaded reveals immediately without a skeleton.
  const [stage, setStage] = useState<GateStage>(() =>
    phase === "loading" ? "loading" : phase === "loaded" ? "done" : "idle",
  )
  // Timestamp captured when the skeleton first painted (for the min-time rule).
  const shownAtRef = useRef<number | null>(null)
  // The freshest phase at timer-fire time — timers must decide on the phase
  // that is live WHEN they fire, not the one that armed them.
  const phaseRef = useRef(phase)
  phaseRef.current = phase

  // Stamp the first paint of the skeleton exactly once per loading episode —
  // during render so the minimum hold measures the true visual start.
  if (stage === "loading" && shownAtRef.current == null) {
    shownAtRef.current = performance.now()
  }

  // ——— the strictly one-way machine ————————————————————————————
  // Only these transitions exist: idle|done → loading (new episode),
  // loading → fading (settle, after the minimum hold), fading → done (the
  // cross-fade completed) or fading → loading (a flip that STILL holds after
  // the fade window — the only sanctioned late re-arm).

  // Synchronous re-arm (SKL-01): a fresh loading episode arriving while the
  // machine rests (idle or done) must cover the content on THIS paint —
  // setting state during render of the same component re-renders immediately
  // without committing, so no done-stage content frame can flash before the
  // skeleton returns.
  if (phase === "loading" && (stage === "done" || stage === "idle")) {
    // Stamp the fresh episode so its own minimum hold is honored.
    shownAtRef.current = performance.now()
    setStage("loading")
  }

  useEffect(() => {
    if (stage === "loading") {
      if (phase !== "loaded") {
        // Still loading (or the error layer owns the view) — nothing settles.
        return
      }
      // Enforce the minimum display time measured from the first skeleton
      // paint, then start the cross-fade (skeleton out / content in).
      const elapsed = performance.now() - (shownAtRef.current ?? performance.now())
      const remaining = Math.max(0, minMs - elapsed)
      const revealTimer = setTimeout(() => {
        setStage("fading")
      }, remaining)
      return () => clearTimeout(revealTimer)
    }
    if (stage === "fading") {
      // The fade window decides on the LATEST phase: a late loading blip that
      // already returned to "loaded" leaves the reveal intact, while a phase
      // still holding "loading" re-arms the skeleton (a genuine new episode).
      const fadeTimer = setTimeout(() => {
        if (phaseRef.current === "loading") {
          // Re-stamp the fresh episode so its own minimum hold is honored.
          shownAtRef.current = performance.now()
          setStage("loading")
        } else {
          // The cross-fade completed — retire the skeleton for good.
          shownAtRef.current = null
          setStage("done")
        }
      }, FADE_MS)
      return () => clearTimeout(fadeTimer)
    }
    // Resting stage: content that arrives without ever loading shows immediately.
    if (phase === "loaded" && stage === "idle") {
      setStage("done")
    }
  }, [phase, stage, minMs])

  // The error layer renders exactly when the phase says so — it stacks above
  // whatever the machine holds via the shared grid cell.
  const showError = phase === "error"
  // The skeleton layer exists during loading and through the cross-fade.
  const showSkeleton = (stage === "loading" || stage === "fading") && !showError
  // The real content mounts ONLY once the reveal begins — during LOADING it
  // is absent from the DOM entirely, so no content can flash before the
  // skeleton (Bug 2a). Defensive (SKL-01): a done-stage frame during a fresh
  // loading phase must never show — only the fade window, which absorbs a
  // transient blip, may keep the content visible while the phase is loading.
  const showContent =
    (stage === "fading" || stage === "done") &&
    phase !== "error" &&
    phase !== "idle" &&
    !(phase === "loading" && stage !== "fading")
  // aria-busy stays true from the first loading frame until the fade ends.
  const busy = stage === "loading" || stage === "fading"

  return (
    <div className={cn("al-skelgate relative min-w-0", className)} aria-busy={busy}>
      {/* Screen-reader politeness: announce the busy → ready transition. */}
      <span className="sr-only" role="status" aria-live="polite">
        {phase === "loading" ? t("common.loading") : phase === "error" ? t("common.error") : phase === "loaded" ? t("common.contentReady") : ""}
      </span>

      {/* The skeleton layer — display:block opacity:1 while LOADING; during
          FADING it carries the fade-out class (opacity 1 → 0 over 300 ms). */}
      {showSkeleton && (
        <div className={cn("al-skel-layer", stage === "fading" && "al-skel-fade-out")} aria-hidden>
          {skeleton}
        </div>
      )}

      {/* The error layer — a red-tinted skeleton with a retry affordance. */}
      {showError && (
        <div className="al-skel-error grid place-items-center gap-3 rounded-2xl p-6 text-center" role="alert">
          <AlertTriangle className="size-8 text-danger" aria-hidden />
          <div className="grid gap-1">
            <p className="text-sm font-bold text-ink">{t("common.error")}</p>
            <p className="text-xs text-ink-soft">{errorMessage ?? t("common.loadSlow")}</p>
          </div>
          {onRetry != null && (
            <button type="button" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5" onClick={onRetry}>
              <RotateCcw className="size-3.5" aria-hidden />
              {retryLabel ?? t("common.retry")}
            </button>
          )}
        </div>
      )}

      {/* The real content — mounts at the cross-fade start and pops in while
          the skeleton fades out over it (300 ms both ways). */}
      {showContent && <div className={cn("al-content-reveal min-w-0", contentClassName)}>{children}</div>}
    </div>
  )
}

/* —————————————————————— store bridge —————————————————————— */

/** The slice of a loading entry a consumer needs to drive a gate. */
export interface LoadGateApi {
  phase: LoadPhase
  message: string | null
  progress: number
  attempt: number
  retry: () => void
}

/**
 * useLoadGate — subscribe one component to a loading-store key. The
 * returned `attempt` changes on retry, so effects that own the fetch can
 * list it in their dependency array and re-run automatically.
 */
export function useLoadGate(key: string): LoadGateApi {
  const entry = useLoadingStore((s) => s.entries[key])
  const retry = useLoadingStore((s) => s.retry)
  return {
    phase: entry?.phase ?? "idle",
    message: entry?.message ?? null,
    progress: entry?.progress ?? 0,
    attempt: entry?.attempt ?? 0,
    retry: () => retry(key),
  }
}
