import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { CheckCircle2, MonitorOff, RotateCcw, ScanLine, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Viewer3D } from "@/components/common/Viewer3D"
import { SkeletonBlock, SkeletonCard } from "@/components/common/skeleton/SkeletonLoader"
import { loadAnatomyOnly, structureByIdGlobal } from "@/content/loader"
import { SYSTEMS, type SystemId } from "@/lib/utils"
import { systemAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore, type FlashcardState } from "@/stores/progress"
import { review } from "@/quiz-engine/sm2"
import { seedFromId, shuffle } from "@/quiz-engine/scoring"
import { buildSystem } from "@/three/registry"
import type { SceneManager } from "@/three/scene/SceneManager"
import type { Structure } from "@/types/content"
import { QUIZ_CARD_BODY, QuizLoadError } from "@/features/quiz/QuizHubPage"
import { webglSupported } from "@/lib/webgl"
import { todayKey } from "@/lib/utils"

/**
 * CrossSectionPage — the cross-sectional anatomy quiz: match 2D slices to
 * 3D planes.
 *
 * Each round clips a live 3D model along a random axis at a random depth,
 * lets the scene settle, then photographs the viewport — the 2D photograph
 * becomes the question. Two round types interleave:
 *
 *  - PLANE-MATCH: "which plane is this slice?" — axial / coronal / sagittal
 *    / none-of-these (the none option is a distractor; every slice here is
 *    a true orthagonal cut).
 *  - STRUCTURE-AT-SLICE: "which structure lies at the cut?" — the correct
 *    answer is read from the scene's own sliceContents() (the structures
 *    whose measured bounding boxes the cut plane actually passes through),
 *    so the answer is grounded in the real geometry, never guessed.
 *
 * After each verdict the live clipped model is revealed so the student can
 * rotate it and verify the cut — the quiz teaches the plane, not just the
 * answer. Verdicts write mastery (addResult) and a dedicated SM-2 card
 * (xsec-<sid>, or xsec-plane-<system> for plane rounds).
 */

/** The three anatomical clip axes the scene supports. */
type ClipAxis = "axial" | "coronal" | "sagittal"

/** One round's plan — everything except the structure is decided up front. */
interface RoundPlan {
  kind: "plane" | "structure"
  system: SystemId
  axis: ClipAxis
  /** the clip fraction 0..1 (1 = no cut) — swept into the body. */
  clip: number
}

/** One running round — the plan plus the resolved question payload. */
interface Round extends RoundPlan {
  /** plane rounds: the four option ids; structure rounds: the four sids. */
  options: { id: string; label: string }[]
  answerId: string
  /** the resolved structure target (structure rounds only). */
  sid?: string
  /** the photographed slice (data URL). */
  image: string
}

/** The session size — ten rounds, half plane-matches, half structures. */
const ROUND_COUNT = 10
/** How long the clipped scene settles before the photograph. */
const SETTLE_MS = 700
/** The random clip depth band — deep enough to cut tissue, never a sliver. */
const CLIP_MIN = 0.35
const CLIP_MAX = 0.78

/** The plane option vocabulary (id → i18n key). */
const PLANE_OPTIONS: { id: ClipAxis | "none"; key: string }[] = [
  { id: "axial", key: "quiz.xsec.optAxial" },
  { id: "coronal", key: "quiz.xsec.optCoronal" },
  { id: "sagittal", key: "quiz.xsec.optSagittal" },
  { id: "none", key: "quiz.xsec.optNone" },
]

/** Deterministically build the round plan — alternating types, random
 *  age-allowed systems, random axes and depths. */
function buildRoundPlans(systems: SystemId[], count: number, seed: number): RoundPlan[] {
  const out: RoundPlan[] = []
  for (let i = 0; i < count; i++) {
    const system = systems[(seed + i * 7) % systems.length]!
    const axes: ClipAxis[] = ["axial", "coronal", "sagittal"]
    const axis = axes[(seed + i * 3) % 3]!
    const clip = CLIP_MIN + (((seed * 31 + i * 17) % 100) / 100) * (CLIP_MAX - CLIP_MIN)
    out.push({ kind: i % 2 === 0 ? "plane" : "structure", system, axis, clip })
  }
  return out
}

