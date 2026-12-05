import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ChevronRight, ExternalLink, Microscope, RotateCcw, Trophy, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { DynamicImage } from '@/components/common/DynamicImage'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { PagePrintButton } from '@/components/common/PagePrint'
import { usePrintScope } from '@/lib/printScope'
import { buildPaperQuizElement } from '@/lib/printQuiz'
import { prefetchPrintImages } from '@/lib/printImages'
import { SpeakButton } from '@/components/common/SpeakButton'
import { isSystemId, type SystemId } from '@/lib/utils'
import { speechLangTag } from '@/lib/voiceNav'
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from '@/stores/ageGate'
import { useProgressStore } from '@/stores/progress'
import { newCard, review } from '@/quiz-engine/sm2'
import { shuffle } from '@/quiz-engine/scoring'
import type { HistologySlide } from '@/components/common/HistologyViewer'
import { loadHistology } from '@/content/loader'
import { QUIZ_CARD_BODY, QuizLoadError } from '@/features/quiz/QuizHubPage'
import { cn } from '@/lib/utils'
import { systemLabel } from '@/lib/systemLabel'

/** QUIZ-MICRO-01 — the microanatomy quiz mode. "Identify the tissue"
 *  rounds over the histology slide library (public/data/histology.json —
 *  the same plates the deepRef microanatomy cards view), wired into the
 *  existing quiz hub as the fifth mode. Every round stages ONE hot-linked
 *  plate (nothing stored locally — the same Commons source the histology
 *  viewer reads) and asks which tissue it shows; the verdict carries the
 *  stain · magnification · structures as the teaching explanation, with
 *  the plate's credit + license + source link below the image (the same
 *  attribution contract every figure surface honors). A correct/incorrect
 *  pick writes BOTH the slide's own SM-2 card (micro-<id>, so rounds
 *  reschedule like every other deck) and the mastery result of the
 *  slide's primary structure.
 */

/** One round — a slide plus three same-pool distractor titles. */
interface MicroRound {
  slide: HistologySlide
  options: HistologySlide[]
  answerIdx: number
}

/** Fetch the slide library, filtered to a system and the age gate.
 *  Rides the ONE shared cached fetch (loadHistology) — HIST-I18N: the
 *  shared cache merges the active language's dictionary over the titles,
 *  so the round options and verdicts read in the study language, and the
 *  language-switch applier re-titles the SAME cached objects a quiz holds
 *  references to (the next i18n re-render re-reads them with zero state). */
async function loadSlides(system: SystemId, adult: boolean): Promise<HistologySlide[]> {
  const all = (await loadHistology()) ?? []
  const pool = all.filter(
    (s) => s.systems.includes(system) && (adult || !s.ageSensitive),
  )
  if (pool.length === 0) throw new Error('no slides for this system')
  return pool
}

