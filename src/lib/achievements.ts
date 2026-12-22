/**
 * achievements.ts — the local achievement registry (pure, no DOM, no store
 * imports beyond the progress types).
 *
 * Every achievement is derived ONLY from facts the progress store already
 * keeps on this device — answer counts, streaks, labs, decks, exams,
 * bookmarks. Nothing is invented, nothing leaves the browser, and every
 * evaluator is pure so the grid (and the daily challenge's new-unlock
 * toast strip) can recompute the whole registry on each state change.
 *
 * The progress store's own `ProgressSnapshot` name belongs to its rolling
 * backups, so the evaluator input type here is AchievementProgress — the
 * store's data-only state satisfies it structurally, which is exactly how
 * the panel passes `useProgressStore.getState()`.
 */
import { streakDays, type DailyChallengeState, type ExamRecord, type FlashcardState, type MasteryEntry } from "@/stores/progress"
import { todayKey } from "@/lib/utils"

/** The progress facts the evaluators read — the store's data-only state. */
export interface AchievementProgress {
  mastery: Record<string, MasteryEntry>
  bookmarks: string[]
  exams: ExamRecord[]
  flashcards: Record<string, FlashcardState>
  studyDays: Record<string, number>
  completedLabs: Record<string, { date: string; runs: number }>
  dailyChallenge: DailyChallengeState
}

/** One evaluator's verdict. */
export interface AchievementResult {
  unlocked: boolean
  /** 0..100 — how far toward the goal, for the locked cards' progress bars. */
  progressPct: number
}

/** One registered achievement. */
export interface Achievement {
  id: string
  /** the i18next key of the title (achievements.<id>.title). */
  titleKey: string
  /** the i18next key of the description (achievements.<id>.desc). */
  descKey: string
  /** the lucide icon name the panel renders. */
  icon: string
  evaluate: (progress: AchievementProgress) => AchievementResult
}

/** One evaluated row — id plus the verdict, ordered by the registry. */
export interface AchievementRow {
  id: string
  unlocked: boolean
  progressPct: number
}

/** A linear threshold bar: how far `current` has climbed toward `target`. */
function toward(current: number, target: number): number {
  if (target <= 0) return 100
  return Math.min(100, Math.round((current / target) * 100))
}

/** The total correct/seen answers across EVERY mastery key (composite quiz
 *  grammar included — one correct bank answer counts exactly once). */
function answerTotals(mastery: Record<string, MasteryEntry>): { correct: number; seen: number } {
  let correct = 0
  let seen = 0
  for (const entry of Object.values(mastery)) {
    correct += entry.correct
    seen += entry.seen
  }
  return { correct, seen }
}

/** How many distinct systems the quiz verdicts touched — the composite
 *  "<system>:<qid>" grammar buckets by its prefix. */
function systemsSeen(mastery: Record<string, MasteryEntry>): number {
  const systems = new Set<string>()
  for (const key of Object.keys(mastery)) {
    if (!key.includes(":")) continue
    const prefix = key.slice(0, key.indexOf(":"))
    if (prefix.length > 0) systems.add(prefix)
  }
  return systems.size
}

/** The registry — thirteen achievements over local facts only (the
 *  time-of-day "night shift" idea is deliberately absent: the local record
 *  keeps no timestamps granular enough to judge it honestly). */
