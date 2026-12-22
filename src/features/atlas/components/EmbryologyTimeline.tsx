import { useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChevronLeft, ChevronRight, Egg, Play, RotateCcw, Sprout, Volume2, VolumeX, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { ScaleIn } from "@/components/common/Transitions"
import { speak, speechSupported, stopSpeech } from "@/lib/speech"
import { useThemeStore } from "@/stores/theme"
import type { Structure } from "@/types/content"
import { cn } from "@/lib/utils"

/**
 * EmbryologyTimeline — EMBRYO-01 + the 4D upgrade: the deepRef "development"
 * sections drive a CONTINUOUS scrub-able week-by-week body plan over the
 * EXISTING pin infrastructure.
 *
 * The scrubber walks gestational weeks 1 → 41 in 0.1-week steps (EMBRYO-4D):
 * every position interpolates the authored growth model (crown–rump length
 * and a body-scale factor normalized to the adult atlas body), the stage
 * readout names the classic germinal → embryonic → fetal bands, and the
 * APPEARANCE table fades the milestone structures in and out at their own
 * weeks (limb buds arriving with week 5, the palate with week 8). The play
 * mode tweens through the weeks with requestAnimationFrame — the persisted
 * sim-speed preference sets the pace and reduce-motion steps the classic
 * discrete cadence instead. Crossing an integer week that owns a milestone
 * lands its card AND focuses the current view's structure for that
 * territory (focusOn → the pin pool, the callout label and the camera fly —
 * the same selection contract every atlas mode rides), narrating name + the
 * milestone note while the view carries one.
 */

/** One week's milestone — the body-plan curriculum (weeks follow the
 *  classic Carnegie/obstetric timeline; every entry cites its structure). */
interface WeekMilestone {
  week: number
  title: string
  note: string
  /** the structure territory the milestone focuses (resolved against the
   *  current view; unmatched milestones still teach, they just don't fly) */
  sid: string
}

const MILESTONES: readonly WeekMilestone[] = [
  { week: 1, title: "Fertilization", note: "Sperm meets ovocyte in the ampulla; the zygote begins the first cleavage divisions while traveling toward the uterus.", sid: "uterus" },
  { week: 2, title: "Implantation & bilaminar disc", note: "The blastocyst embeds in the endometrium; epiblast and hypoblast form — the bilaminar disc.", sid: "uterus" },
  { week: 3, title: "Gastrulation", note: "The primitive streak forms; ectoderm, mesoderm and endoderm are laid down — the trilaminar disc and the body axis.", sid: "skin" },
  { week: 4, title: "Neurulation & folding", note: "The neural tube closes as the embryo folds; somites appear and the pharyngeal arches shape the future face and jaw.", sid: "cerebrum" },
  { week: 5, title: "Heart begins to beat", note: "The linear heart tube loops and starts beating; the first blood islands carry the earliest circulation.", sid: "heart" },
  { week: 6, title: "Limb buds grow", note: "Upper limb buds elongate, lower buds follow; digital rays will separate the fingers and toes within weeks.", sid: "humerus" },
  { week: 8, title: "Organogenesis completes", note: "All major organ systems have their foundations; the embryo — now fetus-sized — assumes the human silhouette.", sid: "lungs" },
  { week: 10, title: "Fetal period begins", note: "Growth and differentiation take over from organ formation; reflexes appear and bones begin to ossify.", sid: "femur" },
  { week: 12, title: "Kidneys filtrate", note: "The metanephros takes over urine production; the intestines return to the abdominal cavity.", sid: "kidneys" },
  { week: 16, title: "Skeleton hardens", note: "Ossification centers spread through the long bones; the fetus moves actively — most structures now measurable.", sid: "femur" },
  { week: 20, title: "Halfway — audible heart", note: "The heartbeat is audible; vernix and lanugo cover the growing skin; myelination accelerates.", sid: "skin" },
  { week: 24, title: "Lungs branch & mature", note: "The bronchial tree branches to terminal bronchioles; surfactant production begins toward viability.", sid: "lungs" },
  { week: 28, title: "Viability threshold", note: "With intensive care, the fetus can now survive outside; the eyes open and the alveoli multiply.", sid: "lungs" },
  { week: 32, title: "Rapid weight gain", note: "Fat fills out the body; bone marrow takes over blood production; the testes begin their descent.", sid: "femur" },
  { week: 36, title: "Term approach", note: "The lungs are nearly mature; grasp reflexes and sleep cycles are established.", sid: "brain" },
  { week: 41, title: "Birth", note: "The foramen ovale and ductus arteriosus wait for their first breath to close — the fetal shunts retire.", sid: "heart" },
]

/**
 * The authored growth model (EMBRYO-4D) — rounded teaching anchors from the
 * standard obstetric growth charts: crown–rump length per gestational week,
 * with a body-scale factor normalized to the adult atlas body (the modeled
 * crown–heel length as a fraction of an average adult). The per-week values
 * interpolate linearly between anchors; before week 4 the embryo has no
 * measurable crown–rump length yet.
 */
interface GrowthAnchor {
  week: number
  crownRumpMm: number
  bodyScale: number
}

const GROWTH: readonly GrowthAnchor[] = [
  { week: 4, crownRumpMm: 1, bodyScale: 0.01 },
  { week: 6, crownRumpMm: 6, bodyScale: 0.02 },
  { week: 8, crownRumpMm: 30, bodyScale: 0.05 },
  { week: 10, crownRumpMm: 42, bodyScale: 0.07 },
  { week: 12, crownRumpMm: 56, bodyScale: 0.09 },
  { week: 16, crownRumpMm: 110, bodyScale: 0.16 },
  { week: 20, crownRumpMm: 160, bodyScale: 0.25 },
  { week: 24, crownRumpMm: 210, bodyScale: 0.32 },
  { week: 28, crownRumpMm: 230, bodyScale: 0.38 },
  { week: 32, crownRumpMm: 260, bodyScale: 0.42 },
  { week: 36, crownRumpMm: 300, bodyScale: 0.47 },
  { week: 40, crownRumpMm: 340, bodyScale: 0.49 },
  { week: 41, crownRumpMm: 350, bodyScale: 0.5 },
]

/** One interpolated growth point at any fractional week. */
export interface GrowthPoint {
  /** the interpolated crown–rump length in millimeters (null before week 4 —
   *  the embryo is smaller than the charts' own resolution) */
  crownRumpMm: number | null
  /** the modeled body length as a fraction of the adult atlas body */
  bodyScale: number
}

/** Piecewise-linear interpolation of the authored growth anchors — pure math,
 *  exported for the content-depth test suite. Before week 4 the crown–rump
 *  length reads as null (the honest "under 1 mm" state). */
export function interpolateGrowth(week: number): GrowthPoint {
  const w = Math.max(1, Math.min(41, week))
  if (w < GROWTH[0]!.week) return { crownRumpMm: null, bodyScale: GROWTH[0]!.bodyScale }
  for (let i = 1; i < GROWTH.length; i++) {
    const a = GROWTH[i - 1]!
    const b = GROWTH[i]!
    if (w <= b.week) {
      const t = (w - a.week) / (b.week - a.week)
      return {
        crownRumpMm: a.crownRumpMm + (b.crownRumpMm - a.crownRumpMm) * t,
        bodyScale: a.bodyScale + (b.bodyScale - a.bodyScale) * t,
      }
    }
  }
  const last = GROWTH[GROWTH.length - 1]!
  return { crownRumpMm: last.crownRumpMm, bodyScale: last.bodyScale }
}

/** The classic stage bands of the obstetric timeline — the readout's label. */
export function stageKeyOf(week: number): string {
  if (week < 3) return "embryologyStageGerminal"
  if (week < 9) return "embryologyStageEmbryonic"
  if (week < 16) return "embryologyStageEarly"
  if (week < 28) return "embryologyStageMid"
  if (week < 37) return "embryologyStageLate"
  return "embryologyStageTerm"
}

/**
 * The APPEARANCE table — the body-plan structures with their own appear (and
 * honest disappear) weeks, derived from the MILESTONES walk: the sids the
 * milestones cite, plus the classic transient territories (the limb buds
 * fold into limbs; the palate fuses). Chips fade in over their appear week
 * and out over their vanish week; unmatched sids still teach — they just
 * don't focus (the milestones' own resolution contract).
 */
interface Appearance {
  sid: string
  appear: number
  /** the week the structure's embryonic form retires (limb buds become
   *  limbs); null = it stays for the rest of the walk */
  vanish?: number
}

const APPEARANCE: readonly Appearance[] = [
  { sid: "uterus", appear: 1 },
  { sid: "skin", appear: 3 },
  { sid: "cerebrum", appear: 4 },
  { sid: "heart", appear: 5 },
  { sid: "limb-buds", appear: 5, vanish: 8 },
  { sid: "humerus", appear: 6 },
  { sid: "lungs", appear: 8 },
  { sid: "palate", appear: 8 },
  { sid: "femur", appear: 10 },
  { sid: "kidneys", appear: 12 },
  { sid: "brain", appear: 36 },
]

/** The fade width around an appear/vanish edge, in weeks. */
const FADE_WEEKS = 0.75

/** The chip opacity at a week — 1 inside the window, easing over the edges
 *  (fully visible AT the appear week, gone by vanish + the fade width). */
function appearanceOpacity(entry: Appearance, week: number): number {
  const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
  const fadeIn = clamp01((week - (entry.appear - FADE_WEEKS)) / FADE_WEEKS)
  if (entry.vanish == null) return fadeIn
  return Math.min(fadeIn, clamp01(((entry.vanish + FADE_WEEKS) - week) / FADE_WEEKS))
}

/** The discrete play cadence (ms per integer week) — the reduce-motion path. */
const DISCRETE_MS = 2200
/** The continuous play base rate in weeks per second (scaled by sim-speed). */
const WEEKS_PER_SECOND = 1 / 2.2

export function EmbryologyTimeline({
  structures,
  onFocus,
  onPulse,
  onExit,
  className,
}: {
  /** the current view's structures — the territory the milestones resolve to */
  structures: Structure[]
  onFocus: (sid: string) => void
  onPulse: (sid: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [week, setWeek] = useState(1)
  const [playing, setPlaying] = useState(false)
  const [narrating, setNarrating] = useState(true)
  const narratingRef = useRef(true)
  narratingRef.current = narrating
  // the persisted pacing preferences — the physiology labs' own sim-speed
  // dial scales the tween, and reduce-motion keeps the classic stepping
  const simSpeed = useThemeStore((s) => s.simSpeed)
  const reduceMotion = useThemeStore((s) => s.reduceMotion)

  // the current view's structures that carry a Development deepRef — the
  // per-structure growth notes (the authored embryology the timeline cites)
  const developmentCards = useMemo(
    () =>
      structures
        .map((s) => {
          const dev = s.deepRef?.en?.find((d) => /development|embryolog|congenital|ossification/i.test(d.k))
          return dev ? { structure: s, text: dev.v } : null
        })
        .filter((x): x is { structure: Structure; text: string } => x != null)
        .slice(0, 12),
    [structures],
  )

  // the milestone that owns the current week (the nearest at-or-below entry)
  const milestone = useMemo(() => {
    let best: WeekMilestone | null = null
    for (const m of MILESTONES) if (m.week <= week) best = m
    return best
  }, [week])

  // resolve the milestone's sid against THIS view's structure ids — focus
  // only structures the view actually carries (the pin infrastructure's
  // selection contract: focus drives pins, label and camera flight)
  const byId = useMemo(() => new Map(structures.map((s) => [s.id, s])), [structures])
  const target = milestone && byId.has(milestone.sid) ? byId.get(milestone.sid)! : null

  // the growth model at the live (fractional) week — the 4D readout
  const growth = useMemo(() => interpolateGrowth(week), [week])
  const stageKey = stageKeyOf(week)

  // the reduced-motion play mode steps the integer weeks on the classic
  // rhythm, scaled by the sim-speed dial (the same preference the
  // physiology labs read)
  useEffect(() => {
    if (!playing || !reduceMotion) return
    if (week >= 41) {
      setPlaying(false)
      return
    }
    const id = window.setTimeout(() => setWeek((w) => Math.min(41, Math.floor(w + 1))), DISCRETE_MS / Math.max(0.25, simSpeed))
    return () => window.clearTimeout(id)
  }, [playing, reduceMotion, week, simSpeed])

  // the continuous play mode — one rAF tween through the fractional weeks
  // at the sim-speed-scaled rate; document.hidden parks the tween honestly
  // (the walk resumes from the same fractional week)
  const weekRef = useRef(week)
  weekRef.current = week
  const playRef = useRef({ raf: 0, last: 0 })
  useEffect(() => {
    if (!playing || reduceMotion) return
    const state = playRef.current
    state.last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(250, now - state.last)
      state.last = now
      if (!document.hidden) {
        const next = weekRef.current + (dt / 1000) * WEEKS_PER_SECOND * Math.max(0.25, simSpeed)
        if (next >= 41) {
          weekRef.current = 41
          setWeek(41)
          setPlaying(false)
          return
        }
        weekRef.current = next
        setWeek(next)
      }
      state.raf = requestAnimationFrame(tick)
    }
    state.raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(state.raf)
  }, [playing, reduceMotion, simSpeed])

  // the milestone landing — focus + narrate (the same contract StudyPath
  // rides: onFocus selects (pins + label + camera), narration speaks).
  // Crossing an integer week that owns a milestone fires the narration, in
  // whichever direction the scrub or the tween crossed it.
  const lastFloorRef = useRef(-1)
  const weekFloor = Math.floor(week)
  useEffect(() => {
    if (target) {
      onFocus(target.id)
      onPulse(target.id)
    }
    if (lastFloorRef.current !== weekFloor) {
      const crossed = MILESTONES.filter(
        (m) => (m.week > lastFloorRef.current && m.week <= weekFloor) || (m.week <= lastFloorRef.current && m.week > weekFloor),
      )
      lastFloorRef.current = weekFloor
      if (narratingRef.current && speechSupported() && crossed.length > 0) {
        const m = crossed[crossed.length - 1]!
        speak(
          `embryo-w${m.week}`,
          `${t("atlas.embryologyWeek", { week: m.week })}. ${t(`atlas.embryoWeek.${m.week}`, { defaultValue: m.title })}. ${m.note}`,
        )
      }
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestone?.week, weekFloor])

  // the week readout — one decimal on the fractional weeks, whole on ints
  const weekLabel = Number.isInteger(week) ? String(week) : week.toFixed(1)

  return (
    <div className={cn("al-card grid content-start gap-3 p-4", className)} data-testid="embryology-timeline">
      {/* header — the mode name + the narration + exit affordances */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
          <Egg className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black tracking-tight text-ink">{t("atlas.embryologyTitle")}</p>
          <p className="text-[0.6875rem] leading-snug text-ink-faint">{t("atlas.embryologySubtitle")}</p>
        </div>
        {speechSupported() && (
          <Button variant="ghost" size="icon" aria-label={narrating ? t("common.mute") : t("common.unmute")} onClick={() => setNarrating((n) => !n)}>
            {narrating ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          </Button>
        )}
        <Button variant="ghost" size="icon" aria-label={t("common.close")} onClick={onExit}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      {/* the continuous 4D scrubber — the animated body plan's clock */}
      <div className="grid gap-2 rounded-xl border border-line bg-bg-soft/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon-sm" aria-label={t("atlas.embryologyPrev")} disabled={week <= 1} onClick={() => setWeek((w) => Math.max(1, Math.ceil(w) - 1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <p className="flex min-w-0 flex-1 items-baseline justify-center gap-1.5 text-center">
            <span className="font-mono text-lg font-black tabular-nums text-primary">{weekLabel}</span>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t("atlas.embryologyWeeks", { week: 41 })}
            </span>
          </p>
          <Button variant="outline" size="icon-sm" aria-label={t("atlas.embryologyNext")} disabled={week >= 41} onClick={() => setWeek((w) => Math.min(41, Math.floor(w) + 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        {/* EMBRYO-4D: the slider walks in tenths of a week — the growth model
            interpolates between the milestones' integer landing points */}
        <Slider
          value={[week]}
          min={1}
          max={41}
          step={0.1}
          onValueChange={(v) => {
            setPlaying(false)
            setWeek(Math.round((v[0] ?? 1) * 10) / 10)
          }}
          aria-label={t("atlas.embryologyWeekSlider")}
        />
        {/* the week ticks where a milestone lands */}
        <div className="flex justify-between px-0.5" aria-hidden>
          {MILESTONES.map((m) => (
            <span
              key={m.week}
              className={cn(
                "size-1.5 rounded-full",
                m.week <= week ? "bg-primary" : "bg-line-strong",
              )}
            />
          ))}
        </div>
      </div>

      {/* the growth readout — the interpolated 4D model + the stage label */}
      <div className="grid gap-2 rounded-xl border border-line bg-surface p-3 sm:grid-cols-[auto_minmax(0,1fr)]">
        {/* the growing silhouette — compressed for visibility, labeled honestly */}
        <div className="flex flex-col items-center justify-end gap-1 px-2">
          <svg
            viewBox="0 0 60 160"
            width="60"
            height="160"
            className="max-h-40 w-auto"
            role="img"
            aria-label={`${t("atlas.embryologyCrLength")}: ${growth.crownRumpMm == null ? t("atlas.embryologyCrMicro") : t("atlas.embryologyCrOf", { mm: Math.round(growth.crownRumpMm) })}`}
          >
            {/* the authored fetal silhouette — head, curled trunk, limb nubs,
                bottom-anchored at y=150 and compressed by the perceptual curve */}
            <g
              fill="currentColor"
              opacity="0.9"
              transform={`translate(0 ${(150 - 138 * (0.3 + 0.7 * silhouetteFraction(growth.bodyScale))).toFixed(1)}) scale(${(0.3 + 0.7 * silhouetteFraction(growth.bodyScale)).toFixed(3)})`}
            >
              <circle cx="30" cy="24" r="17" />
              <ellipse cx="30" cy="86" rx="22" ry="52" />
              <circle cx="47" cy="70" r="7" />
              <circle cx="13" cy="96" r="6" />
              <circle cx="18" cy="46" r="5" />
            </g>
          </svg>
          <p className="m-0 max-w-40 text-center text-[0.5625rem] leading-snug text-ink-faint">
            {t("atlas.embryologySilhouetteNote")}
          </p>
        </div>
        {/* the numeric readout — the honest numbers the silhouette compresses */}
        <div className="grid content-center gap-1">
          <p className="m-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-bold text-ink">
            <span className="font-mono tabular-nums text-primary">
              {t("atlas.embryologyWeek", { week: weekLabel })}
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-ink-faint">{t(`atlas.${stageKey}`)}</span>
          </p>
          <p className="m-0 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[0.6875rem] text-ink-soft">
            <span>
              <span className="font-bold text-ink-faint">{t("atlas.embryologyCrLength")}: </span>
              {growth.crownRumpMm == null ? t("atlas.embryologyCrMicro") : t("atlas.embryologyCrOf", { mm: Math.round(growth.crownRumpMm) })}
            </span>
            <span>
              <span className="font-bold text-ink-faint">{t("atlas.embryologyBodyScale")}: </span>
              {t("atlas.embryologyBodyScaleOf", { pct: Math.round(growth.bodyScale * 100) })}
            </span>
          </p>
        </div>
      </div>

      {/* the milestone card — the week's body-plan event */}
      {milestone && (
        <ScaleIn key={milestone.week}>
          <div className="grid gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/25 p-3">
            <p className="flex flex-wrap items-center gap-1.5 text-xs font-black uppercase tracking-wider text-primary">
              <Sprout className="size-3.5" aria-hidden />
              {t("atlas.embryologyWeek", { week: milestone.week })} · {t(`atlas.embryoWeek.${milestone.week}`, { defaultValue: milestone.title })}
            </p>
            <p className="text-sm leading-relaxed text-ink-soft">{milestone.note}</p>
            <p className="text-[0.6875rem] text-ink-faint">
              {target ? (
                <>
                  {t("atlas.embryologyFocus")}: <span className="font-bold text-ink-soft">{target.name.en}</span>
                </>
              ) : (
                t("atlas.embryologyNoFocus")
              )}
            </p>
          </div>
        </ScaleIn>
      )}

      {/* the body-plan chips — the APPEARANCE table's structures, fading in
          and out at their own weeks (clicking focuses the view's own one) */}
      <div className="grid gap-1.5">
        <p className="m-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
          {t("atlas.embryologyBodyPlan")}
        </p>
        <div className="flex flex-wrap gap-1">
          {APPEARANCE.map((entry) => {
            const opacity = appearanceOpacity(entry, week)
            if (opacity <= 0.02) return null
            const inView = byId.has(entry.sid)
            return (
              <button
                key={entry.sid}
                type="button"
                disabled={!inView}
                onClick={() => {
                  onFocus(entry.sid)
                  onPulse(entry.sid)
                }}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[0.625rem] font-semibold transition-opacity duration-300",
                  inView ? "border-primary/50 bg-primary-soft text-primary hover:bg-primary-soft/70" : "border-line bg-surface text-ink-faint",
                )}
                style={{ opacity }}
                title={inView ? byId.get(entry.sid)!.name.en : undefined}
              >
                {inView ? byId.get(entry.sid)!.name.en : humanSid(entry.sid)}
              </button>
            )
          })}
        </div>
      </div>

      {/* the play control — the animated walk */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={playing ? "soft" : "default"} size="sm" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
          {playing ? <RotateCcw className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {playing ? t("atlas.embryologyPause") : t("atlas.embryologyPlay")}
        </Button>
        {playing && (
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint" role="status">
            {t("atlas.embryologyPlaying")}
          </span>
        )}
        <span className="ml-auto text-[0.625rem] font-semibold text-ink-faint">{t("atlas.embryologyContinuous")}</span>
      </div>

      {/* the deepRef growth notes — this view's own Development sections */}
      {developmentCards.length > 0 && (
        <div className="grid gap-1.5">
          <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t("atlas.embryologyGrowthNotes")} ({developmentCards.length})
          </p>
          <ul className="m-0 grid list-none gap-1 p-0">
            {developmentCards.map(({ structure, text }) => (
              <li key={structure.id}>
                <button
                  type="button"
                  onClick={() => {
                    onFocus(structure.id)
                    onPulse(structure.id)
                  }}
                  className="grid w-full gap-0.5 rounded-lg border border-line/60 bg-surface px-2.5 py-2 text-left transition-colors hover:border-primary hover:bg-primary-soft/30"
                >
                  <span className="text-xs font-bold text-ink">{structure.name.en}</span>
                  <span className="line-clamp-2 text-[0.6875rem] leading-snug text-ink-faint">{text}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Humanize a sid for the non-view chips (the milestones' own fallback look). */
function humanSid(sid: string) {
  return sid.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
}

/** The silhouette's compressed scale — a perceptual curve so a week-4
 *  embryo stays visible while term reads near full height (the note under
 *  the silhouette says exactly this). */
function silhouetteFraction(bodyScale: number): number {
  const clamped = Math.min(0.5, Math.max(0.01, bodyScale))
  return Math.pow(clamped / 0.5, 0.45)
}
