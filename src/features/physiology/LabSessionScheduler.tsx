import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CalendarClock, FlaskConical, Sparkles } from 'lucide-react'
import { Tip } from '@/components/ui/tooltip'
import { dueCount, useProgressStore } from '@/stores/progress'
import { isDue } from '@/quiz-engine/sm2'
import { cn } from '@/lib/utils'
import type { PhysiologyFile } from '@/types/content'
import { systemLabel } from '@/lib/systemLabel'

/**
 * LabSessionScheduler — the SR study-session scheduler per lab
 * (LAB-SCHED-01): the physiology hub's daily study planner over the lab
 * decks. It reads ONLY the live SM-2 states the labs themselves grade
 * (the `lab-<topic>-f/-s-` card keys — zero extra fetches: the topic,
 * due day, lapses and ease all ride the key and the stored state), then
 * plans today's workload:
 *
 *   · the due-now list — every lab with cards the SM-2 scheduler says are
 *     due TODAY, heaviest first, each with a one-click session that walks
 *     exactly that lab's due cards (10 per session by default);
 *   · the 7-day forecast — the lab-card workload ahead, per day;
 *   · a new-lab suggestion when the whole queue is clear — the next lab
 *     in the authored order that has never produced a card, so the study
 *     cadence always has a next step.
 */
