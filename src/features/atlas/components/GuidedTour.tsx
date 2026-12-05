import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, ChevronRight, Compass, ListTree, Volume2, VolumeX, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { SpeakButton } from '@/components/common/SpeakButton'
import { ScaleIn } from '@/components/common/Transitions'
import { speak, speechSupported, stopSpeech } from '@/lib/speech'
import type { Structure, SystemId } from '@/types/content'
import { cn } from '@/lib/utils'

/** 5-structure guided tours per system — the curated "start here" route. */
export const TOURS: Record<SystemId, string[]> = {
  skeletal: ['femur', 'humerus', 'mandible', 'clavicle', 'sternum'],
  muscular: ['biceps-brachii', 'triceps-brachii', 'quadriceps-femoris', 'gastrocnemius', 'rectus-abdominis'],
  cardiovascular: ['left-ventricle', 'right-atrium', 'aorta', 'mitral-valve', 'coronary-arteries'],
  respiratory: ['lungs', 'trachea', 'diaphragm', 'larynx', 'alveoli'],
  digestive: ['stomach', 'small-intestine', 'liver', 'pancreas', 'large-intestine'],
  urinary: ['kidney', 'nephron', 'urinary-bladder', 'ureter', 'urethra'],
  nervous: ['cerebrum', 'cerebellum', 'spinal-cord', 'vagus-nerve', 'optic-nerve'],
  endocrine: ['pituitary', 'thyroid', 'adrenal-glands', 'pancreatic-islets', 'parathyroid-glands'],
  lymphatic: ['spleen', 'thymus', 'lymph-nodes', 'tonsils', 'bone-marrow'],
  integumentary: ['skin', 'hair', 'nails', 'sweat-glands', 'hypodermis'],
  reproductive: ['testes', 'ovaries', 'uterus', 'prostate', 'fallopian-tubes'],
}

/** The whole-body tour — five iconic structures across five systems, used
 *  by the "Start here" onboarding card on the Home screen. */
export const BODY_TOUR: string[] = ['cerebrum', 'left-ventricle', 'lungs', 'kidney', 'femur']

/**
 * GuidedTour — replaces the old "pick the first structure" placeholder:
 * an auto-focused, narrated walk through five canonical structures (one
 * system's tour, or the cross-system whole-body tour), with camera focus,
 * automatic voice narration (mutable) and progress dots.
 */
