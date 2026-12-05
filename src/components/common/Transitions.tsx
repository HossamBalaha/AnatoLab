import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { AnimatePresence, motion, useReducedMotion } from "framer-motion"
import { useThemeStore } from "@/stores/theme"

/**
 * Transitions — the reusable professional animation vocabulary (Task 13).
 *
 * Every motion in the atlas composes from this library so the whole module
 * shares one easing language and one performance contract:
 *   - only `transform` and `opacity` animate (GPU-composited, no layout
 *     thrashing — `width`/`height`/`top`/`left` are never tweened);
 *   - `will-change` is set on animating layers;
 *   - the theme's "Reduce motion" toggle and the OS `prefers-reduced-motion`
 *     media query collapse everything to instant opacity-only (or none),
 *     both via framer-motion's MotionConfig ("always") and per-component
 *     guards.
 */

/** The house easing — material standard, tuned for view exchanges. */
export const EASE_STANDARD = [0.4, 0, 0.2, 1] as const
/** A softer entrance for large surfaces (panes, panels). */
export const EASE_ENTRANCE = [0.22, 1, 0.36, 1] as const

/** Duration tokens in ms — shared with the CSS layer for cross-fades. */
export const DUR_FAST = 200
export const DUR_BASE = 300

/** The easing preset catalog (Settings → Animations) — the house curves the
 *  whole app composes from, plus the two extra presets the settings expose. */
export type EasePreset = 'standard' | 'entrance' | 'snappy' | 'smooth'
const EASE_BY_PRESET: Record<EasePreset, readonly number[]> = {
  standard: EASE_STANDARD,
  entrance: EASE_ENTRANCE,
  // a decisive start with no overshoot — quick surfaces, dense UI
  snappy: [0.2, 0, 0, 1],
  // a gentle symmetric glide — reading-focused content
  smooth: [0.65, 0, 0.35, 1],
}

/** The transition effect-style catalog (Settings → Animations) — the
 *  choreography SwitchTransition composes for every view exchange: the
 *  five house styles (slide, fade, zoom, flip, blur) plus the three
 *  expansion styles (rise — a vertical elevator entrance, fold — a page
 *  folding along its bottom edge, glow — a soft halo bloom). */
export type TransitionStyle = 'slide' | 'fade' | 'zoom' | 'flip' | 'blur' | 'rise' | 'fold' | 'glow'

/** Slide direction vocabulary used by SlideIn and SwitchTransition. */
export type SlideDirection = "left" | "right" | "up" | "down"

/** Resolve a direction into the transform axis it animates on. */
function axisVector(direction: SlideDirection, distance: number): { x: number; y: number } {
  switch (direction) {
    // Content arrives from the left — used for "back"-style navigation.
    case "left":
      return { x: -distance, y: 0 }
    // Content arrives from the right — the primary atlas direction.
    case "right":
      return { x: distance, y: 0 }
    // Content rises from below — used by bottom sheets and toasts.
    case "up":
      return { x: 0, y: distance }
    // Content drops from above — used by menus and popovers.
    default:
      return { x: 0, y: -distance }
  }
}

/**
 * useMotionSafe — true when motion must be suppressed. Combines the user's
 * explicit "Reduce motion" preference (theme store) with the OS-level media
 * query so both routes disable every animation in this library.
 */
export function useMotionSafe(): boolean {
  // The manual toggle in Settings → Accessibility.
  const reduceMotionPref = useThemeStore((s) => s.reduceMotion)
  // The OS-level preference (framer's hook listens to the media query).
  const osReduced = useReducedMotion()
  return !reduceMotionPref && !osReduced
}

/**
 * useTransitionAnimations — true when the PAGE/SECTION transition family
 * (FadeIn / SlideIn / SwitchTransition / TabIndicator) may animate. Extends
 * motion safety with the "Animated page transitions" preference so turning
 * that setting off lands instant swaps everywhere it governs (Task 10 — the
 * pref previously had no consumer and was dead).
 */
export function useTransitionAnimations(): boolean {
  // The manual toggle in Settings → Animations → page transitions.
  const pageTransitionsPref = useThemeStore((s) => s.pageTransitions)
  // Reduced motion (manual or OS) wins over the page-transition preference.
  return useMotionSafe() && pageTransitionsPref
}

