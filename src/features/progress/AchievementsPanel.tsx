import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import {
  Bookmark,
  Brain,
  CalendarDays,
  CheckCircle2,
  Crosshair,
  FlaskConical,
  Flame,
  Footprints,
  Globe,
  GraduationCap,
  Layers,
  Lock,
  Microscope,
  Target,
  type LucideIcon,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { QUIZ_CARD_BODY } from "@/features/quiz/QuizHubPage"
import { AchievementRegistry, EvaluateAchievements, type AchievementProgress } from "@/lib/achievements"
import { useProgressStore } from "@/stores/progress"
import { cn } from "@/lib/utils"

/**
 * AchievementsPanel — the grid of local achievement cards, computed live
 * from the progress store's own facts (no server, no storage beyond the
 * store). Unlocked cards glow; locked cards show their honest progress
 * bar. Pure evaluation happens in EvaluateAchievements (src/lib/
 * achievements.ts) — this component only renders the rows.
 *
 * WIRING (the ProgressPage owns the page layout): drop
 * `<AchievementsPanel />` anywhere on the progress page, e.g. right after
 * the competency-milestones card — see the integration notes.
 */

/** The registry's icon names mapped to their lucide components. */
const ACHIEVEMENT_ICONS: Record<string, LucideIcon> = {
  footprints: Footprints,
  target: Target,
  globe: Globe,
  flame: Flame,
  "calendar-days": CalendarDays,
  "flask-conical": FlaskConical,
  microscope: Microscope,
  layers: Layers,
  "check-circle-2": CheckCircle2,
  crosshair: Crosshair,
  "graduation-cap": GraduationCap,
  brain: Brain,
  bookmark: Bookmark,
}

export function AchievementsPanel() {
  const { t } = useTranslation()
  // subscribe to the data slices only — actions never re-render the grid
  const mastery = useProgressStore((s) => s.mastery)
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const exams = useProgressStore((s) => s.exams)
  const flashcards = useProgressStore((s) => s.flashcards)
  const studyDays = useProgressStore((s) => s.studyDays)
  const completedLabs = useProgressStore((s) => s.completedLabs)
  const dailyChallenge = useProgressStore((s) => s.dailyChallenge)

  const snapshot = useMemo<AchievementProgress>(
    () => ({ mastery, bookmarks, exams, flashcards, studyDays, completedLabs, dailyChallenge }),
    [mastery, bookmarks, exams, flashcards, studyDays, completedLabs, dailyChallenge],
  )
  const rows = useMemo(() => EvaluateAchievements(snapshot), [snapshot])
  const unlockedCount = rows.filter((r) => r.unlocked).length

  return (
    <Card>
      <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-black tracking-tight">{t("achievements.title")}</h2>
          <span className="text-xs font-bold uppercase tracking-wider text-ink-faint">
            {unlockedCount}/{rows.length}
          </span>
        </div>
        <p className="text-sm text-ink-soft">{t("achievements.subtitle")}</p>
        <ul className="grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3" aria-label={t("achievements.gridLabel")}>
          {rows.map((row) => {
            const meta = AchievementRegistry.find((a) => a.id === row.id)
            if (meta == null) return null
            const Icon = ACHIEVEMENT_ICONS[meta.icon] ?? Footprints
            return (
              <li
                key={row.id}
                className={cn(
                  "grid gap-2 rounded-xl border p-3 transition-colors",
                  row.unlocked ? "border-correct/50 bg-correct-soft/60" : "border-line bg-surface-2/40",
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-xl",
                      row.unlocked ? "bg-correct text-white" : "bg-bg-soft text-ink-faint",
                    )}
                    aria-hidden
                  >
                    {row.unlocked ? <Icon className="size-4.5" /> : <Lock className="size-4" />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-black leading-tight">{t(meta.titleKey)}</span>
                    <span className="block pt-0.5 text-[0.6875rem] leading-snug text-ink-soft">{t(meta.descKey)}</span>
                  </span>
                </div>
                {row.unlocked ? (
                  <span className="inline-flex items-center gap-1 self-start rounded-full border border-correct/50 bg-correct/10 px-2 py-0.5 text-[0.625rem] font-black uppercase tracking-wide text-correct">
                    <CheckCircle2 className="size-3" aria-hidden />
                    {t("achievements.unlocked")}
                  </span>
                ) : (
                  <span className="grid gap-1">
                    <Progress value={row.progressPct} aria-label={t("achievements.progressLabel", { pct: row.progressPct })} />
                    <span className="text-[0.625rem] font-bold text-ink-faint">
                      {t("achievements.progressLabel", { pct: row.progressPct })}
                    </span>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
