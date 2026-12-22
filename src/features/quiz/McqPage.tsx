import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ClipboardList, Download, FileText, Flame, FlaskConical, Lightbulb, RotateCcw, Scale, Timer, XCircle, Zap } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { SpeakButton } from '@/components/common/SpeakButton'
import { SkeletonBlock, SkeletonText } from '@/components/common/skeleton/SkeletonLoader'
import { loadSystem } from '@/content/loader'
import { cn, isQuizSystemId, type QuizSystemId } from '@/lib/utils'
import { speechLangTag } from '@/lib/voiceNav'
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore } from '@/stores/progress'
import { useQuizSettingsStore } from '@/stores/quizSettings'
import {
  dedupeByStem,
  filterByDifficulty,
  filterByKinds,
  InitialAdaptiveDifficultyState,
  pickMcqs,
  RecordAdaptiveResult,
  SelectAdaptiveMcqs,
  seedFromId,
  shuffleOptions,
} from '@/quiz-engine/scoring'
import { StructureLinksForQuestion, type SystemStructure } from '@/lib/conceptGraph'
import { loadLocalAiConfig, SocraticHints, SocraticHintsAsync } from '@/lib/localAi'
import type { Mcq } from '@/types/content'
import { buildQuizReportHTML, exportReportHTMLFile, exportReportPDF, reportFilename, reportTexts, type QuizReportOptions } from '@/lib/report'
import { exportQuizReportPdfSafe } from '@/lib/reportPdf'
import { Tip } from '@/components/ui/tooltip'
import { PagePrintButton } from '@/components/common/PagePrint'
import { usePrintScope } from '@/lib/printScope'
import { buildPaperQuizElement } from '@/lib/printQuiz'
import { QUIZ_CARD_BODY, QuizLoadError } from '@/features/quiz/QuizHubPage'
import { systemLabel } from '@/lib/systemLabel'
import { tEn } from '@/i18n'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'] as const

/** Icon + label for each question format (absent kind = plain MCQ). */
const KIND_META: Record<string, { Icon: typeof Scale; key: string; tone: string }> = {
  truefalse: { Icon: Scale, key: 'quiz.kindTruefalse', tone: 'border-primary/40 text-primary' },
  clinical: { Icon: ClipboardList, key: 'quiz.kindClinical', tone: 'border-accent/50 text-accent' },
  calculation: { Icon: FlaskConical, key: 'quiz.kindCalculation', tone: 'border-amber/50 text-amber' },
}

/** One dealt question — its options may be shuffled, so the effective answer
 *  index travels with the run item instead of living on the bank item. */
interface RunItem {
  q: Mcq
  system: QuizSystemId
  options: string[]
  answer: number
  picked: number | null
}

/** Wrap one bank entry as a run item — option shuffling seeded per item id,
 *  so it is stable per deal (the one deal helper the whole run shares). */
function toRunItem(entry: { q: Mcq; system: QuizSystemId }, shuffleOptionsOn: boolean, dealSeed: number): RunItem {
  const shuffled = shuffleOptionsOn ? shuffleOptions(entry.q, seedFromId(entry.q.id, dealSeed)) : null
  return {
    q: entry.q,
    system: entry.system,
    options: shuffled ? shuffled.options : entry.q.options.en,
    answer: shuffled ? shuffled.answer : entry.q.answer,
    picked: null,
  }
}

/** One adaptive-ladder pool entry — a bank wrapper carrying the question's
 *  difficulty band at its own level so SelectAdaptiveMcqs can rank it. */
interface AdaptiveEntry {
  q: Mcq
  system: QuizSystemId
  difficulty: number
}

/** The composed run configuration — resolved from URL params over the store. */
interface RunConfig {
  systems: QuizSystemId[]
  count: number | 'all'
  level: string
  kinds: string[]
  timerMinutes: number
  feedback: 'instant' | 'end'
  shuffleOptions: boolean
  showExplanations: boolean
  /** the mastery loop — re-ask every question answered wrong ONCE at the end */
  repeatWrong: boolean
  /** the pass bar — 0 hides the verdict, otherwise the summary renders a
   *  passed / below-the-bar verdict against this percentage */
  passPercent: number
}