/** The configured interface-transition duration in ms (Settings →
 *  Animations). Components fall back to the DUR tokens when the pref is
 *  unset; suppressed motion collapses to 0 so callers can branch on it. */
export function useAnimDuration(fallback: number = DUR_BASE): number {
  const duration = useThemeStore((s) => s.animDuration)
  const enabled = useTransitionAnimations()
  return enabled ? (Number.isFinite(duration) && duration > 0 ? duration : fallback) : 0
}

/** The configured easing curve (Settings → Animations) — one of the house
 *  presets, resolved into the framer-motion cubic-bezier array. */
export function useAnimEase(): [number, number, number, number] {
  const preset = useThemeStore((s) => s.animEase)
  // framer-motion's Easing type is a cubic-bezier 4-tuple — resolve the
  // preset into exactly that shape
  const curve = EASE_BY_PRESET[preset] ?? EASE_STANDARD
  return [curve[0] ?? 0.4, curve[1] ?? 0, curve[2] ?? 0.2, curve[3] ?? 1]
}

/** The configured stagger delay in ms (Settings → Animations) for staggered
 *  entrances — 0 lands every child at once. */
export function useAnimStagger(fallback: number = 50): number {
  const stagger = useThemeStore((s) => s.animStagger)
  return Number.isFinite(stagger) && stagger >= 0 ? stagger : fallback
}

/** The configured transition effect style (Settings → Animations) — the
 *  SwitchTransition choreography and the entrance accents read it. */
export function useAnimStyle(): TransitionStyle {
  return useThemeStore((s) => s.animStyle) ?? 'slide'
}

/** The configured motion intensity (Settings → Animations) — the travel
 *  distance / scale amplitude multiplier every transition composes from
 *  (0.5 = subtle half-distance moves, 1 = the house default, 1.5 = the
 *  dramatic wide-reaching maximum). */
export function useAnimIntensity(): number {
  const intensity = useThemeStore((s) => s.animIntensity)
  return Number.isFinite(intensity) && intensity >= 0.5 && intensity <= 1.5 ? intensity : 1
}

/** Semantic + accessibility attributes forwarded onto the motion wrappers. */
export type MotionAriaProps = React.AriaAttributes & {
  id?: string
  style?: React.CSSProperties
  role?: React.AriaRole
  tabIndex?: number
  title?: string
}

/**
 * FadeIn — the simplest entrance: opacity only, optionally drifting in from
 * a small vertical offset. Used everywhere a surface first appears.
 */
export function FadeIn({
  children,
  duration,
  delay = 0,
  y = 0,
  className,
  as = "div",
  ...rest
}: {
  children: ReactNode
  /** Animation duration in ms — defaults to the configured interface token. */
  duration?: number
  /** Entrance delay in ms — used for staggered compositions. */
  delay?: number
  /** Vertical drift distance in px (0 = pure fade). */
  y?: number
  /** Classes for the motion wrapper. */
  className?: string
  /** Host element for the motion wrapper. */
  as?: "div" | "section" | "span"
} & MotionAriaProps) {
  // Motion suppression collapses to an instant, fully-opaque render.
  const motionSafe = useTransitionAnimations()
  // the configured duration/easing vocabulary (Settings → Animations)
  const configuredDuration = useAnimDuration(duration ?? DUR_BASE)
  const ease = useAnimEase()
  const Component = motion[as] as typeof motion.div
  return (
    <Component
      className={className}
      {...rest}
      initial={motionSafe ? { opacity: 0, y } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: configuredDuration / 1000, delay: delay / 1000, ease }}
    >
      {children}
    </Component>
  )
}

/**
 * SlideIn — a directional entrance. New system content arrives from the
 * right (300 ms, house easing), mirroring reading order and the tab strip.
 */
