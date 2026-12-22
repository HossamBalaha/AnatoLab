import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import {
  Bot,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Circle,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  History,
  Network,
  PersonStanding,
  RefreshCcw,
  Rocket,
  Sigma,
  Target,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Tip } from '@/components/ui/tooltip'
import { SYSTEM_ICONS } from '@/features/atlas/components/SystemNav'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { asset, pascalLabel, SYSTEMS } from '@/lib/utils'
import { PagePrintButton } from '@/components/common/PagePrint'
import { exportStudyPlanPdf } from '@/lib/studyPlanPdf'
import {
  masteryPct,
  studyPlanId,
  useProgressStore,
  type StudyPlan,
  type StudyPlanBlock,
} from '@/stores/progress'
import { cn } from '@/lib/utils'
import { tPdf } from '@/i18n'

/**
 * StudyPlanPage — STUDY-01: the options-driven study plan generator.
 *
 * The user picks the goal (an exam date, whole-course mastery, or a weak
 * systems catch-up), the study days, the session length, the systems to
 * cover and whether quizzes ride along; the generator then lays the app's
 * own units — lessons, labs, atlas deep-dives and quiz rounds — over the
 * available days until the target date:
 *
 *  - weakest-first ordering reads the LIVE mastery map (the same per-
 *    structure scores every quiz writes) and front-loads the weakest
 *    systems;
 *  - each session is sized by the minutes option (15 min ≈ one unit,
 *    30 ≈ two, 45+ ≈ three) and always ends with an actionable block
 *    list — every block is one click from its page;
 *  - the plan persists locally (the progress store), sessions check off,
 *    and the coverage math (blocks done / planned, per-system) renders
 *    live; regenerate re-opens the form with the last options.
 *
 * Nothing leaves the device — same as every other progress record.
 */

/** The system's display label (the project-wide convention). */
const systemLabel = (s: string) => s.replace(/-/g, ' ')

/** The weekday order (Monday-first, matching the mask layout). */
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

/** The minutes options and the units each carries. */
const MINUTES_OPTIONS = [15, 30, 45, 60] as const
const UNITS_FOR_MINUTES: Record<number, number> = { 15: 1, 30: 2, 45: 3, 60: 3 }

/** The block icons per kind. */
const BLOCK_ICONS: Record<StudyPlanBlock['kind'], React.ComponentType<{ className?: string }>> = {
  lesson: BookOpen,
  lab: FlaskConical,
  quiz: GraduationCap,
  atlas: PersonStanding,
  review: Sigma,
}

/** Local date key (YYYY-MM-DD). */
function dateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** The next date generator: today (or tomorrow) forward on a weekday mask. */
function* sessionDates(start: Date, daysMask: number, until: string): Generator<Date> {
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate())
  const end = new Date(`${until}T23:59:59`)
  let guard = 0
  while (d <= end && guard < 400) {
    // JS getDay(): Sun=0..Sat=6 — the mask is Monday-first
    const mondayIdx = (d.getDay() + 6) % 7
    const bit = 1 << mondayIdx
    if (daysMask & bit) yield new Date(d)
    d.setDate(d.getDate() + 1)
    guard++
  }
}

/** One study unit: the system's lesson+lab pair (or a lone side). */
interface Unit {
  system: string
  topic: string
}

