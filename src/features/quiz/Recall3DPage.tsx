import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useParams, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { Boxes, CheckCircle2, MonitorOff, RotateCcw, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Viewer3D } from "@/components/common/Viewer3D"
import { SkeletonBlock, SkeletonCard } from "@/components/common/skeleton/SkeletonLoader"
import { loadModelManifest } from "@/three/loaders/bodyparts"
import { loadSystem, structureByIdGlobal } from "@/content/loader"
import { isSystemId, todayKey, type SystemId } from "@/lib/utils"
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { webglSupported } from "@/lib/webgl"
import { useProgressStore, type FlashcardState } from "@/stores/progress"
import { isDue, review } from "@/quiz-engine/sm2"
import { seedFromId, shuffle, shuffleOptions, type ShuffledMcq } from "@/quiz-engine/scoring"
import { buildSystem } from "@/three/registry"
import type { SceneManager } from "@/three/scene/SceneManager"
import type { Mcq, Structure } from "@/types/content"
import { QUIZ_CARD_BODY, QuizLoadError } from "@/features/quiz/QuizHubPage"
import { systemLabel } from "@/lib/systemLabel"

/**
 * Recall3DPage — the spaced-repetition 3D model recall.
 *
 * The flashcard deck's "card front" is a live 3D model: each round loads the
 * system, throws the camera to a random orientation (a pure, testable
 * RandomView nudge), briefly pulses the target structure, then asks the
 * student to name it from four same-system options. The queue is due-first
 * over the deck's own SM-2 states (recall3d-<sid>), so structures scheduled
 * for today resurface before fresh ones — the same scheduling contract the
 * flashcard deck follows. A reverse mode (?reverse=1) flips the ask: the
 * name is shown and the student clicks the structure on the model, exactly
 * like the 3D-ID quiz's forward mode.
 */

/** One recall round — the target plus its four name options. */
interface RecallItem {
  target: string
  options: { id: string; name: string }[]
  answerIdx: number
}

/** The pure random camera nudge for a round: deterministic from the seed,
 *  bounded so every orientation stays a legal, inspectable pose. */
export function RandomView(seed: number): { az: number; el: number; zoom: number } {
  // az swings ±60° around the reset pose, el ±35°, zoom 0.6..1.6
  const az = ((seed * 37) % 121) - 60
  const el = ((seed * 53) % 71) - 35
  const zoom = 0.6 + ((seed * 29) % 101) / 100
  return { az, el, zoom }
}

/** The default session size. */
const DEFAULT_COUNT = 10
/** How long the target pulses before the question opens. */
const PULSE_MS = 900

/** Build the due-first queue from the pool: due SM-2 cards first (oldest
 *  due first), then the freshest-unseen, capped at the session size. */
function buildRecallQueue(
  pool: Structure[],
  count: number,
  flashcards: Record<string, FlashcardState>,
  dealSeed: number,
): string[] {
  const scored = pool.map((s) => {
    const st = flashcards[`recall3d-${s.id}`]
    return { sid: s.id, st, due: st ? isDue(st) : true }
  })
  const due = scored
    .filter((x) => x.due)
    .sort((a, b) => (a.st?.due ?? "").localeCompare(b.st?.due ?? ""))
    .map((x) => x.sid)
  const notDue = shuffle(
    scored.filter((x) => !x.due).map((x) => x.sid),
    dealSeed,
  )
  return [...due, ...notDue].slice(0, count)
}

/** Wrap four structure names as a shuffled pseudo-question (the scoring
 *  engine's own shuffleOptions remaps the keyed answer). */
function nameOptions(target: Structure, pool: Structure[], seed: number): ShuffledMcq {
  const distractors = shuffle(
    pool.filter((s) => s.id !== target.id),
    seed,
  ).slice(0, 3)
  const pseudo: Mcq = {
    id: `recall3d-${target.id}`,
    stem: { en: "" },
    options: { en: [target.name.en, ...distractors.map((d) => d.name.en)] },
    answer: 0,
    explanation: { en: "" },
    difficulty: 1,
    tags: [],
  }
  return shuffleOptions(pseudo, seed)
}

