import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Check,
  ChevronRight,
  CircleDashed,
  FlaskConical,
  GraduationCap,
  Play,
  X,
} from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { swalVerdict } from "@/lib/swal"
import type { SimScenario } from "@/types/content"
import { cn } from "@/lib/utils"

/**
 * ScenarioPanel — authored predict → observe → explain presets, redesigned
 * as a clinical CASE BOARD:
 *
 *  - the LEDGER (left, sticky on wide screens): every scenario is one case
 *    row on a vertical file list — a status LED (unseen / armed / right /
 *    wrong), the case number in a mono chip, the label and a chevron. The
 *    armed row carries the accent side-bar + soft fill (the same
 *    vertical-tab language the studio rail and the settings dialog speak),
 *    so the whole diagnostic session reads at a glance;
 *  - the DESK (right): the armed case opens as a full case-file panel —
 *    the prediction question, the options as a clean choice grid, and
 *    after committing, the verdict banner with the explanation, the SM-2
 *    note and the observe hint. An empty desk teaches itself with a
 *    call-to-action instead of hiding the section's purpose.
 *
 * Arming a case applies its parameter bundle to the lab bench; the verdict
 * fires a themed SweetAlert, feeds the notebook, the mastery store and the
 * linked structure's SM-2 card (spaced repetition made honest). On small
 * screens the ledger collapses into a horizontally scrollable chip row so
 * no case is ever more than a swipe away.
 */
