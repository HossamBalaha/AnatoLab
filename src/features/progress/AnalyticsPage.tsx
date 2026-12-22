import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { Activity, CalendarDays, GraduationCap, ShieldCheck, TrendingDown } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { ensureSearchIndex, structureByIdGlobal } from "@/content/loader"
import { useProgressStore } from "@/stores/progress"
import { systemLabel } from "@/lib/systemLabel"
import type { SystemId } from "@/lib/utils"
import { listLedger } from "@/lib/ledger"
import {
  DailyActivity,
  Recommendations,
  RiskSignals,
  RISK_BANDS,
  RISK_WEIGHTS,
  type Recommendation,
} from "@/lib/predictiveAnalytics"
import { MapActivities, type ActivityInput } from "@/lib/competencyMap"
import { QUIZ_CARD_BODY } from "@/features/quiz/QuizHubPage"

/**
 * AnalyticsPage — the predictive failure analytics + competency milestones.
 *
 * Everything on this page is computed locally from the progress store's
 * own records (SM-2 states, mastery, study days, labs, lessons, exams) and
 * the classroom grade ledger — nothing leaves the device, and the page
 * says so. Two sections:
 *
 *  - RISK: the documented risk heuristic (overdue cards, mastery decay,
 *    activity velocity, inactivity gap → one 0–100 score with three
 *    bands), a 28-day activity sparkline, and the rule-based
 *    recommendations — each traceable to one signal, each with a direct CTA.
 *  - COMPETENCIES: the activity mapped onto the ACGME core competencies
 *    and CanMEDS roles as self-reported approximations (the thresholds
 *    are transparent; this is not a formal assessment).
 */

/** The sparkline's day window. */
const SPARK_DAYS = 28