/** The layout-matched loading placeholder. */
function RecallSkeleton() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <span className="sr-only">{t("common.loading")}</span>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <SkeletonBlock className="h-[440px] rounded-2xl lg:h-[560px]" />
        <SkeletonCard rows={5} />
      </div>
    </div>
  )
}

export function Recall3DPage() {
  const { t } = useTranslation()
  const { system: raw } = useParams()
  const [searchParams] = useSearchParams()
  const system = isSystemId(raw ?? "") ? (raw as SystemId) : "skeletal"
  // the age gate: an age-sensitive deck redirects to the hub until an adult age is confirmed
  useAgeGateRedirect(systemAllowedByAge(system, useAgeGateStore.getState().age), "/quiz")
  // the reverse mode: given the name, click the structure
  const reverse = searchParams.get("reverse") === "1"
  const countParam = searchParams.get("count")
  const count =
    countParam != null && /^\d+$/.test(countParam) ? Math.max(3, Math.min(30, Number(countParam))) : DEFAULT_COUNT

  const mgr = useRef<SceneManager | null>(null)
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)

  const [pool, setPool] = useState<Structure[] | null>(null)
  const [queue, setQueue] = useState<RecallItem[]>([])
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const poolRef = useRef<Structure[]>([])

  // load the system bundle + the mesh manifest — the same two legs the
  // 3D-ID quiz loads, with the same failure contract
  useEffect(() => {
    let alive = true
    setLoadFailed(false)
    setPool(null)
    setQueue([])
    const load = async () => {
      const manifest = await loadModelManifest().catch(() => null)
      if (!alive) return
      const b = await loadSystem(system).catch(() => null)
      if (!alive) return
      if (!b) {
        setLoadFailed(true)
        return
      }
      const realSet = new Set(manifest?.systems[system]?.real ?? [])
      const meshPool = realSet.size
        ? b.anatomy.structures.filter((s) => realSet.has(s.id))
        : b.anatomy.structures
      poolRef.current = meshPool.length >= 4 ? meshPool : b.anatomy.structures
      if (poolRef.current.length === 0) {
        setLoadFailed(true)
        return
      }
      setPool(poolRef.current)
    }
    void load().catch(() => {
      if (alive) setLoadFailed(true)
    })
    return () => {
      alive = false
    }
     
  }, [system, loadAttempt])

  // build the due-first queue once the pool lands (and on replay)
  useEffect(() => {
    if (pool == null) return
    const flashcards = useProgressStore.getState().flashcards
    const dealSeed = Date.now() % 1000
    const sids = buildRecallQueue(pool, count, flashcards, dealSeed)
    setQueue(
      sids.map((sid, i) => {
        const target = pool.find((s) => s.id === sid)!
        const shuffled = nameOptions(target, pool, seedFromId(sid, i + 7))
        return {
          target: sid,
          options: shuffled.options.map((name, j) => ({ id: `opt-${j}`, name })),
          answerIdx: shuffled.answer,
        }
      }),
    )
    setIdx(0)
    setPicked(null)
    setScore(0)
    setDone(false)
     
  }, [pool, count])

  const current = queue[idx] ?? null
  const answered = picked !== null
  const correct = current != null && current.options[current.answerIdx]?.id === picked
  const targetName = current ? structureByIdGlobal(current.target)?.structure.name.en ?? current.target : ""

  // the random camera + the pulse: every round opens on a fresh pose, the
  // target pulses briefly (forward mode), then the question stands alone
  useEffect(() => {
    if (current == null || done) return
    const manager = mgr.current
    if (manager == null) return
    // the pose: reset first so the nudge starts from the canonical frame
    manager.resetView()
    const view = RandomView(seedFromId(current.target, idx + 3))
    manager.nudgeOrbit(view.az, view.el)
    manager.zoomBy(view.zoom)
    if (!reverse) {
      manager.pulse(current.target, PULSE_MS)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, queue, reverse, done])

  /** Write the round verdict: SM-2 recall3d-<sid> + the mastery map. */
  const recordVerdict = (sid: string, ok: boolean) => {
    const key = `recall3d-${sid}`
    const base: FlashcardState =
      useProgressStore.getState().flashcards[key] ??
      { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
    setFlashcard(key, review(base, ok ? 4 : 1))
    addResult(sid, ok)
  }

  /** Forward mode: pick one of the four names. */
  const chooseName = (optionId: string) => {
    if (current == null || answered) return
    setPicked(optionId)
    const ok = current.options[current.answerIdx]?.id === optionId
    if (ok) {
      setScore((s) => s + 1)
      toast.success(t("quiz.id3d.correct"))
    } else {
      toast.error(t("quiz.id3d.wrong"))
    }
    recordVerdict(current.target, ok)
    mgr.current?.pulse(current.target, 700)
  }

  /** Reverse mode: click the named structure on the model. */
  const onPick = (sid: string | null) => {
    if (current == null || answered || reverse === false) return
    if (sid == null) return
    setPicked(sid)
    const ok = sid === current.target
    if (ok) {
      setScore((s) => s + 1)
      toast.success(t("quiz.id3d.correct"))
    } else {
      toast.error(t("quiz.id3d.wrong"))
      mgr.current?.flash(sid, 900)
    }
    recordVerdict(current.target, ok)
    mgr.current?.pulse(current.target, 700)
  }

  const next = () => {
    setPicked(null)
    if (idx + 1 >= queue.length) setDone(true)
    else setIdx((i) => i + 1)
  }

  const restart = () => {
    const p = poolRef.current
    if (p.length === 0) return
    const flashcards = useProgressStore.getState().flashcards
    const sids = buildRecallQueue(p, count, flashcards, Date.now() % 1000)
    setQueue(
      sids.map((sid, i) => {
        const target = p.find((s) => s.id === sid)!
        const shuffled = nameOptions(target, p, seedFromId(sid, i + 7))
        return {
          target: sid,
          options: shuffled.options.map((name, j) => ({ id: `opt-${j}`, name })),
          answerIdx: shuffled.answer,
        }
      }),
    )
    setIdx(0)
    setPicked(null)
    setScore(0)
    setDone(false)
  }

  const build = useMemo(() => () => buildSystem(system), [system])
  const nameOf = useCallback((sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid, [])

  if (loadFailed) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <QuizLoadError onRetry={() => setLoadAttempt((a) => a + 1)} />
      </section>
    )
  }

  if (pool == null || queue.length === 0) {
    return <RecallSkeleton />
  }

  // the 3D quiz family cannot run without WebGL — point at the MCQ mode
  if (!webglSupported()) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-surface-2">
              <MonitorOff className="size-7 text-primary" />
            </div>
            <h1 className="text-2xl font-black tracking-tight">{t("viewer.fallbackTitle")}</h1>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-soft">{t("viewer.id3dNotice")}</p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <Link
                to={`/quiz/mcq/${system}`}
                className="inline-flex h-11 items-center rounded-xl bg-primary px-6 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
              >
                {t("viewer.id3dCta")}
              </Link>
              <Link
                to="/quiz"
                className="inline-flex h-11 items-center rounded-xl border border-line-strong bg-surface px-6 text-sm font-semibold transition-colors hover:bg-surface-2"
              >
                {t("quiz.hub")}
              </Link>
            </div>
          </CardContent>
        </Card>
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <Boxes className="size-6 text-primary" aria-hidden />
          {t("quiz.recall3dTitle")} <span className="capitalize text-primary">{systemLabel(system)}</span>
          {reverse && (
            <span className="ml-2 rounded-full border border-primary/30 bg-primary-soft/50 px-2 py-0.5 align-middle text-[0.625rem] font-bold uppercase tracking-wide text-primary">
              {t("quiz.recall.reverseTag")}
            </span>
          )}
        </h1>
        <div className="flex items-center gap-2">
          <Badge>
            {t("quiz.score")} {score}/{queue.length}
          </Badge>
          <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
            {t("quiz.hub")}
          </Link>
        </div>
      </div>

      {done ? (
        <Card className="mx-auto max-w-lg">
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <p className="text-5xl font-black text-primary">
              {Math.round((score / queue.length) * 100)}%
            </p>
            <p className="text-ink-soft">{t("quiz.id3d.finalScore", { score, total: queue.length })}</p>
            <p className="text-xs text-ink-faint">{t("quiz.recall.scheduledNote")}</p>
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
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="relative h-[440px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card lg:h-[560px]">
            <Viewer3D
              build={build}
              onPick={reverse ? onPick : undefined}
              onReady={(m) => {
                mgr.current = m
              }}
              nameOf={nameOf}
              realFor={system}
              // labels would name the pulsing target — the answer must hide
              labels={false}
            />
          </div>
          <div className="grid content-start gap-4">
            <Card>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                  <span>
                    {t("quiz.question")} {idx + 1}/{queue.length}
                  </span>
                  <span>{reverse ? t("quiz.id3d.tapHint") : t("quiz.recall.nameTag")}</span>
                </div>
                <Progress value={((idx + (answered ? 1 : 0)) / queue.length) * 100} />
                {reverse ? (
                  /* reverse mode: find the named structure on the model */
                  <>
                    <p className="pt-2 text-xl font-black leading-tight">
                      {t("quiz.id3d.find")}{" "}
                      <span className="text-primary">{answered ? targetName : t("quiz.id3d.hidden")}</span>
                    </p>
                    {!answered && <p className="text-sm italic text-ink-faint">{t("quiz.id3d.tapHint")}</p>}
                  </>
                ) : (
                  /* forward mode: name the highlighted structure */
                  <>
                    <p className="pt-2 text-xl font-black leading-tight">{t("quiz.recall.namePrompt")}</p>
                    {!answered && <p className="text-sm italic text-ink-faint">{t("quiz.recall.nameHint")}</p>}
                    <ul className="grid gap-2">
                      {current.options.map((o, i) => {
                        const isPicked = picked === o.id
                        const isAnswer = answered && i === current.answerIdx
                        return (
                          <li key={o.id}>
                            <button
                              type="button"
                              disabled={answered}
                              onClick={() => chooseName(o.id)}
                              className={`flex w-full items-center gap-3 rounded-xl border p-3.5 text-left text-sm font-medium transition-colors ${
                                answered
                                  ? isAnswer
                                    ? "border-correct bg-correct-soft text-ink"
                                    : isPicked
                                      ? "border-wrong bg-wrong-soft text-ink"
                                      : "border-line text-ink-faint"
                                  : "border-line bg-surface hover:border-primary hover:bg-surface-2"
                              }`}
                            >
                              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-bg-soft text-xs font-black text-ink-soft">
                                {["A", "B", "C", "D"][i]}
                              </span>
                              <span className="flex-1">{o.name}</span>
                              {isAnswer && <CheckCircle2 className="size-4 shrink-0 text-correct" />}
                              {answered && isPicked && !isAnswer && <XCircle className="size-4 shrink-0 text-wrong" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
                {answered && (
                  <div
                    className={`flex items-start gap-2 rounded-xl p-3 text-sm ${
                      correct ? "bg-primary-soft text-primary" : "bg-accent-soft text-accent"
                    }`}
                  >
                    {correct ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 size-4 shrink-0" />
                    )}
                    <span className="min-w-0 flex-1">
                      {correct ? t("quiz.id3d.wasCorrect") : t("quiz.id3d.answerWas", { name: targetName })}
                    </span>
                  </div>
                )}
                <div className="flex gap-2 pt-1">
                  {answered && (
                    <Button onClick={next}>
                      {idx + 1 >= queue.length ? t("quiz.finish") : t("common.next")}
                    </Button>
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