export function ScenarioPanel({
  scenarios,
  onArm,
  onAnswer,
  linkName,
  bare = false,
}: {
  scenarios: SimScenario[]
  onArm: (s: SimScenario) => void
  onAnswer: (s: SimScenario, chosen: number, correct: boolean) => void
  /** resolves the structure whose SM-2 card this scenario grades */
  linkName?: (s: SimScenario) => string
  /** bare mode drops the outer card chrome — the section owns it */
  bare?: boolean
}) {
  const { t } = useTranslation()
  const [armed, setArmed] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Record<string, number>>({})

  if (scenarios.length === 0) return null
  const active = scenarios.find((s) => s.id === armed) ?? null

  return (
    <section
      className={cn("grid items-start gap-3 xl:grid-cols-[18.5rem_minmax(0,1fr)]", !bare && "rounded-2xl border border-line bg-surface p-3 shadow-card")}
      aria-label={t("physio.scenarios")}
    >
      {/* ——— the case ledger — one compact row per authored scenario ——— */}
      <div className="al-lab-card grid content-start overflow-hidden rounded-2xl xl:sticky xl:top-[6.75rem]">
        {/* the ledger's own strip — the file-list header */}
        <div className="flex items-center gap-2 border-b border-line bg-bg-soft/40 px-3 py-2">
          <p className="flex items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
            <FlaskConical className="size-3.5 text-primary" aria-hidden />
            {t("physio.caseLedgerLabel")}
          </p>
          <span className="ml-auto rounded-full bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold tabular-nums text-ink-faint">
            {scenarios.length}
          </span>
        </div>
        {/* the rows — a vertical file list on desktop, a chip scroller on phones */}
        <ol className="al-scroll-soft flex gap-1.5 overflow-x-auto p-1.5 max-xl:-mx-1 max-xl:px-1 xl:flex-col xl:overflow-visible">
          {scenarios.map((s, i) => {
            const isActive = armed === s.id
            const answered = chosen[s.id] != null
            const right = chosen[s.id] === s.answer
            return (
              <li key={s.id} className="max-xl:shrink-0 xl:w-full">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={() => {
                        setArmed(s.id)
                        onArm(s)
                      }}
                      aria-pressed={isActive}
                      className={cn(
                        "al-case-row group flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-all",
                        isActive && "is-armed",
                        answered && (right ? "is-right" : "is-wrong"),
                      )}
                    >
                      {/* the status LED — unseen / armed / right / wrong */}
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
                          right ? (
                            <Check className="size-3.5" />
                          ) : (
                            <X className="size-3.5" />
                          )
                        ) : (
                          String(i + 1).padStart(2, "0")
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold leading-snug text-ink">
                        {s.label.en}
                      </span>
                      {!isActive && !answered && (
                        <CircleDashed className="size-3.5 shrink-0 text-ink-faint/70" aria-hidden />
                      )}
                      <ChevronRight
                        className={cn(
                          "size-3.5 shrink-0 text-ink-faint transition-all",
                          isActive && "rotate-90 text-primary",
                        )}
                        aria-hidden
                      />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-56">
                    <p className="font-bold">{s.label.en}</p>
                    <p className="text-[0.6875rem] leading-snug opacity-80">
                      {answered
                        ? right
                          ? t("physio.predictionRight")
                          : t("physio.predictionWrong")
                        : t("physio.scenarioArmHint")}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </li>
            )
          })}
        </ol>
      </div>

      {/* ——— the armed case's desk — predict → observe → explain ——— */}
      <div className="grid min-w-0 content-start gap-3">
        {active ? (
          <div className="al-lab-card grid gap-3 rounded-2xl p-3">
            <p className="flex items-start gap-2 text-sm font-semibold leading-snug text-ink">
              <span className="mt-px inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[0.6875rem] font-black uppercase tracking-wider text-primary-ink">
                <FlaskConical className="size-3" aria-hidden />
                {t("physio.predict")}
              </span>
              <span className="min-w-0">{active.question.en}</span>
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {active.options.en.map((opt, i) => {
                const picked = chosen[active.id]
                const isPicked = picked === i
                const revealed = picked != null
                const isCorrect = i === active.answer
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={revealed}
                    onClick={() => {
                      setChosen((c) => ({ ...c, [active.id]: i }))
                      const ok = i === active.answer
                      onAnswer(active, i, ok)
                      // the themed SweetAlert verdict — the lab's feedback channel
                      void swalVerdict(
                        ok,
                        ok ? t("physio.predictionRight") : t("physio.predictionWrong"),
                        active.explanation.en,
                      )
                    }}
                    className={cn(
                      "flex items-start gap-2 rounded-xl border px-3 py-2 text-left text-[0.8125rem] font-semibold leading-snug transition-colors",
                      !revealed && "border-line hover:border-primary hover:bg-primary-soft/40",
                      revealed && isCorrect && "border-primary bg-primary-soft text-primary",
                      revealed && !isCorrect && isPicked && "border-danger/60 bg-accent-soft text-accent",
                      revealed && !isCorrect && !isPicked && "border-line opacity-60",
                    )}
                  >
                    {revealed && isCorrect && <Check className="mt-0.5 size-3.5 shrink-0" />}
                    {revealed && !isCorrect && isPicked && <X className="mt-0.5 size-3.5 shrink-0" />}
                    <span className="min-w-0">{opt}</span>
                  </button>
                )
              })}
            </div>
            {chosen[active.id] != null && (
              <div className="grid gap-2 rounded-xl bg-primary-soft/50 p-3">
                <p className="flex items-center gap-2 text-[0.75rem] font-black uppercase tracking-wider text-primary">
                  {chosen[active.id] === active.answer
                    ? t("physio.predictionRight")
                    : t("physio.predictionWrong")}
                </p>
                <p className="text-[0.8125rem] leading-relaxed text-ink">{active.explanation.en}</p>
                {linkName && (
                  <p className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-faint">
                    <GraduationCap className="size-3.5 shrink-0 text-primary" />
                    {t("physio.scenarioSm2", { name: linkName(active) })}
                  </p>
                )}
                <p className="text-[0.6875rem] font-semibold text-ink-faint">{t("physio.observeHint")}</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => setArmed(null)}
              className="justify-self-start rounded-full border border-line px-2.5 py-1 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              {t("physio.caseClose")}
            </button>
          </div>
        ) : (
          /* the empty desk — the section teaches itself instead of hiding */
          <div className="al-lab-card grid place-items-center gap-2 rounded-2xl px-4 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
              <FlaskConical className="size-6" aria-hidden />
            </span>
            <p className="text-sm font-black tracking-tight text-ink">{t("physio.caseDeskEmptyTitle")}</p>
            <p className="max-w-sm text-[0.8125rem] leading-relaxed text-ink-soft">
              {t("physio.caseDeskEmptyBody")}
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
