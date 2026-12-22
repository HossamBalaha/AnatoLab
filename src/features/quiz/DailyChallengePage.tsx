import { useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import {
  Award,
  Brain,
  CheckCircle2,
  FlaskConical,
  Layers3,
  RotateCcw,
  Target,
  Timer,
  XCircle,
  Zap,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { ensureSearchIndex, loadPhysio, loadSystem, type SearchRow } from "@/content/loader"
import { buildLabCards, isLabCardId } from "@/features/physiology/labCards"
import { QUIZ_CARD_BODY, QuizLoadError } from "@/features/quiz/QuizHubPage"
import { pickMcqs, seedFromId, shuffleOptions } from "@/quiz-engine/scoring"
import { isDue, review, type Grade } from "@/quiz-engine/sm2"
import { StructureLinksForQuestion, type SystemStructure } from "@/lib/conceptGraph"
import { AchievementById, EvaluateAchievements, NewlyUnlocked, type AchievementRow } from "@/lib/achievements"
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { masteryPct, useProgressStore, type MasteryEntry } from "@/stores/progress"
import { useQuizSettingsStore } from "@/stores/quizSettings"
import { asset, isQuizSystemId, SYSTEMS, todayKey, type QuizSystemId } from "@/lib/utils"
import { cn } from "@/lib/utils"
import type { Mcq } from "@/types/content"

/**
 * DailyChallengePage — DAILY-01 + WEAK-01: the Daily Challenge quest
 * (#/quiz/daily) and the adaptive weaknesses drill (#/quiz/daily?mode=weak).
 *
 * The daily run is a 10-minute mixed drill of ~12 items: one MCQ per each of
 * the four weakest structures (drawn from a 2–3 question sample of the
 * structure's system bank), the four most-overdue SM-2 cards served as
 * flashcard reveal+grade (writing straight through the SM-2 review()), and
 * four random MCQs from one random system — shuffled together, one question
 * at a time, with a live countdown whose expiry finishes the run where it
 * stands. Finishing records the day into the progress store's dailyChallenge
 * streak (a same-day rerun never inflates it).
 *
 * The weak mode reuses the same engine as an adaptive drill: the three
 * lowest-mastery systems that own quiz questions, four MCQs each, every
 * verdict written through the normal addResult path so mastery improves.
 */

/** The run's fixed shape — 12 items, a 10-minute budget. */
const DAILY_TOTAL = 12
const DAILY_MINUTES = 10

/** The adaptive drill's shape — 3 systems × 4 questions. */
const WEAK_SYSTEMS = 3
const WEAK_PER_SYSTEM = 4

const LETTERS = ["A", "B", "C", "D", "E", "F"] as const

/** One high-yield fact card from the shared flashcards deck. */
interface FactCard {
  id: string
  system: string
  front: { en: string }
  back: { en: string }
  tag: string
}

/** A due SM-2 card resolved from ANY deck into servable text faces. */
interface SrCard {
  id: string
  system: string
  kind: "structure" | "fact" | "lab"
  front: string
  back: string
}

/** One dealt item of the mixed run — a shuffled MCQ or a due SM-2 card. */
type RunItem =
  | {
      kind: "mcq"
      system: string
      q: Mcq
      options: string[]
      answer: number
      picked: number | null
      /** the atlas structure the question is about, when its bank tags
       *  resolve one — the weakest-structure picks know it by construction,
       *  the random ones link through the structure pool. */
      sid?: string
    }
  | {
      kind: "sr"
      card: SrCard
      /** the SM-2 grade once given (null = still ungraded). */
      graded: Grade | null
      /** whether the answer face is revealed. */
      revealed: boolean
    }

/** The module-level structure index (sid → its system + card faces) — built
 *  once from the shared cached all-systems sweep. */
let structureRows: Map<string, SearchRow> | null = null

/** Resolve the structure index, fetching every system bundle once. */
async function structureIndex(): Promise<Map<string, SearchRow>> {
  if (structureRows != null) return structureRows
  const rows = await ensureSearchIndex()
  structureRows = new Map(rows.map((r) => [r.sid, r]))
  return structureRows
}

/** The module-level fact-deck index (id → card) — the 2.7 MB shared deck is
 *  fetched only when a due fact card actually needs resolving. */
let factCards: Map<string, FactCard> | null = null

/** Resolve the shared fact deck, fetching it once. */
async function factIndex(): Promise<Map<string, FactCard>> {
  if (factCards != null) return factCards
  const manifest = await fetch(asset("data/flashcards.json")).then(
    (r) => r.json() as Promise<{ cards: FactCard[] }>,
  )
  factCards = new Map((manifest.cards ?? []).map((c) => [c.id, c]))
  return factCards
}

/** The lab topic a lab card id belongs to ("lab-<topic>-f-<formulaId>"). */
function labTopicOf(id: string): string | null {
  if (!id.startsWith("lab-")) return null
  const rest = id.slice(4)
  const f = rest.indexOf("-f-")
  const s = rest.indexOf("-s-")
  const cut = f === -1 ? s : s === -1 ? f : Math.min(f, s)
  if (cut <= 0) return null
  return rest.slice(0, cut)
}

/** Resolve ANY SM-2 deck key into a servable flashcard: lab keys through
 *  their topic's derived deck, fact keys through the shared fact deck, bare
 *  structure sids through the all-systems index. Returns null when the key
 *  has no text face here (micro slides, imported composite keys). */
async function resolveSrCard(id: string): Promise<SrCard | null> {
  if (isLabCardId(id)) {
    const topic = labTopicOf(id)
    if (topic == null) return null
    const file = await loadPhysio(topic)
    if (file == null) return null
    const card = buildLabCards(file).find((c) => c.id === id)
    if (card == null) return null
    return { id, system: card.system, kind: "lab", front: card.front, back: card.back }
  }
  if (id.startsWith("fact-")) {
    const facts = await factIndex()
    const card = facts.get(id)
    if (card == null) return null
    return { id, system: card.system, kind: "fact", front: card.front.en, back: card.back.en }
  }
  // micro slide cards need their image round; imported composite keys have
  // no anatomy face — neither can serve as a text flashcard here
  if (id.startsWith("micro-") || id.includes(":")) return null
  const rows = await structureIndex()
  const row = rows.get(id)
  if (row == null) return null
  return { id, system: row.system, kind: "structure", front: row.name, back: row.summary }
}

/** The mastery entries that point at real atlas structures (bare sids),
 *  weakest first — the daily run's targeting input. */
async function weakestStructures(
  mastery: Record<string, MasteryEntry>,
  count: number,
): Promise<{ sid: string; system: string }[]> {
  const rows = await structureIndex()
  const ranked = Object.entries(mastery)
    .map(([key, m]): { sid: string; system: string; pct: number; seen: number } | null => {
      const row = rows.get(key)
      return row ? { sid: key, system: row.system, pct: masteryPct(m), seen: m.seen } : null
    })
    .filter((x): x is { sid: string; system: string; pct: number; seen: number } => x != null)
    .sort((a, b) => a.pct - b.pct || b.seen - a.seen)
  return ranked.slice(0, count)
}

/** WEAK-01: the lowest-mastery systems that actually own quiz questions —
 *  every mastery key contributes to its system (composite quiz keys by
 *  prefix, bare structure sids through the index), and a system only rides
 *  when its bank holds at least one question. */
async function weakestQuizSystems(
  mastery: Record<string, MasteryEntry>,
  age: number | null,
): Promise<QuizSystemId[]> {
  const rows = await structureIndex()
  const acc = new Map<string, { correct: number; seen: number }>()
  for (const [key, m] of Object.entries(mastery)) {
    if (key.startsWith("selfcheck")) continue
    let sys: string | null = null
    if (key.includes(":")) {
      // the composite quiz grammar "<system>:<qid>" buckets by its prefix
      const prefix = key.slice(0, key.indexOf(":"))
      sys = isQuizSystemId(prefix) ? prefix : null
    } else {
      sys = rows.get(key)?.system ?? null
    }
    if (sys == null) continue
    const agg = acc.get(sys) ?? { correct: 0, seen: 0 }
    agg.correct += m.correct
    agg.seen += m.seen
    acc.set(sys, agg)
  }
  const ranked = [...acc.entries()]
    .map(([system, a]) => ({ system, pct: a.seen > 0 ? a.correct / a.seen : 0 }))
    .sort((a, b) => a.pct - b.pct)
  const out: QuizSystemId[] = []
  for (const r of ranked) {
    if (out.length >= WEAK_SYSTEMS) break
    if (!systemAllowedByAge(r.system, age)) continue
    const bundle = await loadSystem(r.system)
    if (bundle != null && bundle.quiz.mcq.length > 0) {
      out.push(r.system as QuizSystemId)
    }
  }
  return out
}

/** One MCQ wrapped as a run item — options shuffled per the quiz settings. */
function mcqItem(q: Mcq, system: string, dealSeed: number, shuffle: boolean, sid?: string): RunItem {
  const shuffled = shuffle ? shuffleOptions(q, seedFromId(q.id, dealSeed)) : null
  return {
    kind: "mcq",
    system,
    q,
    options: shuffled ? shuffled.options : q.options.en,
    answer: shuffled ? shuffled.answer : q.answer,
    picked: null,
    sid,
  }
}

/** Fisher–Yates over the run items so the mix truly interleaves. */
function shuffleItems(list: RunItem[]): RunItem[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Fisher–Yates over plain strings — the fresh-profile fallback picker. */
function shuffleSystems(list: readonly string[]): string[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** The anatomy pools a composition pass already loaded, keyed by system —
 *  built from the SAME loadSystem bundles the banks come from, so the
 *  question→structure links never fetch anything new. */
type StructurePools = Record<string, SystemStructure[]>

/** Stash a loaded bundle's anatomy into the pools map. */
function collectStructures(pools: StructurePools, system: string, bundle: Awaited<ReturnType<typeof loadSystem>>): void {
  if (bundle == null || pools[system] != null) return
  pools[system] = bundle.anatomy.structures.map((s) => ({ ...s, system: system as SystemStructure["system"] }))
}

/** Link every MCQ run item that has no sid yet — bank tags against the
 *  anatomy pools the run already loaded. */
function linkItems(items: RunItem[], pools: StructurePools): RunItem[] {
  return items.map((it) => {
    if (it.kind !== "mcq" || it.sid != null) return it
    const sid = StructureLinksForQuestion(it.q, pools[it.system] ?? [])[0]
    return sid != null ? { ...it, sid } : it
  })
}

/** DAILY-01: compose the daily challenge — 4 weakest-structure MCQs, the 4
 *  most-overdue SM-2 cards and 4 random-system MCQs, padded with extra MCQs
 *  when a bucket runs short (a fresh profile still gets a full drill). */
async function buildDailyItems(
  age: number | null,
  dealSeed: number,
  shuffle: boolean,
): Promise<RunItem[]> {
  const progress = useProgressStore.getState()
  const items: RunItem[] = []
  const pools: StructurePools = {}
  // (a) the four weakest structures — one MCQ each, drawn from a 2–3
  //     question sample of the structure's own system bank
  const weak = (await weakestStructures(progress.mastery, 4)).filter((w) =>
    systemAllowedByAge(w.system, age),
  )
  // (b) the four most-overdue SM-2 cards across every deck
  const dueIds = Object.entries(progress.flashcards)
    .filter(([, st]) => isDue(st))
    .sort((a, b) => a[1].due.localeCompare(b[1].due))
    .slice(0, 4)
    .map(([id]) => id)
  const srCards = (await Promise.all(dueIds.map((id) => resolveSrCard(id)))).filter(
    (c): c is SrCard => c != null && systemAllowedByAge(c.system, age),
  )
  // (c) one random age-allowed system carries the random bucket
  const pool = SYSTEMS.filter((s) => systemAllowedByAge(s, age))
  const randomSystem = pool[Math.floor(Math.random() * pool.length)] ?? "skeletal"
  // every bank the run needs, loaded through the shared cache
  const weakBanks = new Map<string, Mcq[]>()
  for (const w of weak) {
    if (!weakBanks.has(w.system)) {
      const bundle = await loadSystem(w.system)
      weakBanks.set(w.system, bundle?.quiz.mcq ?? [])
      collectStructures(pools, w.system, bundle)
    }
  }
  const randomBundle = await loadSystem(randomSystem)
  collectStructures(pools, randomSystem, randomBundle)
  const randomBank = randomBundle?.quiz.mcq ?? []
  // the due SR cards ride as flashcard items
  for (const card of srCards.slice(0, 4)) {
    items.push({ kind: "sr", card, graded: null, revealed: false })
  }
  // one MCQ per weakest structure, sampled from its system's bank — the
  // weakest structure's own sid rides the item by construction
  const leftovers: { q: Mcq; system: string }[] = []
  for (const w of weak) {
    const bank = weakBanks.get(w.system) ?? []
    if (bank.length === 0) continue
    const candidates = pickMcqs(bank, Math.min(3, bank.length), seedFromId(w.sid, dealSeed))
    const q = candidates[0] ?? bank[0]!
    items.push(mcqItem(q, w.system, dealSeed, shuffle, w.sid))
    for (const extra of candidates.slice(1)) {
      leftovers.push({ q: extra, system: w.system })
    }
  }
  // four random MCQs from the random system's bank
  const randomPicks = pickMcqs(randomBank, 4, dealSeed + 17)
  for (const q of randomPicks) {
    items.push(mcqItem(q, randomSystem, dealSeed, shuffle))
  }
  // pad short runs (fewer weak structures / due cards) back toward 12 items
  const padPool = [
    ...randomBank.filter((q) => !randomPicks.includes(q)).map((q) => ({ q, system: randomSystem })),
    ...leftovers,
  ]
  for (const pad of padPool) {
    if (items.length >= DAILY_TOTAL) break
    items.push(mcqItem(pad.q, pad.system, dealSeed, shuffle))
  }
  return linkItems(shuffleItems(items), pools)
}

/** WEAK-01: compose the adaptive drill — the three weakest systems that own
 *  quiz questions, four MCQs each (a fresh profile falls back to three
 *  random systems). */
async function buildWeakItems(
  age: number | null,
  dealSeed: number,
  shuffle: boolean,
): Promise<RunItem[]> {
  const progress = useProgressStore.getState()
  let systems = await weakestQuizSystems(progress.mastery, age)
  if (systems.length < WEAK_SYSTEMS) {
    // a fresh (or thin) profile — random age-allowed systems fill the
    // empty seats so the drill always spans three systems
    const pool = SYSTEMS.filter((s) => systemAllowedByAge(s, age) && !systems.includes(s))
    systems = [
      ...systems,
      ...(shuffleSystems(pool).slice(0, WEAK_SYSTEMS - systems.length) as QuizSystemId[]),
    ]
  }
  const items: RunItem[] = []
  const pools: StructurePools = {}
  for (const system of systems) {
    const bundle = await loadSystem(system)
    collectStructures(pools, system, bundle)
    const bank = bundle?.quiz.mcq ?? []
    for (const q of pickMcqs(bank, WEAK_PER_SYSTEM, dealSeed + system.length)) {
      items.push(mcqItem(q, system, dealSeed, shuffle))
    }
  }
  return linkItems(shuffleItems(items), pools)
}

/** The layout-matched loading placeholder — title row, progress strip, the
 *  question footprint — with live-region semantics (the SKL idiom). */
function DailySkeleton() {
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
      <div className="flex items-center justify-between pb-4">
        <SkeletonBlock className="h-8 w-56 rounded-lg" />
        <SkeletonBlock className="h-6 w-24 rounded-full" delay={80} />
      </div>
      <SkeletonBlock className="h-1.5 w-full rounded-full" delay={120} />
      <SkeletonBlock className="mt-4 h-48 w-full rounded-2xl" delay={180} />
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonBlock key={i} className="h-11 rounded-xl" delay={240 + i * 90} />
        ))}
      </div>
    </div>
  )
}