export function AnalyticsPage() {
  const { t } = useTranslation()
  const mastery = useProgressStore((s) => s.mastery)
  const flashcards = useProgressStore((s) => s.flashcards)
  const studyDays = useProgressStore((s) => s.studyDays)
  const exams = useProgressStore((s) => s.exams)
  const printSheets = useProgressStore((s) => s.printSheets)
  const completedLabs = useProgressStore((s) => s.completedLabs)
  const completedLessons = useProgressStore((s) => s.completedLessons)

  // the sid → system resolver (bare structure ids bucket by their system)
  const [sidSystems, setSidSystems] = useState<Record<string, SystemId> | null>(null)
  // the classroom ledger's graded rows (the classroom/cases evidence)
  const [ledgerRows, setLedgerRows] = useState<{ caseId: string }[] | null>(null)

  useEffect(() => {
    let alive = true
    ensureSearchIndex()
      .then((index) => {
        if (!alive) return
        const map: Record<string, SystemId> = {}
        for (const row of index) map[row.sid] = row.system
        setSidSystems(map)
      })
      .catch(() => {
        if (alive) setSidSystems({})
      })
    listLedger()
      .then((rows) => {
        if (alive) setLedgerRows(rows.map((r) => ({ caseId: r.caseId })))
      })
      .catch(() => {
        if (alive) setLedgerRows([])
      })
    return () => {
      alive = false
    }
  }, [])

  // ——— the risk section ——————————————————————————————————————————————
  const signals = useMemo(
    () => RiskSignals({ mastery, flashcards, studyDays, sidSystems: sidSystems ?? {} }),
    [mastery, flashcards, studyDays, sidSystems],
  )

  /** The 3 weakest structure labels — the recommendations list them. */
  const weakStructureLabels = useMemo(() => {
    const rows = Object.entries(mastery)
      .filter(([key, entry]) => !key.includes(":") && entry.seen > 0 && sidSystems?.[key] != null)
      .map(([key, entry]) => ({ key, pct: entry.correct / entry.seen }))
      .sort((a, b) => a.pct - b.pct)
      .slice(0, 3)
    // resolve names through the shared bundle cache the index already loaded
    return rows.map((r) => structureByIdGlobal(r.key)?.structure.name.en ?? r.key)
  }, [mastery, sidSystems])

  const recommendations = useMemo(
    () => Recommendations(signals, weakStructureLabels),
    [signals, weakStructureLabels],
  )

  const activity = useMemo(() => DailyActivity(studyDays, SPARK_DAYS), [studyDays])

  /** The CTA link per recommendation id — a direct, honest next action. */
  const ctaOf = (rec: Recommendation): { to: string; label: string } => {
    switch (rec.id) {
      case "overdue":
        return { to: "/quiz/flashcards/skeletal?due=1", label: t("progress.risk.ctaReview") }
      case "weakest-system":
        return { to: `/quiz/mcq/${signals.weakestSystems[0]?.system ?? "skeletal"}`, label: t("progress.risk.ctaSystem") }
      case "weak-structures":
        return { to: "/quiz/teachback", label: t("progress.risk.ctaTeach") }
      case "inactive":
        return { to: "/quiz/daily", label: t("progress.risk.ctaDaily") }
      case "velocity":
        return { to: "/quiz/daily", label: t("progress.risk.ctaDaily") }
      case "decay":
        return {
          to: `/quiz/recall3d/${signals.weakestSystems[0]?.system ?? "skeletal"}`,
          label: t("progress.risk.ctaRecall"),
        }
      default:
        return { to: "/quiz", label: t("quiz.hub") }
    }
  }

  // ——— the competency section ————————————————————————————————————————
  const activities: ActivityInput = useMemo(() => {
    const labs = Object.values(completedLabs)
    const labRuns = labs.reduce((a, l) => a + (l.runs > 0 ? 1 : 0), 0)
    const atlasSeen = Object.keys(mastery).filter((key) => !key.includes(":")).length
    const gradedSheets = printSheets.filter((s) => s.state === "done").length
    const teachBacks = Object.keys(flashcards).filter((key) => key.startsWith("teachback-")).length
    const casesWalked = new Set((ledgerRows ?? []).map((r) => r.caseId)).size
    const activeDays = Object.values(studyDays).filter((n) => n > 0).length
    return {
      labs: labRuns,
      labsBreadth: labs.length,
      cases: casesWalked,
      classroom: ledgerRows?.length ?? 0,
      teachBacks,
      exams: exams.length + gradedSheets,
      lessons: Object.keys(completedLessons).length,
      atlas: atlasSeen,
      studyDays: activeDays,
    }
  }, [completedLabs, mastery, printSheets, flashcards, ledgerRows, exams, completedLessons, studyDays])

  const milestones = useMemo(() => MapActivities(activities), [activities])

  const bandVariant =
    signals.band === "high" ? "accent" : signals.band === "watch" ? "amber" : "default"

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <TrendingDown className="size-6 text-primary" aria-hidden />
          {t("progress.analyticsTitle")}
        </h1>
        <Link to="/progress" className="text-sm font-semibold text-ink-soft hover:text-primary">
          {t("progress.title")}
        </Link>
      </div>
      <p className="max-w-3xl pb-6 text-sm text-ink-soft">{t("progress.analyticsDesc")}</p>

      {/* ——— the risk section ——— */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* the score medallion + band */}
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <p className="text-6xl font-black tabular-nums text-primary">{signals.riskScore}</p>
            <Badge variant={bandVariant} className="mx-auto">
              {t(`progress.risk.band.${signals.band}`)}
            </Badge>
            {/* the stat tiles */}
            <div className="grid grid-cols-2 gap-2 text-left">
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("progress.risk.overdue")}
                </p>
                <p className="text-xl font-black tabular-nums">{signals.overdueCount}</p>
              </div>
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("progress.risk.decay")}
                </p>
                <p className="text-xl font-black tabular-nums">
                  {Math.round(signals.decayRate * 100)}%
                </p>
              </div>
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("progress.risk.velocity")}
                </p>
                <p className="text-xl font-black tabular-nums">
                  {signals.velocityPerDay.toFixed(1)}
                </p>
              </div>
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("progress.risk.gap")}
                </p>
                <p className="text-xl font-black tabular-nums">
                  {signals.daysSinceActivity < 0 ? "—" : signals.daysSinceActivity}
                </p>
              </div>
            </div>
            {/* the documented banding table */}
            <div className="grid gap-1 text-left text-[0.6875rem] text-ink-faint">
              {RISK_BANDS.map((b) => (
                <p key={b.band} className="flex items-center justify-between gap-2">
                  <span>{t(`progress.risk.band.${b.band}`)}</span>
                  <span className="tabular-nums">
                    {b.min}–{b.max}
                  </span>
                </p>
              ))}
              <p className="pt-1 text-[0.625rem] leading-relaxed">
                {t("progress.risk.weights", {
                  overdue: RISK_WEIGHTS.overdue,
                  decay: RISK_WEIGHTS.decay,
                  velocity: RISK_WEIGHTS.velocity,
                  inactivity: RISK_WEIGHTS.inactivity,
                })}
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          {/* the 28-day activity sparkline */}
          <Card>
            <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarDays className="size-4 text-primary" aria-hidden />
                {t("progress.risk.activityTitle")}
              </CardTitle>
              <CardDescription className="text-xs">{t("progress.risk.activityDesc")}</CardDescription>
            </CardHeader>
            <CardContent className={QUIZ_CARD_BODY}>
              <Sparkline points={activity} />
              <p className="pt-1 text-[0.6875rem] text-ink-faint">
                {t("progress.risk.activityTotal", { count: activity.reduce((a, p) => a + p.count, 0) })}
              </p>
            </CardContent>
          </Card>

          {/* the recommendations */}
          <Card>
            <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="size-4 text-primary" aria-hidden />
                {t("progress.risk.recommendations")}
              </CardTitle>
              <CardDescription className="text-xs">{t("progress.risk.recDesc")}</CardDescription>
            </CardHeader>
            <CardContent className={`grid gap-2 ${QUIZ_CARD_BODY} pt-0`}>
              {recommendations.map((rec) => {
                const cta = ctaOf(rec)
                return (
                  <div
                    key={rec.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2.5"
                  >
                    <p className="min-w-0 flex-1 text-sm leading-relaxed">{t(rec.key, rec.values)}</p>
                    <Link
                      to={cta.to}
                      className="shrink-0 rounded-full border border-primary/40 bg-surface px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:border-primary hover:bg-primary-soft/40"
                    >
                      {cta.label}
                    </Link>
                  </div>
                )
              })}
            </CardContent>
          </Card>

          {/* the weakest systems */}
          {signals.weakestSystems.length > 0 && (
            <Card>
              <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
                <CardTitle className="text-base">{t("progress.weakestTitle")}</CardTitle>
              </CardHeader>
              <CardContent className={`grid gap-2 ${QUIZ_CARD_BODY} pt-0`}>
                {signals.weakestSystems.map((w) => (
                  <div key={w.system} className="grid gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold">{systemLabel(w.system)}</span>
                      <span className="tabular-nums font-bold text-ink-soft">
                        {Math.round(w.masteryPct * 100)}%
                      </span>
                    </div>
                    <Progress value={w.masteryPct * 100} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <p className="flex items-start gap-2 rounded-xl bg-bg-soft/60 p-3 text-[0.8125rem] leading-relaxed text-ink-soft">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            {t("progress.risk.localNote")}
          </p>
        </div>
      </div>

      {/* ——— the competency milestones ——— */}
      <div className="pt-8">
        <h2 className="flex items-center gap-2 pb-1 text-xl font-black tracking-tight">
          <GraduationCap className="size-5 text-primary" aria-hidden />
          {t("progress.milestones.title")}
        </h2>
        <p className="pb-3 text-sm text-ink-soft">{t("progress.milestones.note")}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {(["ACGME", "CanMEDS"] as const).map((framework) => (
            <Card key={framework}>
              <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
                <CardTitle className="text-base">{framework}</CardTitle>
                <CardDescription className="text-xs">
                  {t("progress.milestones.levels")}
                </CardDescription>
              </CardHeader>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY} pt-0`}>
                {milestones
                  .filter((m) => m.framework === framework)
                  .map((m) => (
                    <div key={m.id} className="grid gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-bold">{m.competency}</p>
                        <span
                          className="shrink-0 text-[0.6875rem] font-bold tabular-nums text-ink-faint"
                          title={m.milestone}
                        >
                          {m.evidenceCount}×
                        </span>
                      </div>
                      <Progress value={(m.level / 3) * 100} aria-label={`${m.competency}: ${m.level}/3`} />
                      <p className="text-[0.6875rem] leading-relaxed text-ink-faint" title={m.milestone}>
                        {m.milestone} · {t(`progress.milestones.level${m.level}`)}
                      </p>
                    </div>
                  ))}
                <p className="text-[0.6875rem] text-ink-faint">
                  {t("progress.milestones.thresholds")}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
        <p className="pt-3 text-xs text-ink-faint">{t("progress.milestones.disclaimer")}</p>
      </div>
    </section>
  )
}

/** The tiny inline SVG sparkline of the daily activity (last N days). */
function Sparkline({ points }: { points: { date: string; count: number }[] }) {
  const { t } = useTranslation()
  const max = Math.max(1, ...points.map((p) => p.count))
  const w = 560
  const h = 96
  const step = points.length > 1 ? w / (points.length - 1) : w
  const y = (count: number) => h - 8 - (count / max) * (h - 16)
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${Math.round(i * step)} ${Math.round(y(p.count))}`)
    .join(" ")
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-24 w-full"
      role="img"
      aria-label={t("progress.risk.activityDesc")}
      preserveAspectRatio="none"
    >
      {/* the zero baseline */}
      <line x1="0" y1={h - 8} x2={w} y2={h - 8} stroke="var(--line)" strokeWidth="1" />
      <path d={path} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
      {points.map((p, i) =>
        p.count > 0 ? (
          <circle
            key={p.date}
            cx={Math.round(i * step)}
            cy={Math.round(y(p.count))}
            r="2.6"
            fill="var(--primary)"
          >
            <title>{`${p.date}: ${p.count}`}</title>
          </circle>
        ) : null,
      )}
    </svg>
  )
}
