import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { CheckCircle2, Download, FileText, MonitorOff, RotateCcw, Timer, XCircle } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { PagePrintButton } from '@/components/common/PagePrint'
import { usePrintScope } from '@/lib/printScope'
import { buildPaperQuizElement } from '@/lib/printQuiz'
import { Progress } from '@/components/ui/progress'
import { Viewer3D } from '@/components/common/Viewer3D'
import { SpeakButton } from '@/components/common/SpeakButton'
import { SkeletonBlock, SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { loadSystem, structureByIdGlobal } from '@/content/loader'
import { isSystemId, type SystemId } from '@/lib/utils'
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { webglSupported } from '@/lib/webgl'
import {
  buildQuizReportHTML,
  exportReportHTMLFile,
  exportReportPDF,
  reportFilename,
  reportTexts,
  type QuizReportOptions,
  type ReportQuestionRow,
} from '@/lib/report'
import { exportQuizReportPdfSafe } from '@/lib/reportPdf'
import { Tip } from '@/components/ui/tooltip'
import { loadModelManifest } from '@/three/loaders/bodyparts'
import { useProgressStore } from '@/stores/progress'
import { useQuizSettingsStore } from '@/stores/quizSettings'
import { shuffle } from '@/quiz-engine/scoring'
import { buildSystem } from '@/three/registry'
import type { SceneManager } from '@/three/scene/SceneManager'
import type { Structure } from '@/types/content'
import { QUIZ_CARD_BODY, QuizLoadError } from '@/features/quiz/QuizHubPage'
import { systemLabel } from '@/lib/systemLabel'
import { tEn } from '@/i18n'

/** One queue item — forward mode hunts the target; reverse mode names it. */
interface QuizItem {
  target: string
  latinHint: string
  /** reverse mode only: the target's name plus three same-system distractors */
  choices: { id: string; name: string }[]
  answerIdx: number
}

/** The composed 3D-ID run configuration — URL params over the persisted store. */
interface Id3dConfig {
  count: number
  reverse: boolean
  latinHint: boolean
  timerMinutes: number
}

/** Resolve the 3D-ID run configuration. */
function useId3dConfig(): Id3dConfig {
  const [searchParams] = useSearchParams()
  const id3d = useQuizSettingsStore((s) => s.id3d)
  return useMemo(() => {
    const countParam = searchParams.get('count')
    const timerParam = searchParams.get('timer')
    return {
      count: countParam != null && /^\d+$/.test(countParam) ? Math.max(3, Math.min(30, Number(countParam))) : id3d.count,
      reverse: searchParams.get('reverse') === '1' ? true : searchParams.get('reverse') === '0' ? false : id3d.reverse,
      latinHint: searchParams.get('latin') === '0' ? false : searchParams.get('latin') === '1' ? true : id3d.latinHint,
      timerMinutes: timerParam != null && /^\d+$/.test(timerParam) ? Number(timerParam) : id3d.timerMinutes,
    }
  }, [searchParams, id3d])
}

/** Build the run queue from a structure pool — reverse items carry name choices. */
function buildQueue(pool: Structure[], count: number, seed: number): QuizItem[] {
  const picked = shuffle(pool, seed).slice(0, Math.min(count, pool.length))
  return picked.map((s, i) => {
    // reverse mode: three distractors from the same system, never repeating the target
    const distractors = shuffle(
      pool.filter((x) => x.id !== s.id),
      seed + i + 7,
    ).slice(0, 3)
    const named = [{ id: s.id, name: s.name.en }, ...distractors.map((d) => ({ id: d.id, name: d.name.en }))]
    const order = shuffle(named, seed + i + 13)
    return {
      target: s.id,
      latinHint: s.latin.en,
      choices: order,
      answerIdx: order.findIndex((o) => o.id === s.id),
    }
  })
}

/** IdIn3dSkeleton — the layout-matched loading placeholder (SKL-10/SKL-17):
 *  the 3D stage footprint plus the question side card, with live-region
 *  semantics so the busy state is announced. */
function IdIn3dSkeleton() {
  const { t } = useTranslation()
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto max-w-7xl px-4 py-6 sm:px-6"
    >
      {/* the only readable text — every shimmer shape below is decorative */}
      <span className="sr-only">{t("common.loading")}</span>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        {/* the 3D stage */}
        <SkeletonBlock className="h-[440px] rounded-2xl lg:h-[560px]" />
        {/* the question side card */}
        <SkeletonCard rows={5} />
      </div>
    </div>
  )
}