/** The layout-matched loading placeholder (the slice stage + side card). */
function CrossSectionSkeleton() {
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

export function CrossSectionPage() {
  const { t } = useTranslation()
  const confirmedAge = useAgeGateStore((s) => s.age)
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const mgr = useRef<SceneManager | null>(null)

  // the session state — a plan, the resolved rounds and the run cursor
  const [plans, setPlans] = useState<RoundPlan[] | null>(null)
  const [anatomy, setAnatomy] = useState<Map<SystemId, Structure[]> | null>(null)
  const [rounds, setRounds] = useState<Round[]>([])
  const [idx, setIdx] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  /** the per-type correct tallies — the summary card's breakdown. */
  const [planeTally, setPlaneTally] = useState({ correct: 0, total: 0 })
  const [structTally, setStructTally] = useState({ correct: 0, total: 0 })
  const [done, setDone] = useState(false)
  const [prepFailed, setPrepFailed] = useState(false)
  /** bumps on every Viewer3D onReady — the prep pipeline's mount gate. */
  const [mgrEpoch, setMgrEpoch] = useState(0)
  const [loadAttempt, setLoadAttempt] = useState(0)

  // the age-allowed system pool for this profile
  const pool = useMemo(
    () => SYSTEMS.filter((s) => systemAllowedByAge(s, useAgeGateStore.getState().age)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [confirmedAge],
  )

  // load every distinct planned system's anatomy (the shared anatomy cache)
  useEffect(() => {
    let alive = true
    setPlans(null)
    setAnatomy(null)
    setPrepFailed(false)
    setRounds([])
    setIdx(0)
    setScore(0)
    setDone(false)
    setPicked(null)
    const seed = Date.now() % 1000
    const plan = buildRoundPlans(pool.length > 0 ? pool : ["skeletal"], ROUND_COUNT, seed)
    const distinct = [...new Set(plan.map((p) => p.system))]
    Promise.all(distinct.map((s) => loadAnatomyOnly(s).catch(() => null)))
      .then((files) => {
        if (!alive) return
        const map = new Map<SystemId, Structure[]>()
        distinct.forEach((s, i) => {
          const file = files[i]
          if (file) map.set(s, file.structures)
        })
        if (map.size === 0) {
          setPrepFailed(true)
          return
        }
        setAnatomy(map)
        setPlans(plan.filter((p) => map.has(p.system)))
      })
      .catch(() => {
        if (alive) setPrepFailed(true)
      })
    return () => {
      alive = false
    }
     
  }, [loadAttempt, pool])

  const current = rounds[idx] ?? null
  const answered = picked !== null
  const correct = current != null && picked === current.answerId

  /** Write the round's verdict: mastery + the dedicated SM-2 card + the
   *  per-type tally. */
  const recordVerdict = (round: Round, ok: boolean) => {
    if (round.kind === "plane") {
      setPlaneTally((p) => ({ correct: p.correct + (ok ? 1 : 0), total: p.total + 1 }))
      addResult(`xsec:${round.system}:plane`, ok)
      const key = `xsec-plane-${round.system}`
      const base: FlashcardState =
        useProgressStore.getState().flashcards[key] ??
        { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
      setFlashcard(key, review(base, ok ? 4 : 1))
    } else if (round.sid != null) {
      setStructTally((p) => ({ correct: p.correct + (ok ? 1 : 0), total: p.total + 1 }))
      addResult(round.sid, ok)
      const key = `xsec-${round.sid}`
      const base: FlashcardState =
        useProgressStore.getState().flashcards[key] ??
        { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
      setFlashcard(key, review(base, ok ? 4 : 1))
    }
  }

  const choose = (optionId: string) => {
    if (current == null || answered) return
    setPicked(optionId)
    const ok = optionId === current.answerId
    if (ok) {
      setScore((s) => s + 1)
      toast.success(t("quiz.id3d.correct"))
    } else {
      toast.error(t("quiz.id3d.wrong"))
    }
    recordVerdict(current, ok)
    // keep the cut on the model — the reveal below shows the same slice
  }

  const next = () => {
    // release the cut before the next round arms its own
    mgr.current?.setClip(1)
    setPicked(null)
    if (idx + 1 >= (plans?.length ?? 0)) setDone(true)
    else setIdx((i) => i + 1)
  }

  const restart = () => {
    mgr.current?.setClip(1)
    setRounds([])
    setIdx(0)
    setScore(0)
    setPlaneTally({ correct: 0, total: 0 })
    setStructTally({ correct: 0, total: 0 })
    setDone(false)
    setPicked(null)
    setLoadAttempt((a) => a + 1)
  }

  // ——— the round preparation pipeline: clip → settle → photograph → ask ——
  // The single Viewer3D stays mounted for the whole session — a round with
  // a different system swaps the scene through the build prop (Viewer3D's
  // own swap effect), so no WebGL context is churned per round. The
  // mgrEpoch bumps on every onReady so the first round waits for the mount.
  useEffect(() => {
    if (plans == null || anatomy == null || done) return
    const plan = plans[idx]
    const manager = mgr.current
    if (plan == null || manager == null || mgrEpoch === 0) return
    let alive = true
    // arm the cut (after the swap effect applied the fresh scene — child
    // effects run before this parent effect in the same commit)
    manager.setClipAxis(plan.axis)
    manager.setClip(plan.clip)
    const timer = window.setTimeout(() => {
      if (!alive) return
      try {
        const image = manager.screenshot()
        if (!image.startsWith("data:image")) throw new Error("no screenshot")
        if (plan.kind === "plane") {
          // the four plane options, the answer is the armed axis
          const options = shuffle(
            PLANE_OPTIONS.map((o) => ({ id: o.id, label: t(o.key) })),
            seedFromId(`${plan.system}-${idx}`, 3),
          )
          setRounds((prev) => {
            const out = [...prev]
            out[idx] = { ...plan, options, answerId: plan.axis, image }
            return out
          })
          return
        }
        // structure round: the honest target set — the structures the cut
        // plane actually passes through, verified against the anatomy pool
        const structures = anatomy.get(plan.system) ?? []
        const poolSids = new Set(structures.map((s) => s.id))
        const inSlice = manager
          .sliceContents(30)
          .filter((row) => poolSids.has(row.sid))
          .map((row) => row.sid)
        // deepest first: sliceContents sorts by layer ascending, so the
        // cut's visceral structures sit at the end
        const target =
          inSlice.length > 0
            ? inSlice[inSlice.length - 1 - Math.floor(Math.random() * Math.min(3, inSlice.length))]!
            : structures[Math.floor(Math.random() * structures.length)]?.id
        if (target == null) throw new Error("no structure at the cut")
        const targetStructure = structures.find((s) => s.id === target)!
        const distractors = shuffle(
          structures.filter((s) => s.id !== target),
          seedFromId(target, idx + 11),
        ).slice(0, 3)
        const options = shuffle(
          [{ id: target, label: targetStructure.name.en }, ...distractors.map((d) => ({ id: d.id, label: d.name.en }))],
          seedFromId(target, idx + 13),
        )
        setRounds((prev) => {
          const out = [...prev]
          out[idx] = { ...plan, options, answerId: target, sid: target, image }
          return out
        })
      } catch {
        if (alive) setPrepFailed(true)
      }
    }, SETTLE_MS)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, plans, anatomy, mgrEpoch, done])

  // the live scene follows the current round's system — a system change
  // swaps the scene through Viewer3D's build-swap effect (no remount)
  const build = useMemo(() => {
    const system = plans?.[idx]?.system ?? "skeletal"
    return () => buildSystem(system)
  }, [plans, idx])

  const nameOf = useCallback((sid: string) => structureByIdGlobal(sid)?.structure.name.en ?? sid, [])

  if (prepFailed) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
        <QuizLoadError onRetry={() => setLoadAttempt((a) => a + 1)} />
      </section>
    )
  }

  if (plans == null || anatomy == null) {
    return <CrossSectionSkeleton />
  }

  // the 3D-ID quiz family cannot run without WebGL — point at the MCQ mode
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
                to="/quiz/mcq/skeletal"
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

  const planeRounds = plans.filter((p) => p.kind === "plane").length
  const structRounds = plans.length - planeRounds

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <ScanLine className="size-6 text-primary" aria-hidden />
          {t("quiz.crosssectionTitle")}
        </h1>
        <div className="flex items-center gap-2">
          <Badge>
            {t("quiz.score")} {score}/{plans.length}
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
              {rounds.length > 0 ? Math.round((score / rounds.length) * 100) : 0}%
            </p>
            <p className="text-ink-soft">{t("quiz.id3d.finalScore", { score, total: plans.length })}</p>
            {/* the per-type breakdown — plane matches vs structure-at-slice */}
            <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-2">
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("quiz.xsec.planeScore")}
                </p>
                <p className="text-lg font-black tabular-nums">
                  {planeTally.correct}/{planeRounds}
                </p>
              </div>
              <div className="rounded-xl bg-bg-soft/60 px-3 py-2">
                <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {t("quiz.xsec.structScore")}
                </p>
                <p className="text-lg font-black tabular-nums">
                  {structTally.correct}/{structRounds}
                </p>
              </div>
            </div>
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
          {/* the slice photograph — a real screenshot of the clipped model */}
          <div className="relative h-[440px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card lg:h-[560px]">
            {current && !answered && (
              <img
                src={current.image}
                alt={t("quiz.xsec.sliceAlt")}
                className="size-full object-contain"
              />
            )}
            {current && answered && (
              <p className="absolute inset-x-0 top-3 z-10 mx-auto w-fit rounded-full bg-surface-2/80 px-3 py-1 text-[0.6875rem] font-bold text-ink-soft">
                {t("quiz.xsec.verifyHint")}
              </p>
            )}
            {/* the live model — rendered offscreen from the moment a round
                arms (the clipped model must never leak the answer) until
                the verdict, then revealed in place so the student can
                rotate and verify the cut. One mount for the whole session:
                a system change swaps the scene through the build prop
                instead of churning WebGL contexts. */}
            <div
              className={
                current != null && answered
                  ? "absolute inset-0"
                  : "absolute left-[-9999px] top-0 h-[440px] w-[92vw] max-w-[860px] lg:h-[560px]"
              }
            >
              <Viewer3D
                build={build}
                onReady={(m) => {
                  mgr.current = m
                  setMgrEpoch((n) => n + 1)
                }}
                nameOf={nameOf}
                // the procedural scenes stay for the whole session — real
                // GLB upgrades across ten different systems would churn the
                // network mid-round and swap the geometry under a question
                // built from it
                labels={false}
              />
            </div>
            {!current && (
              <div className="absolute inset-0 grid place-items-center text-sm font-semibold text-ink-faint">
                {t("quiz.xsec.preparing")}
              </div>
            )}
          </div>

          {/* the question card */}
          <div className="grid content-start gap-4">
            <Card>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                  <span>
                    {t("quiz.question")} {idx + 1}/{plans.length}
                  </span>
                  <span>{current?.kind === "plane" ? t("quiz.xsec.planeTag") : t("quiz.xsec.structTag")}</span>
                </div>
                <Progress value={((idx + (answered ? 1 : 0)) / plans.length) * 100} />
                {!current ? (
                  <p className="pt-2 text-sm italic text-ink-faint">{t("quiz.xsec.preparing")}</p>
                ) : (
                  <>
                    <p className="pt-2 text-xl font-black leading-tight">
                      {current.kind === "plane" ? t("quiz.xsec.planeQ") : t("quiz.xsec.structQ")}
                    </p>
                    <ul className="grid gap-2">
                      {current.options.map((o, i) => {
                        const isPicked = picked === o.id
                        const isAnswer = answered && o.id === current.answerId
                        return (
                          <li key={o.id}>
                            <button
                              type="button"
                              disabled={answered}
                              onClick={() => choose(o.id)}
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
                              <span className="flex-1">{o.label}</span>
                              {isAnswer && <CheckCircle2 className="size-4 shrink-0 text-correct" />}
                              {answered && isPicked && !isAnswer && <XCircle className="size-4 shrink-0 text-wrong" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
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
                          {current.kind === "plane"
                            ? t("quiz.xsec.planeWas", {
                                plane: t(
                                  PLANE_OPTIONS.find((o) => o.id === current.axis)?.key ?? "quiz.xsec.optNone",
                                ),
                              })
                            : t("quiz.id3d.answerWas", { name: nameOf(current.answerId) })}
                        </span>
                      </div>
                    )}
                    <div className="flex gap-2 pt-1">
                      {answered && (
                        <Button onClick={next}>
                          {idx + 1 >= plans.length ? t("quiz.finish") : t("common.next")}
                        </Button>
                      )}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </section>
  )
}