export function GuidedTour({
  system,
  structures,
  onFocus,
  onExit,
  className,
}: {
  /** the system whose curated tour to walk, or 'body' for the whole-body tour */
  system: SystemId | 'body'
  structures: Structure[]
  onFocus: (sid: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [idx, setIdx] = useState(0)
  const [narrating, setNarrating] = useState(true)
  const narratingRef = useRef(true)
  // roving-tabindex refs for the progress dots — only the active dot is
  // tabbable and the arrow keys move focus between them (A11Y-03).
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  // the ScaleIn wrapper is keyed on the stop index, so every stop change
  // remounts the dots under us — a direct focus() would target a button
  // that is about to unmount. The request rides this ref into the effect
  // below, which focuses the freshly mounted active dot instead.
  const pendingFocusRef = useRef(false)
  const curated = system === 'body' ? BODY_TOUR : (TOURS[system] ?? [])
  const stops = curated
    .map((sid) => structures.find((s) => s.id === sid))
    .filter((s): s is Structure => !!s)
    .slice(0, 5)
  // fallback: first five structures when the curated list is unavailable
  const tour = stops.length >= 3 ? stops : structures.slice(0, 5)
  const current = tour[idx]

  // WAI-ARIA tabs keyboard support for the progress dots: arrows (plus
  // Home/End) move both selection and focus, so every dot stays a real
  // tab of the tour-stop tablist (A11Y-03).
  const focusStop = (i: number) => {
    const next = Math.max(0, Math.min(tour.length - 1, i))
    pendingFocusRef.current = true
    setIdx(next)
  }
  const onDotKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault()
      focusStop(idx + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      focusStop(idx - 1)
    } else if (e.key === 'Home') {
      e.preventDefault()
      focusStop(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      focusStop(tour.length - 1)
    }
  }

  // once the remounted active dot exists, focus lands on it so the roving
  // tab order never strands keyboard users on the body element.
  useEffect(() => {
    if (pendingFocusRef.current) {
      pendingFocusRef.current = false
      tabRefs.current[idx]?.focus()
    }
  }, [idx])

  useEffect(() => {
    narratingRef.current = narrating
    if (!narrating) stopSpeech()
  }, [narrating])

  // auto-focus + auto-narrate each stop (skipping cancels cleanly)
  useEffect(() => {
    if (!current) return
    onFocus(current.id)
    if (narratingRef.current && speechSupported()) {
      speak(`tour-step-${current.id}`, `${current.name.en}. ${current.summary.en}`)
    }
    return () => stopSpeech()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, current?.id])

  // leaving the tour stops the narration
  useEffect(() => () => stopSpeech(), [])

  if (!current) return null

  // Keying the ScaleIn wrapper on the stop index remounts it per stop, so
  // every stop change pops the whole card in subtly (0.97 → 1, 300 ms).
  return (
    <ScaleIn key={idx} from={0.97} duration={300}>
      <div
        className={cn(
          'relative overflow-hidden rounded-2xl border border-primary/40 bg-surface shadow-card',
          className,
        )}
        aria-label={t('atlas.tourLabel')}
      >
        <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-primary via-primary to-accent" />
        <div className="grid gap-3 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-primary">
              <Compass className="size-4" />
              {t('atlas.tourTitle')}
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

          {/* progress dots + narration mute — the mute button lives OUTSIDE
              the tablist (which must hold only role=tab children) and the
              dots control the tour-step panel below (A11Y-03). */}
          <div className="flex items-center gap-1.5">
            <div
              className="flex items-center gap-1.5"
              role="tablist"
              aria-label={t('atlas.tourStops')}
            >
              {tour.map((s, i) => (
                <button
                  key={s.id}
                  ref={(el) => {
                    tabRefs.current[i] = el
                  }}
                  type="button"
                  role="tab"
                  id={`tour-tab-${s.id}`}
                  aria-selected={i === idx}
                  aria-controls="tour-step-panel"
                  aria-label={s.name.en}
                  tabIndex={i === idx ? 0 : -1}
                  onClick={() => {
                    // clicking a dot also re-requests focus so the remount
                    // keeps the newly active dot focused (A11Y-03).
                    pendingFocusRef.current = true
                    setIdx(i)
                  }}
                  onKeyDown={onDotKeyDown}
                  className={cn(
                    'h-1.5 rounded-full transition-all',
                    i === idx ? 'w-7 bg-primary' : i < idx ? 'w-3 bg-primary/50' : 'w-3 bg-line-strong',
                  )}
                />
              ))}
            </div>
            {speechSupported() && (
              <button
                type="button"
                onClick={() => setNarrating((v) => !v)}
                aria-pressed={narrating}
                aria-label={t('atlas.tourNarrate')}
                title={t('atlas.tourNarrate')}
                className="ml-auto grid size-7 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
              >
                {narrating ? <Volume2 className="size-3.5 text-primary" /> : <VolumeX className="size-3.5" />}
              </button>
            )}
          </div>

          {/* all stops — a real Bootstrap 5.3 Collapse via the data-api (the
              bundle loaded in main.tsx wires it with zero imports) */}
          <div className="grid gap-2">
            <button
              type="button"
              className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
              data-bs-toggle="collapse"
              data-bs-target="#tour-stops-list"
              aria-expanded="false"
              aria-controls="tour-stops-list"
            >
              <ListTree className="size-3.5" aria-hidden />
              {t('atlas.tourStops')}
            </button>
            <div className="collapse" id="tour-stops-list">
              <ol className="list-group list-group-flush list-none mb-0">
                {tour.map((s, i) => (
                  <li key={s.id} className="list-group-item">
                    <button
                      type="button"
                      aria-current={i === idx ? 'step' : undefined}
                      onClick={() => {
                        // Picking a stop focuses it and advances the tour index — it never exits the tour.
                        onFocus(s.id)
                        setIdx(i)
                      }}
                      className={cn(
                        'd-flex w-full align-items-center gap-2 text-start bg-transparent border-0 rounded-lg px-2 py-1.5',
                        i === idx ? 'fw-bold text-primary' : 'text-ink hover:text-primary',
                      )}
                    >
                      <span className="font-mono text-xs">{i + 1}</span>
                      <span className="text-sm">{s.name.en}</span>
                      {s.latin.en && <span className="ms-auto text-xs italic text-ink-faint">{s.latin.en}</span>}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* the tour-step panel the dots' aria-controls points at — the
              current stop's name and summary (A11Y-03). */}
          <div
            className="grid gap-1.5"
            role="tabpanel"
            id="tour-step-panel"
            aria-labelledby={`tour-tab-${current.id}`}
          >
            <p className="text-base font-black leading-tight">
              <span className="mr-2 font-mono text-sm text-primary">{idx + 1}/{tour.length}</span>
              {current.name.en}
              <span className="ml-2 text-sm font-medium italic text-ink-faint">{current.latin.en}</span>
            </p>
            <p className="flex items-start gap-1.5 text-[13px] leading-relaxed text-ink-soft">
              {current.summary.en}
              <SpeakButton
                id={`tour-${current.id}`}
                text={`${current.name.en}. ${current.summary.en}`}
                size="sm"
                className="ml-1 shrink-0"
              />
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="size-4" />
              {t('physio.prev')}
            </Button>
            {idx < tour.length - 1 ? (
              <Tip label={t('physio.next')} hint={t('atlas.tourHint')}>
                <Button size="sm" onClick={() => setIdx((i) => i + 1)}>
                  {t('physio.next')}
                  <ChevronRight className="size-4" />
                </Button>
              </Tip>
            ) : (
              <Tip label={t('atlas.tourDone')} hint={t('atlas.tourHint')}>
                <Button size="sm" onClick={onExit}>
                  {t('atlas.tourDone')}
                </Button>
              </Tip>
            )}
            <span className="ml-auto text-[0.625rem] font-semibold text-ink-faint">
              {t('atlas.tourHint')}
            </span>
          </div>
        </div>
      </div>
    </ScaleIn>
  )
}
