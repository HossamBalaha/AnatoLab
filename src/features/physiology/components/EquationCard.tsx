import { useMemo, useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { BookOpenCheck, ChevronDown, Info, Lightbulb, Ruler, Sigma, Layers3 } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Equation, FitEquation, equationPlain } from "@/components/common/Equation"
import { SpeakButton } from "@/components/common/SpeakButton"
import { Tooltip as UITooltip, TooltipContent as UITooltipContent, TooltipTrigger as UITooltipTrigger } from "@/components/ui/tooltip"
import type { PhysiologyFile, SimFormula } from "@/types/content"
import { useProgressStore } from "@/stores/progress"
import { newCard } from "@/quiz-engine/sm2"
import { labFormulaCardId } from "@/features/physiology/labCards"
import {
  formulaTitle,
  formulaSymbol,
  formulaVarRows,
  formulaDescription,
  formulaCaseStudy,
} from "../formulaMeta"
import { cn } from "@/lib/utils"

/**
 * EquationCard — the reference card of every formula: a COLLAPSIBLE card
 * (collapsed by default, the title in the header stays visible so the card
 * list reads as a table of contents) whose expanded body carries the full
 * study unit:
 *
 *   1. the equation itself, typeset by KaTeX in display mode;
 *   2. the detailed description — the authored note plus a composed
 *      elaboration of what the relation means and how the lab binds it;
 *   3. the "where" table — one row per symbol with three columns: the
 *      symbol, its plain-language meaning and its unit;
 *   4. a worked case study — live-computed from the lab's default bench
 *      for calculator formulas, the authored typical values otherwise.
 *
 * `children` slots the interactive calculator UI into the same chrome, so
 * the Calculators tab renders the identical card with the instrument inside.
 */