export const AchievementRegistry: readonly Achievement[] = [
  {
    id: "firstSteps",
    titleKey: "achievements.firstSteps.title",
    descKey: "achievements.firstSteps.desc",
    icon: "footprints",
    evaluate: (p) => {
      const active = Object.values(p.mastery).some((m) => m.seen > 0)
      return { unlocked: active, progressPct: active ? 100 : 0 }
    },
  },
  {
    id: "century",
    titleKey: "achievements.century.title",
    descKey: "achievements.century.desc",
    icon: "target",
    evaluate: (p) => {
      const { correct } = answerTotals(p.mastery)
      return { unlocked: correct >= 100, progressPct: toward(correct, 100) }
    },
  },
  {
    id: "systemsTour",
    titleKey: "achievements.systemsTour.title",
    descKey: "achievements.systemsTour.desc",
    icon: "globe",
    evaluate: (p) => ({ unlocked: systemsSeen(p.mastery) >= 6, progressPct: toward(systemsSeen(p.mastery), 6) }),
  },
  {
    id: "sevenDayStreak",
    titleKey: "achievements.sevenDayStreak.title",
    descKey: "achievements.sevenDayStreak.desc",
    icon: "flame",
    evaluate: (p) => ({ unlocked: streakDays(p.studyDays) >= 7, progressPct: toward(streakDays(p.studyDays), 7) }),
  },
  {
    id: "thirtyDayChallenge",
    titleKey: "achievements.thirtyDayChallenge.title",
    descKey: "achievements.thirtyDayChallenge.desc",
    icon: "calendar-days",
    evaluate: (p) => ({
      unlocked: p.dailyChallenge.bestStreak >= 30,
      progressPct: toward(p.dailyChallenge.bestStreak, 30),
    }),
  },
  {
    id: "labPractitioner",
    titleKey: "achievements.labPractitioner.title",
    descKey: "achievements.labPractitioner.desc",
    icon: "flask-conical",
    evaluate: (p) => ({
      unlocked: Object.keys(p.completedLabs).length >= 10,
      progressPct: toward(Object.keys(p.completedLabs).length, 10),
    }),
  },
  {
    id: "labMaster",
    titleKey: "achievements.labMaster.title",
    descKey: "achievements.labMaster.desc",
    icon: "microscope",
    evaluate: (p) => ({
      unlocked: Object.keys(p.completedLabs).length >= 25,
      progressPct: toward(Object.keys(p.completedLabs).length, 25),
    }),
  },
  {
    id: "deckKeeper",
    titleKey: "achievements.deckKeeper.title",
    descKey: "achievements.deckKeeper.desc",
    icon: "layers",
    evaluate: (p) => ({
      unlocked: Object.keys(p.flashcards).length >= 200,
      progressPct: toward(Object.keys(p.flashcards).length, 200),
    }),
  },
  {
    id: "dueZero",
    titleKey: "achievements.dueZero.title",
    descKey: "achievements.dueZero.desc",
    icon: "check-circle-2",
    evaluate: (p) => {
      const entries = Object.values(p.flashcards)
      const today = todayKey()
      const due = entries.filter((f) => f.due <= today).length
      if (entries.length < 50) return { unlocked: false, progressPct: toward(entries.length, 50) }
      // with a real deck, the bar follows the cleared fraction
      const pct = Math.round(((entries.length - due) / entries.length) * 100)
      return { unlocked: due === 0, progressPct: pct }
    },
  },
  {
    id: "sharpshooter",
    titleKey: "achievements.sharpshooter.title",
    descKey: "achievements.sharpshooter.desc",
    icon: "crosshair",
    evaluate: (p) => {
      const { correct, seen } = answerTotals(p.mastery)
      const accuracy = seen > 0 ? correct / seen : 0
      const unlocked = correct >= 25 && accuracy >= 0.9
      // both bars must fill: answers banked AND accuracy held
      const pct = Math.min(toward(correct, 25), Math.round((accuracy / 0.9) * 100))
      return { unlocked, progressPct: Math.max(0, Math.min(100, pct)) }
    },
  },
  {
    id: "examVeteran",
    titleKey: "achievements.examVeteran.title",
    descKey: "achievements.examVeteran.desc",
    icon: "graduation-cap",
    evaluate: (p) => ({ unlocked: p.exams.length >= 5, progressPct: toward(p.exams.length, 5) }),
  },
  {
    id: "teachingAssistant",
    titleKey: "achievements.teachingAssistant.title",
    descKey: "achievements.teachingAssistant.desc",
    icon: "brain",
    evaluate: (p) => {
      // the teach-back studio schedules every taught structure under its
      // own "teachback-<sid>" SM-2 key — one key per structure taught back
      const taught = Object.keys(p.flashcards).filter((k) => k.startsWith("teachback-")).length
      return { unlocked: taught >= 10, progressPct: toward(taught, 10) }
    },
  },
  {
    id: "atlasExplorer",
    titleKey: "achievements.atlasExplorer.title",
    descKey: "achievements.atlasExplorer.desc",
    icon: "bookmark",
    evaluate: (p) => ({ unlocked: p.bookmarks.length >= 15, progressPct: toward(p.bookmarks.length, 15) }),
  },
]

/** Evaluate the whole registry against one progress snapshot — the row
 *  order follows the registry, so grids and toasts stay stable. */
export function EvaluateAchievements(progress: AchievementProgress): AchievementRow[] {
  return AchievementRegistry.map((a) => {
    const { unlocked, progressPct } = a.evaluate(progress)
    return { id: a.id, unlocked, progressPct }
  })
}

/** The rows that flipped to unlocked between two evaluations (a run's
 *  before/after pair) — the daily challenge's toast strip lists these. */
export function NewlyUnlocked(prev: AchievementRow[], next: AchievementRow[]): AchievementRow[] {
  const before = new Set(prev.filter((r) => r.unlocked).map((r) => r.id))
  return next.filter((r) => r.unlocked && !before.has(r.id))
}

/** One registry entry by id (the panel's icon/title lookup). */
export function AchievementById(id: string): Achievement | undefined {
  return AchievementRegistry.find((a) => a.id === id)
}
