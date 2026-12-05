import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Download, FileText, Infinity as InfinityIcon, Timer } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Viewer3D } from '@/components/common/Viewer3D'
import { SpeakButton } from '@/components/common/SpeakButton'
import { SkeletonText } from '@/components/common/skeleton/SkeletonLoader'
import { loadSystem, structureByIdGlobal } from '@/content/loader'
import { isSystemId, type SystemId } from '@/lib/utils'
import { useProgressStore } from '@/stores/progress'
import { useQuizSettingsStore } from '@/stores/quizSettings'
import { aggregateExam, buildCustomBlueprint, findBlueprint, pickMcqs, shuffle, type Blueprint } from '@/quiz-engine/scoring'
import { buildQuizReportHTML, exportReportHTMLFile, exportReportPDF, reportFilename, reportTexts, type QuizReportOptions, type ReportQuestionRow, type ReportSystemRow } from '@/lib/report'
import { exportQuizReportPdfSafe } from '@/lib/reportPdf'
import { buildSystem } from '@/three/registry'
import type { SceneManager } from '@/three/scene/SceneManager'
import type { Mcq } from '@/types/content'
import { QUIZ_CARD_BODY, QuizLoadError } from '@/features/quiz/QuizHubPage'
import { systemLabel } from '@/lib/systemLabel'
import { tEn } from '@/i18n'

type Phase = 'intro' | 'running' | 'results'

interface ExamItem {
  kind: 'mcq' | 'id3d'
  // exam blueprints may draw from the quiz-only 'general' deck as well
  system: SystemId | 'general'
  label: string
  q?: Mcq
  target?: string
  picked: string | number | null
}