/** Build the plan from the options + the live mastery map. */
function buildPlan(
  opts: NonNullable<StudyPlan['options']>,
  topicsBySystem: Record<string, string[]>,
  mastery: Record<string, import('@/stores/progress').MasteryEntry>,
): StudyPlan {
  // The systems in the requested order (weakest-first reads live mastery).
  const sysOrder = [...opts.systems]
  if (opts.weakestFirst) {
    const score = (s: string) => {
      // average mastery percent of the recorded structures of this system
      const keys = Object.keys(mastery).filter((k) => k.startsWith(`${s}:`))
      if (keys.length === 0) return -1 // never-studied systems go FIRST
      return keys.reduce((a, k) => a + masteryPct(mastery[k]), 0) / keys.length
    }
    sysOrder.sort((a, b) => score(a) - score(b))
  }
  // The units queue: each system's topics in the authored sequence.
  const units: Unit[] = []
  for (const s of sysOrder) {
    for (const topic of topicsBySystem[s] ?? []) units.push({ system: s, topic })
  }
  // The dates the plan runs over.
  const dates = Array.from(sessionDates(new Date(), opts.daysMask, opts.targetDate))
  const unitsPer = UNITS_FOR_MINUTES[opts.minutes] ?? 2
  const sessions: StudyPlan['sessions'] = []
  const seenSystems = new Set<string>()
  let cursor = 0
  for (const date of dates) {
    const take = units.slice(cursor, cursor + unitsPer)
    if (take.length === 0 && !opts.includeQuizzes) break
    cursor += take.length
    const blocks: StudyPlanBlock[] = []
    for (const u of take) {
      blocks.push({
        kind: 'lesson',
        target: `/lessons?topic=${u.topic}`,
        // LESSON-02: the plan's blocks read Pascal Case labels, never kebab case
        label: pascalLabel(u.topic),
        ref: u.topic,
      })
      blocks.push({ kind: 'lab', target: `/physiology/${u.topic}`, label: pascalLabel(u.topic), ref: u.topic })
      if (!seenSystems.has(u.system)) {
        // the first session a system appears in opens with its atlas dive
        seenSystems.add(u.system)
        blocks.push({
          kind: 'atlas',
          target: `/atlas/${u.system}`,
          label: `${systemLabel(u.system)} — 3D`,
          ref: u.system,
        })
      }
    }
    if (opts.includeQuizzes && take.length > 0) {
      const sys = take[0].system
      blocks.push({
        kind: 'quiz',
        target: `/quiz/mcq/${sys}`,
        label: `${systemLabel(sys)} quiz`,
        ref: sys,
      })
    }
    if (blocks.length === 0) continue
    sessions.push({ id: `${dateKey(date)}-${sessions.length}`, date: dateKey(date), blocks, done: false })
    if (cursor >= units.length && !opts.includeQuizzes) break
  }
  return { createdAt: new Date().toISOString(), options: opts, sessions }
}