export function LabSessionScheduler({ files }: { files: PhysiologyFile[] }) {
  const { t } = useTranslation()
  const flashcards = useProgressStore((s) => s.flashcards)

  // ——— per-lab stats from the SM-2 keys alone ————————————————————————
  // lab card keys: `lab-<topic>-f-<formulaId>` / `lab-<topic>-s-<scenarioId>`
  const labStats = useMemo(() => {
    const byTopic = new Map<string, { due: number; seen: number; lapses: number }>()
    for (const key of Object.keys(flashcards)) {
      if (!key.startsWith('lab-')) continue
      const rest = key.slice(4)
      const cut = rest.search(/-(?:f|s)-/)
      if (cut <= 0) continue
      const topic = rest.slice(0, cut)
      const card = flashcards[key]
      if (card == null) continue
      const cur = byTopic.get(topic) ?? { due: 0, seen: 0, lapses: 0 }
      cur.seen += 1
      cur.lapses += card.lapses ?? 0
      if (isDue(card)) cur.due += 1
      byTopic.set(topic, cur)
    }
    return byTopic
  }, [flashcards])

  // the file lookup — titles, systems and the authored order come from the
  // already-loaded hub list (no second fetch)
  const filesByTopic = useMemo(() => {
    const m = new Map<string, PhysiologyFile>()
    for (const f of files) m.set(f.topic, f)
    return m
  }, [files])

  // the due-now plan — labs with due cards, heaviest first
  const duePlan = useMemo(() => {
    const rows: { topic: string; title: string; system: string; due: number; lapses: number }[] = []
    for (const [topic, s] of labStats) {
      if (s.due === 0) continue
      const f = filesByTopic.get(topic)
      rows.push({
        topic,
        title: f?.title.en ?? topic.replace(/-/g, ' '),
        system: f?.system ?? 'overview',
        due: s.due,
        lapses: s.lapses,
      })
    }
    rows.sort((a, b) => b.due - a.due || a.title.localeCompare(b.title))
    return rows
  }, [labStats, filesByTopic])

  // the total due today (the session cards add up per-lab dues)
  const dueToday = useMemo(
    () => [...labStats.values()].reduce((a, s) => a + s.due, 0),
    [labStats],
  )

  // the 7-day forecast — lab cards due per upcoming day
  const forecast = useMemo(() => {
    const days: { date: string; label: string; count: number }[] = []
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' })
    for (let i = 0; i < 7; i++) {
      const d = new Date()
      d.setDate(d.getDate() + i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      days.push({ date: key, label: i === 0 ? t('physio.sessionToday') : fmt.format(d), count: 0 })
    }
    const byDate = new Map(days.map((d) => [d.date, d]))
    for (const card of Object.values(flashcards)) {
      if (card == null) continue
      const hit = byDate.get(card.due)
      if (hit) hit.count += 1
    }
    return days
  }, [flashcards, t])

  // the next never-studied lab in the authored order — the fresh-lab suggestion
  const nextFreshLab = useMemo(() => {
    for (const f of files) {
      if ((labStats.get(f.topic)?.seen ?? 0) === 0) return f
    }
    return null
  }, [files, labStats])

  // the per-lab session link — due-only, capped at 10 cards, ONE lab's deck
  const sessionLink = (topic: string, system: string) =>
    `/quiz/flashcards/${system}?deck=lab&topic=${encodeURIComponent(topic)}&due=1&limit=10`

  const sessionStartTip = t('physio.sessionStartHint', { count: Math.min(10, Math.max(1, dueToday)) })

  return (
    <div
      data-testid="lab-session-scheduler"
      className="al-in mt-5 grid gap-3 rounded-2xl border border-primary/35 bg-surface p-4 shadow-card lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
    >
      {/* ——— the due-now plan ——— */}
      <div className="grid content-start gap-2.5">
        <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <FlaskConical className="size-3.5 text-primary" aria-hidden />
          {t('physio.sessionTitle')}
        </p>
        <p className="m-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('physio.sessionBlurb')}</p>
        {duePlan.length > 0 ? (
          <ul className="m-0 grid list-none gap-1.5 p-0">
            {duePlan.slice(0, 5).map((r) => (
              <li
                key={r.topic}
                className="flex items-center gap-2 rounded-xl border border-line-soft bg-surface-2/40 px-3 py-2"
              >
                <span className="min-w-0 flex-1">
                  <Link
                    to={`/physiology/${r.topic}`}
                    className="block truncate text-sm font-bold text-ink underline-offset-2 hover:text-primary hover:underline"
                    title={r.title}
                  >
                    {r.title}
                  </Link>
                  <span className="block text-[0.625rem] font-semibold capitalize text-ink-faint">
                    {systemLabel(r.system)}
                    {r.lapses > 0 ? ` · ${t('physio.sessionLapses', { count: r.lapses })}` : ''}
                  </span>
                </span>
                <span
                  className={cn(
                    'shrink-0 rounded-pill px-2 py-0.5 font-mono text-[0.625rem] font-bold tabular-nums',
                    r.due > 5 ? 'bg-amber-soft text-amber' : 'bg-primary-soft text-primary',
                  )}
                >
                  {t('physio.sessionDue', { count: r.due })}
                </span>
                <Tip label={t('physio.sessionStart')} hint={sessionStartTip}>
                  <Link
                    to={sessionLink(r.topic, r.system)}
                    className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
                    aria-label={t('physio.sessionStartA11y', { lab: r.title })}
                  >
                    {t('physio.sessionStart')}
                  </Link>
                </Tip>
              </li>
            ))}
          </ul>
        ) : (
          nextFreshLab && (
            <div className="grid gap-1.5 rounded-xl border border-line-soft bg-surface-2/40 p-3">
              <p className="m-0 text-sm font-bold text-ink">{t('physio.sessionFreshTitle')}</p>
              <p className="m-0 text-xs leading-relaxed text-ink-faint">
                {t('physio.sessionFreshBody', { lab: nextFreshLab.title.en })}
              </p>
              <Tip label={t('physio.sessionFreshOpen')} hint={t('physio.sessionFreshHint')}>
                <Link
                  to={`/physiology/${nextFreshLab.topic}`}
                  className="btn btn-soft btn-sm mt-0.5 w-fit d-inline-flex align-items-center gap-1.5"
                >
                  <Sparkles className="size-3.5" aria-hidden />
                  {t('physio.sessionFreshOpen')}
                </Link>
              </Tip>
            </div>
          )
        )}
        {duePlan.length > 5 && (
          <p className="m-0 text-[0.625rem] font-semibold text-ink-faint">
            {t('physio.sessionMore', { count: duePlan.length - 5 })}
          </p>
        )}
      </div>

      {/* ——— the 7-day workload forecast ——— */}
      <div className="grid content-start gap-2.5 rounded-xl border border-line-soft bg-surface-2/40 p-3">
        <p className="m-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <CalendarClock className="size-3.5 text-primary" aria-hidden />
          {t('physio.sessionForecast')}
        </p>
        <div className="grid grid-cols-7 gap-1" role="img" aria-label={t('physio.sessionForecast')}>
          {forecast.map((d) => (
            <div
              key={d.date}
              className="grid gap-0.5 text-center"
              title={`${d.date}: ${d.count}`}
            >
              <span
                className={cn(
                  'mx-auto grid size-8 place-items-center rounded-lg text-[0.6875rem] font-black tabular-nums',
                  d.count === 0 ? 'bg-bg-soft text-ink-faint' : d.count > 8 ? 'bg-amber text-white' : 'bg-primary-soft text-primary',
                )}
              >
                {d.count}
              </span>
              <span className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                {d.label}
              </span>
            </div>
          ))}
        </div>
        <p className="m-0 text-[0.625rem] leading-relaxed text-ink-faint">
          {t('physio.sessionForecastNote', { count: dueCount(flashcards, Object.keys(flashcards)) })}
        </p>
      </div>
    </div>
  )
}
