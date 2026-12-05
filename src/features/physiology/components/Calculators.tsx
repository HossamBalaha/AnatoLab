import { useState } from "react"
import { useTranslation } from "react-i18next"
import { Calculator, SlidersHorizontal } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { FitEquation } from "@/components/common/Equation"
import { MuuriGrid } from "@/components/common/MuuriGrid"
import { EquationCard } from "./EquationCard"
import { calcSafe, calcSubstitution, evaluate, fmtVal, verdictOf } from "../calc"
import type { PhysiologyFile, SimCalc } from "@/types/content"
import { cn } from "@/lib/utils"

/**
 * Calculators — the per-lesson calculator shelf: every formula becomes an
 * instrument. Each card is the SAME collapsible study unit the Formulas tab
 * renders ( title header, typeset equation, elaborated description,
 * symbol / meaning / unit table, worked case study ), with the interactive
 * instrument slotted beneath: edit any input ( they start at the live slider
 * values ) and the result plus an automatic reflection on the reference
 * range updates instantly. The inputs are real Bootstrap form controls
 * ( form-control-sm — compact by Bootstrap's own scale, themed by the
 * bridge ). The shelf rides a Muuri grid: opening one calculator glides the
 * CLOSED cards into the freed space instead of stretching them, and the
 * compact 10px rhythm keeps the instruments content-fit — no dead padding.
 * Pathophysiology is explored by typing numbers, not by staring.
 */
export function Calculators({
  file,
  values,
  defaults,
  onParam,
}: {
  file: PhysiologyFile
  values: Record<string, number>
  /** the lab's default parameter values — feeds the case-study derivations */
  defaults: Record<string, number>
  /** typing a live-bound input moves the actual slider too */
  onParam?: (paramId: string, v: number) => void
}) {
  const { t } = useTranslation()
  const calcs = file.formulas.filter((f) => f.calc)

  if (calcs.length === 0) {
    return <p className="p-5 text-center text-sm text-ink-faint">{t("physio.noCalculators")}</p>
  }

  return (
    <MuuriGrid density={calcs.length > 2 ? 2 : 1} className="min-w-0">
      {calcs.map((f) => (
        <EquationCard
          key={f.id}
          file={file}
          formula={f}
          defaults={defaults}
        >
          <CalcInstrument file={file} calc={f.calc!} values={values} onParam={onParam} />
        </EquationCard>
      ))}
    </MuuriGrid>
  )
}

/**
 * The interactive instrument of one calculator card — the inputs row, the
 * verdict-coloured result, the reference-range bar, the typeset working and
 * the auto reflection. Typed values drive the live bench sliders through
 * onParam, so the calculator and the experiment share ONE parameter state.
 */