/** Resolve the run configuration: URL params win over the persisted store. */
function useRunConfig(system: QuizSystemId): RunConfig {
  const [searchParams] = useSearchParams()
  const mcq = useQuizSettingsStore((s) => s.mcq)
  return useMemo(() => {
    const sysParam = searchParams.get('sys')
    const systems = sysParam
      ? sysParam.split(',').filter(isQuizSystemId)
      : [system]
    const countParam = searchParams.get('count')
    const count = countParam === 'all' ? 'all' : countParam != null && /^\d+$/.test(countParam) ? Math.max(1, Math.min(200, Number(countParam))) : mcq.count
    const levelParam = searchParams.get('level')
    const kindsParam = searchParams.get('kinds')
    const timerParam = searchParams.get('timer')
    const feedbackParam = searchParams.get('feedback')
    const passParam = searchParams.get('pass')
    return {
      systems: systems.length > 0 ? systems : [system],
      count,
      level: levelParam ?? mcq.difficulty,
      kinds: kindsParam ? kindsParam.split(',') : mcq.kinds,
      timerMinutes: timerParam != null && /^\d+$/.test(timerParam) ? Number(timerParam) : mcq.timerMinutes,
      feedback: feedbackParam === 'end' || feedbackParam === 'instant' ? feedbackParam : mcq.feedback,
      shuffleOptions: searchParams.get('shuffle') === '0' ? false : mcq.shuffleOptions,
      showExplanations: searchParams.get('expl') === '0' ? false : mcq.showExplanations,
      repeatWrong: searchParams.get('retry') === '1' ? true : mcq.repeatWrong,
      passPercent: passParam != null && /^\d+$/.test(passParam)
        ? Math.max(0, Math.min(100, Number(passParam)))
        : mcq.passPercent,
    }
  }, [searchParams, system, mcq])
}

/** McqSkeleton — the layout-matched loading placeholder for the MCQ run
 *  (SKL-03/SKL-17): header row, progress strip, stem lines and option rows
 *  with live-region semantics so the busy state is announced, not just
 *  painted as a bare "Loading" line. */
function McqSkeleton() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto max-w-3xl px-4 py-6 sm:px-6"
    >
      {/* the only readable text — every shimmer shape below is decorative */}
      <span className="sr-only">{t("common.loading")}</span>
      <Card aria-hidden>
        <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
          {/* header row: question counter + difficulty badge */}
          <div className="flex items-center justify-between">
            <SkeletonBlock className="h-3 w-24 rounded-full" />
            <SkeletonBlock className="h-3 w-16 rounded-full" delay={80} />
          </div>
          {/* progress strip */}
          <SkeletonBlock className="h-1.5 w-full rounded-full" delay={120} />
          {/* the stem */}
          <SkeletonText lines={2} lineHeight="1.1rem" className="pt-2" />
          {/* the four option rows */}
          <div className="grid gap-2 pt-1">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonBlock key={i} className="h-[3.25rem] rounded-xl" delay={200 + i * 90} />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

