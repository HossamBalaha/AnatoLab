import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  Eye,
  FlaskConical,
  GraduationCap,
  ListChecks,
  ListOrdered,
  PersonStanding,
  Play,
  Search,
  Sigma,
  Sparkles,
  Stethoscope,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Tip } from '@/components/ui/tooltip'
import { FitEquation } from '@/components/common/Equation'
import { PagePrintButton } from '@/components/common/PagePrint'
import { SideTimeline, type SideTimelineEntry } from '@/components/common/SideTimeline'
import { SYSTEM_ICONS } from '@/features/atlas/components/SystemNav'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { loadPhysio } from '@/content/loader'
import { LessonNarrationButton } from '@/features/lessons/LessonNarration'
import { asset, pascalLabel, pascalTitle, SYSTEMS, isSystemId, type SystemId } from '@/lib/utils'
import { exportLessonPdf } from '@/lib/lessonPdf'
import { usePrintScope } from '@/lib/printScope'
import { useProgressStore } from '@/stores/progress'
import { cn } from '@/lib/utils'
import type { PhysiologyFile } from '@/types/content'
import { tPdf } from '@/i18n'

/**
 * LessonsPage — LESSON-01: guided lessons & lectures alongside the labs.
 *
 * The labs are for testing, experiments and trying; THIS page is the theory
 * layer that runs alongside them. Every physiology lab file already carries
 * the lecture material — objectives, summary, formulas, self-check
 * questions and takeaways — and this page presents it as a readable,
 * classroom-style lesson:
 *
 *  - the left rail lists every lesson grouped by system (searchable);
 *  - the reading pane walks the lesson in sections — Objectives, the
 *    lecture text, the formulas (KaTeX), the self-check Q&A (click to
 *    reveal), the takeaways;
 *  - every lesson ends with the "now go test it" bridge: run the lab, quiz
 *    the system, open the 3D atlas — the read → experiment loop the study
 *    plan also schedules.
 *
 * Reading progress is honest and local: a lesson marked read persists in
 * the progress store's completedLessons map and never leaves the device.
 */

/** The system's display label — LESSON-02: Pascal Case, never the raw kebab. */
const systemLabel = (s: string) => pascalLabel(s)

/** One physio-links entry (structure → related lab topics). */
interface PhysioLink {
  topic: string
  title?: string
  stepId?: string
  stepLabel?: string
}

/** The inverted physio-links map: topic → the structure sids it touches.
 *  Fetched once with the topic index; feeds the reading pane's "trace these
 *  structures" bridge (the lesson's atlas entry points). */
let topicStructures: Map<string, string[]> | null = null

/** Load (and cache) the structure→lesson bridge inverted per topic. */
async function loadTopicStructures(): Promise<Map<string, string[]>> {
  if (topicStructures != null) return topicStructures
  const map = new Map<string, string[]>()
  const links = await fetch(asset('data/physio-links.json'))
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, PhysioLink[]>>) : {}))
    .catch(() => ({} as Record<string, PhysioLink[]>))
  for (const [sid, entries] of Object.entries(links)) {
    for (const e of entries ?? []) {
      const arr = map.get(e.topic) ?? []
      if (!arr.includes(sid)) arr.push(sid)
      map.set(e.topic, arr)
    }
  }
  topicStructures = map
  return map
}

