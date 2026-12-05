import { useTranslation } from "react-i18next"
import { Activity } from "lucide-react"
import { runCalc, resolveInputs, evaluate, verdictOf, fmtVal, calcDiscussion, calcSubstitution } from "../calc"
import { FitEquation } from "@/components/common/Equation"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { PhysiologyFile } from "@/types/content"
import { cn } from "@/lib/utils"

/**
 * Measurements — the live readout shelf, redesigned to speak the SAME
 * component language as the Calculators section: every computed quantity
 * renders as its own compact instrument card (title row with the verdict
 * chip, the big tabular value, the typeset working and the reference-range
 * bar), laid out on a responsive grid that fits the available width — no
 * floating toolbar, no stretched cells, no wasted whitespace.
 *
 * A pinned baseline adds the delta line ("5.04 → 3.9 L/min, −22%") —
 * pathophysiology is literally the delta.
 */
export function Measurements({
  file,
  values,
  baseline,
  onLog,
}: {
  file: PhysiologyFile
  values: Record<string, number>
  /** default param values — shown as ghost deltas when pinned */
  baseline: Record<string, number> | null
  onLog?: (label: string, detail: string) => void
}) {
  const { t } = useTranslation()
  const calcs = file.formulas.filter((f) => f.calc)
  if (calcs.length === 0) return null

  return (
    <section
      className="al-lab-card grid overflow-hidden rounded-2xl"
      aria-label={t("physio.measurements")}
    >
      {/* the instrument panel's own strip — label + the log control ride a
          quiet header band INSIDE the card, so the shelf reads as one unit
          instead of a floating label above loose cells */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line/70 bg-bg-soft/40 px-3 py-2">
        <h3 className="flex items-center gap-1.5 text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">
          <Activity className="size-3.5 text-primary" aria-hidden />
          {t("physio.measurements")}
          <span className="rounded-full bg-surface-2 px-1.5 py-0.5 font-mono text-[0.6875rem] font-bold normal-case tabular-nums text-ink-faint">
            {calcs.length}
          </span>
        </h3>
        {baseline && (
          <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[0.6875rem] font-bold text-primary">
            {t("physio.baselineGhostOn")}
          </span>
        )}
        {onLog && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => {
                  const parts = calcs
                    .map((f) => {
                      const v = runCalc(f.calc!, values)
                      return v == null ? null : `${f.calc!.result} = ${fmtVal(v, f.calc!.digits ?? 2)} ${f.calc!.unit}`
                    })
                    .filter(Boolean)
                    .join(" · ")
                  const params = file.params
                    .map((p) => `${p.label.en} ${values[p.id] ?? p.default}${p.unit === "×" ? "" : " " + p.unit}`)
                    .join(", ")
                  if (parts) onLog(`${parts}`, params)
                }}
                className="ml-auto rounded-full border border-line bg-surface px-2.5 py-1 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
              >
                {t("physio.logReading")}
              </button>
            </TooltipTrigger>
            <TooltipContent>{t("physio.logReadingHint")}</TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* the instrument cards — same grid rhythm as the calculators */}
      <div className="grid gap-2.5 p-2.5 sm:grid-cols-2 2xl:grid-cols-3">
        {calcs.map((f) => {
          const calc = f.calc!
          const scope = resolveInputs(calc, values)
          const v = scope == null ? null : evaluate(calc.expr, scope)
          const verdict = verdictOf(v, calc.normal)
          const baseV = baseline ? runCalc(calc, baseline) : null
          const delta =
            baseV != null && v != null && Math.abs(baseV) > 1e-9 ? (v - baseV) / baseV : null
          const subst = scope == null ? null : calcSubstitution(calc, scope)
          return (
            <article
              key={f.id}
              className="al-lab-card al-lab-readout grid content-start justify-items-center gap-1.5 rounded-xl p-2.5 text-center"
              title={v == null ? "" : calcDiscussion(calc, v, verdict, t)}
            >
              {/* title row — name · unit · verdict, centered: the instrument
                  reads as a gauge face whose identity sits over the value */}
              <p className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="min-w-0 truncate text-sm font-black tracking-tight text-ink">
                  {calc.result}
                </span>
                <span className="shrink-0 rounded-full border border-line px-1.5 py-px font-mono text-xs font-bold text-ink-faint">
                  {calc.unit}
                </span>
                {verdict.state !== "none" && (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        className={cn(
                          "shrink-0 cursor-help rounded-full px-1.5 py-0.5 text-xs font-bold",
                          verdict.state === "normal"
                            ? "bg-primary-soft text-primary"
                            : verdict.state === "below"
                              ? "bg-amber-soft text-amber"
                              : "bg-accent-soft text-accent",
                        )}
                      >
                        {verdict.state === "normal"
                          ? t("physio.inRange")
                          : verdict.state === "below"
                            ? t("physio.belowRange")
                            : t("physio.aboveRange")}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {calc.normal
                        ? t("physio.paramRef", { lo: calc.normal[0], hi: calc.normal[1], unit: calc.unit })
                        : t("physio.eqCaseNoRange")}
                    </TooltipContent>
                  </Tooltip>
                )}
              </p>
              {/* the value — big tabular numerals + pinned-baseline delta,
                  centered in the instrument face */}
              <p className="flex flex-wrap items-baseline justify-center gap-x-2">
                <span
                  className={cn(
                    "font-mono text-2xl font-black tabular-nums",
                    verdict.state === "normal" || verdict.state === "none"
                      ? "text-ink"
                      : verdict.state === "below"
                        ? "text-amber"
                        : "text-accent",
                  )}
                >
                  {v == null ? "—" : fmtVal(v, calc.digits ?? 2)}
                </span>
                {baseline && baseV != null && delta != null && Math.abs(delta) > 0.005 && (
                  <span
                    className={cn(
                      "font-mono text-xs font-bold tabular-nums",
                      delta < 0 ? "text-primary" : "text-accent",
                    )}
                  >
                    {fmtVal(baseV, calc.digits ?? 2)} → {delta > 0 ? "+" : ""}
                    {Math.round(delta * 100)}%
                  </span>
                )}
              </p>
              {/* the typeset working — name = substitution = value, fitted
                  to the readout's width (no scrollbars, ever) and CENTERED
                  under the value like the plate under a gauge needle */}
              {subst && v != null && (
                <FitEquation
                  src={`${subst} = ${fmtVal(v, calc.digits ?? 2)}`}
                  display={false}
                  className="justify-items-center px-0 py-0 text-sm leading-relaxed text-ink-faint"
                  innerClassName="al-eq-subst"
                />
              )}
              {/* the reference-range bar — the same instrument as the
                  calculators; kept full-width so the scale still reads
                  left-to-right under the centered face */}
              {calc.normal && v != null && (
                <div className="w-full justify-self-stretch">
                  <RangeBar value={v} normal={calc.normal} unit={calc.unit} />
                </div>
              )}
            </article>
          )
        })}
      </div>
    </section>
  )
}