export function ExamPage() {
  const { t } = useTranslation()
  const { blueprint: rawBp } = useParams()
  const [searchParams] = useSearchParams()
  const examSettings = useQuizSettingsStore((s) => s.exam)
  // the 'custom' id composes a blueprint from the quiz studio's exam settings
  const customBlueprint = useMemo(
    () =>
      buildCustomBlueprint(
        examSettings.systems.length > 0 ? examSettings.systems : ['skeletal'],
        examSettings.perSystem,
        examSettings.id3dCount,
        examSettings.minutes,
      ),
    [examSettings],
  )
  const bp: Blueprint | undefined =
    rawBp === 'custom' ? customBlueprint : findBlueprint(rawBp ?? '') ?? findBlueprint('full-mock')
  // the timed toggle: any exam can run untimed (?untimed=1 or the studio toggle)
  const timed = searchParams.get('untimed') === '1' ? false : rawBp === 'custom' ? examSettings.timed : true
  const recordExam = useProgressStore((s) => s.recordExam)
  const addResult = useProgressStore((s) => s.addResult)
  const touchStudy = useProgressStore((s) => s.touchStudy)
  const mgr = useRef<SceneManager | null>(null)

  const [phase, setPhase] = useState<Phase>('intro')
  const [items, setItems] = useState<ExamItem[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [record, setRecord] = useState<ReturnType<typeof aggregateExam> | null>(null)
  // SKL-11: a failed section load flips this flag — the retryable error card
  // re-runs the blueprint build by bumping the attempt counter
  const [loadFailed, setLoadFailed] = useState(false)
  const [buildAttempt, setBuildAttempt] = useState(0)

  useEffect(() => {
    if (!bp) return
    let alive = true
    const sections = bp.sections
    // a fresh build always clears the failure flag and the stale items first
    setLoadFailed(false)
    setItems(null)
    Promise.all(
      sections.map(async (sec) => ({ sec, b: await loadSystem(sec.system) })),
    )
      .then((loaded) => {
        if (!alive) return
        const out: ExamItem[] = []
        for (const { sec, b } of loaded) {
          if (!b) continue
          if (sec.kind === 'mcq') {
            for (const q of pickMcqs(b.quiz.mcq, sec.count, 33)) {
              out.push({ kind: 'mcq', system: sec.system, label: q.stem.en.slice(0, 60), q, picked: null })
            }
          } else {
            for (const s of shuffle(b.anatomy.structures, 44).slice(0, sec.count)) {
              out.push({ kind: 'id3d', system: sec.system, label: s.name.en, target: s.id, picked: null })
            }
          }
        }
        // SKL-11: a blueprint that produced zero items never loaded — surface
        // a retryable failure instead of a silently dead start button
        if (out.length === 0) {
          setLoadFailed(true)
          return
        }
        // interleave-ish: keep order but shuffle blocks lightly
        setItems(shuffle(out, 55))
      })
      .catch(() => {
        // a rejected section fetch lands on the retryable error card
        if (alive) setLoadFailed(true)
      })
    return () => {
      alive = false
    }
  }, [bp, buildAttempt])

  const finish = useCallback(() => {
    setItems((prev) => {
      if (!prev) return prev
      const sectionsAgg = new Map<string, { correct: number; total: number }>()
      for (const it of prev) {
        const agg = sectionsAgg.get(it.system) ?? { correct: 0, total: 0 }
        agg.total += 1
        const ok = it.q ? it.picked === it.q.answer : it.picked === it.target
        if (ok) agg.correct += 1
        sectionsAgg.set(it.system, agg)
      }
      const rec = aggregateExam(
        bp?.id ?? 'exam',
        Array.from(sectionsAgg.entries()).map(([system, a]) => ({ system, ...a })),
      )
      setRecord(rec)
      recordExam(rec)
      touchStudy()
      return prev
    })
    setPhase('results')
  }, [bp, recordExam, touchStudy])

  // countdown — an untimed exam simply never starts the clock
  useEffect(() => {
    if (phase !== 'running' || !bp || !timed) return
    const id = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id)
          finish()
          return 0
        }
        return s - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [phase, bp, finish, timed])

  const current = items?.[idx] ?? null
  const answered = current ? current.picked !== null : false


  const answer = (val: string | number) => {
    if (!current || answered) return
    const ok = current.q ? val === current.q.answer : val === current.target
    // QUIZ-07: mcq legs record in the composite grammar "<system>:<qid>";
    // id3d legs record the plain structure id
    addResult(current.q ? `${current.system}:${current.q.id}` : (current.target ?? ''), ok)
    if (current.target && !ok && typeof val === 'string' && val) mgr.current?.flash(val, 800)
    if (current.target) mgr.current?.pulse(current.target, 600)
    setItems((prev) => {
      if (!prev) return prev
      const copy = [...prev]
      copy[idx] = { ...copy[idx]!, picked: val }
      return copy
    })
  }

  const next = () => {
    if (!items) return
    if (idx + 1 >= items.length) finish()
    else setIdx((i) => i + 1)
  }

  const start = () => {
    if (!bp || !items) return
    // QUIZ-02: belt-and-braces deep reset — every item starts unanswered,
    // so nothing from a previous attempt can leak into this run
    setItems(items.map((it) => ({ ...it, picked: null })))
    setSecondsLeft(timed ? bp.minutes * 60 : 0)
    setIdx(0)
    setRecord(null)
    setPhase('running')
  }

  /** QUIZ-02: a retake deep-resets — the blueprint is rebuilt from scratch
   *  (bumping buildAttempt re-runs the load effect into a fresh items array)
   *  and the clock/index/record state is cleared, so the retake can never
   *  page through pre-answered questions or record a duplicate score. */
  const retake = () => {
    setBuildAttempt((a) => a + 1)
    setItems(null)
    setIdx(0)
    setSecondsLeft(0)
    setRecord(null)
    setPhase('intro')
  }

  const nameOf = useCallback((sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid, [])
  const id3dScene = useMemo(() => {
    if (!current?.target) return null
    // the quiz-only 'general' deck has no 3D scene; only real systems build one
    const sys = current.system
    if (!isSystemId(sys)) return null
    return () => buildSystem(sys)
  }, [current?.target, current?.system])

  // EXPORT: the graded exam report — question rows from the item list, the
  // per-system table from the official aggregate, rebuilt on every finish.
  const reportOpts = useMemo<QuizReportOptions | null>(() => {
    if (!record || !items) return null
    const questions: ReportQuestionRow[] = items.map((it) => {
      if (it.q) {
        return {
          question: it.q.stem.en,
          yourAnswer: typeof it.picked === 'number' ? (it.q.options.en[it.picked] ?? '—') : '—',
          correctAnswer: it.q.options.en[it.q.answer] ?? '—',
          verdict: it.picked == null ? 'skipped' : it.picked === it.q.answer ? 'correct' : 'wrong',
        }
      }
      // id3d legs: the prompt is the target, the answer is its live name.
      const targetName = it.target ? (structureByIdGlobal(it.target)?.structure.name.en ?? it.target) : '—'
      const yourName =
        typeof it.picked === 'string' && it.picked !== ''
          ? (structureByIdGlobal(it.picked)?.structure.name.en ?? it.picked)
          : '—'
      return {
        question: `${t('quiz.id3d.find')} ${targetName}`,
        yourAnswer: yourName,
        correctAnswer: targetName,
        verdict: it.picked == null || it.picked === '' ? 'skipped' : it.picked === it.target ? 'correct' : 'wrong',
      }
    })
    const systems: ReportSystemRow[] = Object.entries(record.perSystem).map(([sys, r]) => ({
      system: systemLabel(sys),
      correct: r.correct,
      total: r.total,
    }))
    return {
      title: t('report.sessionTitle'),
      subtitle: `${t('quiz.exam.title')} · ${bp ? t(`quiz.blueprint.${bp.id}.title`, { defaultValue: bp.title.en }) : ''}`,
      dateLabel: new Date().toLocaleString(),
      scorePct: record.scorePct,
      correct: record.correct,
      total: record.total,
      systems,
      questions,
      texts: reportTexts(t),
      // PDF-T: the paper's English twin for non-Latin locales
      textsEn: reportTexts(tEn),
    }
  }, [record, items, bp, t])
  const reportHtml = useMemo(
    () => (reportOpts ? buildQuizReportHTML(reportOpts) : null),
    [reportOpts],
  )

  if (!bp) {
    // an unknown blueprint id — an alert, not a bare text line
    return (
      <div className="p-16 text-center text-ink-soft" role="alert">
        {t('common.error')}
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">
          {t('quiz.exam.title')}{' '}
          <span className="text-primary">{t(`quiz.blueprint.${bp.id}.title`, { defaultValue: bp.title.en })}</span>
        </h1>
        <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
          {t('quiz.hub')}
        </Link>
      </div>

      {phase === 'intro' && (
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
            <p className="text-ink-soft">{t(`quiz.blueprint.${bp.id}.blurb`, { defaultValue: bp.blurb.en })}</p>
            {loadFailed ? (
              // SKL-11: a failed blueprint load surfaces a retryable card —
              // and the start button below explains its own disabled state
              <QuizLoadError onRetry={() => setBuildAttempt((a) => a + 1)} />
            ) : items == null ? (
              // SKL-11: skeleton rows while the section bundles stream in
              <div className="grid gap-2" role="status" aria-live="polite" aria-busy="true">
                <span className="sr-only">{t('quiz.exam.loading')}</span>
                <SkeletonText lines={3} />
              </div>
            ) : (
              <ul className="grid gap-1 text-sm text-ink-soft">
                <li>
                  {t('quiz.exam.time')}: <strong>{timed ? `${bp.minutes} min` : t('quiz.studio.untimed')}</strong>
                </li>
                <li>
                  {t('quiz.exam.questions')}: <strong>{items.length}</strong> ({' '}
                  {bp.sections.filter((s) => s.kind === 'id3d').length > 0
                    ? t('quiz.exam.mixed')
                    : t('quiz.exam.mcqOnly')}
                  )
                </li>
                <li>{t('quiz.exam.timedNote')}</li>
              </ul>
            )}
            <div>
              <Tip label={t('common.start')} hint={t('quiz.exam.blurb')}>
                <Button size="lg" onClick={start} disabled={!items}>
                  {t('common.start')}
                </Button>
              </Tip>
              {/* SKL-11: the disabled start button carries a live explanation
                  while the sections load or after they failed */}
              <p className="pt-2 text-xs text-ink-faint" role="status" aria-live="polite">
                {loadFailed ? t('quiz.exam.loadFailed') : items == null ? t('quiz.exam.loading') : ''}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {phase === 'running' && current && (
        <div className="grid gap-4">
          <div className="flex items-center gap-3">
            {timed ? (
              <Badge variant={secondsLeft < 60 ? 'accent' : 'default'}>
                <Timer className="mr-1 size-3.5" />
                {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
              </Badge>
            ) : (
              <Badge variant="outline">
                <InfinityIcon className="mr-1 size-3.5" />
                {t('quiz.studio.untimed')}
              </Badge>
            )}
            <Progress value={((idx + (answered ? 1 : 0)) / (items?.length ?? 1)) * 100} />
            <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-ink-faint">
              {idx + 1}/{items?.length}
            </span>
          </div>

          {current.kind === 'mcq' && current.q ? (
            <Card>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                <p className="text-lg font-bold leading-snug">{current.q.stem.en}</p>
                <ul className="grid gap-2">
                  {current.q.options.en.map((opt, i) => {
                    const revealed = current.picked !== null
                    const isPicked = current.picked === i
                    const isAnswer = current.q!.answer === i
                    return (
                      <li key={i}>
                        <button
                          disabled={revealed}
                          onClick={() => answer(i)}
                          className={`w-full rounded-xl border p-3.5 text-left text-sm font-medium ${
                            revealed
                              ? isAnswer
                                ? 'border-primary bg-primary-soft text-primary'
                                : isPicked
                                  ? 'border-accent bg-accent-soft text-accent'
                                  : 'border-line text-ink-faint'
                              : 'border-line hover:border-primary hover:bg-surface-2'
                          }`}
                        >
                          <strong className="pr-2">{['A', 'B', 'C', 'D'][i]}.</strong>
                          {opt}
                        </button>
                      </li>
                    )
                  })}
                </ul>
                {answered && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-soft/70 p-3 text-sm leading-relaxed">
                    <span className="min-w-0 flex-1">{current.q.explanation.en}</span>
                    <SpeakButton
                      id={`exam-why-${current.q.id}`}
                      text={current.q.explanation.en}
                      size="sm"
                      className="-mt-1 shrink-0"
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div className="relative h-[380px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {id3dScene && (
                  <Viewer3D
                    build={id3dScene}
                    onPick={(sid) => answer(sid ?? '')}
                    onReady={(m) => {
                      mgr.current = m
                    }}
                    nameOf={nameOf}
                    // LABEL LEAK FIX: exam id3d items must not show pins or
                    // hover names — force labels off regardless of the
                    // session-wide viewer-store toggle.
                    labels={false}
                  />
                )}
              </div>
              <Card>
                <CardContent className={`grid content-start gap-3 ${QUIZ_CARD_BODY}`}>
                  <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                    {t('quiz.id3d.tapHint')}
                  </p>
                  <p className="text-xl font-black leading-tight">{t('quiz.id3d.find')}</p>
                  <p className="text-sm italic text-ink-faint">
                    {t('quiz.id3d.tapHint')} — {t('quiz.id3d.noLabels')}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          <div className="flex justify-end">
            {answered ? (
              <Tip label={idx + 1 >= (items?.length ?? 0) ? t('quiz.finish') : t('common.next')} hint={t('quiz.exam.blurb')}>
                <Button onClick={next}>
                  {idx + 1 >= (items?.length ?? 0) ? t('quiz.finish') : t('common.next')}
                </Button>
              </Tip>
            ) : (
              <Tip label={t('common.skip')} hint={t('quiz.exam.blurb')}>
                <Button variant="ghost" className="text-ink-faint" onClick={() => answer('')}>
                  {t('common.skip')}
                </Button>
              </Tip>
            )}
          </div>
        </div>
      )}

      {phase === 'results' && record && (
        <div className="grid gap-4">
          <Card>
            <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
              <p className="text-5xl font-black text-primary">{record.scorePct}%</p>
              <p className="text-ink-soft">
                {record.correct}/{record.total} ·{' '}
                {t('quiz.exam.perSystem')}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className={`grid gap-2 ${QUIZ_CARD_BODY}`}>
              {Object.entries(record.perSystem).map(([sys, r]) => {
                const pct = r.total === 0 ? 0 : Math.round((r.correct / r.total) * 100)
                return (
                  <div key={sys} className="flex items-center gap-3 text-sm">
                    <span className="w-32 shrink-0 truncate font-semibold capitalize">
                      {systemLabel(sys)}
                    </span>
                    <Progress value={pct} className="flex-1" />
                    <span className="w-14 shrink-0 text-right text-ink-faint">
                      {r.correct}/{r.total}
                    </span>
                  </div>
                )
              })}
              <div className="flex flex-wrap items-center justify-center gap-3">
                {/* QUIZ-02: a retake deep-resets the run — fresh items from
                    the blueprint, cleared clock/index/record */}
                <Tip label={t('quiz.again')} hint={t('quiz.exam.blurb')}>
                  <Button onClick={retake}>{t('quiz.again')}</Button>
                </Tip>
                <Link
                  to="/progress"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
                >
                  {t('nav.progress')}
                </Link>
              </div>
              {/* EXPORT: the graded exam as a real PDF file (jsPDF — system
                  breakdown, question review, timestamps) or a standalone
                  HTML file. */}
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  title={t('export.hint')}
                  onClick={() => {
                    if (!reportOpts) return
                    void exportQuizReportPdfSafe(
                      reportOpts,
                      reportHtml,
                      reportFilename(`Exam_${record.blueprint}`, 'pdf'),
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
                  onClick={() => {
                    if (reportHtml) exportReportHTMLFile(reportHtml, reportFilename(`Exam_${record.blueprint}`, 'html'))
                  }}
                >
                  <Download className="size-4" />
                  {t('export.html')}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {phase === 'intro' && items && (
        <p className="pt-3 text-xs text-ink-faint">
          {t('quiz.exam.ready', { n: items.length })}
        </p>
      )}
    </section>
  )
}
