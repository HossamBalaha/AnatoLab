import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, Boxes, ChevronRight, EyeOff, Mic, Printer, RotateCcw, ScanLine, SlidersHorizontal, Target, Zap } from "lucide-react"
import { GenIcon } from '@/components/common/SvgIcon'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { masteryPct, useProgressStore } from '@/stores/progress'
import { BLUEPRINTS } from '@/quiz-engine/scoring'
import { SYSTEMS, asset, todayKey } from '@/lib/utils'
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import type { SystemId } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** The one card-interior padding scale shared by every quiz surface
 *  (LAY-03): replaces the old ad-hoc p-5/p-6/p-8 mix so Mcq, hub,
 *  flashcards and exam cards all breathe at the same rhythm. */
export const QUIZ_CARD_BODY = "p-4 sm:p-5"

/** QuizLoadError — the retryable load-failure card shared by every quiz
 *  surface (SKL-03/04/10/11), built on the same pattern as the atlas
 *  AtlasLoadError: warning icon, plain-language error, soft Retry button
 *  that re-runs the owning page's load. */
export function QuizLoadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <div
      className="al-skel-error grid min-h-[19rem] place-items-center rounded-2xl p-6 text-center"
      role="alert"
    >
      <div className="grid justify-center gap-3">
        <AlertTriangle className="mx-auto size-10 text-danger" aria-hidden />
        <div className="grid gap-1">
          <p className="text-lg font-black text-ink">{t("common.error")}</p>
          <p className="text-sm text-ink-soft">{t("common.loadSlow")}</p>
        </div>
        <button
          type="button"
          className="btn btn-soft btn-lg d-inline-flex align-items-center justify-content-center gap-2 mx-auto"
          onClick={onRetry}
        >
          <RotateCcw className="size-4" aria-hidden />
          {t("common.retry")}
        </button>
        {/* screen readers hear the failure the moment it surfaces */}
        <span className="sr-only" role="status" aria-live="polite">
          {t("common.error")}
        </span>
      </div>
    </div>
  )
}

const MODES = [
  {
    to: '/quiz/id3d/skeletal',
    icon: 'mode-id3d',
    titleKey: 'quiz.modes.id3d.title',
    descKey: 'quiz.modes.id3d.desc',
    minutes: 8,
  },
  {
    to: '/quiz/mcq/skeletal',
    icon: 'mode-mcq',
    titleKey: 'quiz.modes.mcq.title',
    descKey: 'quiz.modes.mcq.desc',
    minutes: 12,
  },
  {
    to: '/quiz/flashcards/skeletal',
    icon: 'mode-flashcards',
    titleKey: 'quiz.modes.flashcards.title',
    descKey: 'quiz.modes.flashcards.desc',
    minutes: 10,
  },
  {
    // QUIZ-MICRO-01: the microanatomy mode — identify-the-tissue rounds over
    // the histology slide library, staged as the fifth quiz mode
    to: '/quiz/microanatomy/skeletal',
    icon: 'mode-micro',
    titleKey: 'quiz.modes.micro.title',
    descKey: 'quiz.modes.micro.desc',
    minutes: 6,
  },
  {
    to: '/quiz/exam/full-mock',
    icon: 'mode-exam',
    titleKey: 'quiz.modes.exam.title',
    descKey: 'quiz.modes.exam.desc',
    minutes: 25,
  },
] as const

/** Verified structure counts per system — distilled from
 *  public/data/anatomy/*.json so each card can advertise its real deck
 *  size without paying eleven full bundle fetches on the hub. */
const STRUCTURE_COUNTS: Record<SystemId, number> = {
  skeletal: 125,
  muscular: 83,
  cardiovascular: 83,
  urinary: 47,
  respiratory: 52,
  nervous: 90,
  digestive: 67,
  endocrine: 36,
  lymphatic: 35,
  integumentary: 37,
  reproductive: 43,
}

/** The systems whose histology slide library is non-empty — distilled
 *  from public/data/histology.json (the microanatomy deck needs real
 *  slides; a system without plates hides the mode chip instead of
 *  linking to an empty round). */