export function McqPage() {
  const { t, i18n } = useTranslation()
  const { system: raw } = useParams()
  const system = isQuizSystemId(raw ?? '') ? (raw as QuizSystemId) : 'skeletal'
  // the age gate: an age-sensitive deck redirects to the hub until an adult age is confirmed
  useAgeGateRedirect(systemAllowedByAge(system, useAgeGateStore.getState().age), '/quiz')
  const addResult = useProgressStore((s) => s.addResult)
  const recordQuestionEvent = useProgressStore((s) => s.recordQuestionEvent)
  const setMcqSettings = useQuizSettingsStore((s) => s.setMcq)
  const adaptiveOn = useQuizSettingsStore((s) => s.mcq.adaptive)
  const cfg = useRunConfig(system)

  const [items, setItems] = useState<RunItem[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [score, setScore] = useState(0)
  // the live streak counter — consecutive correct answers in this run
  const [streak, setStreak] = useState(0)
  const [bestStreak, setBestStreak] = useState(0)
  const [done, setDone] = useState(false)
  // the mastery-loop bookkeeping — one extra pass re-asks the wrong ones;
  // firstPassWrong remembers how many the FIRST pass got wrong so the final
  // score stays honest (the recovery pass never inflates it)
  const [masteryRound, setMasteryRound] = useState(false)
  const [firstPassWrong, setFirstPassWrong] = useState(0)
  const masteryRoundDone = useRef(false)
  // the deal seed — bumping it re-deals the same pool in a new order
  const [dealSeed, setDealSeed] = useState(1)
  // the countdown clock — 0 means untimed
  const [secondsLeft, setSecondsLeft] = useState(0)
  // SKL-03: a failed load flips this flag — the retryable error card below
  // re-runs the fetch by bumping the attempt counter
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // ——— the adaptive ladder (memory only: a run's band never persists) ———
  const adaptiveRef = useRef(InitialAdaptiveDifficultyState())
  const [adaptiveBand, setAdaptiveBand] = useState<1 | 2 | 3>(1)
  const adaptivePoolRef = useRef<AdaptiveEntry[]>([])
  const adaptiveUsedRef = useRef<Set<string>>(new Set())
  const adaptiveTargetRef = useRef(0)
  // the per-question clock — the event log's ms field + the ladder's speed input
  const questionStartRef = useRef(0)
  // ——— the Socratic hint ladder (per question, capped at three rungs) ———
  const [hints, setHints] = useState<string[]>([])
  const [hintStep, setHintStep] = useState(0)
  const hintUsedRef = useRef<Set<string>>(new Set())
  const hintQidRef = useRef<string | null>(null)
  // the loaded bundles' anatomy pools, keyed by system — the structure links
  // (question tags → atlas structures) read them for hints and event sids
  const structuresBySystemRef = useRef<Record<string, SystemStructure[]>>({})

  useEffect(() => {
    let alive = true
    // a fresh attempt always clears the failure flag and the stale run first
    setLoadFailed(false)
    setItems(null)
    setIdx(0)
    setScore(0)
    setStreak(0)
    setBestStreak(0)
    setDone(false)
    // a fresh deal restarts the ladder, the hint bookkeeping and the pools
    adaptiveRef.current = InitialAdaptiveDifficultyState()
    setAdaptiveBand(adaptiveRef.current.currentBand)
    adaptiveUsedRef.current = new Set()
    hintUsedRef.current = new Set()
    setHints([])
    setHintStep(0)
    Promise.all(cfg.systems.map((s) => loadSystem(s).catch(() => null)))
      .then((bundles) => {
        if (!alive) return
        // the content loader degrades a failed quiz fetch to an empty bank,
        // so an all-empty result means the content never arrived (SKL-03)
        const wrap = (q: Mcq, i: number) => ({ q, system: cfg.systems[i] ?? system })
        const merged = dedupeByStem(
          bundles.flatMap((b, i) => (b?.quiz.mcq ?? []).map((q) => wrap(q, i))),
          (it) => it.q.stem.en,
        )
        if (merged.length === 0) {
          setLoadFailed(true)
          return
        }
        // the bundles' anatomy pools ride along — the structure links and
        // the Socratic ladder read them per question
        const pools: Record<string, SystemStructure[]> = {}
        bundles.forEach((b, i) => {
          if (!b) return
          const sys = cfg.systems[i] ?? system
          pools[sys] = b.anatomy.structures.map((s) => ({ ...s, system: sys as SystemStructure["system"] }))
        })
        structuresBySystemRef.current = pools
        // the difficulty band and kind filters narrow the pool before the deal
        const passesFilters = (q: Mcq) =>
          filterByDifficulty([q], cfg.level).length > 0 && filterByKinds([q], cfg.kinds).length > 0
        let bank = merged.filter((it) => passesFilters(it.q))
        if (bank.length === 0) bank = merged
        const take = cfg.count === 'all' ? bank.length : Math.min(cfg.count, bank.length)
        if (adaptiveOn) {
          // ——— the adaptive deal: one question opens the run, every NEXT
          // question is drawn after the current answer moved the band, so
          // the run climbs (or descends) as it goes. The target count is
          // still honoured — the ladder only chooses WHICH questions. ———
          adaptivePoolRef.current = bank.map((entry) => ({ ...entry, difficulty: entry.q.difficulty }))
          adaptiveTargetRef.current = take
          const drawn = SelectAdaptiveMcqs(adaptivePoolRef.current, adaptiveRef.current, 1, 21 + dealSeed)
          const first = drawn.length > 0 ? drawn : pickMcqs(adaptivePoolRef.current, 1, 21 + dealSeed)
          for (const entry of first) adaptiveUsedRef.current.add(entry.q.id)
          setItems(first.map((entry) => toRunItem(entry, cfg.shuffleOptions, dealSeed)))
        } else {
          const dealt = pickMcqs(bank, take, 21 + dealSeed)
          setItems(dealt.map((entry) => toRunItem(entry, cfg.shuffleOptions, dealSeed)))
        }
        // the timer starts when the first question is dealt
        setSecondsLeft(cfg.timerMinutes > 0 ? cfg.timerMinutes * 60 : 0)
      })
      .catch(() => {
        // a rejected fetch (offline, 404, CORS) lands on the retryable card
        if (alive) setLoadFailed(true)
      })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, loadAttempt, cfg.systems.join(','), cfg.count, cfg.level, cfg.kinds.join(','), cfg.shuffleOptions, adaptiveOn, dealSeed])

  // every new question starts its own clock and clears the hint ladder —
  // the reveal-to-answer time feeds the event log's ms, the hints stay fresh
  useEffect(() => {
    const currentQid = items?.[idx]?.q.id ?? null
    questionStartRef.current = Date.now()
    hintQidRef.current = currentQid
    setHints([])
    setHintStep(0)
  }, [idx, items])

  // the countdown — an expired clock ends the run wherever it stands
  useEffect(() => {
    if (cfg.timerMinutes <= 0 || items == null || done) return
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id)
          setDone(true)
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [cfg.timerMinutes, items, done])

  const current = items?.[idx] ?? null
  const answered = current ? current.picked !== null : false
  // deferred feedback hides every verdict until the end-of-run review
  const revealNow = cfg.feedback === 'instant' && answered
  // the run's honest denominator — the adaptive run counts toward its dealt
  // TARGET (the ladder reveals the total up front even though questions are
  // drawn one at a time)
  const runTotal = adaptiveOn ? adaptiveTargetRef.current : items?.length ?? 0

  // the atlas structure the current question is about (bank tags → the
  // anatomy pool) — the Socratic ladder builds from its card, and the event
  // log names it on every verdict it can resolve
  const currentStructure = useMemo(() => {
    if (!current) return null
    const structures = structuresBySystemRef.current[current.system] ?? []
    const sid = StructureLinksForQuestion(current.q, structures)[0]
    if (!sid) return null
    return structures.find((s) => s.id === sid) ?? null
  }, [current])

  const choose = (option: number) => {
    if (!current || current.picked !== null) return
    const ok = option === current.answer
    // the reveal-to-answer time — this verdict's event stamp + the adaptive
    // ladder's speed input
    const at = Date.now()
    const ms = Math.max(0, at - questionStartRef.current)
    // QUIZ-07: results always land in the composite grammar "<system>:<qid>"
    // — the progress page resolver splits exactly this shape
    addResult(`${current.system}:${current.q.id}`, ok)
    // the per-question event log: every verdict lands with its system, mode,
    // difficulty, timing and — when the tags resolved one — its structure
    recordQuestionEvent({
      qid: current.q.id,
      system: current.system,
      mode: 'mcq',
      sid: currentStructure?.id,
      correct: ok,
      ms,
      difficulty: current.q.difficulty,
      hintUsed: hintUsedRef.current.has(current.q.id) || undefined,
      at,
    })
    if (adaptiveOn) {
      // the ladder folds this answer in — the NEXT question is drawn from
      // the band this verdict earned
      adaptiveRef.current = RecordAdaptiveResult(adaptiveRef.current, ok, ms)
      setAdaptiveBand(adaptiveRef.current.currentBand)
    }
    if (ok) {
      setScore((s) => s + 1)
      setStreak((s) => {
        const next = s + 1
        setBestStreak((b) => Math.max(b, next))
        return next
      })
    } else {
      setStreak(0)
    }
    setItems((prev) => {
      if (!prev) return prev
      const copy = [...prev]
      copy[idx] = { ...copy[idx]!, picked: option }
      return copy
    })
  }

  const next = () => {
    if (!items) return
    // ——— the adaptive ladder's progressive deal: while the run is under its
    // target count, the NEXT question is drawn from the band the latest
    // answers earned (never one already served this run) ———
    if (adaptiveOn && items.length < adaptiveTargetRef.current) {
      const remaining = adaptivePoolRef.current.filter((it) => !adaptiveUsedRef.current.has(it.q.id))
      const drawn = SelectAdaptiveMcqs(remaining, adaptiveRef.current, 1, 21 + dealSeed + items.length)
      if (drawn.length > 0) {
        const entry = drawn[0]!
        adaptiveUsedRef.current.add(entry.q.id)
        setItems((prev) => (prev ? [...prev, toRunItem(entry, cfg.shuffleOptions, dealSeed)] : prev))
        setIdx((i) => i + 1)
        return
      }
    }
    if (idx + 1 >= items.length) {
      // ——— the mastery loop (the advanced studio setting): the run closes only
      // when every question has been answered right — any question this pass
      // got wrong (or skipped) re-joins the queue ONCE, re-shuffled, with a
      // round banner so the second pass reads as intentional, not as a bug.
      if (cfg.repeatWrong && !masteryRoundDone.current) {
        const redo = items.filter((it) => it.picked == null || it.picked !== it.answer)
        if (redo.length > 0) {
          masteryRoundDone.current = true
          setFirstPassWrong(redo.length)
          setItems((prev) => {
            if (!prev) return prev
            // a fresh deal of the SAME questions with a new option shuffle
            return [...prev, ...redo.map((it) => {
              const shuffled = cfg.shuffleOptions ? shuffleOptions(it.q, seedFromId(it.q.id, dealSeed + 41)) : null
              return {
                q: it.q,
                system: it.system,
                options: shuffled ? shuffled.options : it.q.options.en,
                answer: shuffled ? shuffled.answer : it.q.answer,
                picked: null,
              }
            })]
          })
          setMasteryRound(true)
          setIdx((i) => i + 1)
          return
        }
      }
      setDone(true)
      return
    }
    setIdx((i) => i + 1)
  }

  const restart = () => {
    // a fresh deal re-shuffles the same configured pool
    setDealSeed((s) => s + 1)
    setIdx(0)
    setScore(0)
    setStreak(0)
    setBestStreak(0)
    setDone(false)
    setMasteryRound(false)
    setFirstPassWrong(0)
    masteryRoundDone.current = false
    setSecondsLeft(cfg.timerMinutes > 0 ? cfg.timerMinutes * 60 : 0)
    setItems((prev) => {
      if (!prev) return prev
      return prev.map((it) => ({ ...it, picked: null }))
    })
  }

  const title = useMemo(() => t('quiz.mcq.title'), [t])

  /** Open the next rung of the Socratic ladder — the local three-question
   *  ladder always shows instantly; when an AI endpoint is configured its
   *  grounded hints swap in as soon as they arrive (the race is guarded by
   *  the question id, so a late reply never lands on the next question). */
  const showHint = () => {
    if (!current || currentStructure == null || current.picked != null || hintStep >= 3) return
    const qid = current.q.id
    hintUsedRef.current.add(qid)
    if (hints.length === 0) {
      setHints(SocraticHints(currentStructure))
      const cfgAi = loadLocalAiConfig()
      if (cfgAi != null) {
        void SocraticHintsAsync(currentStructure, current.q.stem.en, cfgAi).then((modelHints) => {
          if (hintQidRef.current === qid) setHints(modelHints)
        })
      }
    }
    setHintStep((s) => Math.min(3, s + 1))
  }

  /** The spoken round script (Task 10) — the stem, then every option by
   *  number ("1: …, 2: …"), so a voice-first student hears the whole
   *  question before answering. The app language's BCP-47 tag rides along
   *  as the lang hint; speech.ts's existing voice resolution picks the
   *  engine voice. */
  const roundScript = useMemo(() => {
    if (!current) return ''
    const spoken = current.options.map((opt, i) => `${i + 1}: ${opt}`)
    return `${current.q.stem.en} ${spoken.join('. ')}.`
  }, [current])

  // ——— the final, honest score (the mastery loop never inflates it) ———
  // first-pass items = the run's questions minus the re-asked recovery ones;
  // first-pass correct = those minus the ones the first pass got wrong.
  const finalTotal = masteryRound ? Math.max(1, items?.length ?? 0) - firstPassWrong : items?.length ?? 0
  const finalCorrect = masteryRound ? Math.max(0, finalTotal - firstPassWrong) : score
  const finalPct = finalTotal > 0 ? Math.round((finalCorrect / finalTotal) * 100) : 0
  // the pass-bar verdict — 0 keeps the summary verdict-free
  const passBar = cfg.passPercent > 0 ? finalPct >= cfg.passPercent : null

  // EXPORT: the full session report options — rebuilt whenever the run or
  // its answers change, so both exports (the true jsPDF file and the
  // standalone HTML) always mirror what the student just did.
  const reportOpts = useMemo<QuizReportOptions | null>(() => {
    if (!items) return null
    return {
      title: t('report.sessionTitle'),
      subtitle: `${t('quiz.mcq.title')} · ${cfg.systems.map((s) => s.replace(/-/g, ' ')).join(' + ')}`,
      dateLabel: new Date().toLocaleString(),
      // the report carries the honest FIRST-PASS score — the mastery loop's
      // recovery questions never inflate it
      scorePct: finalTotal === 0 ? 0 : (finalCorrect / finalTotal) * 100,
      correct: finalCorrect,
      total: finalTotal,
      questions: items.slice(0, masteryRound ? finalTotal : items.length).map((it) => ({
        question: it.q.stem.en,
        yourAnswer: it.picked != null ? (it.options[it.picked] ?? '—') : '—',
        correctAnswer: it.options[it.answer] ?? '—',
        verdict: it.picked == null ? 'skipped' : it.picked === it.answer ? 'correct' : 'wrong',
      })),
      texts: reportTexts(t),
      // PDF-T: the paper's English twin for non-Latin locales
      textsEn: reportTexts(tEn),
    }
  }, [items, finalCorrect, finalTotal, masteryRound, cfg.systems, t])
  const reportHtml = useMemo(() => (reportOpts ? buildQuizReportHTML(reportOpts) : null), [reportOpts])

  // QUIZ-PAPER: the MCQ run prints as a purpose-built WORKSHEET — every
  // dealt question as a numbered stem with its lettered options and the
  // fresh-page answer key — not a clone of the live run (the old clone
  // printed stripped button rows without their A/B/C/D letters). Sits
  // BEFORE the failed-load early return so the hook order never changes.
  usePrintScope(
    () =>
      items != null && items.length > 0
        ? buildPaperQuizElement({
            instructions: t('quiz.paper.instructions'),
            keyLabel: t('quiz.paper.key'),
            items: items.map((it) => ({
              stem: it.q.stem.en,
              options: it.options,
              answer: `${String.fromCharCode(65 + it.answer)} — ${it.options[it.answer] ?? ''}`,
            })),
          })
        : null,
    `${title} · ${
      cfg.systems.length === 1
        ? systemLabel(cfg.systems[0]!)
        : t('quiz.studio.mixedRun', { count: cfg.systems.length })
    }`,
    t('quiz.subtitle'),
  )


  if (loadFailed) {
    // SKL-03: the retryable error card — a failed (or empty) deck load must
    // never strand the student on an eternal plain-text "Loading" line
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <QuizLoadError onRetry={() => setLoadAttempt((a) => a + 1)} />
      </section>
    )
  }

  if (!items || !current) {
    // SKL-03/SKL-17: a layout-matched skeleton with live-region semantics
    return <McqSkeleton />
  }

  const timerBadge =
    cfg.timerMinutes > 0 ? (
      <Badge variant={secondsLeft < 60 ? 'accent' : 'default'}>
        <Timer className="mr-1 size-3.5" aria-hidden />
        {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
      </Badge>
    ) : null

  return (
    <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div data-print-hide className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">
          {title}{' '}
          <span className="capitalize text-primary">
            {cfg.systems.length === 1 ? systemLabel(cfg.systems[0]!) : t('quiz.studio.mixedRun', { count: cfg.systems.length })}
          </span>
        </h1>
        <div className="flex items-center gap-2">
          {/* PAGE-PRINT-01: the run prints (→ Save as PDF) — the quiz
              session's cards read on paper too */}
          <PagePrintButton />
          {/* the adaptive-difficulty toggle — the studio's dynamic band
              ladder; flipping it re-deals the run under the new mode */}
          <label
            className="inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-[0.6875rem] font-black text-ink-soft transition-colors hover:border-primary"
            title={t('quiz.studio.adaptiveHint')}
          >
            <input
              type="checkbox"
              className="size-3 cursor-pointer accent-[var(--primary)]"
              checked={adaptiveOn}
              onChange={(e) => setMcqSettings({ adaptive: e.target.checked })}
              aria-label={t('quiz.studio.adaptive')}
              data-testid="mcq-adaptive-toggle"
            />
            <Zap className={cn('size-3.5', adaptiveOn && 'text-primary')} aria-hidden />
            {t('quiz.studio.adaptive')}
          </label>
          <Badge>
            {t('quiz.score')} {score}/{adaptiveOn ? runTotal : items.length}
          </Badge>
          {timerBadge}
          {adaptiveOn && !done && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-soft/50 px-2 py-0.5 text-[0.6875rem] font-black text-primary"
              data-testid="mcq-adaptive-band"
            >
              <Zap className="size-3" aria-hidden />
              {t('quiz.mcq.adaptiveBand', { band: adaptiveBand })}
            </span>
          )}
          {streak >= 2 && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-amber/50 bg-amber-soft px-2 py-0.5 text-[0.6875rem] font-black text-amber"
              data-testid="mcq-streak-chip"
              title={t('quiz.streakHint', { best: bestStreak })}
            >
              <Flame className="size-3" aria-hidden />
              {t('quiz.streak', { count: streak })}
            </span>
          )}
          <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
            {t('quiz.hub')}
          </Link>
        </div>
      </div>

      {/* the mastery round banner — while the recovery pass runs */}
      {!done && masteryRound && (
        <p className="mb-3 flex items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary-soft/50 px-3 py-2 text-xs font-bold text-primary">
          <FlaskConical className="size-3.5" aria-hidden />
          {t('quiz.studio.masteryRound')} · {t('quiz.studio.masteryIntro')}
        </p>
      )}

      {done ? (
        <div className="grid gap-4">
          <Card>
            <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
              <p className="text-5xl font-black text-primary">{finalPct}%</p>
              <p className="text-ink-soft">
                {t('quiz.mcq.finalScore', { score: finalCorrect, total: finalTotal })}
              </p>
              {/* the mastery round note — the recovery pass that just ran */}
              {masteryRound && (
                <p className="mb-0 rounded-xl border border-primary/40 bg-primary-soft/50 px-3 py-2 text-xs font-bold text-primary">
                  {t('quiz.studio.masteryRound')} · {t('quiz.studio.masteryIntro')}
                </p>
              )}
              {/* the pass-bar verdict — only when a bar is configured */}
              {passBar != null && (
                <p
                  className={cn(
                    'mb-0 inline-flex items-center justify-center gap-1.5 self-center rounded-full border px-3 py-1.5 text-xs font-black',
                    passBar
                      ? 'border-correct/50 bg-correct/10 text-correct'
                      : 'border-wrong/50 bg-wrong/10 text-wrong',
                  )}
                >
                  {passBar ? <CheckCircle2 className="size-4" aria-hidden /> : <XCircle className="size-4" aria-hidden />}
                  {passBar
                    ? `${t('quiz.studio.passed')} · ${cfg.passPercent}%`
                    : `${t('quiz.studio.failedBar')} · ${cfg.passPercent}%`}
                </p>
              )}
              <div className="flex justify-center gap-3">
                <Tip label={t('quiz.again')} hint={t('quiz.mcq.restartHint')}>
                  <Button onClick={restart}>
                    <RotateCcw className="size-4" />
                    {t('quiz.again')}
                  </Button>
                </Tip>
                <Link
                  to={`/quiz/id3d/${cfg.systems[0]}`}
                  className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
                >
                  {t('quiz.try3d')}
                </Link>
              </div>
              {/* EXPORT: the graded session as a real PDF file (jsPDF —
                  system breakdown, question review, timestamps) or a
                  standalone HTML file. */}
              <div className="flex flex-wrap justify-center gap-2">
                <Tip label={t('export.pdf')} hint={t('export.hint')}>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (!reportOpts) return
                      void exportQuizReportPdfSafe(
                        reportOpts,
                        reportHtml,
                        reportFilename(`Quiz_MCQ_${cfg.systems[0]}`, 'pdf'),
                        exportReportPDF,
                      )
                    }}
                  >
                    <FileText className="size-4" />
                    {t('export.pdf')}
                  </Button>
                </Tip>
                <Tip label={t('export.html')} hint={t('export.htmlHint')}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (reportHtml) exportReportHTMLFile(reportHtml, reportFilename(`Quiz_MCQ_${cfg.systems[0]}`, 'html'))
                    }}
                  >
                    <Download className="size-4" />
                    {t('export.html')}
                  </Button>
                </Tip>
              </div>
            </CardContent>
          </Card>
          {/* the end-of-run review — every question with your pick, the key
              and the teaching explanation (when explanations are on) */}
          <Card>
            <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
              <p className="text-sm font-black uppercase tracking-wider text-ink-faint">{t('quiz.review.title')}</p>
              <ul className="grid gap-3">
                {items.map((it, i) => {
                  const ok = it.picked === it.answer
                  return (
                    <li key={it.q.id} className="grid gap-1.5 rounded-xl border border-line bg-surface-2/40 p-3">
                      <div className="flex items-start gap-2">
                        <span
                          className={cn(
                            'mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[0.625rem] font-black text-white',
                            it.picked == null ? 'bg-ink-faint' : ok ? 'bg-correct' : 'bg-wrong',
                          )}
                          aria-hidden
                        >
                          {it.picked == null ? '–' : ok ? '✓' : '✗'}
                        </span>
                        <p className="min-w-0 text-sm font-bold leading-snug">
                          {i + 1}. {it.q.stem.en}
                        </p>
                      </div>
                      <p className="pl-7 text-xs text-ink-soft">
                        {t('quiz.review.yourAnswer')}:{' '}
                        <span className={cn('font-bold', it.picked != null && ok ? 'text-correct' : it.picked != null ? 'text-wrong' : 'text-ink-faint')}>
                          {it.picked != null ? it.options[it.picked] : t('quiz.review.skipped')}
                        </span>
                        {!ok && (
                          <>
                            {' · '}
                            {t('quiz.review.correctAnswer')}: <span className="font-bold text-correct">{it.options[it.answer]}</span>
                          </>
                        )}
                      </p>
                      {cfg.showExplanations && (
                        <p className="pl-7 text-xs leading-relaxed text-ink-soft">{it.q.explanation.en}</p>
                      )}
                    </li>
                  )
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
              <span>
                {t('quiz.question')} {idx + 1}/{runTotal}
              </span>
              <span className="flex items-center gap-2">
                {KIND_META[current.q.kind ?? 'mcq'] && (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide ${KIND_META[current.q.kind ?? 'mcq']!.tone}`}
                  >
                    {(() => {
                      const Meta = KIND_META[current.q.kind ?? 'mcq']!
                      return <><Meta.Icon className="size-3" />{t(Meta.key)}</>
                    })()}
                  </span>
                )}
                <span>
                  {t('quiz.difficulty')} {current.q.difficulty}/3
                </span>
              </span>
            </div>
            {/* the HUD progress stepper — one segment per question: neutral
                ahead, emerald when answered correct, rose when wrong, primary
                under the live cursor; skip-proof state from the run itself */}
            <div className="flex items-center gap-1" role="progressbar" aria-label={t('quiz.progressLabel')} aria-valuenow={idx + 1} aria-valuemin={1} aria-valuemax={runTotal} data-testid="mcq-stepper">
              {items.map((it, i) => {
                const state =
                  it.picked == null
                    ? i === idx ? 'cursor' : 'todo'
                    : it.picked === it.answer ? 'correct' : 'wrong'
                return (
                  <span
                    key={i}
                    title={`${t('quiz.question')} ${i + 1}`}
                    className={cn(
                      'h-1.5 flex-1 rounded-full transition-colors',
                      state === 'todo' && 'bg-line',
                      state === 'cursor' && 'bg-primary',
                      state === 'correct' && 'bg-correct',
                      state === 'wrong' && 'bg-wrong',
                    )}
                  />
                )
              })}
            </div>
            <Progress value={((idx + (answered ? 1 : 0)) / Math.max(1, runTotal)) * 100} className="sr-only" aria-hidden />
            <div className="flex items-start justify-between gap-2 pt-2">
              <p className="min-w-0 text-lg font-bold leading-snug">{current.q.stem.en}</p>
              <span className="flex shrink-0 items-center gap-1">
                {/* the Socratic hint ladder — a subtle lightbulb that cycles
                    the three question-shaped rungs (always available for any
                    question whose bank tags resolve to an atlas structure) */}
                {currentStructure != null && current.picked == null && (
                  <Tip
                    label={hintStep >= 3 ? t('quiz.mcq.hintDone') : hintStep === 0 ? t('quiz.mcq.hintLabel') : t('quiz.mcq.hintMore')}
                    hint={t('quiz.mcq.hintTitle')}
                  >
                    <button
                      type="button"
                      onClick={showHint}
                      disabled={hintStep >= 3}
                      aria-label={hintStep >= 3 ? t('quiz.mcq.hintDone') : `${t('quiz.mcq.hintLabel')} — ${t('quiz.mcq.hintOf', { n: Math.min(3, hintStep + 1) })}`}
                      data-testid="mcq-hint-button"
                      className={cn(
                        'grid size-8 place-items-center rounded-lg border transition-colors',
                        hintStep > 0
                          ? 'border-primary/50 bg-primary-soft text-primary'
                          : 'border-line bg-surface text-ink-faint hover:border-primary hover:text-primary',
                      )}
                    >
                      <Lightbulb className="size-4" aria-hidden />
                    </button>
                  </Tip>
                )}
                <SpeakButton
                  id={`mcq-stem-${current.q.id}`}
                  text={current.q.stem.en}
                  label={t('common.readQuestion')}
                  size="sm"
                  className="-mt-0.5"
                />
                {/* the full spoken round — stem plus numbered options (Task 10) */}
                <SpeakButton
                  id={`mcq-round-${current.q.id}`}
                  text={roundScript}
                  label={t('quiz.speakRound')}
                  lang={speechLangTag(i18n.language)}
                  size="sm"
                  className="-mt-0.5"
                />
              </span>
            </div>
            {/* the hint callout — every opened rung stacks beneath the stem,
                announced politely as it grows; capped at three */}
            {hintStep > 0 && hints.length > 0 && (
              <div
                className="grid gap-1.5 rounded-xl border border-primary/30 bg-primary-soft/40 p-3.5 text-sm leading-relaxed text-ink"
                role="status"
                aria-live="polite"
                data-testid="mcq-hint-callout"
              >
                <span className="text-[0.625rem] font-black uppercase tracking-wider text-primary">
                  {t('quiz.mcq.hintTitle')} · {t('quiz.mcq.hintOf', { n: hintStep })}
                </span>
                {hints.slice(0, hintStep).map((hint, i) => (
                  <span key={i} className="flex items-start gap-2">
                    <span className="grid size-4 shrink-0 translate-y-0.5 place-items-center rounded-full bg-primary/15 text-[0.5625rem] font-black text-primary" aria-hidden>
                      {i + 1}
                    </span>
                    {hint}
                  </span>
                ))}
              </div>
            )}
            <ul className="grid gap-2">
              {current.options.map((opt, i) => {
                const isPicked = current.picked === i
                const isAnswer = current.answer === i
                const revealed = current.picked !== null
                return (
                  <li key={i}>
                    <button
                      disabled={revealed}
                      onClick={() => choose(i)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm font-medium transition-colors ${
                        revealed && revealNow
                          ? isAnswer
                            ? 'border-correct bg-correct-soft text-ink'
                            : isPicked
                              ? 'border-wrong bg-wrong-soft text-ink'
                              : 'border-line bg-surface text-ink-faint'
                          : revealed && isPicked
                            ? 'border-primary bg-primary-soft text-ink'
                            : 'border-line bg-surface hover:border-primary hover:bg-surface-2'
                      }`}
                    >
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-lg text-sm font-black ${
                          revealed && revealNow && isAnswer
                            ? 'bg-correct text-white'
                            : revealed && revealNow && isPicked
                              ? 'bg-wrong text-white'
                              : revealed && isPicked
                                ? 'bg-primary text-white'
                                : 'bg-bg-soft text-ink-soft'
                        }`}
                      >
                        {LETTERS[i]}
                      </span>
                      <span className="flex-1">{opt}</span>
                      {revealed && revealNow && isAnswer && <CheckCircle2 className="size-4 shrink-0 text-correct" />}
                      {revealed && revealNow && isPicked && !isAnswer && <XCircle className="size-4 shrink-0 text-wrong" />}
                    </button>
                  </li>
                )
              })}
            </ul>
            {revealNow && cfg.showExplanations && (
              <div
                className={`flex items-start gap-2 rounded-xl p-4 text-sm leading-relaxed ${current.picked === current.answer ? 'bg-correct-soft' : 'bg-wrong-soft'}`}
                role="status"
                aria-live="polite"
                data-testid="mcq-feedback"
              >
                <span className="min-w-0 flex-1">
                  <span className={`font-bold ${current.picked === current.answer ? 'text-correct' : 'text-wrong'}`}>
                    {current.picked === current.answer ? t('quiz.correctLabel') : t('quiz.wrongLabel')}{' '}
                  </span>
                  {current.q.explanation.en}
                </span>
                <SpeakButton
                  id={`mcq-why-${current.q.id}`}
                  text={current.q.explanation.en}
                  label={t('common.readAloud')}
                  size="sm"
                  className="-mt-1 shrink-0"
                />
              </div>
            )}
            <div className="flex justify-end">
              {answered ? (
                <Tip label={idx + 1 >= items.length ? t('quiz.finish') : t('common.next')} hint={t('quiz.mcq.blurb')}>
                  <Button onClick={next}>
                    {idx + 1 >= items.length ? t('quiz.finish') : t('common.next')}
                  </Button>
                </Tip>
              ) : (
                <span className="text-xs text-ink-faint">{t('quiz.pickOption')}</span>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  )
}