export function StudyPlanPage() {
  const { t } = useTranslation()
  const studyPlan = useProgressStore((s) => s.studyPlan)
  const setStudyPlan = useProgressStore((s) => s.setStudyPlan)
  const togglePlanSession = useProgressStore((s) => s.togglePlanSession)
  const mastery = useProgressStore((s) => s.mastery)
  // STUDY-HIST: every generated plan is kept — return to any of them, keep
  // marking their sessions, and delete the ones you no longer need
  const studyPlans = useProgressStore((s) => s.studyPlans)
  const activateStudyPlan = useProgressStore((s) => s.activateStudyPlan)
  const removeStudyPlan = useProgressStore((s) => s.removeStudyPlan)
  const [planHistoryOpen, setPlanHistoryOpen] = useState(true)

  // the physiology topics grouped per system (the authored sequence)
  const [topicsBySystem, setTopicsBySystem] = useState<Record<string, string[]> | null>(null)
  useEffect(() => {
    let alive = true
    fetch(asset('data/physiology/index.json'))
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<{ topics?: string[]; bySystem?: Record<string, string[]> }>
      })
      .then((idx) => {
        if (!alive) return
        setTopicsBySystem(idx.bySystem ?? {})
      })
      .catch(() => alive && setTopicsBySystem({}))
    return () => {
      alive = false
    }
  }, [])

  // ——— the generator form state (defaults seed from an existing plan) ———
  const [goal, setGoal] = useState<StudyPlan['options']['goal']>(studyPlan?.options.goal ?? 'exam')
  const [targetDate, setTargetDate] = useState(
    studyPlan?.options.targetDate ?? dateKey(new Date(Date.now() + 14 * 86400_000)),
  )
  const [daysMask, setDaysMask] = useState(studyPlan?.options.daysMask ?? 0b0011111) // Mon–Fri
  const [minutes, setMinutes] = useState(studyPlan?.options.minutes ?? 30)
  const [systems, setSystems] = useState<string[]>(studyPlan?.options.systems ?? [...SYSTEMS])
  const [weakestFirst, setWeakestFirst] = useState(studyPlan?.options.weakestFirst ?? true)
  const [includeQuizzes, setIncludeQuizzes] = useState(studyPlan?.options.includeQuizzes ?? true)
  const [editing, setEditing] = useState(studyPlan == null)

  /** Generate (or regenerate) the plan from the form's current options. */
  const generate = () => {
    if (topicsBySystem == null) return
    if (daysMask === 0) {
      toast.error(t('study.pickDaysError'))
      return
    }
    if (systems.length === 0) {
      toast.error(t('study.pickSystemsError'))
      return
    }
    if (new Date(`${targetDate}T23:59:59`) < new Date()) {
      toast.error(t('study.pastDateError'))
      return
    }
    const plan = buildPlan(
      { goal, targetDate, daysMask, minutes, systems, weakestFirst, includeQuizzes },
      topicsBySystem,
      mastery,
    )
    if (plan.sessions.length === 0) {
      toast.error(t('study.emptyPlanError'))
      return
    }
    setStudyPlan(plan)
    setEditing(false)
    toast.success(t('study.generated', { count: plan.sessions.length }))
  }

  // the coverage math: sessions done / total, per-system block counts
  const stats = useMemo(() => {
    if (studyPlan == null) return null
    const done = studyPlan.sessions.filter((s) => s.done).length
    const total = studyPlan.sessions.length
    const perSystem = new Map<string, { blocks: number; systems: Set<string> }>()
    for (const s of studyPlan.sessions) {
      for (const b of s.blocks) {
        const rec = perSystem.get(b.ref) ?? { blocks: 0, systems: new Set<string>() }
        rec.blocks++
        perSystem.set(b.ref, rec)
      }
    }
    return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) }
  }, [studyPlan])

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {/* ——— the page header ——— */}
      <div className="flex flex-wrap items-center gap-3 pb-6">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <CalendarClock className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight">{t('study.title')}</h1>
          <p className="text-sm text-ink-soft">{t('study.subtitle')}</p>
        </div>
        {/* PAGE-PRINT-01: the plan prints (→ Save as PDF) and downloads as a
            true PDF schedule — visible whenever a plan exists */}
        {studyPlan != null && !editing && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <PagePrintButton
              onPdf={() =>
                exportStudyPlanPdf(studyPlan, {
                  title: tPdf('study.title'),
                  planOf: tPdf('study.subtitle'),
                  goal: tPdf('study.goal'),
                  target: tPdf('study.targetDate'),
                  minutes: tPdf('study.minutes'),
                  systems: tPdf('study.systems'),
                  weakestFirst: tPdf('study.weakestFirst'),
                  session: tPdf('study.planSession'),
                  blocks: tPdf('study.planBlocks'),
                  done: tPdf('study.sessionDone'),
                  notDone: tPdf('study.sessionUndone'),
                  generated: tPdf('study.generated', { count: studyPlan.sessions.length }),
                  footer: tPdf('lessons.pdfFooter'),
                  // PDF-ADV: the executive summary strip's labels
                  yes: tPdf('study.weakestYes'),
                  no: tPdf('study.weakestNo'),
                  sessionsOf: tPdf('study.summarySessions'),
                  blocksOf: tPdf('study.summaryBlocks'),
                  doneOf: tPdf('study.summaryDone'),
                  quizOf: tPdf('study.summaryQuiz'),
                  readOf: tPdf('study.summaryRead'),
                  labOf: tPdf('study.summaryLab'),
                })
              }
            />
            <Tip label={t('study.regenerate')} hint={t('study.regenerateHint')}>
              <button
                type="button"
                className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                onClick={() => setEditing(true)}
              >
  <RefreshCcw className="size-3.5" aria-hidden />
                {t('study.regenerate')}
              </button>
            </Tip>
            <Tip label={t('study.clear')} hint={t('study.clearHint')}>
              <button
                type="button"
                className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1.5"
                onClick={() => {
                  setStudyPlan(null)
                  setEditing(true)
                }}
              >
                <Trash2 className="size-3.5" aria-hidden />
                {t('study.clear')}
              </button>
            </Tip>
          </div>
        )}
      </div>

      {/* ——— the QUIZ-AI study tools: the auto-generated concept map and
          the local AI study desk — two link cards in the same language as
          the generator form, one click from the plan they complement ——— */}
      <div className="grid gap-3 pb-6 sm:grid-cols-2">
        <Link
          to="/study/conceptmap"
          aria-label={t('study.conceptmapTitle')}
          data-testid="conceptmap-link"
          className="group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card transition-all hover:-translate-y-1 hover:border-primary sm:p-5"
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent" />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Network className="size-5" aria-hidden />
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t('study.conceptmapTitle')}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t('study.conceptmapDesc')}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t('common.start')}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          to="/study/ai"
          aria-label={t('study.aiTitle')}
          data-testid="ai-study-link"
          className="group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card transition-all hover:-translate-y-1 hover:border-primary sm:p-5"
        >
          <span aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-accent to-primary" />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Bot className="size-5" aria-hidden />
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t('study.aiTitle')}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t('study.aiDesc')}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t('common.start')}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      </div>

      {/* ——— the generator form (or the plan view when not editing) ——— */}
      {editing || studyPlan == null ? (
        <Card>
          <CardContent className="grid gap-5 pt-6">
            {topicsBySystem == null ? (
              <SkeletonCard rows={4} />
            ) : (
              <>
                {/* 1 — the goal */}
                <fieldset className="grid gap-2">
                  <legend className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
                    <Target className="size-3.5" aria-hidden />
                    {t('study.goal')}
                  </legend>
                  <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('study.goal')}>
                    {(
                      [
                        ['exam', t('study.goalExam'), t('study.goalExamHint')],
                        ['mastery', t('study.goalMastery'), t('study.goalMasteryHint')],
                        ['catchup', t('study.goalCatchup'), t('study.goalCatchupHint')],
                      ] as const
                    ).map(([id, label, hint]) => (
                      <Tip key={id} label={label} hint={hint}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={goal === id}
                          aria-pressed={goal === id}
                          className={cn(
                            'btn btn-sm d-inline-flex align-items-center gap-1.5',
                            goal === id ? 'btn-soft' : 'btn-outline',
                          )}
                          onClick={() => setGoal(id)}
                        >
                          {label}
                        </button>
                      </Tip>
                    ))}
                  </div>
                </fieldset>

                {/* 2 — the target date */}
                <div className="grid gap-1.5 sm:max-w-xs">
                  <label htmlFor="al-study-target" className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-ink-faint">
                    <CalendarClock className="size-3.5" aria-hidden />
                    {t('study.targetDate')}
                  </label>
                  <input
                    id="al-study-target"
                    type="date"
                    className="al-in rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
                    value={targetDate}
                    min={dateKey(new Date())}
                    onChange={(e) => setTargetDate(e.target.value)}
                  />
                </div>

                {/* 3 — the study days */}
                <fieldset className="grid gap-2">
                  <legend className="text-xs font-black uppercase tracking-wider text-ink-faint">{t('study.days')}</legend>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('study.days')}>
                    {WEEKDAYS.map((wd, i) => {
                      const on = (daysMask & (1 << i)) !== 0
                      return (
                        <button
                          key={wd}
                          type="button"
                          aria-pressed={on}
                          className={cn(
                            'btn btn-sm',
                            on ? 'btn-soft' : 'btn-outline',
                          )}
                          onClick={() => setDaysMask((m) => m ^ (1 << i))}
                        >
                          {t(`study.day.${wd}`)}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>

                {/* 4 — the session length */}
                <fieldset className="grid gap-2">
                  <legend className="text-xs font-black uppercase tracking-wider text-ink-faint">{t('study.minutes')}</legend>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('study.minutes')}>
                    {MINUTES_OPTIONS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={minutes === m}
                        className={cn('btn btn-sm', minutes === m ? 'btn-soft' : 'btn-outline')}
                        onClick={() => setMinutes(m)}
                      >
                        {t('study.minutesOption', { count: m })}
                      </button>
                    ))}
                  </div>
                  <p className="text-[0.6875rem] text-ink-faint">{t('study.minutesHint')}</p>
                </fieldset>

                {/* 5 — the systems */}
                <fieldset className="grid gap-2">
                  <legend className="text-xs font-black uppercase tracking-wider text-ink-faint">{t('study.systems')}</legend>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('study.systems')}>
                    {SYSTEMS.map((s) => {
                      const Icon = SYSTEM_ICONS[s]
                      const on = systems.includes(s)
                      return (
                        <button
                          key={s}
                          type="button"
                          aria-pressed={on}
                          className={cn(
                            'btn btn-sm d-inline-flex align-items-center gap-1.5',
                            on ? 'btn-soft' : 'btn-outline',
                          )}
                          onClick={() =>
                            setSystems((cur) => (on ? cur.filter((x) => x !== s) : [...cur, s]))
                          }
                        >
                          <Icon className="size-3.5" aria-hidden />
                          {systemLabel(s)}
                        </button>
                      )
                    })}
                  </div>
                </fieldset>

                {/* 6 — the strategy toggles */}
                <div className="grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={weakestFirst}
                    className={cn(
                      'd-flex align-items-start gap-2 rounded-xl border p-3 text-left',
                      weakestFirst ? 'border-primary/40 bg-primary-soft/30' : 'border-line',
                    )}
                    onClick={() => setWeakestFirst((v) => !v)}
                  >
                    <Sigma className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <span className="block text-sm font-bold">{t('study.weakestFirst')}</span>
                      <span className="block text-xs text-ink-soft">{t('study.weakestFirstHint')}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={includeQuizzes}
                    className={cn(
                      'd-flex align-items-start gap-2 rounded-xl border p-3 text-left',
                      includeQuizzes ? 'border-primary/40 bg-primary-soft/30' : 'border-line',
                    )}
                    onClick={() => setIncludeQuizzes((v) => !v)}
                  >
                    <GraduationCap className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>
                      <span className="block text-sm font-bold">{t('study.includeQuizzes')}</span>
                      <span className="block text-xs text-ink-soft">{t('study.includeQuizzesHint')}</span>
                    </span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-ink-faint">{t('study.formNote')}</p>
                  <Tip label={t('study.generate')} hint={t('study.generateHint')}>
                    <button type="button" className="btn btn-soft btn-lg d-inline-flex align-items-center gap-2" onClick={generate}>
                      <Rocket className="size-4" aria-hidden />
                      {t('study.generate')}
                    </button>
                  </Tip>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : studyPlan != null && stats != null ? (
        <div className="grid gap-4">
          {/* the summary */}
          <Card>
            <CardContent className="grid gap-3 pt-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="default">
                  {goal === 'exam' ? t('study.goalExam') : goal === 'mastery' ? t('study.goalMastery') : t('study.goalCatchup')}
                </Badge>
                <Badge variant="outline">{t('study.until', { date: studyPlan.options.targetDate })}</Badge>
                <Badge variant="outline">
                  {t('study.minutesOption', { count: studyPlan.options.minutes })} × {studyPlan.sessions.length}
                </Badge>
                <Badge variant="outline">{t('study.systemsCount', { count: studyPlan.options.systems.length })}</Badge>
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between text-sm font-bold">
                  <span>{t('study.progress')}</span>
                  <span className="tabular-nums text-primary">{stats.pct}%</span>
                </div>
                <Progress value={stats.pct} aria-label={t('study.progress')} />
                <p className="text-xs text-ink-faint">
                  {t('study.sessionsDone', { done: stats.done, total: stats.total })}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* the sessions — one card per study day */}
          <div className="grid gap-3">
            {studyPlan.sessions.map((s) => (
              <Card key={s.id} className={cn(s.done && 'opacity-75')}>
                <CardContent className="grid gap-2 pt-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => togglePlanSession(s.id)}
                          aria-pressed={s.done}
                          aria-label={s.done ? t('study.sessionUndone') : t('study.sessionDone')}
                          className={cn(
                            'grid size-9 place-items-center rounded-xl border transition-colors',
                            s.done ? 'border-primary/40 bg-primary-soft text-primary' : 'border-line text-ink-faint hover:border-primary',
                          )}
                        >
                          {s.done ? (
                            <CheckCircle2 className="size-5" aria-hidden />
                          ) : (
                            <Circle className="size-5" aria-hidden />
                          )}
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-black">{s.date}</p>
                          <p className="text-xs text-ink-faint">
                            {t('study.blocksCount', { count: s.blocks.length })}
                          </p>
                        </div>
                      </div>
                      {s.done && <Badge variant="default">{t('study.doneBadge')}</Badge>}
                    </div>
                    <ul className="m-0 grid list-none gap-1.5 p-0">
                      {s.blocks.map((b, i) => {
                        const BlockIcon = BLOCK_ICONS[b.kind]
                        return (
                          <li key={i}>
                            <Link
                              to={b.target}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="d-flex align-items-center gap-2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm font-semibold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                            >
                              <BlockIcon className="size-3.5 shrink-0 text-primary" aria-hidden />
                              <span className="min-w-0 truncate">{b.label}</span>
                            </Link>
                          </li>
                        )
                      })}
                    </ul>
                  </CardContent>
                </Card>
              ))}
          </div>
          <p className="pb-4 text-center text-xs text-ink-faint">{t('study.planNote')}</p>
        </div>
      ) : null}

      {/* ——— STUDY-HIST: the saved plan history ——— every generated plan is
          stored (up to 20); each row re-activates its plan so its sessions
          (and their done marks) come back exactly as they were left. The
          history rides below BOTH the form and the plan view, so returning to
          an old plan never forces a regeneration. */}
      {studyPlans.length > 0 && (
        <Card className="mt-6" data-testid="study-plan-history">
          <CardContent className="grid gap-3 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-1.5 text-base font-black tracking-tight">
                <History className="size-4 text-primary" aria-hidden />
                {t('study.historyTitle')}
                <Badge variant="outline" className="font-mono">
                  {studyPlans.length}
                </Badge>
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm text-ink-faint"
                aria-expanded={planHistoryOpen}
                onClick={() => setPlanHistoryOpen((o) => !o)}
              >
                {planHistoryOpen ? t('study.historyHide') : t('study.historyShow')}
              </button>
            </div>
            {planHistoryOpen && (
              <ul className="m-0 grid list-none gap-2 p-0">
                {studyPlans.map((p) => {
                  const pid = studyPlanId(p)
                  const isActive = studyPlan != null && studyPlanId(studyPlan) === pid
                  const done = p.sessions.filter((s) => s.done).length
                  const total = p.sessions.length
                  const pct = total === 0 ? 0 : Math.round((done / total) * 100)
                  return (
                    <li
                      key={pid}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2/40 px-3 py-2.5"
                      data-testid={`study-plan-row-${pid}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                          {isActive ? (
                            <Badge variant="default" className="shrink-0">
                              {t('study.historyActive')}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="shrink-0">
                              {pct === 100 ? t('study.historyCompleted') : t('study.historySaved')}
                            </Badge>
                          )}
                          <span className="text-ink-faint">
                            {new Date(p.createdAt).toLocaleDateString()}
                          </span>
                        </span>
                        <span className="block text-xs text-ink-faint">
                          {t('study.historyLine', {
                            done,
                            total,
                            date: p.options.targetDate,
                          })}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {!isActive && (
                          <Tip label={t('study.historyOpen')} hint={t('study.historyOpenHint')}>
                            <button
                              type="button"
                              className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1"
                              onClick={() => {
                                activateStudyPlan(pid)
                                setEditing(false)
                                toast.success(t('study.historyActivated'))
                              }}
                            >
                              <FolderOpen className="size-3.5" aria-hidden />
                              {t('study.historyOpen')}
                            </button>
                          </Tip>
                        )}
                        <Tip label={t('study.historyDelete')} hint={t('study.historyDeleteHint')}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm text-ink-faint"
                            onClick={() => removeStudyPlan(pid)}
                            aria-label={t('study.historyDelete')}
                          >
                            <Trash2 className="size-3.5" aria-hidden />
                          </button>
                        </Tip>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  )
}