export function LessonsPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  // PRINT-V2: the reading pane's live element — the print scope's anchor.
  // A ref (not state) so the clone at print time always reads the CURRENT
  // card, and Ctrl+P picks it up through the same beforeprint path.
  const lessonCardRef = useRef<HTMLDivElement | null>(null)
  const [topics, setTopics] = useState<string[] | null>(null)
  const [query, setQuery] = useState('')
  // the currently open lesson (topic id) — the first topic opens by default,
  // or the ?topic= deep link the study plan's blocks carry
  const [openTopic, setOpenTopic] = useState<string | null>(null)
  // the opened lesson's full file (summary, objectives, formulas, …)
  const [file, setFile] = useState<PhysiologyFile | null>(null)
  const [fileLoading, setFileLoading] = useState(false)
  // which self-check answers are revealed (per lesson open)
  const [revealed, setRevealed] = useState<Record<number, boolean>>({})
  // LESSON-MORE: which clinical-scenario answers are revealed (per lesson)
  const [scenarioRevealed, setScenarioRevealed] = useState<Record<number, boolean>>({})
  // reading progress (the persisted map of read lessons)
  const completedLessons = useProgressStore((s) => s.completedLessons)
  const completeLesson = useProgressStore((s) => s.completeLesson)

  // load the authored topic sequence once (the shared cached fetch)
  useEffect(() => {
    let alive = true
    fetch(asset('data/physiology/index.json'))
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<{ topics?: string[] }>
      })
      .then((idx) => {
        if (!alive) return
        const list = idx.topics ?? []
        setTopics(list)
        // a ?topic= deep link (the study plan's lesson blocks) wins
        const want = searchParams.get('topic')
        setOpenTopic(want && list.includes(want) ? want : (cur) => cur ?? list[0] ?? null)
      })
      .catch(() => {
        if (alive) setTopics([])
      })
    return () => {
      alive = false
    }
  }, [searchParams])

  // a NEW ?topic= deep link mid-session opens that lesson directly
  useEffect(() => {
    const want = searchParams.get('topic')
    if (want != null && want !== openTopic) setOpenTopic(want)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams])

  // open a lesson: fetch its file, reset the revealed answers
  useEffect(() => {
    if (openTopic == null) return
    let alive = true
    setFileLoading(true)
    setRevealed({})
    setScenarioRevealed({})
    loadPhysio(openTopic).then((f) => {
      if (!alive) return
      setFile(f)
      setFileLoading(false)
    })
    return () => {
      alive = false
    }
  }, [openTopic])

  // resolve each topic's system AND authored title for the rail's grouping
  // (files are cached by the shared loader, so the per-topic cost is one small
  // JSON each) — LESSON-02: the title map feeds the rail's Pascal Case labels
  const [systemOf, setSystemOf] = useState<Record<string, string>>({})
  const [titleOf, setTitleOf] = useState<Record<string, string>>({})
  useEffect(() => {
    if (topics == null) return
    let alive = true
    void Promise.all(
      topics.map((topic) => loadPhysio(topic).then((f) => [topic, f?.system ?? 'overview', f?.title?.en ?? ''] as const)),
    ).then((pairs) => {
      if (!alive) return
      setSystemOf(Object.fromEntries(pairs.map(([topic, sys]) => [topic, sys])))
      setTitleOf(Object.fromEntries(pairs.map(([topic, , title]) => [topic, title])))
    })
    return () => {
      alive = false
    }
  }, [topics])

  // the filtered rail rows (search over the Pascal label, authored title and system name)
  const filtered = useMemo(() => {
    if (topics == null) return []
    const q = query.trim().toLowerCase()
    const list = topics.map((topic) => ({ topic, system: systemOf[topic] ?? 'overview' }))
    if (q.length === 0) return list
    return list.filter(
      (r) =>
        r.topic.toLowerCase().includes(q) ||
        pascalLabel(r.topic).toLowerCase().includes(q) ||
        (titleOf[r.topic] ?? '').toLowerCase().includes(q) ||
        systemLabel(r.system).toLowerCase().includes(q),
    )
  }, [topics, systemOf, titleOf, query])

  // the rail groups rows per system in canonical SYSTEMS order
  const groups = useMemo(() => {
    const bySystem = new Map<string, { topic: string; system: string }[]>()
    for (const r of filtered) {
      const arr = bySystem.get(r.system) ?? []
      arr.push(r)
      bySystem.set(r.system, arr)
    }
    const ordered = SYSTEMS.filter((s) => bySystem.has(s))
    const extra = Array.from(bySystem.keys()).filter((s) => !SYSTEMS.includes(s as SystemId))
    return [...ordered, ...extra.sort()].map((s) => [s, bySystem.get(s)!] as const)
  }, [filtered])

  // mark the opened lesson read (persisted; idempotent)
  const markRead = () => {
    if (file == null) return
    completeLesson(file.topic)
  }

  const isRead = (topic: string) => completedLessons[topic] != null
  const openedRead = file != null && isRead(file.topic)
  const readCount = Object.keys(completedLessons).length

  // the previous / next lesson in the authored topic sequence
  const topicIndex = topics != null && openTopic != null ? topics.indexOf(openTopic) : -1
  const prevTopic = topicIndex > 0 ? topics![topicIndex - 1] : null
  const nextTopic = topicIndex >= 0 && topicIndex < (topics?.length ?? 0) - 1 ? topics![topicIndex + 1] : null

  // the structures this lesson's lab touches (the physio-links bridge) +
  // their etymology lines — the atlas entry points of the reading pane
  const [relatedSids, setRelatedSids] = useState<string[]>([])
  useEffect(() => {
    if (openTopic == null) return
    let alive = true
    void loadTopicStructures().then((map) => {
      if (alive) setRelatedSids(map.get(openTopic) ?? [])
    })
    return () => {
      alive = false
    }
  }, [openTopic])
  const [etymology, setEtymology] = useState<Record<string, string>>({})
  // the etymology lookup runs once a lesson carries related structures —
  // one shared cached fetch, re-armed only when the lesson opens related
  // content at all (a boolean gate, not the sid list itself: a different
  // lesson with the same "has related" answer reuses the loaded table)
  const hasRelated = relatedSids.length > 0
  useEffect(() => {
    if (!hasRelated) return
    let alive = true
    void fetch(asset('data/etymology.json'))
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
      .then((e) => {
        if (alive) setEtymology(e)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [hasRelated])

  // the lesson handout PDF — the shared jsPDF pipeline, pre-translated labels
  const exportLesson = () => {
    if (file == null) return Promise.resolve()
    // PDF-T: the handout's labels read through tPdf — a non-Latin label the
    // built-in fonts cannot draw prints as its English twin instead
    return exportLessonPdf(file, {
      handout: tPdf('lessons.pdfHandout'),
      lecture: tPdf('lessons.lecture'),
      objectives: tPdf('lessons.objectives'),
      formulas: tPdf('lessons.formulas'),
      selfCheck: tPdf('lessons.selfCheck'),
      takeaways: tPdf('lessons.takeaways'),
      answer: tPdf('lessons.pdfAnswer'),
      correct: tPdf('lessons.pdfCorrect'),
      lab: tPdf('lessons.openLab'),
      generated: tPdf('lessons.pdfGenerated'),
      footer: tPdf('lessons.pdfFooter'),
      walk: tPdf('lessons.walkTitle'),
      scenarios: tPdf('lessons.scenarios'),
    })
  }

  // PRINT-V2: the per-lesson print scope — Ctrl+P prints the ONE open
  // lesson (its reading card), never the hub rail or the other lessons.
  const lessonPrintTitle = file != null ? pascalTitle(file.title.en) : t('lessons.title')
  const lessonPrintSubtitle = file != null ? `${t('lessons.lessonLabel')} · ${systemLabel(file.system)}` : undefined
  usePrintScope(() => lessonCardRef.current, lessonPrintTitle, lessonPrintSubtitle)

  // PAGE-SIDETIMELINE: the vertical navigator for the open lesson — the
  // same sections as the card's TOC chips, pinned to the page's side so
  // any part of the (long) lesson card is one tap away from anywhere
  const sideEntries = useMemo<SideTimelineEntry[]>(() => {
    if (file == null) return []
    return (
      [
        file.objectives?.en?.length ? ['al-lesson-objectives', t('lessons.objectives')] : null,
        ['al-lesson-lecture', t('lessons.lecture')],
        file.steps?.length ? ['al-lesson-walk', t('lessons.walkTitle')] : null,
        file.formulas?.length ? ['al-lesson-formulas', t('lessons.formulas')] : null,
        file.scenarios?.length ? ['al-lesson-scenarios', t('lessons.scenarios')] : null,
        file.selfCheck?.length ? ['al-lesson-selfcheck', t('lessons.selfCheck')] : null,
        file.takeaways?.en?.length ? ['al-lesson-takeaways', t('lessons.takeaways')] : null,
        relatedSids.some((sid) => etymology[sid] != null)
          ? ['al-lesson-roots', t('lessons.wordRoots')]
          : null,
      ] as Array<[string, string] | null>
    )
      .filter((x): x is [string, string] => x != null)
      .map(([id, label]) => ({ id, label }))
  }, [file, relatedSids, etymology, t])

  // LESSON-EQ-FULL: the formulas that shrink below a readable scale in the
  // two-column grid promote to the full row (measured live by FitEquation's
  // onScale). Once promoted, a card stays promoted — width changes from the
  // promotion itself must not oscillate the layout (hysteresis by stickiness).
  const [wideFormulas, setWideFormulas] = useState<Record<string, boolean>>({})
  const noteWide = useCallback((id: string, scale: number) => {
    if (scale < 0.8) {
      setWideFormulas((w) => (w[id] ? w : { ...w, [id]: true }))
    }
  }, [])

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* ——— the page header ——— */}
      <div className="flex flex-wrap items-center gap-3 pb-6">
        <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
          <BookOpen className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="text-2xl font-black tracking-tight">{t('lessons.title')}</h1>
          <p className="text-sm text-ink-soft">{t('lessons.subtitle')}</p>
        </div>
        {topics != null && topics.length > 0 && (
          <Badge variant="outline" className="ml-auto shrink-0">
            {t('lessons.readCount', { read: readCount, total: topics.length })}
          </Badge>
        )}
      </div>

      {/* LESSON-FIX-RAIL: the docs-page split — the rail column is STICKY
          (lg:sticky lg:top-24, exactly the DocsPage sidebar idiom) so the
          lesson list stays fixed while the reading pane scrolls the page;
          the rail's own long list scrolls INSIDE its bounded lane. */}
      <div className="grid items-start gap-4 lg:grid-cols-[22rem_1fr] lg:gap-6">
        {/* ——— the left rail: search + the lesson list grouped per system ——— */}
        <div className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="relative pb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <input
              className="al-in w-full rounded-xl border border-line bg-surface py-2 pl-9 pr-3 text-sm"
              placeholder={t('lessons.search')}
              aria-label={t('lessons.search')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {/* SCROLL-FRAME (the rounded-rectangle scrollbar fix): the
              rounded-2xl SURFACE owns the frame (border + background +
              padding) and the DIRECT CHILD owns the scroll — the scrollbar
              lane lives fully inside the frame's padding box and can never
              crash the corner arcs the way a scroll-lane ON the rounded
              element itself does. */}
          <div className="al-scroll-frame rounded-2xl border border-line bg-surface/60 p-2">
            <div className="al-scroll-soft max-h-[calc(100vh-16rem)] overflow-y-auto pr-0.5">
              {topics == null ? (
                // the loading rail — skeleton rows in the exact card shape
                Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="p-2">
                    <SkeletonCard rows={1} />
                  </div>
                ))
              ) : groups.length === 0 ? (
                <p className="p-6 text-center text-sm text-ink-faint">{t('lessons.none')}</p>
              ) : (
                groups.map(([sys, list]) => {
                  const Icon = isSystemId(sys) ? SYSTEM_ICONS[sys] : Sparkles
                  return (
                    <section key={sys} className="pb-2">
                      <h3 className="flex items-center gap-1.5 px-2 pb-1 pt-2 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
                        <Icon className="size-3.5 shrink-0" aria-hidden />
                        {systemLabel(sys)}
                        <span className="font-bold tabular-nums text-ink-faint/70">{list.length}</span>
                      </h3>
                      {list.map(({ topic }) => {
                        const active = topic === openTopic
                        const read = isRead(topic)
                        // LESSON-02: the authored title rises to full Pascal Case
                        // (pascalTitle — authored titles carry lowercase connectives);
                        // falls back to the title-cased slug while files stream
                        const label = pascalTitle(titleOf[topic] || pascalLabel(topic))
                        return (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => setOpenTopic(topic)}
                            aria-current={active ? 'true' : undefined}
                            title={label}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm font-semibold transition-colors',
                              active
                                ? 'bg-primary-soft text-primary'
                                : 'text-ink-soft hover:bg-surface-2 hover:text-ink',
                            )}
                          >
                            {read ? (
                              <CheckCircle2 className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-ink-faint')} aria-hidden />
                            ) : (
                              <Circle className="size-4 shrink-0 text-ink-faint" aria-hidden />
                            )}
                            <span className="min-w-0 truncate">{label}</span>
                            {active && <ChevronRight className="ml-auto size-4 shrink-0" aria-hidden />}
                          </button>
                        )
                      })}
                    </section>
                  )
                })
              )}
            </div>
          </div>
        </div>

        {/* ——— the reading pane ——— */}
        <div className="min-w-0">
          {fileLoading || (file == null && topics != null) ? (
            <Card>
              <CardContent className="pt-6">
                <SkeletonCard rows={5} />
              </CardContent>
            </Card>
          ) : file == null ? null : (
            <div ref={lessonCardRef}>
            <Card>
              <CardContent className="pt-6">
                {/* the lesson header — with the print controls ATTACHED to the
                    lesson itself (PRINT-V2): the print is per lesson, so its
                    affordance lives on the lesson, not on the page header */}
                <div className="flex flex-wrap items-center gap-2 pb-1">
                  <Badge variant="default">{systemLabel(file.system)}</Badge>
                  <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                    {t('lessons.lessonLabel')}
                  </span>
                  {/* the lesson's narrated-walk length — a hint of the depth below */}
                  {file.steps?.length > 0 && (
                    <Badge variant="outline">{t('lessons.walkCount', { count: file.steps.length })}</Badge>
                  )}
                  {/* the per-lesson audio narration (LESSON-AUDIO: the
                      “Listen to this lesson” TTS playlist) + the per-lesson
                      print (browser → Save as PDF) + the lesson handout PDF
                      export — same scope both ways */}
                  <span className="ml-auto flex items-center gap-1.5" data-noprint>
                    <LessonNarrationButton file={file} />
                    <PagePrintButton
                      onPdf={file != null ? exportLesson : undefined}
                      disabled={file == null}
                      compact
                    />
                  </span>
                </div>
                {/* LESSON-PASCAL: the title rises to Pascal Case — authored
                    titles carry lowercase connectives ("… — the Wiggers
                    Story") that read as small-case next to the rail's
                    Pascal Case labels; pascalTitle keeps acronyms intact. */}
                <h2 className="text-xl font-black tracking-tight">{pascalTitle(file.title.en)}</h2>

                {/* LESSON-TOC: the on-this-page mini timeline — the lesson
                    card is long; the chips jump straight to any section,
                    wherever the scroll sits. (Screen-only navigation: the
                    printed document has its own side timeline of headings.) */}
                <nav
                  className="flex flex-wrap gap-1.5 pb-1 pt-3"
                  aria-label={t('lessons.tocA11y')}
                  data-testid="lesson-toc"
                  data-noprint
                >
                  {([
                    file.objectives?.en?.length ? ['al-lesson-objectives', t('lessons.objectives')] : null,
                    ['al-lesson-lecture', t('lessons.lecture')],
                    file.steps?.length ? ['al-lesson-walk', t('lessons.walkTitle')] : null,
                    file.formulas?.length ? ['al-lesson-formulas', t('lessons.formulas')] : null,
                    file.scenarios?.length ? ['al-lesson-scenarios', t('lessons.scenarios')] : null,
                    file.selfCheck?.length ? ['al-lesson-selfcheck', t('lessons.selfCheck')] : null,
                    file.takeaways?.en?.length ? ['al-lesson-takeaways', t('lessons.takeaways')] : null,
                    relatedSids.some((sid) => etymology[sid] != null)
                      ? ['al-lesson-roots', t('lessons.wordRoots')]
                      : null,
                  ] as Array<[string, string] | null>)
                    .filter((x): x is [string, string] => x != null)
                    .map(([id, label]) => (
                      <a
                        key={id as string}
                        href={`#${id as string}`}
                        onClick={(e) => {
                          // one hop without dragging the URL bar — the card
                          // itself scrolls into view
                          e.preventDefault()
                          document
                            .getElementById(id as string)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                        className="rounded-full border border-line bg-surface px-2.5 py-1 text-[0.625rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                      >
                        {label as string}
                      </a>
                    ))}
                </nav>

                {/* the objectives — what this lesson teaches */}
                {file.objectives?.en?.length ? (
                  <section id="al-lesson-objectives" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <ListChecks className="size-3.5" aria-hidden />
                      {t('lessons.objectives')}
                    </h3>
                    <ol className="m-0 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-ink">
                      {file.objectives.en.map((o, i) => (
                        <li key={i}>{o}</li>
                      ))}
                    </ol>
                  </section>
                ) : null}

                {/* the lecture text */}
                <section id="al-lesson-lecture" className="scroll-mt-24 pt-4">
                  <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                    <BookOpen className="size-3.5" aria-hidden />
                    {t('lessons.lecture')}
                  </h3>
                  <p className="text-sm leading-relaxed text-ink">{file.summary.en}</p>
                </section>

                {/* LESSON-MORE (the narrated walk): the lesson file's own steps
                    read as the lecture's numbered walk — each station's
                    Pascal Case label + its narration, deep-linked into the
                    live lab at that exact step. */}
                {file.steps?.length ? (
                  <section id="al-lesson-walk" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <ListOrdered className="size-3.5" aria-hidden />
                      {t('lessons.walkTitle')}
                    </h3>
                    <ol className="m-0 grid list-none gap-2 p-0">
                      {file.steps.map((s, i) => (
                        <li key={s.id} className="rounded-xl border border-line bg-surface p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-[0.6875rem] font-black text-primary tabular-nums">
                              {i + 1}
                            </span>
                            <p className="m-0 min-w-0 flex-1 text-sm font-bold text-ink">{pascalTitle(s.label.en)}</p>
                            <span data-noprint>
                            <Tip label={t('lessons.openLabStep')} hint={t('lessons.openLabStepHint')}>
              <Link
                                to={`/physiology/${file.topic}?step=${s.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1"
                                aria-label={`${t('lessons.openLabStep')}: ${pascalTitle(s.label.en)}`}
                              >
                                <Play className="size-3" aria-hidden />
                                {t('lessons.openLabStep')}
                              </Link>
                            </Tip>
                            </span>
                          </div>
                          <p className="mb-0 pt-1.5 pl-8 text-sm leading-relaxed text-ink-soft">{s.narration.en}</p>
                        </li>
                      ))}
                    </ol>
                  </section>
                ) : null}

                {/* the formulas — the relations the lab then lets you drive;
                    FitEquation scales long derivations to the card (LESSON-EQ:
                    the old bare <Equation display> overflowed the two-column
                    cell and read as broken LaTeX) and the where-legend names
                    every symbol. */}
                {file.formulas?.length ? (
                  <section id="al-lesson-formulas" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <Sigma className="size-3.5" aria-hidden />
                      {t('lessons.formulas')}
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {file.formulas.map((f) => (
                        <div
                          key={f.id}
                          className={cn(
                            "rounded-xl border border-line bg-surface-2/60 p-3",
                            wideFormulas[f.id] ? "sm:col-span-2" : null,
                          )}
                        >
                          <FitEquation
                            src={f.expr.en}
                            className="bg-transparent px-0 py-1"
                            onScale={(s) => noteWide(f.id, s)}
                          />
                          {f.name?.en ? (
                            <p className="pt-1 text-center text-[0.6875rem] font-semibold text-ink-soft">{f.name.en}</p>
                          ) : null}
                          {/* the where-legend — each symbol in plain words */}
                          {f.vars?.length ? (
                            <ul className="m-0 grid list-none gap-0.5 p-0 pt-2">
                              {f.vars.map((v) => (
                                <li key={v.k} className="flex items-baseline gap-1.5 text-[0.6875rem] leading-snug text-ink-faint">
                                  <code className="shrink-0 rounded bg-surface px-1 py-px font-mono text-[0.625rem] font-bold text-ink-soft">{v.k}</code>
                                  <span className="min-w-0">{v.v.en}{v.unit ? ` (${v.unit})` : ''}</span>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {f.note?.en ? (
                            <p className="mb-0 pt-2 text-[0.6875rem] leading-relaxed text-ink-faint">{f.note.en}</p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}

                {/* LESSON-MORE (clinical scenarios): the lab's predict → observe
                    cases read as viva-style clinical vignettes — the question
                    stands alone, the options hide behind a reveal. */}
                {file.scenarios?.length ? (
                  <section id="al-lesson-scenarios" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <Stethoscope className="size-3.5" aria-hidden />
                      {t('lessons.scenarios')}
                    </h3>
                    <div className="grid gap-2">
                      {file.scenarios.map((sc, i) => {
                        const open = scenarioRevealed[i] ?? false
                        return (
                          <div key={sc.id ?? i} className="rounded-xl border border-line bg-surface p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className="shrink-0">{pascalTitle(sc.label.en)}</Badge>
                              <button
                                type="button"
                                className="ml-auto flex items-center gap-1.5 text-[0.6875rem] font-bold text-primary"
                                aria-expanded={open}
                                data-noprint
                                onClick={() => setScenarioRevealed((r) => ({ ...r, [i]: !open }))}
                              >
                                <Eye className={cn('size-3.5', open ? 'text-primary' : 'text-ink-faint')} aria-hidden />
                                {open ? t('lessons.scenarioHide') : t('lessons.scenarioReveal')}
                              </button>
                            </div>
                            <p className="mb-0 pt-2 text-sm font-semibold leading-relaxed text-ink">{sc.question.en}</p>
                            {open ? (
                              <>
                                <ol className="m-0 mt-2 grid list-decimal gap-0.5 pl-5 text-sm text-ink-soft">
                                  {sc.options.en.map((opt, j) => (
                                    <li key={j} className={cn(j === sc.answer && 'font-bold text-primary')}>
                                      {opt}
                                    </li>
                                  ))}
                                </ol>
                                {sc.explanation?.en ? (
                                  <p className="mb-0 pt-2 text-sm leading-relaxed text-ink-soft">{sc.explanation.en}</p>
                                ) : null}
                              </>
                            ) : (
                              <p className="mb-0 pt-1 text-[0.6875rem] text-ink-faint">{t('lessons.scenarioHint')}</p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>
                ) : null}

                {/* the self-check — click a question to reveal its answer */}
                {file.selfCheck?.length ? (
                  <section id="al-lesson-selfcheck" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <GraduationCap className="size-3.5" aria-hidden />
                      {t('lessons.selfCheck')}
                    </h3>
                    <div className="grid gap-2">
                      {file.selfCheck.map((q, i) => {
                        const open = revealed[i] ?? false
                        return (
                          <div key={q.id ?? i} className="rounded-xl border border-line bg-surface p-3">
                            <button
                              type="button"
                              className="flex w-full items-start gap-2 text-left text-sm font-semibold text-ink"
                              aria-expanded={open}
                              onClick={() => setRevealed((r) => ({ ...r, [i]: !open }))}
                            >
                              <Eye className={cn('mt-0.5 size-4 shrink-0', open ? 'text-primary' : 'text-ink-faint')} aria-hidden />
                              {q.question.en}
                            </button>
                            <ol className="m-0 mt-2 grid list-decimal gap-0.5 pl-9 text-sm text-ink-soft">
                              {q.options.en.map((opt, j) => (
                                <li
                                  key={j}
                                  className={cn(open && j === q.answer && 'font-bold text-primary')}
                                >
                                  {opt}
                                </li>
                              ))}
                            </ol>
                            {open ? (
                              <p className="pt-2 pl-6 text-sm leading-relaxed text-ink-soft">{q.explanation.en}</p>
                            ) : (
                              <p className="pt-1 pl-6 text-[0.6875rem] text-ink-faint">{t('lessons.revealHint')}</p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>
                ) : null}

                {/* the takeaways */}
                {file.takeaways?.en?.length ? (
                  <section id="al-lesson-takeaways" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <Sparkles className="size-3.5" aria-hidden />
                      {t('lessons.takeaways')}
                    </h3>
                    <ul className="m-0 list-disc space-y-1 pl-5 text-sm leading-relaxed text-ink">
                      {file.takeaways.en.map((tk, i) => (
                        <li key={i}>{tk}</li>
                      ))}
                    </ul>
                  </section>
                ) : null}

                {/* LESSON-02 (more content): the word origins — the Latin and
                    Greek roots behind the structures this lesson names, pulled
                    from the etymology dictionary the atlas already carries */}
                {relatedSids.length > 0 && Object.keys(etymology).length > 0 && (
                  <section id="al-lesson-roots" className="scroll-mt-24 pt-4">
                    <h3 className="flex items-center gap-1.5 pb-2 text-xs font-black uppercase tracking-wider text-ink-faint">
                      <BookOpen className="size-3.5" aria-hidden />
                      {t('lessons.wordRoots')}
                    </h3>
                    <ul className="m-0 grid list-none gap-1.5 p-0">
                      {relatedSids
                        .filter((sid) => etymology[sid] != null)
                        .slice(0, 8)
                        .map((sid) => (
                          <li key={sid} className="rounded-xl border border-line bg-surface p-2.5">
                            <p className="m-0 text-sm font-bold text-ink">{pascalLabel(sid)}</p>
                            <p className="m-0 pt-0.5 text-xs leading-relaxed text-ink-soft">{etymology[sid]}</p>
                          </li>
                        ))}
                    </ul>
                  </section>
                )}

                {/* the bridge: theory read → go test it (screen-only actions) */}
                <section className="mt-5 rounded-2xl border border-primary/30 bg-primary-soft/40 p-4" data-noprint>
                  <h3 className="pb-2 text-sm font-black text-primary">{t('lessons.nowTest')}</h3>
                  <p className="pb-3 text-sm text-ink-soft">{t('lessons.nowTestHint')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Tip label={t('lessons.openLab')} hint={t('lessons.openLabHint')}>
                      <Link
                        to={`/physiology/${file.topic}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                      >
                        <FlaskConical className="size-3.5" aria-hidden />
                        {t('lessons.openLab')}
                      </Link>
                    </Tip>
                    {isSystemId(file.system) ? (
                      <>
                        <Tip label={t('lessons.quizSystem')} hint={t('lessons.quizSystemHint')}>
                          <Link
                            to={`/quiz/mcq/${file.system}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1.5"
                          >
                            <GraduationCap className="size-3.5" aria-hidden />
                            {t('lessons.quizSystem')}
                          </Link>
                        </Tip>
                        <Tip label={t('lessons.openAtlas')} hint={t('lessons.openAtlasHint')}>
                          <Link
                            to={`/atlas/${file.system}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1.5"
                          >
                            <PersonStanding className="size-3.5" aria-hidden />
                            {t('lessons.openAtlas')}
                          </Link>
                        </Tip>
                      </>
                    ) : null}
                  </div>
                </section>

                {/* the read toggle — persisted locally, feeds the plan's coverage
                    (an interactive control — never prints) */}
                <div className="flex items-center justify-between gap-2 pt-4" data-noprint>
                  <span className="text-xs text-ink-faint">{t('lessons.readNote')}</span>
                  <button
                    type="button"
                    className={cn('btn btn-sm d-inline-flex align-items-center gap-1.5', openedRead ? 'btn-soft' : 'btn-outline')}
                    onClick={markRead}
                    aria-pressed={openedRead}
                  >
                    <CheckCircle2 className={cn('size-3.5', openedRead && 'text-primary')} aria-hidden />
                    {openedRead ? t('lessons.readDone') : t('lessons.markRead')}
                  </button>
                </div>

                {/* the prev / next lesson stepper — the authored sequence walk
                    (screen navigation, not paper content) */}
                {(prevTopic != null || nextTopic != null) && (
                  <nav className="flex items-center justify-between gap-2 pt-3" aria-label={t('lessons.prevNextA11y')} data-noprint>
                    {prevTopic != null ? (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1.5 min-w-0"
                        onClick={() => setOpenTopic(prevTopic)}
                        title={pascalTitle(titleOf[prevTopic] || pascalLabel(prevTopic))}
                      >
                        <ArrowRight className="size-3.5 rotate-180 shrink-0" aria-hidden />
                        <span className="max-w-40 truncate">{pascalTitle(titleOf[prevTopic] || pascalLabel(prevTopic))}</span>
                      </button>
                    ) : (
                      <span aria-hidden />
                    )}
                    {nextTopic != null && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm d-inline-flex align-items-center gap-1.5 min-w-0"
                        onClick={() => setOpenTopic(nextTopic)}
                        title={pascalTitle(titleOf[nextTopic] || pascalLabel(nextTopic))}
                      >
                        <span className="max-w-40 truncate">{pascalTitle(titleOf[nextTopic] || pascalLabel(nextTopic))}</span>
                        <ArrowRight className="size-3.5 shrink-0" aria-hidden />
                      </button>
                    )}
                  </nav>
                )}
              </CardContent>
            </Card>
            </div>
          )}

          {/* the study plan bridge — one click to the generator */}
          <Card className="mt-4" data-noprint>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
              <div className="min-w-0">
                <h3 className="text-sm font-black">{t('lessons.planTitle')}</h3>
                <p className="text-xs text-ink-soft">{t('lessons.planHint')}</p>
              </div>
              <Link
                to="/study"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
              >
                {t('lessons.planCta')}
                <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* PAGE-SIDETIMELINE: the lesson's vertical navigator — pinned to the
          side edge, always visible while a lesson is open */}
      {file != null && <SideTimeline testId="lesson-side-timeline" entries={sideEntries} />}
    </section>
  )
}
