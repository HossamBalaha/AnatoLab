import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronRight, Layers3, Route, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { ScaleIn } from '@/components/common/Transitions'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import { LAYER_NAMES } from '@/stores/viewer'
import { useProgressStore, type FlashcardState } from '@/stores/progress'
import { isDue, newCard, review, type Grade } from '@/quiz-engine/sm2'
import { todayKey } from '@/lib/utils'
import type { Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/** The scheduling state of one stop — the SR read the path audits. */
function dueStateOf(sm2: FlashcardState | undefined): 'new' | 'due' | 'scheduled' {
  if (sm2 == null) return 'new'
  return isDue(sm2) ? 'due' : 'scheduled'
}

/**
 * StudyPath — the audited SR path through the 3D tree (SR-PATH-01): a
 * narrated, graded walk through the current view's structures, organized
 * by the ONE depth-class vocabulary (Skin / Surface / Muscles / Deep /
 * Organs) and ordered by the SAME SM-2 queue the daily rounds walk —
 * due cards first, new cards next, scheduled cards last.
 *
 * The audit: every stop lands on the existing pin infrastructure (the
 * live selection drives the pins, the labels and the camera focus) and
 * carries the three SM-2 grades — Again / Good / Easy — which write the
 * structure's own flashcard AND its mastery result, so the walk is both
 * the study session and its honest record. The narration speaks each
 * stop (name + summary) and leads with the depth-class intro whenever
 * the path crosses into a new class (the structural narration).
 */
export function StudyPath({
  structures,
  onFocus,
  onExit,
  className,
}: {
  /** the current view's structures — the path's raw pool */
  structures: Structure[]
  onFocus: (sid: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [idx, setIdx] = useState(0)
  const [narrating, setNarrating] = useState(true)
  const narratingRef = useRef(true)
  // the audit tally of this walk (Again / Good / Easy) — the done card's readout
  const [tally, setTally] = useState<Record<Grade, number>>({ 1: 0, 3: 0, 4: 0, 5: 0 })
  const flashcards = useProgressStore((s) => s.flashcards)
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const getFlashcard = useProgressStore((s) => s.getFlashcard)

  // the path — every carried depth class in ladder order, each class's
  // structures in the SR order (due → new → scheduled). Frozen per mount
  // (QUIZ-01's frozen-deck contract: grading never reshuffles mid-walk).
  const path = useMemo(() => {
    const byLayer = new Map<number, Structure[]>()
    for (const s of structures) {
      const arr = byLayer.get(s.layer) ?? []
      arr.push(s)
      byLayer.set(s.layer, arr)
    }
    const rank = (s: Structure) => {
      const st = dueStateOf(flashcards[s.id])
      return st === 'due' ? 0 : st === 'new' ? 1 : 2
    }
    const stops: { structure: Structure; layer: number; first: boolean }[] = []
    for (let l = 0; l < LAYER_NAMES.length; l++) {
      const arr = byLayer.get(l)
      if (!arr || arr.length === 0) continue
      const sorted = [...arr].sort((a, b) => rank(a) - rank(b) || a.name.en.localeCompare(b.name.en))
      sorted.forEach((structure, i) => stops.push({ structure, layer: l, first: i === 0 }))
    }
    return stops
    // deliberately no `flashcards` dep: the walk order freezes at the mount
    // so grading a stop never reshuffles the remaining path mid-walk
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structures])

  const current = path[idx]
  const today = todayKey()
  const dueAhead = path.filter((p) => dueStateOf(flashcards[p.structure.id]) === 'due').length

  useEffect(() => {
    narratingRef.current = narrating
    if (!narrating) stopSpeech()
  }, [narrating])

  // the stop engine: focus the live pin infrastructure + narrate the stop —
  // the class intro leads the narration whenever the path crosses classes
  useEffect(() => {
    if (!current) return
    onFocus(current.structure.id)
    if (narratingRef.current && speechSupported()) {
      const name = t(`atlas.layerNames.${LAYER_NAMES[current.layer]}`)
      const intro = current.first
        ? `${t('physio.srPathClassIntro', { layer: name })}. `
        : ''
      speak(
        `sr-path-${current.structure.id}`,
        `${intro}${current.structure.name.en}. ${current.structure.summary.en}`,
      )
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, current?.structure.id])

  // leaving the path stops the narration
  useEffect(() => () => stopSpeech(), [])

  /** The audit — grade the stop: the structure's SM-2 card advances on the
   *  SAME schedule the flashcards session rides, its mastery result lands,
   *  and the walk continues to the next stop. */
  const grade = (g: Grade) => {
    if (!current) return
    const sid = current.structure.id
    setFlashcard(sid, review(getFlashcard(sid) ?? newCard(), g))
    addResult(sid, g !== 1)
    setTally((prev) => ({ ...prev, [g]: prev[g] + 1 }))
    setIdx((i) => Math.min(i + 1, path.length))
  }

  if (path.length === 0) return null

  // the done card — the walk's audit readout
  if (current == null) {
    const done = tally[3] + tally[4] + tally[5]
    return (
      <ScaleIn from={0.97} duration={300}>
        <div
          className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
          aria-label={t('physio.srPathTitle')}
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
          <div className="grid gap-3 p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
                <Route className="size-4" />
                {t('physio.srPathTitle')}
              </p>
              <button
                type="button"
                onClick={onExit}
                aria-label={t('common.close')}
                className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="flex items-center gap-2 text-lg font-black text-ink">
              <Check className="size-5 text-primary" aria-hidden />
              {t('physio.srPathDone', { count: done })}
            </p>
            <p className="text-[13px] leading-relaxed text-ink-soft">{t('physio.srPathDoneHint')}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={onExit}>
                {t('physio.srPathExit')}
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        </div>
      </ScaleIn>
    )
  }

  const dueSt = dueStateOf(flashcards[current.structure.id])
  const layerName = t(`atlas.layerNames.${LAYER_NAMES[current.layer]}`)

  return (
    <ScaleIn key={idx} from={0.97} duration={300}>
      <div
        className={cn('relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card', className)}
        aria-label={t('physio.srPathTitle')}
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Route className="size-4" />
              {t('physio.srPathTitle')}
            </p>
            <div className="flex items-center gap-1.5">
              {speechSupported() && (
                <button
                  type="button"
                  onClick={() => setNarrating((v) => !v)}
                  aria-pressed={narrating}
                  aria-label={t('atlas.tourNarrate')}
                  title={t('atlas.tourNarrate')}
                  className="grid size-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  {narrating ? <Volume2 className="size-4 text-primary" /> : <VolumeX className="size-4" />}
                </button>
              )}
              <button
                type="button"
                onClick={onExit}
                aria-label={t('common.close')}
                className="grid size-8 place-items-center rounded-lg text-ink-faint hover:bg-surface-2"
              >
                <X className="size-4" />
              </button>
            </div>
          </div>

          {/* the depth-class ladder — one chip per carried class, the current
              one lit; the walk reads as a descent through the body */}
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t('physio.srPathLadder')}>
            {path
              .filter((p, i) => i === 0 || p.layer !== path[i - 1].layer)
              .map((p) => {
                const active = p.layer === current.layer
                return (
                  <span
                    key={p.layer}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.625rem] font-black uppercase tracking-wide transition-colors',
                      active ? 'bg-primary text-primary-ink' : 'bg-surface-2 text-ink-faint',
                    )}
                  >
                    <Layers3 className="size-3" aria-hidden />
                    {t(`atlas.layerNames.${LAYER_NAMES[p.layer]}`)}
                  </span>
                )
              })}
          </div>

          {/* the stop — name, latin, the SR state chip, the summary */}
          <div className="grid gap-1.5">
            <p className="text-base font-black leading-tight">
              <span className="mr-2 font-mono text-sm text-primary">
                {idx + 1}/{path.length}
              </span>
              {current.structure.name.en}
              <span className="ml-2 text-sm font-medium italic text-ink-faint">{current.structure.latin.en}</span>
            </p>
            <p className="flex flex-wrap items-center gap-1.5 text-[0.625rem] font-black uppercase tracking-wide">
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-primary">{layerName}</span>
              <span
                className={cn(
                  'rounded-full px-2 py-0.5',
                  dueSt === 'due' && 'bg-amber-soft text-amber',
                  dueSt === 'new' && 'bg-surface-2 text-ink-faint',
                  dueSt === 'scheduled' && 'bg-surface-2 text-ink-faint',
                )}
              >
                {t(`physio.srPath_${dueSt}`)}
              </span>
            </p>
            <p className="text-[13px] leading-relaxed text-ink-soft">{current.structure.summary.en}</p>
          </div>

          {/* the audit — the SM-2 grades */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="outline" size="sm" onClick={() => grade(1)}>
              {t('physio.srPathAgain')}
            </Button>
            <Button variant="soft" size="sm" onClick={() => grade(4)}>
              {t('physio.srPathGood')}
            </Button>
            <Tip label={t('physio.srPathEasy')} hint={t('physio.srPathGradeHint')}>
              <Button size="sm" onClick={() => grade(5)}>
                {t('physio.srPathEasy')}
                <ChevronRight className="size-4" />
              </Button>
            </Tip>
            <button
              type="button"
              onClick={() => setIdx((i) => Math.min(i + 1, path.length))}
              className="ml-auto rounded-full border border-line px-2.5 py-1 text-[0.625rem] font-bold text-ink-faint transition-colors hover:border-primary hover:text-primary"
            >
              {t('physio.srPathSkip')}
            </button>
          </div>

          {/* the honest queue readout — how many due cards this walk covers */}
          <p className="text-[0.625rem] font-semibold text-ink-faint">
            {dueAhead > 0
              ? t('physio.srPathDueAhead', { count: dueAhead, today })
              : t('physio.srPathNoDue')}
          </p>
        </div>
      </div>
    </ScaleIn>
  )
}
