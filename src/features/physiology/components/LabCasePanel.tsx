import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Activity, Check, ChevronRight, ClipboardList, CircleDashed, Microscope,
  Play, Stethoscope, TrendingDown, TrendingUp, X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { PhysiologyFile, SimScenario } from "@/types/content"

/**
 * LabCasePanel — the lab→case bridge (LAB-CASE-01): the clinical-case engine
 * reused over the lab's own parameters. Every authored scenario becomes a
 * PATIENT: the same phase machine the atlas cases run (brief → findings →
 * trace → diagnose → done) drives over the scenario's parameter bundle —
 *
 *   brief    — the patient's presentation (the scenario's own vignette);
 *   findings — the patient's numbers, each read against its reference
 *              interval (below / in / above — the verdict vocabulary the
 *              bench readouts already speak);
 *   trace    — "trace it in the patient": the patient's bundle arms the lab
 *              bench, so the model itself reproduces the numbers and the
 *              curves answer WHY;
 *   diagnose — the scenario's question, the same options;
 *   done     — the verdict + explanation, feeding mastery and the scenario's
 *              own SM-2 lab card (the same card the flashcards session
 *              reviews — the daily-rounds tie-in, LAB-SR-01).
 *
 * The engine is deliberately a REUSE, not a fork: the phase machine, the
 * scoring hooks and the verdict vocabulary mirror the atlas CasePanel.
 */
type LabCasePhase = "brief" | "findings" | "trace" | "diagnose" | "done"

/** The verdict of one patient number against its reference interval. */
function verdictOf(value: number, normal?: [number, number]): "below" | "normal" | "above" | "none" {
  if (!normal || normal.length !== 2) return "none"
  if (value < normal[0]) return "below"
  if (value > normal[1]) return "above"
  return "normal"
}