export function EquationCard({
  file,
  formula,
  defaults,
  defaultOpen = false,
  children,
  className,
}: {
  file: PhysiologyFile
  formula: SimFormula
  /** the lab's default parameter values — drives the computed case study */
  defaults: Record<string, number>
  /** cards are collapsed by default: the title header is the index */
  defaultOpen?: boolean
  /** extra content slotted under the case study (the calculator instrument) */
  children?: ReactNode
  className?: string
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(defaultOpen)
  // LAB-SR-01: the card's stable SM-2 key in the daily-rounds queue — the
  // gesture schedules the formula card itself for spaced repetition (a new
  // card is due today; the "scheduled" readout follows the live store)
  const cardId = labFormulaCardId(file.topic, formula.id)
  const scheduled = useProgressStore((s) => s.flashcards[cardId] != null)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)
  const addToRounds = () => {
    if (useProgressStore.getState().flashcards[cardId] == null) {
      setFlashcard(cardId, newCard())
    }
  }

  // every derivation is pure over the file's own declared data
  const meta = useMemo(() => {
    const title = formulaTitle(formula)
    const symbol = formulaSymbol(formula)
    const rows = formulaVarRows(file, formula)
    const description = formulaDescription(file, formula, t)
    const caseStudy = formulaCaseStudy(file, formula, defaults, t)
    const unit = formula.calc?.unit ?? rows[0]?.unit ?? ""
    return { title, symbol, rows, description, caseStudy, unit }
  }, [file, formula, defaults, t])

  // the screen-reader / speak text of the whole study unit
  const speakText = `${meta.title}. ${formula.expr.en}. ${meta.description.authored} ${meta.description.composed} ${
    meta.caseStudy ? `${t("physio.eqCaseStudy")}: ${meta.caseStudy.given}. ${meta.caseStudy.verdict}` : ""
  }`.replace(/\s+/g, " ").trim()

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <Card className={cn("al-lab-card overflow-hidden rounded-2xl", className)}>
        {/* ——— the header — title · symbol · unit · calculator chip · chevron ———
            The taller face (py-3 + the size-9 icon chip) gives the flexible
            study cards a comfortable, consistent height in the Muuri shelf —
            the old py-2 strip read cramped against the site's card rhythm. */}
        <Tooltip>
          <TooltipTrigger asChild>
            <CollapsibleTrigger
              className={cn(
                "group flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors",
                "hover:bg-bg-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                open && "bg-bg-soft/40",
              )}
              aria-label={`${meta.title} — ${open ? t("common.collapse") : t("common.expand")}`}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary transition-transform group-hover:scale-105">
                <Sigma className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
                  <span className="truncate text-base font-bold tracking-tight text-ink">
                    {meta.title}
                  </span>
                  {meta.symbol && (
                    <span className="shrink-0 font-mono text-[0.8125rem] font-bold text-primary">
                      {meta.symbol}
                    </span>
                  )}
                  {meta.unit && (
                    <span className="shrink-0 rounded-full border border-line px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold text-ink-faint">
                      {meta.unit}
                    </span>
                  )}
                </span>
                <span className="mt-1 flex min-w-0 items-center gap-1.5">
                  {formula.calc ? (
                    <span className="truncate text-[0.6875rem] font-semibold text-primary/80">
                      {t("physio.eqCalculatorChip")}
                    </span>
                  ) : (
                    /* the collapsed preview renders as REAL inline math,
                        scale-fitted to the header's width — the old scrolling
                        strip left scrollbars and clipped latex fragments */
                    <FitEquation
                      src={formula.expr.en}
                      label={equationPlain(formula.expr.en)}
                      display={false}
                      className="min-w-0 flex-1 justify-self-start px-0 py-0 text-left"
                      innerClassName="al-eq-subst text-sm"
                    />
                  )}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                {/* the SR gesture — one tap schedules this formula card into
                    the daily rounds (LAB-SR-01); the state chip follows the
                    live queue */}
                <UITooltip>
                  <UITooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        addToRounds()
                      }}
                      aria-pressed={scheduled}
                      aria-label={t("physio.eqAddToRounds")}
                      className={cn(
                        "grid size-8 place-items-center rounded-full border transition-all",
                        scheduled
                          ? "border-amber/60 bg-amber-soft text-amber"
                          : "border-line bg-surface text-ink-faint hover:border-primary hover:text-primary",
                      )}
                    >
                      <Layers3 className="size-3.5" aria-hidden />
                    </button>
                  </UITooltipTrigger>
                  <UITooltipContent>
                    <p className="font-bold">{t("physio.eqAddToRounds")}</p>
                    <p className="text-[0.6875rem] opacity-80">
                      {scheduled ? t("physio.eqInRounds") : t("physio.eqRoundsHint")}
                    </p>
                  </UITooltipContent>
                </UITooltip>
                <ChevronDown
                  className="al-collapse-chev size-4 text-ink-faint transition-colors group-hover:text-primary"
                  aria-hidden
                />
              </span>
            </CollapsibleTrigger>
          </TooltipTrigger>
          <TooltipContent>{open ? t("common.collapse") : t("common.expand")}</TooltipContent>
        </Tooltip>

        {/* ——— the expanded study unit ——— */}
        <CollapsibleContent>
          <div className="grid gap-2.5 border-t border-line/70 px-3.5 py-3">
            {/* 1 — the equation itself: centered, scale-fitted, a taller
                breathing row — never a scrollbar in sight. The typeset face
                rides the raised equation scale (text-[1.3125rem] — the old
                1.125rem face read too small against the lab's body text). */}
            <FitEquation
              src={formula.expr.en}
              label={`${meta.title} — ${equationPlain(formula.expr.en)}`}
              className="al-lab-inset py-5"
              innerClassName="text-[1.3125rem] leading-relaxed text-ink"
            />

            {/* 2 — the detailed description */}
            <section className="grid gap-1.5" aria-label={t("physio.eqDescription")}>
              <h4 className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                <Info className="size-3.5 text-primary" aria-hidden />
                {t("physio.eqDescription")}
              </h4>
              <div className="flex items-start gap-2">
                <p className="min-w-0 text-[0.875rem] leading-relaxed text-ink-soft">
                  {meta.description.authored && (
                    <span className="text-ink">{meta.description.authored} </span>
                  )}
                  {meta.description.composed}
                </p>
                <SpeakButton
                  id={`eq-card-${file.topic}-${formula.id}`}
                  text={speakText}
                  size="sm"
                  className="-mt-0.5 shrink-0"
                />
              </div>
            </section>

            {/* 3 — the "where" table: symbol · meaning · unit */}
            {meta.rows.length > 0 && (
              <section className="grid gap-1.5" aria-label={t("physio.where")}>
                <h4 className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                  <Ruler className="size-3.5 text-primary" aria-hidden />
                  {t("physio.where")}
                </h4>
                <div className="al-scroll-soft overflow-x-auto rounded-xl border border-line/60">
                  <table className="w-full border-collapse text-left text-[0.8125rem]">
                    <thead>
                      <tr className="bg-bg-soft/70">
                        <th scope="col" className="w-[7.5rem] px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                          {t("physio.eqSymbol")}
                        </th>
                        <th scope="col" className="px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                          {t("physio.eqMeaning")}
                        </th>
                        <th scope="col" className="w-24 px-2.5 py-1 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                          {t("physio.eqUnit")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {meta.rows.map((row) => (
                        <tr key={row.k} className="border-t border-line/50 align-top">
                          <td className="px-2.5 py-1 font-mono font-bold text-primary">
                            <Equation src={row.k} label={row.k} />
                          </td>
                          <td className="px-2.5 py-1 leading-relaxed text-ink-soft">{row.meaning}</td>
                          <td className="px-2.5 py-1 font-mono text-[0.75rem] font-semibold text-ink-faint">
                            {row.unit || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* 4 — the worked case study */}
            {meta.caseStudy && (
              <section className="grid gap-1.5" aria-label={t("physio.eqCaseStudy")}>
                <h4 className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                  <Lightbulb className="size-3.5 text-amber" aria-hidden />
                  {t("physio.eqCaseStudy")}
                  <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[0.6875rem] font-bold normal-case text-ink-faint">
                    {meta.caseStudy.kind === "computed"
                      ? t("physio.eqCaseKindComputed")
                      : t("physio.eqCaseKindAuthored")}
                  </span>
                </h4>
                <div className="grid gap-1.5 rounded-xl border border-amber/25 bg-amber-soft/40 px-2.5 py-2">
                  <p className="text-[0.8125rem] leading-relaxed text-ink-soft">
                    {meta.caseStudy.givenLabelled && (
                      <span className="font-bold text-ink">{t("physio.eqCaseGiven")}: </span>
                    )}
                    {meta.caseStudy.given}
                  </p>
                  {meta.caseStudy.working && (
                    <FitEquation
                      src={meta.caseStudy.working}
                      label={`${meta.title} substitution`}
                      display={false}
                      className="justify-items-center px-0 py-1 text-sm"
                    />
                  )}
                  {(meta.caseStudy.result || meta.caseStudy.verdict) && (
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] font-semibold text-ink-soft">
                      {meta.caseStudy.result && (
                        <span className="font-mono text-sm font-black text-ink">
                          {meta.caseStudy.result}
                        </span>
                      )}
                      {meta.caseStudy.verdict && (
                        <span className="inline-flex items-center gap-1">
                          <BookOpenCheck className="size-3.5 text-primary" aria-hidden />
                          {meta.caseStudy.verdict}
                        </span>
                      )}
                    </p>
                  )}
                  {meta.caseStudy.discussion && (
                    <p className="text-[0.75rem] leading-relaxed text-ink-faint">
                      {meta.caseStudy.discussion}
                    </p>
                  )}
                </div>
              </section>
            )}

            {/* 5 — the slotted interactive calculator (Calculators tab) */}
            {children}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