const HIST0_COVERAGE: readonly SystemId[] = [
  'integumentary',
  'skeletal',
  'muscular',
  'nervous',
  'cardiovascular',
  'respiratory',
  'digestive',
  'urinary',
  'endocrine',
  'lymphatic',
  'reproductive',
]

export function QuizHubPage() {
  // the confirmed age gates the age-sensitive quiz decks (reproductive)
  const confirmedAge = useAgeGateStore((s) => s.age)
  const { t } = useTranslation()
  const navigate = useNavigate()
  const mastery = useProgressStore((s) => s.mastery)
  const exams = useProgressStore((s) => s.exams)
  // DAILY-01: the quest's streak record — the daily card advertises it
  const dailyChallenge = useProgressStore((s) => s.dailyChallenge)
  // QUIZ-STUDIO-PAGE: the stored printed-exam sheet count — the studio card
  // below the hub's exams advertises the paper bridge without embedding it
  const sheetCount = useProgressStore((s) => s.printSheets.length)
  // QUIZ-04: the general-deck count comes live from its bank — null means
  // "still streaming" (a neutral "—" placeholder) and a failed fetch never
  // invents a precise number, it falls back to the honest "900+" floor
  const [generalCount, setGeneralCount] = useState<number | null>(null)
  const [countFailed, setCountFailed] = useState(false)
  const [countAttempt, setCountAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    // a fresh attempt always clears the failure flag first
    setCountFailed(false)
    fetch(asset('data/quizzes/general.json'))
      .then((r) => {
        // a non-200 response is a failure, not an empty deck
        if (!r.ok) throw new Error(`general deck fetch failed (${r.status})`)
        return r.json()
      })
      .then((q: { mcq?: unknown[] }) => {
        if (!alive) return
        // a malformed bank is a failure too — the count may not be faked
        if (!Array.isArray(q.mcq)) throw new Error("general deck has no mcq bank")
        setGeneralCount(q.mcq.length)
      })
      .catch(() => {
        // the badge keeps its honest "900+" floor until a retry refreshes it
        if (alive) setCountFailed(true)
      })
    return () => {
      alive = false
    }
  }, [countAttempt])

  const systemStats = (s: SystemId) => {
    // aggregate is per-structure; cheap approximation by id prefix domains is wrong,
    // so store per-system mastery in exam records; show last exam score.
    const last = exams.find((e) => e.perSystem[s])
    return last?.perSystem[s]
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-3xl font-black tracking-tight">{t('quiz.title')}</h1>
          <p className="max-w-3xl pt-2 text-ink-soft">{t('quiz.subtitle')}</p>
          <p className="pt-1 text-sm font-semibold text-ink-faint">{t('quiz.hubIntro')}</p>
        </div>
      </div>

      {/* ——— the four mode cards, redesigned in the physiology-lab card
          language: a gradient accent bar over a tinted header strip (the
          icon chip in a surface square), the honest time + coverage badges,
          and the hover lift — the plain bordered cards read as unstyled
          against every other studio surface ——— */}
      <div className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-4">
        {/* DAILY-01: the daily challenge quest — a mixed 10-minute drill of
            the weakest structures, the due SM-2 cards and random questions,
            with the persisted streak riding the badge */}
        <Link
          to="/quiz/daily"
          data-testid="daily-challenge-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-primary/40 bg-primary-soft/25 shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          {/* the accent bar — the same gradient strip the lab cards carry */}
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Zap className="size-5" aria-hidden />
            </span>
            {/* the quest badges — the 10-minute budget + the live streak */}
            <span className="flex shrink-0 items-center gap-1">
              <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                {t("quiz.builder.estimated", { min: 10 })}
              </span>
              {dailyChallenge.streak > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber/50 bg-amber-soft px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-amber">
                  <span className="size-1 rounded-full bg-amber" aria-hidden />
                  {t("quiz.daily.streakBadge", { count: dailyChallenge.streak })}
                </span>
              )}
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.daily.title")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.daily.desc")}</p>
          {/* the trailing affordance — an arrow that slides on hover */}
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {dailyChallenge.lastDate === todayKey()
              ? t("quiz.daily.fullAgain")
              : t("quiz.daily.full")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        {/* WEAK-01: the adaptive weaknesses drill — the three lowest-mastery
            systems that own quiz questions, as one in-page mixed MCQ run */}
        <Link
          to="/quiz/daily?mode=weak"
          data-testid="weak-drill-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-primary/40 bg-primary-soft/25 shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          {/* the accent bar — the same gradient strip the lab cards carry */}
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-accent to-primary"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Target className="size-5" aria-hidden />
            </span>
            {/* the drill badges — the 3-system focus + the question count */}
            <span className="flex shrink-0 items-center gap-1">
              <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                {t("quiz.weak.badge")}
              </span>
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.weak.title")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.weak.desc")}</p>
          {/* the trailing affordance — an arrow that slides on hover */}
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t("quiz.weak.full")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        {MODES.map((m) => (
          <Link
            key={m.to}
            to={m.to}
            className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
          >
            {/* the accent bar — the same gradient strip the lab cards carry */}
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
            />
            <div className="flex items-start justify-between gap-2">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
                <GenIcon id={m.icon} className="size-5" />
              </span>
              {/* the mode badges — estimated time + full-system coverage */}
              <span className="flex shrink-0 items-center gap-1">
                <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                  {t('quiz.builder.estimated', { min: m.minutes })}
                </span>
                <span className="rounded-full border border-primary/30 bg-primary-soft/60 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-primary">
                  {t('quiz.builder.coverage', { count: SYSTEMS.length })}
                </span>
              </span>
            </div>
            <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
              {t(m.titleKey)}
            </h2>
            <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t(m.descKey)}</p>
            {/* the trailing affordance — an arrow that slides on hover */}
            <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
              {t(`quiz.modes.${
                m.icon === 'mode-id3d'
                  ? 'id3d'
                  : m.icon === 'mode-mcq'
                    ? 'mcq'
                    : m.icon === 'mode-flashcards'
                      ? 'flashcards'
                      : m.icon === 'mode-micro'
                        ? 'micro'
                        : 'exam'
              }.full`)}
              <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </Link>
        ))}
        {/* ——— the four QUIZ-AI mode cards: the cross-section quiz, the
            teach-back voice mode, the 3D model recall and the flashcard
            image occlusion — same card language as the modes above. The
            cross-section and teach-back decks pick their own systems and
            age-filter them internally, so no card-level gate is needed. */}
        <Link
          to="/quiz/crosssection"
          data-testid="crosssection-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <ScanLine className="size-5" aria-hidden />
            </span>
            <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
              {t("quiz.builder.estimated", { min: 8 })}
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.crosssectionTitle")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.crosssectionDesc")}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t("common.start")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          to="/quiz/teachback"
          data-testid="teachback-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-accent to-primary"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Mic className="size-5" aria-hidden />
            </span>
            <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
              {t("quiz.builder.estimated", { min: 6 })}
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.teachbackTitle")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.teachbackDesc")}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t("common.start")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          to="/quiz/recall3d/skeletal"
          data-testid="recall3d-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <Boxes className="size-5" aria-hidden />
            </span>
            <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
              {t("quiz.builder.estimated", { min: 10 })}
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.recall3dTitle")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.recall3dDesc")}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t("common.start")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
        <Link
          to="/quiz/occlusion/skeletal"
          data-testid="occlusion-card"
          className={`group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary ${QUIZ_CARD_BODY}`}
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-accent to-primary"
          />
          <div className="flex items-start justify-between gap-2">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
              <EyeOff className="size-5" aria-hidden />
            </span>
            <span className="rounded-full border border-line bg-surface-2/70 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
              {t("quiz.builder.estimated", { min: 7 })}
            </span>
          </div>
          <h2 className="flex items-center gap-1.5 pt-3 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
            {t("quiz.occlusionTitle")}
          </h2>
          <p className="pt-1 text-sm leading-relaxed text-ink-soft">{t("quiz.occlusionDesc")}</p>
          <span className="mt-auto flex items-center gap-1 pt-3 text-xs font-bold text-primary">
            {t("common.start")}
            <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </Link>
      </div>

      {/* QUIZ-STUDIO-PAGE: the advanced Quiz Studio + printed exams no
          longer bury this hub — a dedicated card next to the mock exams
          routes to their own page (#/quiz/studio) where the run composer,
          the paper bridge and its advanced management live. */}

      <h2 className="pt-6 pb-1 text-xl font-black tracking-tight">{t('quiz.bySystem')}</h2>
      <p className="pb-3 text-sm text-ink-soft">{t('quiz.bySystemDesc')}</p>
      {/* QUIZ-05: the cross-cutting science deck — every string rides i18n
          and the count streams live from the bank (QUIZ-04) */}
      {/* mb-4: the deck is its own visual block — without it the systems
          grid below kissed the card's bottom border (0px gap). */}
      <Card className="mb-4 border-primary/40 bg-primary-soft/30">
        <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
          {/* the title row hardens against narrow widths the same way the
              progress page's rows do: the name truncates, the count badge
              never shrinks below its pill shape. */}
          <CardTitle className="flex items-center justify-between gap-2 text-base">
            <span className="min-w-0 truncate">{t('quiz.generalDeck.title')}</span>
            <span className="flex shrink-0 items-center gap-1.5">
              {countFailed && (
                // QUIZ-04: refresh the count straight from the bank on demand
                <button
                  type="button"
                  className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => setCountAttempt((a) => a + 1)}
                  aria-label={t('common.retry')}
                >
                  <RotateCcw className="size-3.5" aria-hidden />
                  {t('common.retry')}
                </button>
              )}
              <Badge className="shrink-0">
                {generalCount != null
                  ? `${generalCount.toLocaleString('en-US')} ${t('quiz.generalDeck.questions')}`
                  : countFailed
                    ? `900+ ${t('quiz.generalDeck.questions')}`
                    : '—'}
              </Badge>
            </span>
          </CardTitle>
          <CardDescription className="text-xs">{t('quiz.generalDeck.desc')}</CardDescription>
        </CardHeader>
        <CardContent className={`flex flex-wrap gap-1.5 ${QUIZ_CARD_BODY} pt-0`}>
          {/* Hover contrast rides the root fix in globals.css: the bs-fix
              layer now pairs `text-primary` with `hover:text-primary-ink`
              (and darkens solid primary hovers) so the natural classes work
              without the old arbitrary-value escape hatch; the hover shade
              mixes 15% ink for a ≥ 4.5:1 white-on-primary contrast. */}
          <button
            onClick={() => navigate('/quiz/mcq/general')}
            className="rounded-full border border-primary/40 bg-surface px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:border-primary hover:bg-[color:color-mix(in_srgb,var(--primary)_85%,var(--ink))] hover:text-primary-ink"
          >
            {t('quiz.generalDeck.cta')}
          </button>
        </CardContent>
      </Card>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {SYSTEMS.filter((s) => systemAllowedByAge(s, confirmedAge)).map((s) => {
          const stat = systemStats(s)
          // three-tier badge logic: strong (≥70 default), shaky (≥50 amber),
          // weak (<50 accent) — the same thresholds the exam history rows use.
          const ratio = stat ? stat.correct / stat.total : 0
          return (
            <Card key={s} className="transition-colors hover:border-primary">
              <CardHeader className={`${QUIZ_CARD_BODY} pb-2`}>
                {/* same truncated-name / shrink-proof-badge guard as the
                    general-science card above — long system names may not
                    push their score pill out of the row. */}
                <CardTitle className="flex items-center justify-between gap-2 text-base">
                  <span className="flex min-w-0 items-center gap-2">
                    {/* the system's own icon — themed through currentColor. */}
                    <GenIcon id={`sys-${s}`} className="shrink-0 text-primary" />
                    <span className="min-w-0 truncate capitalize">{s.replace(/-/g, ' ')}</span>
                  </span>
                  {stat ? (
                    <Badge
                      className="shrink-0"
                      title={t('quiz.resultsOf', { correct: stat.correct, total: stat.total })}
                      variant={ratio >= 0.7 ? 'default' : ratio >= 0.5 ? 'amber' : 'accent'}
                    >
                      {stat.correct}/{stat.total}
                    </Badge>
                  ) : (
                    <Badge variant="outline" title={t('quiz.cardNoScore')}>
                      {t('quiz.cardNoScore')}
                    </Badge>
                  )}
                </CardTitle>
                {/* the one-line deck description: real structure count + what
                    the deck drills (QUIZ card descriptions request). */}
                <CardDescription className="text-xs">
                  {t('quiz.cardStructures', { count: STRUCTURE_COUNTS[s] })} —{' '}
                  {t(`quiz.systemFocus.${s}`)}
                </CardDescription>
              </CardHeader>
              <CardContent className={`grid gap-1.5 ${QUIZ_CARD_BODY} pt-0`}>
                {(['id3d', 'mcq', 'flashcards', 'microanatomy'] as const).map((mode) => {
                  // the micro deck rides only where the library has slides
                  const hasSlides = HIST0_COVERAGE.includes(s)
                  if (mode === 'microanatomy' && !hasSlides) return null
                  return (
                  <button
                    key={mode}
                    onClick={() => navigate(`/quiz/${mode}/${s}`)}
                    className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-primary hover:bg-primary-soft/40"
                  >
                    {/* the mode's OWN glyph leads each entry (the 1 · 2 · 3
                        ordinal chips are removed — the icons identify the
                        switch views on their own, same language as the hub's
                        mode cards above) */}
                    <span
                      aria-hidden
                      className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary"
                    >
                      <GenIcon id={mode === 'microanatomy' ? 'mode-micro' : `mode-${mode}`} className="size-3.5" />
                    </span>
                    {/* short mode name + one-line mode description so every
                        chip explains itself before the first tap. */}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-ink">
                        {t(`quiz.modes.${mode === 'microanatomy' ? 'micro' : mode}.short`)}
                      </span>
                      <span className="block truncate text-[0.6875rem] leading-snug text-ink-faint">
                        {t(`quiz.modeChips.${mode === 'microanatomy' ? 'micro' : mode}`)}
                      </span>
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 text-ink-faint/60" aria-hidden />
                  </button>
                  )
                })}
              </CardContent>
            </Card>
          )
        })}
      </div>

      <h2 className="pt-6 pb-1 text-xl font-black tracking-tight">{t('quiz.exams')}</h2>
      <p className="pb-3 text-sm text-ink-soft">{t('quiz.examsDesc')}</p>
      <div className="grid gap-3 lg:grid-cols-3">
        {/* QUIZ-STUDIO-PAGE: the studio + printed exams card — sits right
            beside the mock exams (the user asked for exactly this) and hops
            to the studio's own UI page instead of bloating the hub. */}
        <Link
          to="/quiz/studio"
          className={cn(
            'group al-in relative flex flex-col overflow-hidden rounded-2xl border border-primary/40 bg-primary-soft/25 shadow-card transition-all hover:-translate-y-1 hover:border-primary',
            QUIZ_CARD_BODY,
          )}
          data-testid="quiz-studio-card"
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
          />
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"
              >
                <SlidersHorizontal className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 truncate">{t('quiz.studio.cardTitle')}</span>
            </h3>
            {sheetCount > 0 && (
              <Badge className="shrink-0" variant="outline">
                <Printer className="mr-1 size-3" aria-hidden />
                {sheetCount}
              </Badge>
            )}
          </div>
          <p className="pt-2 text-sm leading-relaxed text-ink-soft">{t('quiz.studio.cardDesc')}</p>
          <p className="mt-auto pt-3 text-xs font-semibold text-ink-faint">{t('quiz.studio.cardCta')}</p>
        </Link>
        {/* the studio-composed custom blueprint — built from the persisted
            exam settings (systems, per-system count, 3D-ID section, minutes) */}
        <Link
          to="/quiz/exam/custom"
          className={cn(
            'group al-in relative flex flex-col overflow-hidden rounded-2xl border border-primary/40 bg-primary-soft/25 shadow-card transition-all hover:-translate-y-1 hover:border-primary',
            QUIZ_CARD_BODY,
          )}
        >
          <span
            aria-hidden
            className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary to-accent"
          />
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"
              >
                <GenIcon id="mode-exam" className="size-4" />
              </span>
              <span className="min-w-0 truncate">{t('quiz.studio.customCard')}</span>
            </h3>
            <Badge className="shrink-0" variant="outline">{t('quiz.studio.customBadge')}</Badge>
          </div>
          <p className="pt-2 text-sm leading-relaxed text-ink-soft">{t('quiz.studio.customDesc')}</p>
          <p className="mt-auto pt-3 text-xs font-semibold text-ink-faint">{t('quiz.studio.customCta')}</p>
        </Link>
        {BLUEPRINTS.map((b) => (
          <Link
            key={b.id}
            to={`/quiz/exam/${b.id}`}
            className={cn(
              'group al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary',
              QUIZ_CARD_BODY,
            )}
          >
            {/* the accent bar — the same gradient strip the mode cards carry */}
            <span
              aria-hidden
              className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-accent to-primary"
            />
            <div className="flex items-center justify-between gap-2">
              {/* exam minutes ride a shrink-proof pill while the title keeps
                  the remaining width and wraps — badges must not collapse.
                  The numbered ordinal chips are gone with the other 1 · 2 · 3
                  ordinals: the exam's own title + minutes pill carry it. */}
              <h3 className="flex min-w-0 items-center gap-2.5 text-lg font-bold tracking-tight group-hover:text-[color:color-mix(in_srgb,var(--primary)_58%,var(--ink))]">
                <span
                  aria-hidden
                  className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary"
                >
                  <GenIcon id="mode-exam" className="size-4" />
                </span>
                <span className="min-w-0 truncate">{t(`quiz.blueprint.${b.id}.title`, { defaultValue: b.title.en })}</span>
              </h3>
              <Badge className="shrink-0">{b.minutes} min</Badge>
            </div>
            <p className="pt-2 text-sm leading-relaxed text-ink-soft">{t(`quiz.blueprint.${b.id}.blurb`, { defaultValue: b.blurb.en })}</p>
            <p className="mt-auto pt-3 text-xs font-semibold text-ink-faint">
              {t('quiz.examQCount', { count: b.sections.reduce((a, s) => a + s.count, 0) })} ·{' '}
              {b.sections.filter((x) => x.kind === 'id3d').length > 0 ? t('quiz.examMixId3d') : 'MCQ'}
            </p>
          </Link>
        ))}
      </div>

      <div className="pt-6">
        <Card>
          <CardHeader className={QUIZ_CARD_BODY}>
            <CardTitle>{t('quiz.historyTitle')}</CardTitle>
            <CardDescription>{t('quiz.historyDesc')}</CardDescription>
          </CardHeader>
          <CardContent className={`${QUIZ_CARD_BODY} pt-0`}>
            {exams.length === 0 ? (
              <p className="text-sm text-ink-faint">{t('quiz.historyEmpty')}</p>
            ) : (
              <ul className="grid gap-2">
                {exams.slice(0, 5).map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-bg-soft/60 px-3 py-2 text-sm"
                  >
                    {/* history rows carry locale-length date strings — the
                        blueprint name truncates while the date and score
                        pill refuse to shrink, so the row stays one line. */}
                    <span className="min-w-0 flex-1 truncate font-semibold">{e.blueprint.replace(/-/g, ' ')}</span>
                    <span className="shrink-0 whitespace-nowrap text-ink-faint">
                      {new Date(e.date).toLocaleDateString()} · {new Date(e.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <Badge className="shrink-0" variant={e.scorePct >= 70 ? 'default' : e.scorePct >= 50 ? 'amber' : 'accent'}>
                      {e.scorePct}% ({e.correct}/{e.total})
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
            <p className="pt-3 text-xs text-ink-faint">
              {t('quiz.masteryNote')}: {Object.keys(mastery).length} {t('common.structures')} ·{' '}
              {Math.round(
                (Object.values(mastery).reduce((a, m) => a + masteryPct(m), 0) /
                  Math.max(1, Object.keys(mastery).length)) *
                  100,
              )}
              %
            </p>
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
