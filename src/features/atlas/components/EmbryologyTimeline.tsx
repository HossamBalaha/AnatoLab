import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Egg, Play, RotateCcw, Sprout, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { ScaleIn } from '@/components/common/Transitions'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import type { Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/**
 * EmbryologyTimeline — EMBRYO-01: the deepRef "development" sections drive
 * an animated week-by-week body plan over the EXISTING pin infrastructure.
 *
 * A scrubber walks gestational weeks 1 → 41; each week lands its milestone
 * card (the classic body-plan events — cleavage, gastrulation, neurulation,
 * the heart's first beat, limb buds, alveolization) AND focuses the current
 * view's structure that owns the week's territory (focusOn → the pin pool,
 * the callout label and the camera fly — the same selection contract every
 * atlas mode rides), narrating name + the structure's own Development
 * deepRef when the view carries one. The play mode steps the weeks on a
 * rhythm; the milestone list is curated (the real developmental biology)
 * while the per-structure growth notes stay honest to the authored data.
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
  { week: 1, title: 'Fertilization', note: 'Sperm meets ovocyte in the ampulla; the zygote begins the first cleavage divisions while traveling toward the uterus.', sid: 'uterus' },
  { week: 2, title: 'Implantation & bilaminar disc', note: 'The blastocyst embeds in the endometrium; epiblast and hypoblast form — the bilaminar disc.', sid: 'uterus' },
  { week: 3, title: 'Gastrulation', note: 'The primitive streak forms; ectoderm, mesoderm and endoderm are laid down — the trilaminar disc and the body axis.', sid: 'skin' },
  { week: 4, title: 'Neurulation & folding', note: 'The neural tube closes as the embryo folds; somites appear and the pharyngeal arches shape the future face and jaw.', sid: 'cerebrum' },
  { week: 5, title: 'Heart begins to beat', note: 'The linear heart tube loops and starts beating; the first blood islands carry the earliest circulation.', sid: 'heart' },
  { week: 6, title: 'Limb buds grow', note: 'Upper limb buds elongate, lower buds follow; digital rays will separate the fingers and toes within weeks.', sid: 'humerus' },
  { week: 8, title: 'Organogenesis completes', note: 'All major organ systems have their foundations; the embryo — now fetus-sized — assumes the human silhouette.', sid: 'lungs' },
  { week: 10, title: 'Fetal period begins', note: 'Growth and differentiation take over from organ formation; reflexes appear and bones begin to ossify.', sid: 'femur' },
  { week: 12, title: 'Kidneys filtrate', note: 'The metanephros takes over urine production; the intestines return to the abdominal cavity.', sid: 'kidneys' },
  { week: 16, title: 'Skeleton hardens', note: 'Ossification centers spread through the long bones; the fetus moves actively — most structures now measurable.', sid: 'femur' },
  { week: 20, title: 'Halfway — audible heart', note: 'The heartbeat is audible; vernix and lanugo cover the growing skin; myelination accelerates.', sid: 'skin' },
  { week: 24, title: 'Lungs branch & mature', note: 'The bronchial tree branches to terminal bronchioles; surfactant production begins toward viability.', sid: 'lungs' },
  { week: 28, title: 'Viability threshold', note: 'With intensive care, the fetus can now survive outside; the eyes open and the alveoli multiply.', sid: 'lungs' },
  { week: 32, title: 'Rapid weight gain', note: 'Fat fills out the body; bone marrow takes over blood production; the testes begin their descent.', sid: 'femur' },
  { week: 36, title: 'Term approach', note: 'The lungs are nearly mature; grasp reflexes and sleep cycles are established.', sid: 'brain' },
  { week: 41, title: 'Birth', note: 'The foramen ovale and ductus arteriosus wait for their first breath to close — the fetal shunts retire.', sid: 'heart' },
]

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

  // the play mode steps the weeks on a gentle rhythm (2.2s per week —
  // enough to read each milestone while the body plan grows)
  useEffect(() => {
    if (!playing) return
    if (week >= 41) {
      setPlaying(false)
      return
    }
    const id = window.setTimeout(() => setWeek((w) => Math.min(41, w + 1)), 2200)
    return () => window.clearTimeout(id)
  }, [playing, week])

  // the milestone landing — focus + narrate (the same contract StudyPath
  // rides: onFocus selects (pins + label + camera), narration speaks)
  useEffect(() => {
    if (target) {
      onFocus(target.id)
      onPulse(target.id)
    } else {
      // no resolvable structure in this view — still narrate the milestone
    }
    if (narratingRef.current && speechSupported() && milestone) {
      speak(
        `embryo-w${milestone.week}`,
        `${t('atlas.embryologyWeek', { week: milestone.week })}. ${t(`atlas.embryoWeek.${milestone.week}`, { defaultValue: milestone.title })}. ${milestone.note}`,
      )
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestone?.week])

  return (
    <div className={cn('al-card grid content-start gap-3 p-4', className)} data-testid="embryology-timeline">
      {/* header — the mode name + the narration + exit affordances */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
          <Egg className="size-4.5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black tracking-tight text-ink">{t('atlas.embryologyTitle')}</p>
          <p className="text-[0.6875rem] leading-snug text-ink-faint">{t('atlas.embryologySubtitle')}</p>
        </div>
        {speechSupported() && (
          <Button variant="ghost" size="icon" aria-label={narrating ? t('common.mute') : t('common.unmute')} onClick={() => setNarrating((n) => !n)}>
            {narrating ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          </Button>
        )}
        <Button variant="ghost" size="icon" aria-label={t('common.close')} onClick={onExit}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      {/* the week scrubber — the animated body plan's clock */}
      <div className="grid gap-2 rounded-xl border border-line bg-bg-soft/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="outline" size="icon-sm" aria-label={t('atlas.embryologyPrev')} disabled={week <= 1} onClick={() => setWeek((w) => Math.max(1, w - 1))}>
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <p className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-center">
            <span className="font-mono text-lg font-black tabular-nums text-primary">{week}</span>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t('atlas.embryologyWeeks', { week: 41 })}
            </span>
          </p>
          <Button variant="outline" size="icon-sm" aria-label={t('atlas.embryologyNext')} disabled={week >= 41} onClick={() => setWeek((w) => Math.min(41, w + 1))}>
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
        <Slider
          value={[week]}
          min={1}
          max={41}
          step={1}
          onValueChange={(v) => setWeek(v[0] ?? 1)}
          aria-label={t('atlas.embryologyWeekSlider')}
        />
        {/* the week ticks where a milestone lands */}
        <div className="flex justify-between px-0.5" aria-hidden>
          {MILESTONES.map((m) => (
            <span
              key={m.week}
              className={cn(
                'size-1.5 rounded-full',
                m.week <= week ? 'bg-primary' : 'bg-line-strong',
              )}
            />
          ))}
        </div>
      </div>

      {/* the milestone card — the week's body-plan event */}
      {milestone && (
        <ScaleIn key={milestone.week}>
          <div className="grid gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/25 p-3">
            <p className="flex flex-wrap items-center gap-1.5 text-xs font-black uppercase tracking-wider text-primary">
              <Sprout className="size-3.5" aria-hidden />
              {t('atlas.embryologyWeek', { week: milestone.week })} · {t(`atlas.embryoWeek.${milestone.week}`, { defaultValue: milestone.title })}
            </p>
            <p className="text-sm leading-relaxed text-ink-soft">{milestone.note}</p>
            <p className="text-[0.6875rem] text-ink-faint">
              {target ? (
                <>
                  {t('atlas.embryologyFocus')}: <span className="font-bold text-ink-soft">{target.name.en}</span>
                </>
              ) : (
                t('atlas.embryologyNoFocus')
              )}
            </p>
          </div>
        </ScaleIn>
      )}

      {/* the play control — the animated walk */}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={playing ? 'soft' : 'default'} size="sm" onClick={() => setPlaying((p) => !p)} aria-pressed={playing}>
          {playing ? <RotateCcw className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
          {playing ? t('atlas.embryologyPause') : t('atlas.embryologyPlay')}
        </Button>
        {playing && (
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint" role="status">
            {t('atlas.embryologyPlaying')}
          </span>
        )}
      </div>

      {/* the deepRef growth notes — this view's own Development sections */}
      {developmentCards.length > 0 && (
        <div className="grid gap-1.5">
          <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.embryologyGrowthNotes')} ({developmentCards.length})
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