/** the shared reference-range bar (identical to the calculator instrument's). */
function RangeBar({ value, normal, unit }: { value: number; normal: [number, number]; unit: string }) {
  const { t } = useTranslation()
  const lo = normal[0]
  const hi = normal[1]
  const pad = (hi - lo) * 0.8
  const min = Math.min(lo - pad, value - (hi - lo) * 0.2)
  const max = Math.max(hi + pad, value + (hi - lo) * 0.2)
  const pct = (x: number) => ((x - min) / (max - min)) * 100
  const out = value < lo || value > hi
  return (
    <div className="grid gap-0.5">
      <div className="relative h-5">
        <span className="absolute inset-x-0 top-2 h-1.5 rounded-full bg-surface-2" />
        <span
          className="absolute top-2 h-1.5 rounded-full bg-primary/25"
          style={{ left: `${pct(lo)}%`, width: `${pct(hi) - pct(lo)}%` }}
        />
        <span
          className="absolute top-1 size-4 -translate-x-1/2 rounded-full border-2 border-white shadow-md"
          style={{
            left: `${Math.max(0, Math.min(100, pct(value)))}%`,
            background: out ? "var(--accent)" : "var(--primary)",
          }}
        />
      </div>
      <p className="flex justify-between font-mono text-[0.6875rem] font-bold tabular-nums text-ink-faint">
        <span>{min.toFixed(1)}</span>
        <span className="text-primary">
          {t("physio.normalShort")} {lo}–{hi} {unit}
        </span>
        <span>{max.toFixed(1)}</span>
      </p>
    </div>
  )
}