export function MicroanatomyPage() {
  const { system } = useParams()
  const [searchParams] = useSearchParams()
  const { t, i18n } = useTranslation()
  const confirmedAge = useAgeGateStore((s) => s.age)
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const getFlashcard = useProgressStore((s) => s.getFlashcard)

  const valid = isSystemId(system ?? '') ? (system as SystemId) : 'skeletal'
  // the reproductive deck rides the same age gate as every quiz mode
  useAgeGateRedirect(systemAllowedByAge(valid, useAgeGateStore.getState().age), '/quiz')
  const adult = confirmedAge != null && confirmedAge >= 18

  // the round count — URL override over the default (3..12, pool-bounded)
  const countParam = searchParams.get('count')
  const count = useMemo(() => {
    const n = countParam != null && /^\d+$/.test(countParam) ? Number(countParam) : 8
    return Math.max(3, Math.min(12, n))
  }, [countParam])

  const [attempt, setAttempt] = useState(0)
  const [pool, setPool] = useState<HistologySlide[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [tally, setTally] = useState({ right: 0, total: 0 })
  const [done, setDone] = useState(false)

  useEffect(() => {
    let alive = true
    setFailed(false)
    setPool(null)
    loadSlides(valid, adult)
      .then((p) => {
        if (alive) setPool(p)
      })
      .catch(() => {
        if (alive) setFailed(true)
      })
    return () => {
      alive = false
    }
  }, [valid, adult, attempt])

  /** The frozen round deck — built ONCE per pool (QUIZ-01's frozen-deck
   *  contract: an answer never reshuffles the remaining rounds). */
  const rounds = useMemo<MicroRound[]>(() => {
    if (!pool || pool.length === 0) return []
    const seed = attempt * 31 + 17
    const picked = shuffle(pool, seed).slice(0, Math.min(count, pool.length))
    return picked.map((slide, i) => {
      const distractors = shuffle(
        pool.filter((s) => s.id !== slide.id),
        seed + i + 7,
      ).slice(0, 3)
      // a system with too few slides pads distractors from the whole library
      const options = shuffle([slide, ...distractors], seed + i + 13)
      return { slide, options, answerIdx: options.indexOf(slide) }
    })
  }, [pool, count, attempt])

  // PRINT-IMG-READY: the round deck prefetches its own plates the moment it
  // is built — every slide's image starts loading into the session preload
  // cache in the background (never blocking the round), so the later
  // Print / Ctrl+P arms a paper clone whose plates are already in memory
  // instead of printing blank boxes that only fill after a manual walk
  // through every round.
  useEffect(() => {
    if (rounds.length === 0) return
    prefetchPrintImages(rounds.map((r) => r.slide.url))
  }, [rounds])

  const current = rounds[idx] ?? null

  /** The spoken round script (Task 10) — the prompt stem, then every
   *  option by its letter ("A: …, B: …, C: …, D: …"). The app language's
   *  BCP-47 tag rides along as the lang hint; speech.ts's existing voice
   *  resolution picks the engine voice. */
  const roundScript = useMemo(() => {
    if (!current) return ''
    const spoken = current.options.map((o, i) => `${String.fromCharCode(65 + i)}: ${o.title}`)
    return `${t('quiz.micro.speakPrompt')} ${spoken.join('. ')}.`
  }, [current, t])

  /** Grade a pick: SM-2 for the slide's own card + mastery for its primary
   *  structure — the same dual write the other quiz modes perform. */
  const grade = (option: number) => {
    if (!current || picked != null) return
    setPicked(option)
    const ok = option === current.answerIdx
    setTally((s) => ({ right: s.right + (ok ? 1 : 0), total: s.total + 1 }))
    const cardId = `micro-${current.slide.id}`
    setFlashcard(cardId, review(getFlashcard(cardId) ?? newCard(), ok ? 5 : 1))
    const primary = current.slide.structures[0]
    if (primary) addResult(primary, ok)
  }

  const next = () => {
    if (idx + 1 >= rounds.length) {
      setDone(true)
      return
    }
    setIdx((i) => i + 1)
    setPicked(null)
  }

  const restart = () => {
    setAttempt((a) => a + 1)
    setIdx(0)
    setPicked(null)
    setTally({ right: 0, total: 0 })
    setDone(false)
  }

  // QUIZ-PAPER: the round list prints as a purpose-built WORKSHEET — every
  // frozen round as a numbered stem with its bounded plate and lettered
  // options, plus the fresh-page answer key — never a clone of the live
  // round (the old clone printed an unlettered option column and an
  // oversized plate: "not good shaped"). The print button and Ctrl+P both
  // flow through the same beforeprint scope. Sits BEFORE the age-gate
  // early return so the hook order never changes across gate flips.
  usePrintScope(
    () =>
      rounds.length > 0
        ? buildPaperQuizElement({
            instructions: t('quiz.paper.instructions'),
            keyLabel: t('quiz.paper.key'),
            items: rounds.map((r) => ({
              stem: t('quiz.micro.paperPrompt'),
              meta: [r.slide.stain, r.slide.magnification].filter(Boolean).join(' · '),
              image: {
                url: r.slide.url,
                alt: r.slide.title,
                credit: `${r.slide.credit} · ${r.slide.license}`,
              },
              options: r.options.map((o) => o.title),
              answer: `${String.fromCharCode(65 + r.answerIdx)} — ${r.slide.title}`,
            })),
          })
        : null,
    `${t('quiz.modes.micro.title')} · ${systemLabel(valid)}`,
    t('quiz.subtitle'),
  )

  if (!systemAllowedByAge(valid, confirmedAge)) {
    // the redirect above handles the gated deck; this renders while it fires
    return <div className="sr-only" role="status">{t('common.loading')}</div>
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* the header — back to the hub, the mode name, the tally */}
      <div data-print-hide className="flex flex-wrap items-center gap-2">
        <Link to="/quiz" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <RotateCcw className="size-3.5" aria-hidden />
          {t('quiz.backToHub')}
        </Link>
        <h1 className="text-2xl font-black tracking-tight">{t('quiz.modes.micro.title')}</h1>
        <Badge variant="outline" className="capitalize">{systemLabel(valid)}</Badge>
        <span className="ml-auto font-mono text-sm font-bold tabular-nums text-ink-faint">
          {t('quiz.resultsOf', { correct: tally.right, total: tally.total })}
        </span>
        {/* PAGE-PRINT-01: the histology round list prints (→ Save as PDF) */}
        <PagePrintButton />
      </div>

      {/* the progress rail — the same instrument the other quiz pages carry */}
      <Progress data-print-hide value={(tally.total / Math.max(1, rounds.length)) * 100} className="my-4" />

      {failed && <QuizLoadError onRetry={() => setAttempt((a) => a + 1)} />}

      {!failed && !pool && (
        <div className="grid gap-3 sm:grid-cols-2">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}

      {/* ——— the round ——— */}
      {pool && current && !done && (
        <Card className="overflow-hidden">
          <div className={`grid gap-4 ${QUIZ_CARD_BODY} lg:grid-cols-[1.15fr_1fr]`}>
            {/* the stage — ONE hot-linked plate on the dark microscopy field */}
            <div className="grid content-start gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                <Microscope className="size-3.5 text-primary" aria-hidden />
                {t('quiz.micro.roundOf', { n: idx + 1, total: rounds.length })}
                <span className="ml-auto flex items-center gap-1">
                  <SpeakButton
                    id={`micro-round-${current.slide.id}`}
                    text={roundScript}
                    label={t('quiz.speakRound')}
                    lang={speechLangTag(i18n.language)}
                    size="sm"
                  />
                </span>
              </p>
              <DynamicImage
                src={current.slide.url}
                alt={t('quiz.micro.stageAlt')}
                kind="figure"
                aspectHint={current.slide.width / current.slide.height}
                imgClassName="rounded-xl border border-line bg-[#101418] object-contain"
              />
              {/* the attribution rail — credit · license · the original,
                  exactly below the image (the shared figures contract) */}
              <p className="text-[0.6875rem] leading-relaxed text-ink-faint">
                <span className="font-bold text-ink-soft">{t('figures.credit')}:</span>{' '}
                {current.slide.credit} · {current.slide.license}
                <a
                  href={current.slide.sourceUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="ml-1 inline-flex items-center gap-1 font-bold text-primary hover:text-accent"
                >
                  <ExternalLink className="size-3" aria-hidden />
                  {t('figures.viewOriginal')}
                </a>
              </p>
            </div>

            {/* the answers — four titles, one true tissue */}
            <div className="grid content-start gap-2">
              <p className="text-sm font-bold text-ink">{t('quiz.micro.prompt')}</p>
              {current.options.map((o, i) => {
                const isAnswer = i === current.answerIdx
                const isPicked = picked === i
                const state = picked == null ? 'idle' : isAnswer ? 'right' : isPicked ? 'wrong' : 'dim'
                return (
                  <button
                    key={o.id}
                    type="button"
                    disabled={picked != null}
                    onClick={() => grade(i)}
                    aria-pressed={isPicked}
                    className={cn(
                      'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-colors',
                      state === 'idle' && 'border-line bg-surface hover:border-primary hover:bg-primary-soft/40',
                      // QUIZ-MICRO-FIX (hardened): the correct pick rides the
                      // dedicated --correct token pair (a designed-accessible
                      // green ink on its soft wash in EVERY palette — light
                      // and dark), never a white primary-ink that vanished
                      // on light washes in the older build
                      state === 'right' && 'border-correct bg-correct-soft/60 text-correct',
                      state === 'wrong' && 'border-wrong bg-wrong-soft/60 text-wrong',
                      state === 'dim' && 'border-line/60 bg-surface/50 text-ink-faint opacity-70',
                    )}
                  >
                    {state === 'right' && <CheckCircle2 className="size-4 shrink-0" aria-hidden />}
                    {state === 'wrong' && <XCircle className="size-4 shrink-0" aria-hidden />}
                    <span className="min-w-0">{o.title}</span>
                  </button>
                )
              })}

              {/* the verdict — the teaching moment: stain · power · structures */}
              {picked != null && (
                <div className="grid gap-1.5 rounded-xl border border-line/70 bg-bg-soft/50 p-3">
                  <p className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                    {picked === current.answerIdx ? t('quiz.micro.verdictRight') : t('quiz.micro.verdictWrong')}
                  </p>
                  <p className="text-sm leading-relaxed text-ink-soft">
                    <span className="font-bold text-ink">{current.slide.title}</span>
                    {current.slide.stain ? ` · ${current.slide.stain}` : ''}
                    {current.slide.magnification ? ` · ${current.slide.magnification}` : ''}
                  </p>
                  {current.slide.structures.length > 0 && (
                    <p className="text-xs leading-relaxed text-ink-faint">
                      {t('quiz.micro.structures')}:{' '}
                      {current.slide.structures.slice(0, 6).join(', ')}
                    </p>
                  )}
                  <Button onClick={next} className="mt-1 justify-self-start" variant="soft">
                    {idx + 1 >= rounds.length ? t('quiz.micro.finish') : t('common.next')}
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* ——— the done card ——— */}
      {pool && done && (
        <Card className={QUIZ_CARD_BODY}>
          <div className="grid place-items-center gap-3 py-6 text-center">
            <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-primary">
              <Trophy className="size-7" aria-hidden />
            </span>
            <p className="text-2xl font-black">
              {t('quiz.micro.doneScore', { right: tally.right, total: tally.total })}
            </p>
            <p className="text-sm text-ink-soft">{t('quiz.micro.doneNote')}</p>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <Button onClick={restart} variant="soft">
                <RotateCcw className="size-4" aria-hidden />
                {t('quiz.micro.playAgain')}
              </Button>
              <Link to="/quiz" className="btn btn-soft d-inline-flex align-items-center gap-1.5">
                {t('quiz.backToHub')}
              </Link>
            </div>
          </div>
        </Card>
      )}
    </section>
  )
}