export function LabCasePanel({
  file,
  scenarios,
  onArm,
  onAnswer,
  onGoBench,
}: {
  file: PhysiologyFile
  scenarios: SimScenario[]
  /** arms the patient's parameter bundle on the lab bench */
  onArm: (s: SimScenario) => void
  /** the shared verdict path — notebook + mastery + the SM-2 lab card */
  onAnswer: (s: SimScenario, chosen: number, correct: boolean) => void
  /** jumps the studio to the bench so the trace actually shows */
  onGoBench: () => void
}) {
  const { t } = useTranslation()
  const [armed, setArmed] = useState<string | null>(null)
  const [phase, setPhase] = useState<LabCasePhase>("brief")
  const [chosen, setChosen] = useState<Record<string, number>>({})

  const paramsById = useMemo(() => {
    const map = new Map<string, (typeof file.params)[number]>()
    for (const p of file.params) map.set(p.id, p)
    return map
  }, [file])

  if (scenarios.length === 0) return null
  const active = scenarios.find((s) => s.id === armed) ?? null
  const startCase = (s: SimScenario) => {
    setArmed(s.id)
    setPhase("brief")
    onArm(s)
  }

  /** The patient's numbers — the scenario bundle resolved against the lab's
   *  own parameters: value, unit, reference interval and the verdict. */
  const findings = active
    ? Object.entries(active.values)
        .map(([id, value]) => {
          const p = paramsById.get(id)
          return {
            id,
            label: p?.label.en ?? id,
            unit: p?.unit ?? "",
            value,
            normal: p?.normal,
            verdict: verdictOf(value, p?.normal),
            digits: p?.step != null && p.step < 1 ? 1 : 0,
          }
        })
    : []
  const offCount = findings.filter((f) => f.verdict !== "normal" && f.verdict !== "none").length

  const phaseIdx = (p: LabCasePhase) => ["brief", "findings", "trace", "diagnose", "done"].indexOf(p)

  return (
    <section
      className="grid items-start gap-3 xl:grid-cols-[18.5rem_minmax(0,1fr)]"
      aria-label={t("physio.caseBridgeTitle")}
    >
      {/* ——— the patient ledger — one compact row per authored case ——— */}
      <div className="al-lab-card grid content-start overflow-hidden rounded-2xl xl:sticky xl:top-[6.75rem]">
        <div className="flex items-center gap-2 border-b border-line bg-bg-soft/40 px-3 py-2">
          <p className="flex items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
            <Stethoscope className="size-3.5 text-primary" aria-hidden />
            {t("physio.caseLedgerPatients")}
          </p>
          <span className="ml-auto rounded-full bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold tabular-nums text-ink-faint">
            {scenarios.length}
          </span>
        </div>
        <ol className="al-scroll-soft flex gap-1.5 overflow-x-auto p-1.5 max-xl:-mx-1 max-xl:px-1 xl:flex-col xl:overflow-visible">
          {scenarios.map((s, i) => {
            const isActive = armed === s.id
            const answered = chosen[s.id] != null
            const right = chosen[s.id] === s.answer
            return (
              <li key={s.id} className="max-xl:shrink-0 xl:w-full">
                <button
                  type="button"
                  onClick={() => startCase(s)}
                  aria-pressed={isActive}
                  className={cn(
                    "al-case-row group flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all",
                    isActive && "is-armed",
                    answered && (right ? "is-right" : "is-wrong"),
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-lg font-mono text-[0.6875rem] font-black tabular-nums transition-colors",
                      isActive
                        ? "bg-primary text-primary-ink"
                        : answered
                          ? right
                            ? "bg-primary-soft text-primary"
                            : "bg-accent-soft text-accent"
                          : "bg-surface-2 text-ink-faint group-hover:bg-primary group-hover:text-primary-ink",
                    )}
                  >
                    {isActive ? (
                      <Play className="size-3" />
                    ) : answered ? (
                      right ? <Check className="size-3.5" /> : <X className="size-3.5" />
                    ) : (
                      String(i + 1).padStart(2, "0")
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold leading-snug text-ink">
                    {s.label.en}
                  </span>
                  {!isActive && !answered && <CircleDashed className="size-3.5 shrink-0 text-ink-faint/70" aria-hidden />}
                  <ChevronRight className={cn("size-3.5 shrink-0 text-ink-faint transition-all", isActive && "rotate-90 text-primary")} aria-hidden />
                </button>
              </li>
            )
          })}
        </ol>
      </div>

      {/* ——— the active case — the clinical-case engine over the numbers ——— */}
      {!active ? (
        <div className="al-lab-card grid min-h-[18rem] place-items-center rounded-2xl p-6 text-center">
          <div className="grid max-w-sm justify-items-center gap-2">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
              <Stethoscope className="size-6" aria-hidden />
            </span>
            <p className="text-sm font-black text-ink">{t("physio.caseEmptyTitle")}</p>
            <p className="text-xs leading-relaxed text-ink-soft">{t("physio.caseEmptyHint")}</p>
          </div>
        </div>
      ) : (
        <div className="al-lab-card grid content-start gap-3 rounded-2xl p-3.5">
          {/* the phase rail — brief · findings · trace · diagnose · done */}
          <ol className="flex flex-wrap items-center gap-1" aria-label={t("physio.casePhaseRail")}>
            {(["brief", "findings", "trace", "diagnose", "done"] as LabCasePhase[]).map((p, i) => (
              <li key={p} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="size-3 text-ink-faint/60" aria-hidden />}
                <span
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-[0.625rem] font-bold uppercase tracking-wide transition-colors",
                    phase === p
                      ? "bg-primary text-primary-ink"
                      : phaseIdx(phase) > i
                        ? "bg-primary-soft text-primary"
                        : "bg-surface-2 text-ink-faint",
                  )}
                >
                  {t(`physio.casePhase_${p}`)}
                </span>
              </li>
            ))}
          </ol>

          {/* ——— phase: brief — the presentation ——— */}
          {phase === "brief" && (
            <div className="grid gap-3">
              <div className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                  <ClipboardList className="size-4.5" aria-hidden />
                </span>
                <p className="text-sm font-black text-ink">{active.label.en}</p>
              </div>
              <p className="text-[0.875rem] leading-relaxed text-ink-soft">{active.question.en}</p>
              <button
                type="button"
                onClick={() => setPhase("findings")}
                className="btn btn-primary btn-sm justify-self-start"
              >
                {t("physio.caseSeeFindings")}
                <ChevronRight className="size-3.5" aria-hidden />
              </button>
            </div>
          )}

          {/* ——— phase: findings — the patient's numbers ——— */}
          {phase === "findings" && (
            <div className="grid gap-3">
              <div className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Activity className="size-4.5" aria-hidden />
                </span>
                <p className="text-sm font-black text-ink">{t("physio.caseFindingsTitle")}</p>
                <span className="ml-auto rounded-full border border-amber/50 bg-amber-soft px-2 py-0.5 text-[0.625rem] font-black uppercase tracking-wide text-amber">
                  {t("physio.caseOffCount", { count: offCount })}
                </span>
              </div>
              <ul className="grid gap-1.5">
                {findings.map((f) => (
                  <li
                    key={f.id}
                    className={cn(
                      "flex items-center gap-2 rounded-xl border px-3 py-2",
                      f.verdict === "below" && "border-primary/40 bg-primary-soft/40",
                      f.verdict === "above" && "border-accent/40 bg-accent-soft/40",
                      f.verdict === "normal" && "border-line bg-surface-2/40",
                      f.verdict === "none" && "border-line/60 bg-surface/60",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-ink">{f.label}</span>
                    <span className="shrink-0 font-mono text-[0.8125rem] font-black tabular-nums text-ink" dir="ltr">
                      {f.value.toFixed(f.digits)}
                      <span className="ml-1 text-[0.625rem] font-bold text-ink-faint">{f.unit}</span>
                    </span>
                    {f.normal && (
                      <span className="shrink-0 rounded-full bg-bg-soft px-1.5 py-0.5 font-mono text-[0.5625rem] tabular-nums text-ink-faint" dir="ltr">
                        {f.normal[0]}–{f.normal[1]}
                      </span>
                    )}
                    {f.verdict === "below" && <TrendingDown className="size-3.5 shrink-0 text-primary" aria-hidden />}
                    {f.verdict === "above" && <TrendingUp className="size-3.5 shrink-0 text-accent" aria-hidden />}
                    {f.verdict === "normal" && <Check className="size-3.5 shrink-0 text-ink-faint" aria-hidden />}
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPhase("brief")} className="btn btn-soft btn-sm">
                  {t("physio.caseBackBrief")}
                </button>
                <button type="button" onClick={() => setPhase("trace")} className="btn btn-primary btn-sm">
                  {t("physio.caseTraceIt")}
                  <ChevronRight className="size-3.5" aria-hidden />
                </button>
              </div>
            </div>
          )}

          {/* ——— phase: trace — arm the bench and go watch the model ——— */}
          {phase === "trace" && (
            <div className="grid gap-3">
              <div className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Microscope className="size-4.5" aria-hidden />
                </span>
                <p className="text-sm font-black text-ink">{t("physio.caseTraceTitle")}</p>
              </div>
              <p className="text-[0.875rem] leading-relaxed text-ink-soft">{t("physio.caseTraceBody")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPhase("findings")} className="btn btn-soft btn-sm">
                  {t("physio.caseBackFindings")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onArm(active)
                    onGoBench()
                  }}
                  className="btn btn-primary btn-sm"
                >
                  <Microscope className="size-3.5" aria-hidden />
                  {t("physio.caseOpenBench")}
                </button>
                <button type="button" onClick={() => setPhase("diagnose")} className="btn btn-soft btn-sm">
                  {t("physio.caseDiagnose")}
                  <ChevronRight className="size-3.5" aria-hidden />
                </button>
              </div>
            </div>
          )}

          {/* ——— phase: diagnose — the question + options ——— */}
          {phase === "diagnose" && (
            <div className="grid gap-2.5">
              <div className="flex items-center gap-2">
                <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Stethoscope className="size-4.5" aria-hidden />
                </span>
                <p className="text-sm font-black text-ink">{t("physio.caseDiagnoseTitle")}</p>
              </div>
              <p className="text-[0.9375rem] font-bold leading-relaxed text-ink">{active.question.en}</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {active.options.en.map((opt, i) => {
                  const answered = chosen[active.id] != null
                  const isRight = i === active.answer
                  const picked = chosen[active.id] === i
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={answered}
                      onClick={() => {
                        setChosen((prev) => ({ ...prev, [active.id]: i }))
                        setPhase("done")
                        onAnswer(active, i, isRight)
                      }}
                      className={cn(
                        "rounded-xl border px-3 py-2 text-left text-[0.8125rem] font-semibold leading-snug transition-all",
                        !answered && "border-line bg-surface hover:border-primary hover:text-primary",
                        answered && isRight && "border-primary/60 bg-primary-soft text-primary",
                        answered && !isRight && picked && "border-accent/60 bg-accent-soft text-accent",
                        answered && !isRight && !picked && "border-line bg-surface text-ink-faint",
                      )}
                    >
                      {opt}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* ——— phase: done — the verdict + explanation ——— */}
          {phase === "done" && chosen[active.id] != null && (
            <div className="grid gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-xl",
                    chosen[active.id] === active.answer
                      ? "bg-primary-soft text-primary"
                      : "bg-accent-soft text-accent",
                  )}
                >
                  {chosen[active.id] === active.answer ? (
                    <Check className="size-4.5" aria-hidden />
                  ) : (
                    <X className="size-4.5" aria-hidden />
                  )}
                </span>
                <p className="text-sm font-black text-ink">
                  {chosen[active.id] === active.answer ? t("physio.caseVerdictRight") : t("physio.caseVerdictWrong")}
                </p>
              </div>
              <p className="text-[0.875rem] leading-relaxed text-ink-soft">{active.explanation.en}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPhase("trace")} className="btn btn-soft btn-sm">
                  <Microscope className="size-3.5" aria-hidden />
                  {t("physio.caseRetrace")}
                </button>
                <button type="button" onClick={() => setPhase("brief")} className="btn btn-soft btn-sm">
                  {t("physio.caseRestart")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