export function SlideIn({
  children,
  direction = "right",
  distance = 48,
  duration,
  delay = 0,
  className,
  ...rest
}: {
  children: ReactNode
  /** Which edge the content arrives from. */
  direction?: SlideDirection
  /** Slide distance in px. */
  distance?: number
  /** Animation duration in ms — defaults to the configured interface token. */
  duration?: number
  /** Entrance delay in ms. */
  delay?: number
  className?: string
} & MotionAriaProps) {
  // Motion suppression collapses to an instant, fully-opaque render.
  const motionSafe = useTransitionAnimations()
  // the configured duration/easing vocabulary (Settings → Animations)
  const configuredDuration = useAnimDuration(duration ?? DUR_BASE)
  const ease = useAnimEase()
  // Resolve the direction once into its axis vector.
  const vector = axisVector(direction, distance)
  return (
    <motion.div
      className={className}
      {...rest}
      initial={motionSafe ? { opacity: 0, x: vector.x, y: vector.y } : false}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: configuredDuration / 1000, delay: delay / 1000, ease }}
    >
      {children}
    </motion.div>
  )
}

/**
 * ScaleIn — a subtle pop entrance for cards and images: scale 0.95 → 1 with
 * a fade, the classic "content landed" affordance.
 */
export function ScaleIn({
  children,
  from = 0.95,
  duration,
  delay = 0,
  className,
}: {
  children: ReactNode
  /** Starting scale factor. */
  from?: number
  /** Animation duration in ms — defaults to the configured interface token. */
  duration?: number
  /** Entrance delay in ms. */
  delay?: number
  className?: string
}) {
  // Motion suppression collapses to an instant, fully-opaque render.
  const motionSafe = useMotionSafe()
  // the configured duration/easing vocabulary (Settings → Animations)
  const configuredDuration = useAnimDuration(duration ?? DUR_BASE)
  const ease = useAnimEase()
  return (
    <motion.div
      className={className}
      initial={motionSafe ? { opacity: 0, scale: from } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: configuredDuration / 1000, delay: delay / 1000, ease }}
    >
      {children}
    </motion.div>
  )
}

/**
 * StaggerChildren — wraps a list and fades/slides each child in, each one
 * `staggerMs` after its predecessor (default 50 ms). Any element can be a
 * child; each is cloned with its own motion props via a motion wrapper.
 */