export function IdIn3DPage() {
  const { t } = useTranslation()
  const { system: raw } = useParams()
  const system = isSystemId(raw ?? '') ? (raw as SystemId) : 'skeletal'
  // the age gate: an age-sensitive deck redirects to the hub until an adult age is confirmed
  useAgeGateRedirect(systemAllowedByAge(system, useAgeGateStore.getState().age), '/quiz')
  const mgr = useRef<SceneManager | null>(null)
  const addResult = useProgressStore((s) => s.addResult)
  const cfg = useId3dConfig()

  const [bundle, setBundle] = useState<Awaited<ReturnType<typeof loadSystem>>>(null)
  const [queue, setQueue] = useState<QuizItem[]>([])
  const [idx, setIdx] = useState(0)
  /** the clicked structure id, 'skipped' after a skip, or null while unanswered */
  const [picked, setPicked] = useState<string | null | 'skipped'>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  // the countdown clock — 0 means untimed
  const [secondsLeft, setSecondsLeft] = useState(0)
  // the session report log — one row per picked/skipped question, powering
  // the export on the completion card
  const [sessionLog, setSessionLog] = useState<ReportQuestionRow[]>([])
  // SKL-10: either load leg failing flips this flag — the retryable error
  // card re-runs the whole chain by bumping the attempt counter
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  /** QUIZ-03: the mesh-filtered pool the queue draws from, frozen for the
   *  whole session so restart reuses the same hasMesh filter as the
   *  initial build instead of dropping back to every structure */
  const poolRef = useRef<Structure[]>([])

  useEffect(() => {
    let alive = true
    // a fresh attempt always clears the failure flag and the stale run first
    setLoadFailed(false)
    setBundle(null)
    setQueue([])
    const load = async () => {
      // manifest leg: a failure degrades to "no manifest" (quiz everything)
      const manifest = await loadModelManifest().catch(() => null)
      if (!alive) return
      // system leg (SKL-10): a rejection maps to the retryable failure
      // state — it must not die unhandled between the two thens
      const b = await loadSystem(system).catch(() => null)
      if (!alive) return
      if (!b) {
        setLoadFailed(true)
        return
      }
      setBundle(b)
      // only quiz structures the 3D scene can actually show (real meshes,
      // or everything when the manifest is unavailable)
      const realSet = new Set(manifest?.systems[system]?.real ?? [])
      const meshPool = realSet.size
        ? b.anatomy.structures.filter((s) => realSet.has(s.id))
        : b.anatomy.structures
      // QUIZ-03: freeze the filtered pool for the whole session — restart
      // rebuilds from this pool, never from the unfiltered structure list
      poolRef.current = meshPool.length >= 4 ? meshPool : b.anatomy.structures
      if (poolRef.current.length === 0) {
        // an empty pool can never produce a queue — surface it as a failure
        setLoadFailed(true)
        return
      }
      setQueue(buildQueue(poolRef.current, cfg.count, 13))
      setSecondsLeft(cfg.timerMinutes > 0 ? cfg.timerMinutes * 60 : 0)
    }
    // any unexpected rejection in the chain lands on the retryable card
    void load().catch(() => {
      if (alive) setLoadFailed(true)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [system, loadAttempt])

  // the countdown — an expired clock ends the run wherever it stands
  useEffect(() => {
    if (cfg.timerMinutes <= 0 || queue.length === 0 || done) return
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
  }, [cfg.timerMinutes, queue.length, done])

  // reverse mode: keep the target pulsing while the question is open, so the
  // highlighted structure is always findable even after camera moves
  useEffect(() => {
    if (!cfg.reverse || done || queue.length === 0) return
    const current = queue[idx]
    if (!current) return
    const beat = () => mgr.current?.pulse(current.target, 900)
    beat()
    const id = window.setInterval(beat, 1800)
    return () => window.clearInterval(id)
  }, [cfg.reverse, idx, queue, done])

  const build = useMemo(() => () => buildSystem(system), [system])
  const nameOf = useCallback((sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid, [])

  const current = queue[idx] ?? null
  const correct = current ? picked === current.target : false
  const answered = picked !== null

  const logRow = (target: string, yourAnswer: string, verdict: 'correct' | 'wrong' | 'skipped') => {
    setSessionLog((prev) => [
      ...prev,
      {
        question: cfg.reverse
          ? t('quiz.id3d.namePrompt')
          : `${t('quiz.id3d.find')} ${nameOf(target)}`,
        yourAnswer,
        correctAnswer: nameOf(target),
        verdict,
      },
    ])
  }

  const onPick = (sid: string | null) => {
    if (!current || answered) return
    // background clicks (null) are ignored — only a real pick or the Skip
    // button resolves a question, so accidental empty-space clicks cannot
    // stack wrong answers anymore
    if (sid == null) return
    setPicked(sid)
    const ok = sid === current.target
    if (ok) setScore((s) => s + 1)
    addResult(current.target, ok)
    // the session report row for this question
    logRow(current.target, nameOf(sid), ok ? 'correct' : 'wrong')
    if (ok) {
      toast.success(t('quiz.id3d.correct'))
    } else {
      toast.error(t('quiz.id3d.wrong'))
      mgr.current?.flash(sid, 900)
    }
    mgr.current?.pulse(current.target, 700)
  }

  /** reverse mode: the student names the highlighted structure from choices. */
  const chooseName = (choiceId: string) => {
    if (!current || answered) return
    setPicked(choiceId)
    const ok = choiceId === current.target
    if (ok) setScore((s) => s + 1)
    addResult(current.target, ok)
    logRow(current.target, nameOf(choiceId), ok ? 'correct' : 'wrong')
    if (ok) {
      toast.success(t('quiz.id3d.correct'))
    } else {
      toast.error(t('quiz.id3d.wrong'))
      mgr.current?.flash(choiceId, 900)
    }
    mgr.current?.pulse(current.target, 700)
  }

  /** skip — resolves the question as wrong (once), reveals the answer and
   *  lets the run advance instead of silently re-asking the same item */
  const skip = () => {
    if (!current || answered) return
    setPicked('skipped')
    addResult(current.target, false)
    // the session report row — a skipped question with no pick recorded
    logRow(current.target, '—', 'skipped')
    toast.info(t('quiz.id3d.skipInfo'))
    mgr.current?.pulse(current.target, 700)
  }

  const next = () => {
    setPicked(null)
    if (idx + 1 >= queue.length) setDone(true)
    else setIdx((i) => i + 1)
  }

  const restart = () => {
    // QUIZ-03: rebuild from the frozen mesh-filtered pool — targets without
    // real meshes must not surface mid-run and force skip-polluted stats
    const pool = poolRef.current
    if (pool.length === 0) return
    setQueue(buildQueue(pool, cfg.count, Date.now() % 1000))
    setIdx(0)
    setPicked(null)
    setScore(0)
    setDone(false)
    setSessionLog([])
    setSecondsLeft(cfg.timerMinutes > 0 ? cfg.timerMinutes * 60 : 0)
  }

  // EXPORT: the graded 3D-ID session — score, grade letter and the
  // per-question log, rebuilt on every answer so it mirrors the run. The
  // options feed BOTH exports (the true jsPDF file + the HTML fallback).
  const reportOpts = useMemo<QuizReportOptions | null>(() => {
    if (sessionLog.length === 0) return null
    const correctCount = sessionLog.filter((r) => r.verdict === 'correct').length
    return {
      title: t('report.sessionTitle'),
      subtitle: `${t('quiz.id3d.title')} · ${system.replace(/-/g, ' ')}`,
      dateLabel: new Date().toLocaleString(),
      scorePct: (correctCount / sessionLog.length) * 100,
      correct: correctCount,
      total: sessionLog.length,
      questions: sessionLog,
      texts: reportTexts(t),
      // PDF-T: the paper's English twin for non-Latin locales
      textsEn: reportTexts(tEn),
    }
  }, [sessionLog, system, t])
  const reportHtml = useMemo(
    () => (reportOpts ? buildQuizReportHTML(reportOpts) : null),
    [reportOpts],
  )

  // QUIZ-PAPER: the 3D-ID session prints as a purpose-built WORKSHEET, not
  // a clone of the live stage (the old clone printed the WebGL viewport as
  // a blank box next to its answer card — "not good shaped"). Forward mode:
  // a locate-checklist (find the named structure, write where); reverse
  // mode: lettered name options with the fresh-page answer key. Sits
  // BEFORE the load/WebGL early returns so the hook order never changes.
  usePrintScope(
    () =>
      queue.length > 0
        ? buildPaperQuizElement({
            instructions: t('quiz.paper.instructions'),
            keyLabel: t('quiz.paper.key'),
            includeKey: cfg.reverse,
            items: queue.map((q) => {
              const name = nameOf(q.target)
              if (cfg.reverse) {
                return {
                  stem: t('quiz.id3d.paperName'),
                  meta: q.latinHint ? q.latinHint.split('(')[0] : undefined,
                  options: q.choices.map((c) => c.name),
                  answer: `${String.fromCharCode(65 + q.choices.findIndex((c) => c.id === q.target))} — ${name}`,
                }
              }
              return {
                stem: `${t('quiz.id3d.paperLocate')} ${name}`,
                meta: q.latinHint ? q.latinHint.split('(')[0] : undefined,
              }
            }),
          })
        : null,
    `${t('quiz.id3d.title')} · ${systemLabel(system)}`,
    t('quiz.subtitle'),
  )

  if (loadFailed) {
    // SKL-10: either load leg failing surfaces the retryable error card —
    // never an eternal plain-text "Loading" line
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <QuizLoadError onRetry={() => setLoadAttempt((a) => a + 1)} />
      </section>
    )
  }

  if (!bundle || queue.length === 0) {
    // SKL-10/SKL-17: a layout-matched skeleton with live-region semantics
    return <IdIn3dSkeleton />
  }

  // The 3D-ID quiz is the one feature that cannot run without WebGL —
  // point students at the MCQ mode instead of showing a dead viewport.
  if (!webglSupported()) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-surface-2">
              <MonitorOff className="size-7 text-primary" />
            </div>
            <h1 className="text-2xl font-black tracking-tight">{t('viewer.fallbackTitle')}</h1>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-soft">{t('viewer.id3dNotice')}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Link
                to={`/quiz/mcq/${system}`}
                className="inline-flex h-11 items-center rounded-xl bg-primary px-6 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
              >
                {t('viewer.id3dCta')}
              </Link>
              <Link
                to="/quiz"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong bg-surface px-6 text-sm font-semibold transition-colors hover:bg-surface-2"
              >
                {t('quiz.hub')}
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    )
  }

  const targetName = current ? structureByIdGlobal(current.target)?.structure.name.en ?? current.target : ''
  const targetLatin = current?.latinHint ?? ''

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div data-print-hide className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">
          {t('quiz.id3d.title')} <span className="capitalize text-primary">{systemLabel(system)}</span>
          {cfg.reverse && (
            <span className="ml-2 rounded-full border border-primary/30 bg-primary-soft/50 px-2 py-0.5 align-middle text-[0.625rem] font-bold uppercase tracking-wide text-primary">
              {t('quiz.studio.nameMode')}
            </span>
          )}
        </h1>
        <div className="flex items-center gap-2">
          {/* PAGE-PRINT-01: the 3D-ID round prints (→ Save as PDF) — every
              session artifact rides the same print affordance */}
          <PagePrintButton />
          <Badge>
            {t('quiz.score')} {score}/{queue.length}
          </Badge>
          {cfg.timerMinutes > 0 && (
            <Badge variant={secondsLeft < 60 ? 'accent' : 'default'}>
              <Timer className="mr-1 size-3.5" aria-hidden />
              {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
            </Badge>
          )}
          <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
            {t('quiz.hub')}
          </Link>
        </div>
      </div>

      {done ? (
        <Card className="mx-auto max-w-lg">
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <p className="text-5xl font-black text-primary">
              {Math.round((score / queue.length) * 100)}%
            </p>
            <p className="text-ink-soft">
              {t('quiz.id3d.finalScore', { score, total: queue.length })}
            </p>
            <div className="flex justify-center gap-3">
              <Tip label={t('quiz.again')} hint={t('quiz.id3d.blurb')}>
                <Button onClick={restart}>
                  <RotateCcw className="size-4" />
                  {t('quiz.again')}
                </Button>
              </Tip>
              <Link
                to="/quiz"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
              >
                {t('quiz.hub')}
              </Link>
            </div>
            {/* EXPORT: the graded session as a print-ready PDF (via the
                browser's print dialog) or a standalone HTML file. */}
            {reportHtml && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  title={t('export.hint')}
                  onClick={() => {
                    if (!reportOpts) return
                    void exportQuizReportPdfSafe(
                      reportOpts,
                      reportHtml,
                      reportFilename(`Quiz_Id3D_${system}`, 'pdf'),
                      exportReportPDF,
                    )
                  }}
                >
                  <FileText className="size-4" />
                  {t('export.pdf')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => exportReportHTMLFile(reportHtml, reportFilename(`Quiz_Id3D_${system}`, 'html'))}
                >
                  <Download className="size-4" />
                  {t('export.html')}
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="relative h-[440px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card lg:h-[560px]">
            <Viewer3D
              build={build}
              onPick={cfg.reverse ? undefined : onPick}
              onReady={(m) => {
                mgr.current = m
              }}
              nameOf={nameOf}
              realFor={system}
              // LABEL LEAK FIX: pins/hover names would reveal the answer the
              // student is hunting — force labels off regardless of the
              // shared viewer-store toggle left on by the atlas.
              labels={false}
            />
          </div>
          <div className="grid content-start gap-4">
            <Card>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                  <span>
                    {t('quiz.question')} {idx + 1}/{queue.length}
                  </span>
                  <span>{cfg.reverse ? t('quiz.id3d.nameTapHint') : t('quiz.id3d.tapHint')}</span>
                </div>
                <Progress value={((idx + (answered ? 1 : 0)) / queue.length) * 100} />
                {cfg.reverse ? (
                  /* reverse mode: name the pulsing structure */
                  <>
                    <p className="pt-2 text-xl font-black leading-tight">{t('quiz.id3d.namePrompt')}</p>
                    {!answered && (
                      <p className="text-sm italic text-ink-faint">{t('quiz.id3d.nameHint')}</p>
                    )}
                    <ul className="grid gap-2">
                      {current.choices.map((c, i) => {
                        const isPicked = picked === c.id
                        const isAnswer = c.id === current.target
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              disabled={answered}
                              onClick={() => chooseName(c.id)}
                              className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm font-medium transition-colors ${
                                answered
                                  ? isAnswer
                                    ? 'border-correct bg-correct-soft text-ink'
                                    : isPicked
                                      ? 'border-wrong bg-wrong-soft text-ink'
                                      : 'border-line text-ink-faint'
                                  : 'border-line bg-surface hover:border-primary hover:bg-surface-2'
                              }`}
                            >
                              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-bg-soft text-xs font-black text-ink-soft">
                                {['A', 'B', 'C', 'D'][i]}
                              </span>
                              <span className="flex-1">{c.name}</span>
                              {answered && isAnswer && <CheckCircle2 className="size-4 shrink-0 text-correct" />}
                              {answered && isPicked && !isAnswer && <XCircle className="size-4 shrink-0 text-wrong" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                ) : (
                  /* forward mode: find the named structure on the model */
                  <>
                    <p className="pt-2 text-xl font-black leading-tight">
                      {t('quiz.id3d.find')}{' '}
                      <span className="text-primary">
                        {answered ? targetName : t('quiz.id3d.hidden')}
                      </span>
                    </p>
                    {!answered && cfg.latinHint && (
                      <p className="text-sm italic text-ink-faint">
                        {t('quiz.id3d.latinHint')}: {targetLatin.split('(')[0]}
                      </p>
                    )}
                  </>
                )}
                {answered && (
                  <div
                    className={`flex items-start gap-2 rounded-xl p-3 text-sm ${
                      correct ? 'bg-primary-soft text-primary' : 'bg-accent-soft text-accent'
                    }`}
                  >
                    {correct ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      {correct
                        ? t('quiz.id3d.wasCorrect')
                        : t('quiz.id3d.answerWas', { name: targetName })}
                    </span>
                    <SpeakButton
                      id={`id3d-${current.target}`}
                      text={`${targetName}. ${targetLatin}`}
                      label={t('atlas.pronounce')}
                      size="sm"
                      className="-mt-0.5 shrink-0"
                    />
                  </div>
                )}
                <div className="flex gap-2 pt-1">
                  {answered ? (
                    <Tip label={idx + 1 >= queue.length ? t('quiz.finish') : t('common.next')} hint={t('quiz.id3d.blurb')}>
                      <Button onClick={next}>
                        {idx + 1 >= queue.length ? t('quiz.finish') : t('common.next')}
                      </Button>
                    </Tip>
                  ) : (
                    <Tip label={t('quiz.id3d.skip')} hint={t('quiz.id3d.blurb')}>
                      <Button
                        variant="ghost"
                        onClick={skip}
                        className="text-ink-faint"
                        aria-label={t('quiz.id3d.skip')}
                      >
                        {t('quiz.id3d.skip')}
                      </Button>
                    </Tip>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </section>
  )
}