export function DailyChallengePage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  // WEAK-01: ?mode=weak swaps the composition from the daily quest to the
  // adaptive three-weakest-systems drill
  const weakMode = searchParams.get("mode") === "weak"
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const touchStudy = useProgressStore((s) => s.touchStudy)
  const completeDailyChallenge = useProgressStore((s) => s.completeDailyChallenge)
  const recordQuestionEvent = useProgressStore((s) => s.recordQuestionEvent)
  const daily = useProgressStore((s) => s.dailyChallenge)
  const flashcards = useProgressStore((s) => s.flashcards)
  const shuffleOptionsOn = useQuizSettingsStore((s) => s.mcq.shuffleOptions)

  const [phase, setPhase] = useState<"intro" | "loading" | "run" | "done">("intro")
  const [items, setItems] = useState<RunItem[] | null>(null)
  const [idx, setIdx] = useState(0)
  const [score, setScore] = useState(0)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const [dealSeed, setDealSeed] = useState(1)
  // the live tallies the finishing path reads (interval closures must never
  // see a stale score)
  const scoreRef = useRef(0)
  const totalRef = useRef(0)
  const finishedRef = useRef(false)
  // the per-item clock — every MCQ verdict's event ms field reads it
  const itemStartRef = useRef(Date.now())
  // ——— the achievements toast strip (GAM-01) ———
  const achievementsBeforeRef = useRef<AchievementRow[] | null>(null)
  const [newAchievements, setNewAchievements] = useState<AchievementRow[]>([])

  const doneToday = daily.lastDate === todayKey()

  /** Deal a fresh run — the one composition entry point for both modes. */
  const start = () => {
    setPhase("loading")
    setLoadFailed(false)
    setNewAchievements([])
    // the achievement snapshot the finished run will be compared against
    achievementsBeforeRef.current = EvaluateAchievements(useProgressStore.getState())
    const age = useAgeGateStore.getState().age
    const build = weakMode
      ? buildWeakItems(age, dealSeed, shuffleOptionsOn)
      : buildDailyItems(age, dealSeed, shuffleOptionsOn)
    build
      .then((built) => {
        if (built.length === 0) {
          setLoadFailed(true)
          setPhase("intro")
          return
        }
        setItems(built)
        totalRef.current = built.length
        scoreRef.current = 0
        finishedRef.current = false
        itemStartRef.current = Date.now()
        setIdx(0)
        setScore(0)
        setSecondsLeft(weakMode ? 0 : DAILY_MINUTES * 60)
        setPhase("run")
      })
      .catch(() => {
        setLoadFailed(true)
        setPhase("intro")
      })
  }

  /** Close the run wherever it stands — records the daily streak once,
   *  freezes the end screen (double-finish guarded by the ref) and lists
   *  the achievements this run unlocked. */
  const finishRun = () => {
    if (finishedRef.current) return
    finishedRef.current = true
    const correct = scoreRef.current
    const total = totalRef.current
    if (!weakMode) {
      completeDailyChallenge(correct, total)
    }
    // the achievement toast strip — only what THIS run flipped to unlocked
    const before = achievementsBeforeRef.current
    if (before != null) {
      const fresh = NewlyUnlocked(before, EvaluateAchievements(useProgressStore.getState()))
      if (fresh.length > 0) {
        setNewAchievements(fresh)
        toast.success(t("quiz.daily.achievementsToast", { count: fresh.length }))
      }
    }
    setPhase("done")
  }

  // the countdown — one tick per second while the run is live
  useEffect(() => {
    if (weakMode || phase !== "run" || items == null) return
    const id = window.setInterval(() => {
      setSecondsLeft((s) => Math.max(0, s - 1))
    }, 1000)
    return () => window.clearInterval(id)
  }, [weakMode, phase, items])

  // an expired clock finishes the run exactly where it stands (the grace)
  useEffect(() => {
    if (weakMode || phase !== "run" || items == null || secondsLeft > 0) return
    finishRun()
    // finishRun is a stable ref-guarded closer over the live tallies
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, weakMode, phase, items])

  const current = items?.[idx] ?? null
  const answered =
    current != null && (current.kind === "mcq" ? current.picked != null : current.graded != null)

  // every served item starts its own clock — the MCQ event's ms field reads it
  useEffect(() => {
    itemStartRef.current = Date.now()
  }, [idx, phase])

  /** Pick an MCQ option — the verdict lands in the same composite
   *  "<system>:<qid>" mastery grammar every other MCQ surface writes, plus
   *  the per-question event log (mode daily/weak, timing, difficulty and —
   *  when the item's tags resolved one — the structure it was about). */
  const choose = (option: number) => {
    const cur = items?.[idx]
    if (cur == null || cur.kind !== "mcq" || cur.picked != null) return
    const ok = option === cur.answer
    const at = Date.now()
    addResult(`${cur.system}:${cur.q.id}`, ok)
    recordQuestionEvent({
      qid: cur.q.id,
      system: cur.system,
      mode: weakMode ? "weak" : "daily",
      sid: cur.sid,
      correct: ok,
      ms: Math.max(0, at - itemStartRef.current),
      difficulty: cur.q.difficulty,
      at,
    })
    if (ok) {
      scoreRef.current += 1
      setScore(scoreRef.current)
    }
    setItems((prev) => {
      if (prev == null) return prev
      const copy = [...prev]
      copy[idx] = { ...cur, picked: option }
      return copy
    })
  }

  /** Grade a due SM-2 card — the honest four-step confidence rating writing
   *  straight through the SM-2 scheduler (Again=1, Hard=3, Good=4, Easy=5). */
  const gradeSr = (g: Grade) => {
    const cur = items?.[idx]
    if (cur == null || cur.kind !== "sr" || cur.graded != null) return
    const base = flashcards[cur.card.id] ?? {
      ease: 2.5,
      interval: 0,
      due: todayKey(),
      reps: 0,
      lapses: 0,
    }
    setFlashcard(cur.card.id, review(base, g))
    touchStudy()
    if (g >= 3) {
      scoreRef.current += 1
      setScore(scoreRef.current)
    }
    setItems((prev) => {
      if (prev == null) return prev
      const copy = [...prev]
      copy[idx] = { ...cur, graded: g }
      return copy
    })
  }

  /** Reveal an SR card's answer face. */
  const revealSr = () => {
    setItems((prev) => {
      if (prev == null) return prev
      const cur = prev[idx]
      if (cur == null || cur.kind !== "sr" || cur.revealed) return prev
      const copy = [...prev]
      copy[idx] = { ...cur, revealed: true }
      return copy
    })
  }

  /** Advance to the next item — the last one closes the run. */
  const next = () => {
    if (items == null) return
    if (idx + 1 >= items.length) {
      finishRun()
      return
    }
    setIdx(idx + 1)
  }

  /** Restart with a fresh deal of the same composition rules. */
  const restart = () => {
    setDealSeed((s) => s + 1)
    setPhase("intro")
  }

  // ——— the intro screen ————————————————————————————————————————
  if (phase === "intro" || (phase === "loading" && loadFailed)) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        {loadFailed && (
          <div className="pb-4">
            <QuizLoadError onRetry={start} />
          </div>
        )}
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
            <div className="flex items-start justify-between gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
                {weakMode ? (
                  <Target className="size-5" aria-hidden />
                ) : (
                  <Zap className="size-5" aria-hidden />
                )}
              </span>
              {!weakMode && (
                <span className="flex items-center gap-1.5" data-testid="daily-streak-chip">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber/50 bg-amber-soft px-2 py-0.5 text-[0.6875rem] font-black text-amber">
                    <span className="size-1.5 rounded-full bg-amber" aria-hidden />
                    {t("quiz.daily.streakBadge", { count: daily.streak })}
                  </span>
                  <span className="text-[0.6875rem] font-bold text-ink-faint">
                    {t("quiz.daily.bestBadge", { count: daily.bestStreak })}
                  </span>
                </span>
              )}
            </div>
            <h1 className="text-2xl font-black tracking-tight">
              {weakMode ? t("quiz.weak.title") : t("quiz.daily.title")}
            </h1>
            <p className="text-sm leading-relaxed text-ink-soft">
              {weakMode ? t("quiz.weak.desc") : t("quiz.daily.desc")}
            </p>
            {!weakMode && (
              <ul className="m-0 grid list-none gap-1.5 p-0 text-sm text-ink-soft">
                <li className="flex items-center gap-2">
                  <Target className="size-4 shrink-0 text-primary" aria-hidden />
                  {t("quiz.daily.mixWeak")}
                </li>
                <li className="flex items-center gap-2">
                  <Brain className="size-4 shrink-0 text-primary" aria-hidden />
                  {t("quiz.daily.mixDue")}
                </li>
                <li className="flex items-center gap-2">
                  <Layers3 className="size-4 shrink-0 text-primary" aria-hidden />
                  {t("quiz.daily.mixRandom")}
                </li>
                <li className="flex items-center gap-2">
                  <Timer className="size-4 shrink-0 text-primary" aria-hidden />
                  {t("quiz.daily.mixTimer", { min: DAILY_MINUTES })}
                </li>
              </ul>
            )}
            {doneToday && daily.lastResult != null && !weakMode && (
              <p className="m-0 rounded-xl border border-primary/40 bg-primary-soft/50 px-3 py-2 text-xs font-bold text-primary">
                {t("quiz.daily.doneToday", {
                  correct: daily.lastResult.correct,
                  total: daily.lastResult.total,
                })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={start}>{t("common.start")}</Button>
              <Link
                to="/quiz"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
              >
                {t("quiz.hub")}
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    )
  }

  if (phase === "loading") {
    return <DailySkeleton />
  }

  // ——— the end screen ————————————————————————————————————————
  if (phase === "done" || current == null) {
    const total = totalRef.current
    const pct = total > 0 ? Math.round((score / total) * 100) : 0
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`} data-testid="daily-end">
            <p className="text-5xl font-black text-primary">{pct}%</p>
            <p className="text-ink-soft">
              {t("quiz.daily.finalScore", { score, total })}
            </p>
            {/* the streak celebration — the fresh record straight from the store */}
            {!weakMode && (
              <p
                className="mx-auto mb-0 inline-flex items-center gap-1.5 rounded-full border border-amber/50 bg-amber-soft px-3 py-1.5 text-xs font-black text-amber"
                data-testid="daily-end-streak"
              >
                <span className="size-2 rounded-full bg-amber" aria-hidden />
                {t("quiz.daily.streakCelebration", { count: daily.streak })} ·{" "}
                {t("quiz.daily.bestBadge", { count: daily.bestStreak })}
              </p>
            )}
            {weakMode && (
              <p className="mb-0 text-xs font-semibold text-ink-faint">
                {t("quiz.weak.doneNote")}
              </p>
            )}
            {/* the achievement strip — every medal THIS run unlocked */}
            {newAchievements.length > 0 && (
              <div className="grid justify-center gap-2" data-testid="daily-achievements-strip">
                <p className="text-xs font-black uppercase tracking-wider text-ink-faint">
                  {t("quiz.daily.achievementsTitle")}
                </p>
                <ul className="flex flex-wrap justify-center gap-2">
                  {newAchievements.map((row) => (
                    <li
                      key={row.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-correct/50 bg-correct-soft px-2.5 py-1 text-xs font-black text-correct"
                    >
                      <Award className="size-3.5" aria-hidden />
                      {t(AchievementById(row.id)?.titleKey ?? "achievements.title")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-center gap-3">
              <Button onClick={restart}>
                <RotateCcw className="size-4" />
                {t("quiz.again")}
              </Button>
              <Link
                to="/quiz"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong px-5 text-sm font-semibold hover:bg-surface-2"
              >
                {t("quiz.hub")}
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    )
  }

  // ——— the live run ————————————————————————————————————————
  const timerBadge =
    !weakMode ? (
      <Badge variant={secondsLeft < 60 ? "accent" : "default"}>
        <Timer className="mr-1 size-3.5" aria-hidden />
        {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}
      </Badge>
    ) : null

  return (
    <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="text-2xl font-black tracking-tight">
          {weakMode ? t("quiz.weak.title") : t("quiz.daily.title")}
        </h1>
        <div className="flex items-center gap-2">
          <Badge>
            {t("quiz.score")} {score}/{items!.length}
          </Badge>
          {timerBadge}
          <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
            {t("quiz.hub")}
          </Link>
        </div>
      </div>

      {/* the progress strip — bar + counter */}
      <div className="pb-4">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          {t("quiz.question")} {idx + 1}/{items!.length}
        </p>
        <div className="pt-1.5">
          <Progress value={(idx / items!.length) * 100} />
        </div>
      </div>

      <Card>
        <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY}`}>
          {current.kind === "mcq" ? (
            <>
              {/* the MCQ face — the same option idiom the MCQ mode uses */}
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                <span className="capitalize">{current.system.replace(/-/g, " ")}</span>
                <span>
                  {t("quiz.difficulty")} {current.q.difficulty}/3
                </span>
              </div>
              <p className="text-lg font-bold leading-snug">{current.q.stem.en}</p>
              <ul className="grid gap-2">
                {current.options.map((opt, i) => {
                  const isPicked = current.picked === i
                  const isAnswer = current.answer === i
                  const revealed = current.picked != null
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        disabled={revealed}
                        onClick={() => choose(i)}
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border p-4 text-left text-sm font-medium transition-colors",
                          revealed
                            ? isAnswer
                              ? "border-correct bg-correct-soft text-ink"
                              : isPicked
                                ? "border-wrong bg-wrong-soft text-ink"
                                : "border-line bg-surface text-ink-faint"
                            : "border-line bg-surface hover:border-primary hover:bg-surface-2",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-lg text-sm font-black",
                            revealed && isAnswer
                              ? "bg-correct text-white"
                              : revealed && isPicked
                                ? "bg-wrong text-white"
                                : "bg-bg-soft text-ink-soft",
                          )}
                        >
                          {LETTERS[i]}
                        </span>
                        <span className="flex-1">{opt}</span>
                        {revealed && isAnswer && <CheckCircle2 className="size-4 shrink-0 text-correct" />}
                        {revealed && isPicked && !isAnswer && <XCircle className="size-4 shrink-0 text-wrong" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {current.picked != null && (
                <div
                  className={cn(
                    "flex items-start gap-2 rounded-xl p-4 text-sm leading-relaxed",
                    current.picked === current.answer ? "bg-correct-soft" : "bg-wrong-soft",
                  )}
                  role="status"
                  aria-live="polite"
                >
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "font-bold",
                        current.picked === current.answer ? "text-correct" : "text-wrong",
                      )}
                    >
                      {current.picked === current.answer
                        ? t("quiz.correctLabel")
                        : t("quiz.wrongLabel")}{" "}
                    </span>
                    {current.q.explanation.en}
                  </span>
                </div>
              )}
            </>
          ) : (
            <>
              {/* the SM-2 flashcard face — reveal, then the four grades */}
              <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                <span className="flex items-center gap-1.5">
                  {current.card.kind === "lab" ? (
                    <FlaskConical className="size-3.5 text-primary" aria-hidden />
                  ) : (
                    <Brain className="size-3.5 text-primary" aria-hidden />
                  )}
                  {t("quiz.daily.dueCard")}
                </span>
                <span className="capitalize">{current.card.system.replace(/-/g, " ")}</span>
              </div>
              <p className="text-2xl font-black leading-tight tracking-tight">{current.card.front}</p>
              {current.revealed ? (
                <div className="rounded-xl border border-primary bg-surface-2/50 p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">
                    {t("quiz.flashcards.back")}
                  </p>
                  <p className="pt-1 text-sm leading-relaxed">{current.card.back}</p>
                </div>
              ) : (
                <Button variant="soft" onClick={revealSr} className="justify-self-start">
                  {t("quiz.flashcards.flipBtn")}
                </Button>
              )}
              {/* the four-step confidence rating — each grade writes through
                  the SM-2 scheduler exactly like the flashcards mode */}
              {current.revealed && current.graded == null && (
                <div className="grid gap-2 sm:grid-cols-4" data-testid="daily-sr-grades">
                  {([1, 3, 4, 5] as Grade[]).map((g) => (
                    <Button
                      key={g}
                      variant={g === 1 ? "accent" : g === 4 ? "outline" : "soft"}
                      onClick={() => gradeSr(g)}
                    >
                      {t(
                        g === 1
                          ? "quiz.flashcards.again"
                          : g === 3
                            ? "quiz.flashcards.hard"
                            : g === 4
                              ? "quiz.flashcards.good"
                              : "quiz.flashcards.easy",
                      )}
                    </Button>
                  ))}
                </div>
              )}
              {current.graded != null && (
                <p
                  className="mb-0 rounded-xl border border-primary/40 bg-primary-soft/50 px-3 py-2 text-xs font-bold text-primary"
                  role="status"
                  aria-live="polite"
                >
                  {t("quiz.daily.srRescheduled")}
                </p>
              )}
            </>
          )}
          <div className="flex justify-end">
            {answered ? (
              <Button onClick={next}>
                {idx + 1 >= items!.length ? t("quiz.finish") : t("common.next")}
              </Button>
            ) : (
              <span className="text-xs text-ink-faint">
                {current.kind === "mcq" ? t("quiz.pickOption") : t("quiz.daily.gradeHint")}
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* the run stepper — one segment per item, tinted by verdict */}
      <div
        className="flex items-center gap-1 pt-4"
        role="progressbar"
        aria-label={t("quiz.progressLabel")}
        aria-valuenow={idx + 1}
        aria-valuemin={1}
        aria-valuemax={items!.length}
      >
        {items!.map((it, i) => {
          const state =
            it.kind === "mcq"
              ? it.picked == null
                ? i === idx
                  ? "cursor"
                  : "todo"
                : it.picked === it.answer
                  ? "correct"
                  : "wrong"
              : it.graded == null
                ? i === idx
                  ? "cursor"
                  : "todo"
                : it.graded >= 3
                  ? "correct"
                  : "wrong"
          return (
            <span
              key={i}
              title={`${t("quiz.question")} ${i + 1}`}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                state === "todo" && "bg-line",
                state === "cursor" && "bg-primary",
                state === "correct" && "bg-correct",
                state === "wrong" && "bg-wrong",
              )}
            />
          )
        })}
      </div>
    </section>
  )
}