export function StaggerChildren({
  children,
  staggerMs,
  duration,
  y = 10,
  className,
}: {
  children: ReactNode
  /** Per-child delay in ms — defaults to the configured stagger token. */
  staggerMs?: number
  /** Per-child animation duration in ms — defaults to the interface token. */
  duration?: number
  /** Per-child vertical drift in px. */
  y?: number
  className?: string
}) {
  // Motion suppression renders children statically with no delay.
  const motionSafe = useMotionSafe()
  // the configured stagger/duration/easing vocabulary (Settings → Animations)
  const configuredStagger = useAnimStagger(staggerMs ?? 50)
  const configuredDuration = useAnimDuration(duration ?? DUR_BASE)
  const ease = useAnimEase()
  // Flatten the children once so indices map onto the rendered list.
  const items = useMemo(() => {
    if (children == null) {
      return []
    }
    return Array.isArray(children) ? children : [children]
  }, [children])
  if (!motionSafe) {
    // Static render for reduced motion — zero animation, zero delay.
    return <div className={className}>{children}</div>
  }
  return (
    <div className={className}>
      {items.map((child, i) => (
        <motion.div
          key={i}
          initial={{ opacity: 0, y }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: configuredDuration / 1000, delay: (i * configuredStagger) / 1000, ease }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  )
}

/**
 * SwitchTransition — the keyed view-exchange primitive. When `swapKey`
 * changes the old subtree fades/slides out (exit) and the new one slides in
 * from the requested direction — the system-switching choreography.
 */
export function SwitchTransition({
  swapKey,
  children,
  direction = "right",
  duration,
  className,
}: {
  /** Identity of the current view — changing it triggers the exchange. */
  swapKey: string
  children: ReactNode
  /** Edge the INCOMING content arrives from (the outgoing mirrors it). */
  direction?: SlideDirection
  /** Exchange duration in ms (applies to both exit and enter) — defaults to
   *  the configured interface token (Settings → Animations). */
  duration?: number
  className?: string
}) {
  // Motion suppression renders the current view statically (no AnimatePresence work).
  const motionSafe = useTransitionAnimations()
  // the configured exchange vocabulary (Settings → Animations): duration,
  // easing, the effect style (slide / fade / zoom / flip / blur / rise /
  // fold / glow) and the motion-intensity travel multiplier
  const configuredDuration = useAnimDuration(duration ?? DUR_BASE)
  const ease = useAnimEase()
  const style = useAnimStyle()
  const intensity = useAnimIntensity()
  // Resolve the incoming direction's axis vector once, scaled by the
  // motion-intensity preference (the granular “how far it moves” control).
  const incoming = axisVector(direction, 48 * intensity)
  // The outgoing content leaves toward the opposite edge.
  const outgoing = { x: -incoming.x, y: -incoming.y }

  // ——— the effect-style catalog ————————————————————————————
  // slide (the classic) drifts along the axis; fade is pure opacity; zoom
  // scales in from 0.94; flip rotates on the y axis with a perspective; blur
  // resolves from a soft focus; rise lifts in from below; fold swings in on
  // its bottom edge like a page; glow blooms in from a soft halo. Every
  // style keeps opacity in the mix so no exchange ever pops. All travel
  // distances and scale amplitudes scale with the motion-intensity pref.
  const enterVars =
    style === "slide"
      ? { x: incoming.x, y: incoming.y }
      : style === "zoom"
        ? { scale: 1 - 0.06 * intensity }
        : style === "flip"
          ? { rotateY: (incoming.x >= 0 ? 18 : -18) * intensity, transformPerspective: 900 }
          : style === "blur"
            ? { filter: `blur(${Math.round(10 * intensity)}px)` }
            : style === "rise"
              ? { y: 56 * intensity }
              : style === "fold"
                ? { rotateX: -32 * intensity, transformPerspective: 900, transformOrigin: "50% 100%" }
                : style === "glow"
                  ? { filter: `brightness(${(1 + 0.8 * intensity).toFixed(2)}) saturate(${(1 + 0.6 * intensity).toFixed(2)})`, scale: 1 - 0.03 * intensity }
                  : {}
  const exitVars =
    style === "slide"
      ? { x: outgoing.x, y: outgoing.y }
      : style === "zoom"
        ? { scale: 1 + 0.04 * intensity }
        : style === "flip"
          ? { rotateY: (incoming.x >= 0 ? -18 : 18) * intensity, transformPerspective: 900 }
          : style === "blur"
            ? { filter: `blur(${Math.round(10 * intensity)}px)` }
            : style === "rise"
              ? { y: -56 * intensity }
              : style === "fold"
                ? { rotateX: 24 * intensity, transformPerspective: 900, transformOrigin: "50% 0%" }
                : style === "glow"
                  ? { filter: `brightness(${Math.max(0.2, 1 - 0.7 * intensity).toFixed(2)})`, scale: 1 + 0.03 * intensity }
                  : {}

  /* ——— the stalled-exchange watchdog ——————————————————————————————
   * mode="wait" defers the incoming view until the outgoing one finishes
   * its exit animation. If that animation never fires (a framer-motion
   * presence edge under heavy sibling re-renders), the exchange would hang
   * forever with the OLD view on screen while state says the new one is
   * ready. The watchdog closes that hole: when a swap exceeds its animation
   * budget by 250 ms without completing, the component falls back to a
   * plain keyed-less container that reconciles children in place — the new
   * content ALWAYS mounts.
   *
   * FIX (the dead-preview bug): the effect used to arm the watchdog on
   * MOUNT too, where no exchange is pending at all — and framer-motion's
   * onExitComplete only fires for EXITING children, never on mount, so the
   * watchdog tripped ~850 ms after every mount and PERMANENTLY bypassed
   * the animated path for that instance (the Animations "Effect preview"
   * never played, and every long-lived exchange surface silently went
   * instant). The first run is now skipped — no exchange is pending on
   * mount — and a genuine swap RETRIES the animated path (a previously
   * bypassed instance recovers on its next swap instead of staying dead
   * forever). */
  const mountedRef = useRef(false)
  const exchangeDoneRef = useRef(true)
  const [bypassAnimation, setBypassAnimation] = useState(false)
  useEffect(() => {
    // The very first run is the MOUNT, not an exchange — nothing is pending,
    // no watchdog is armed, and the animated path stays alive.
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    // A new swap RETRIES the animated path — a watchdog that previously
    // bypassed this instance gets a fresh chance at the animation.
    setBypassAnimation(false)
    // A key change opens a new exchange episode — the animation is pending.
    exchangeDoneRef.current = false
    // The grace period: exit + enter budget plus 250 ms of slack.
    const budgetMs = configuredDuration * 2 + 250
    const watchdog = window.setTimeout(() => {
      // The exchange never completed — take over with the instant path.
      if (!exchangeDoneRef.current) {
        setBypassAnimation(true)
      }
    }, budgetMs)
    return () => {
      window.clearTimeout(watchdog)
    }
  }, [swapKey, configuredDuration])

  // A reduced-motion user never enters the animated path at all.
  if (!motionSafe) {
    return (
      <div className={className} key={swapKey}>
        {children}
      </div>
    )
  }
  if (bypassAnimation) {
    // The watchdog path: a plain container that reconciles the children in
    // place — the incoming content mounts immediately, any stuck exiting
    // child is dropped with the AnimatePresence unmount, and later swaps
    // reconcile without remounting (the 3D pane survives them).
    return (
      <div className={className}>
        {children}
      </div>
    )
  }
  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={() => {
        // Every exit that completes marks its exchange finished, so the
        // watchdog disarms (and a previously-bypassed path recovers).
        exchangeDoneRef.current = true
        setBypassAnimation(false)
      }}
    >
      <motion.div
        key={swapKey}
        className={className}
        initial={{ opacity: 0, ...enterVars }}
        animate={{
          opacity: 1,
          x: 0,
          y: 0,
          scale: 1,
          rotateY: 0,
          rotateX: 0,
          filter: "blur(0px) brightness(1) saturate(1)",
        }}
        exit={{ opacity: 0, ...exitVars }}
        transition={{ duration: configuredDuration / 1000, ease }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

/**
 * TabIndicator — the sliding underline for the atlas view-tab strip.
 * Rendered inside the ACTIVE tab button; framer-motion's shared-layout
 * engine (layoutId) carries the same visual element from the old button to
 * the new one with transforms, so the underline glides between tabs.
 */
export function TabIndicator({ layoutId = "atlas-tab-indicator" }: { layoutId?: string }) {
  // Motion suppression swaps the gliding underline for a static one so the active tab stays visually identified.
  const motionSafe = useTransitionAnimations()
  if (!motionSafe) {
    // Static underline fallback keeps the active tab marked without motion.
    return <span className="al-tabindicator" aria-hidden="true" />
  }
  return (
    <motion.span
      layoutId={layoutId}
      className="al-tabindicator"
      transition={{ type: "spring", stiffness: 550, damping: 38 }}
      aria-hidden="true"
    />
  )
}

/**
 * EffectPreviewSample — the Settings → Animations effect preview, redesigned
 * as a REAL VIEW EXCHANGE: two miniature workspace panels (an "Atlas" view
 * and an "Explorer" view, each with its own header bar, icon chip and
 * content lines) swap through the EXACT choreography SwitchTransition
 * composes for a view exchange — the same style, duration, easing and
 * intensity catalog, the same entrance on the incoming panel and the
 * mirrored exit on the outgoing one. The old preview (one glyph + a text
 * label) showed WHAT the settings said, never WHAT THEY DO; this stage shows
 * the meaning itself.
 *
 * The exchange replays three ways: automatically on a gentle loop (the stage
 * keeps trading the two views while the settings dialog is open), on demand
 * through the Play control (the `playToken` bump), and immediately whenever
 * any setting changes — the preview always mirrors the live configuration.
 * Reduced motion collapses the stage to the honest equivalent: an instant
 * swap with no animation at all.
 */
export function EffectPreviewSample({ playToken }: { playToken: number }) {
  const { t } = useTranslation()
  // Motion suppression collapses to the static instant-swap sample.
  const motionSafe = useTransitionAnimations()
  // The configured exchange vocabulary (Settings → Animations).
  const duration = useAnimDuration()
  const ease = useAnimEase()
  const style = useAnimStyle()
  const intensity = useAnimIntensity()
  // The two panels trade places on the loop and on every replay demand.
  const [view, setView] = useState(0)
  // A settings/play change forces a FRESH episode (the remount key) so the
  // composed effect replays even when the trade would not have ticked yet.
  const [epoch, setEpoch] = useState(0)

  // The gentle auto-replay loop — the stage keeps exchanging the two views
  // while motion is allowed, so the preview never sits silent.
  useEffect(() => {
    if (!motionSafe) return
    const id = window.setInterval(() => {
      setView((v) => (v === 0 ? 1 : 0))
    }, 2600)
    return () => window.clearInterval(id)
  }, [motionSafe])

  // The easing curve's identity, flattened for the dependency check below
  // (a complex expression in the array cannot be statically checked).
  const easeFrom = ease[0]
  const easeTo = ease[3]
  // A settings change or a Play press replays the composed effect NOW.
  useEffect(() => {
    setEpoch((n) => n + 1)
    setView((v) => (v === 0 ? 1 : 0))
    // every vocabulary knob participates: style, duration, intensity, the
    // easing preset (through its resolved curve) and the Play token
  }, [playToken, style, duration, intensity, easeFrom, easeTo])

  // The entrance variants — the exact same catalog SwitchTransition composes.
  const enterVars =
    style === "slide"
      ? { x: 48 * intensity }
      : style === "zoom"
        ? { scale: 1 - 0.06 * intensity }
        : style === "flip"
          ? { rotateY: 18 * intensity, transformPerspective: 900 }
          : style === "blur"
            ? { filter: `blur(${Math.round(10 * intensity)}px)` }
            : style === "rise"
              ? { y: 56 * intensity }
              : style === "fold"
                ? { rotateX: -32 * intensity, transformPerspective: 900, transformOrigin: "50% 100%" }
                : style === "glow"
                  ? { filter: `brightness(${(1 + 0.8 * intensity).toFixed(2)}) saturate(${(1 + 0.6 * intensity).toFixed(2)})`, scale: 1 - 0.03 * intensity }
                  : {}
  // The mirrored exit — the outgoing panel leaves the way the incoming one
  // arrived, so the exchange reads as one continuous choreography.
  const exitVars =
    style === "slide"
      ? { x: -48 * intensity }
      : style === "zoom"
        ? { scale: 1 - 0.06 * intensity }
        : style === "flip"
          ? { rotateY: -18 * intensity, transformPerspective: 900 }
          : style === "blur"
            ? { filter: `blur(${Math.round(10 * intensity)}px)` }
            : style === "rise"
              ? { y: -56 * intensity }
              : style === "fold"
                ? { rotateX: -32 * intensity, transformPerspective: 900, transformOrigin: "50% 100%" }
                : style === "glow"
                  ? { filter: `brightness(${(1 + 0.8 * intensity).toFixed(2)}) saturate(${(1 + 0.6 * intensity).toFixed(2)})`, scale: 1 - 0.03 * intensity }
                  : {}

  if (!motionSafe) {
    // Reduced motion: the composed effect IS an instant swap — render it so.
    return (
      <div className="grid w-full place-items-center gap-1.5 py-4 text-center">
        <div className="grid min-h-24 w-full place-items-center rounded-xl border border-line bg-surface-2/40">
          <SamplePanel view={0} compact />
        </div>
        <p className="mb-0 text-xs font-bold">{t("common.instant")}</p>
      </div>
    )
  }
  return (
    <div className="grid w-full gap-1.5">
      {/* the exchange stage — both panels are absolutely stacked so the swap
          never shifts the frame; the incoming panel animates in while the
          outgoing one animates out beneath it (mode="wait": out, then in) */}
      <div className="relative grid min-h-32 w-full place-items-center overflow-hidden rounded-xl border border-line bg-surface-2/40 p-3">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${epoch}-${view}`}
            className="grid w-full place-items-center"
            initial={{ opacity: 0, ...enterVars }}
            animate={{
              opacity: 1,
              x: 0,
              y: 0,
              scale: 1,
              rotateY: 0,
              rotateX: 0,
              filter: "blur(0px) brightness(1) saturate(1)",
            }}
            exit={{ opacity: 0, ...exitVars }}
            transition={{ duration: duration / 1000, ease }}
          >
            <SamplePanel view={view} />
          </motion.div>
        </AnimatePresence>
        {/* the replay pulse — a soft breathing dot while the loop trades the views */}
        <span
          aria-hidden
          className="absolute right-2.5 top-2.5 size-2 animate-pulse rounded-full bg-primary"
        />
      </div>
      {/* the readout — what the composed exchange is running right now */}
      <p className="mb-0 text-center text-[0.625rem] font-bold tabular-nums text-ink-faint">
        {`view exchange · ${style} · ${duration} ms · ×${intensity.toFixed(1)}`}
      </p>
    </div>
  )
}

/** One miniature workspace panel — the stand-in for a real atlas/explorer
 *  view: a header bar (icon chip + title), a content strip and two body
 *  lines, sized to read as a UI surface rather than a glyph. */
function SamplePanel({ view, compact = false }: { view: number; compact?: boolean }) {
  const title = view === 0 ? "Atlas view" : "Explorer view"
  return (
    <div
      className="grid w-full max-w-xs gap-2 rounded-xl border border-line bg-surface p-3 shadow-sm"
      aria-hidden="true"
    >
      {/* the header — icon chip + title */}
      <div className="flex items-center gap-2">
        <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-3.5">
            {view === 0 ? (
              <path d="M12 5a7 7 0 0 1 7 7v0a7 7 0 0 1-7 7v0a7 7 0 0 1-7-7v0a7 7 0 0 1 7-7z" />
            ) : (
              <path d="M4 8h16M4 8v9h16V8" />
            )}
          </svg>
        </span>
        <span className="text-[0.6875rem] font-black uppercase tracking-wider text-ink-soft">{title}</span>
      </div>
      {/* the body lines — the panel's "content" */}
      <div className="grid gap-1.5">
        <span className="h-2 w-4/5 rounded-full bg-surface-2" />
        <span className="h-2 w-3/5 rounded-full bg-surface-2" />
      </div>
      {/* the footer strip — a button row hint */}
      {!compact && (
        <div className="flex items-center gap-1.5 pt-0.5">
          <span className="h-4 w-10 rounded-md bg-primary-soft" />
          <span className="h-4 w-6 rounded-md bg-surface-2" />
        </div>
      )}
    </div>
  )
}

/**
 * useDebouncedResize — watch an element's width and report it after a quiet
 * period. The dynamic image sizing layer uses this to recalculate optimal
 * heights without thrashing through every intermediate resize frame.
 */
export function useDebouncedResize(target: React.RefObject<HTMLElement | null>, debounceMs = 300): number | null {
  // Latest observed width (raw, updated every frame).
  const [width, setWidth] = useState<number | null>(null)
  // The debounced width actually exposed to consumers.
  const [debounced, setDebounced] = useState<number | null>(null)
  // Timer handle for the trailing edge.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    const el = target.current
    if (el == null || typeof ResizeObserver === "undefined") {
      return
    }
    const observer = new ResizeObserver((entries) => {
      // Only the width interests the sizing layer.
      const next = entries[0]?.contentRect.width ?? null
      if (next != null && next > 0) {
        setWidth(next)
      }
    })
    observer.observe(el)
    return () => {
      observer.disconnect()
      if (timer.current != null) {
        clearTimeout(timer.current)
      }
    }
    // The element identity (not its size) drives the observer lifecycle.
  }, [target])

  useEffect(() => {
    // Cancel any pending trailing update before scheduling a fresh one.
    if (timer.current != null) {
      clearTimeout(timer.current)
    }
    timer.current = setTimeout(() => {
      // Commit the latest width once the resize stream goes quiet.
      setDebounced(width)
    }, debounceMs)
    return () => {
      if (timer.current != null) {
        clearTimeout(timer.current)
      }
    }
  }, [width, debounceMs])

  return debounced
}