function CalcInstrument({
  file,
  calc,
  values,
  onParam,
}: {
  file: PhysiologyFile
  calc: SimCalc
  values: Record<string, number>
  onParam?: (paramId: string, v: number) => void
}) {
  const { t } = useTranslation()
  // typed overrides (name → value); absent names fall back to live values
  const [overrides, setOverrides] = useState<Record<string, number>>({})
  const [following, setFollowing] = useState(true)

  // resolve the effective scope: overrides > live params > constants > derived
  const scope: Record<string, number> = {}
  const editable: { name: string; raw: number | string; paramId: string | null; def: (typeof file.params)[number] | null }[] = []
  for (const [name, raw] of Object.entries(calc.inputs)) {
    if (typeof raw === "number") {
      scope[name] = overrides[name] ?? raw
      editable.push({ name, raw, paramId: null, def: null })
      continue
    }
    if (raw.startsWith("@")) {
      const pid = raw.slice(1)
      const def = file.params.find((p) => p.id === pid) ?? null
      const live = values[pid] ?? def?.default ?? 0
      scope[name] = overrides[name] ?? live
      editable.push({ name, raw, paramId: pid, def })
      continue
    }
    // derived sub-expression — resolved after the simpler inputs below
    editable.push({ name, raw, paramId: null, def: null })
  }
  // second pass for derived inputs (may reference any resolved name)
  for (const e of editable) {
    if (typeof e.raw === "string" && !e.raw.startsWith("@")) {
      const v = evaluate(e.raw, scope)
      scope[e.name] = overrides[e.name] ?? (v ?? 0)
    }
  }
  const result = evaluate(calc.expr, scope)
  const verdict = verdictOf(result, calc.normal)
  const digits = calc.digits ?? 2

  return (
    <div className="grid content-start gap-1.5 rounded-xl border border-primary/20 bg-primary-soft/20 p-2">
      {/* the instrument's own label — separates it from the study unit above */}
      <p className="flex items-center gap-1.5 text-[0.6875rem] font-bold uppercase tracking-wider text-primary/80">
        <Calculator className="size-3.5" aria-hidden />
        {t("physio.calcInstrument")}
      </p>

      {/* inputs row */}
      <div className="flex flex-wrap items-end gap-2">
        {editable.map(({ name, raw, paramId, def }) => {
          const isDerived = typeof raw === "string" && !raw.startsWith("@")
          const v = scope[name] ?? 0
          return (
            <Tooltip key={name}>
              <TooltipTrigger asChild>
                <label className="grid cursor-help gap-1">
                  <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
                    {name}
                    {paramId && def ? (
                      <span className="ml-1 normal-case text-primary/70">↔ {def.label.en}</span>
                    ) : isDerived ? (
                      <span className="ml-1 normal-case text-ink-faint/60">(auto)</span>
                    ) : null}
                  </span>
                  {isDerived ? (
                    <span className="grid h-8 w-24 place-items-center rounded-lg border border-dashed border-line bg-surface-2/60 font-mono text-sm font-bold tabular-nums text-ink-soft">
                      {Number(v.toFixed(4))}
                    </span>
                  ) : (
                    <input
                      type="number"
                      value={Number(v.toFixed(4))}
                      min={def?.min}
                      max={def?.max}
                      step={def?.step ?? "any"}
                      onChange={(e) => {
                        const n = parseFloat(e.target.value)
                        if (!Number.isFinite(n)) return
                        setOverrides((o) => ({ ...o, [name]: n }))
                        setFollowing(false)
                        if (paramId) onParam?.(paramId, n)
                      }}
                      className="form-control form-control-sm w-24 font-mono text-sm font-bold tabular-nums"
                      aria-label={`${name} input`}
                    />
                  )}
                </label>
              </TooltipTrigger>
              <TooltipContent>
                {isDerived
                  ? t("physio.calcInputDerived")
                  : paramId && def
                    ? t("physio.calcInputLive", { param: def.label.en, unit: def.unit })
                    : t("physio.calcInputConst")}
              </TooltipContent>
            </Tooltip>
          )
        })}
        {/* result */}
        <div className="ml-auto grid justify-items-end gap-1">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {calc.result} = ?
          </span>
          <span
            className={cn(
              "rounded-xl border px-2.5 py-1 font-mono text-lg font-black tabular-nums",
              verdict.state === "below"
                ? "border-amber/40 bg-amber-soft text-amber"
                : verdict.state === "above"
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-primary/30 bg-primary-soft text-primary",
            )}
          >
            {result == null ? "—" : fmtVal(result, digits)}
            <span className="ml-1.5 text-xs font-bold opacity-70">{calc.unit}</span>
          </span>
        </div>
      </div>

      {!following && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => {
                setOverrides({})
                setFollowing(true)
              }}
              className="justify-self-start rounded-full border border-line px-2.5 py-1 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              {t("physio.calcFollowLive")}
            </button>
          </TooltipTrigger>
          <TooltipContent>{t("physio.calcFollowLiveHint")}</TooltipContent>
        </Tooltip>
      )}

      {/* range bar + auto reflection */}
      {calc.normal && result != null && (
        <RangeBar value={result} normal={calc.normal} unit={calc.unit} />
      )}
      {/* the typeset working — name = inputs = result, real LaTeX,
          scale-fitted to the card (no scrollbars, centered, taller) */}
      {result != null && calcSafe(calc.expr) && (
        <FitEquation
          src={`${calcSubstitution(calc, scope)} = ${fmtVal(result, digits)}`}
          label={`${calc.result} substitution`}
          display={false}
          className="al-lab-inset mb-0 py-2 text-[0.8125rem]"
        />
      )}
      <p className="flex items-start gap-2 rounded-xl bg-bg-soft/60 px-2 py-1.5 text-[0.75rem] leading-relaxed text-ink-soft">
        <SlidersHorizontal className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
        {t("physio.calcInstrumentHint")}
      </p>
    </div>
  )
}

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
    <div className="grid gap-1">
      <div className="relative h-6">
        <span className="absolute inset-x-0 top-2.5 h-1.5 rounded-full bg-surface-2" />
        <span
          className="absolute top-2.5 h-1.5 rounded-full bg-primary/25"
          style={{ left: `${pct(lo)}%`, width: `${pct(hi) - pct(lo)}%` }}
        />
        <span
          className="absolute top-1.5 size-4 -translate-x-1/2 rounded-full border-2 border-white shadow-md"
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
