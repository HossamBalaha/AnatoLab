/**
 * Calculator engine — evaluates the authored `calc` expressions of lab
 * formulas against live parameter values. Expressions are static, bundled
 * content (never user input), validated against a strict whitelist:
 * numbers, the input variable names, arithmetic and a few Math functions.
 */
import { parse } from "mathjs"
import type { MathNode } from "mathjs"
import type { SimCalc } from '@/types/content'

const SAFE_EXPR = /^[0-9a-zA-Z_+\-*/()., ]+$/
const FN = new Set(['min', 'max', 'sqrt', 'abs', 'log', 'pow', 'exp', 'round'])

/** True when the expression passes the whitelist: arithmetic charset only,
 *  and the only function calls are the allowed Math helpers. Bare variable
 *  names are fine — evaluate() binds them as function parameters. */
export function calcSafe(expr: string): boolean {
  if (!SAFE_EXPR.test(expr)) return false
  // every "name(" call must be one of the allowed helpers
  const calls = expr.match(/[a-zA-Z_][a-zA-Z0-9_]*\s*\(/g) ?? []
  return calls.every((c) => FN.has(c.replace(/\s*\(/, '')))
}

/**
 * Resolve the inputs of a calc spec against live values:
 *  - "@paramId" → the live slider value
 *  - number     → constant
 *  - "expr"     → sub-expression over the other inputs (resolved iteratively
 *                until every dependency is available — order-independent)
 * Returns a map of name → number, or null when a referenced param is absent.
 */
export function resolveInputs(
  calc: SimCalc,
  values: Record<string, number>,
): Record<string, number> | null {
  const out: Record<string, number> = {}
  const pending: { name: string; raw: string }[] = []
  for (const [name, raw] of Object.entries(calc.inputs)) {
    if (typeof raw === 'number') {
      out[name] = raw
      continue
    }
    if (raw.startsWith('@')) {
      const pid = raw.slice(1)
      const v = values[pid]
      if (v == null || !Number.isFinite(v)) return null
      out[name] = v
      continue
    }
    pending.push({ name, raw })
  }
  // iterative resolution: sub-expressions may reference each other in any order
  for (let pass = 0; pass < 4 && pending.length > 0; pass++) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const { name, raw } = pending[i]!
      const v = evaluate(raw, out)
      if (v != null) {
        out[name] = v
        pending.splice(i, 1)
      }
    }
  }
  if (pending.length > 0) return null
  return out
}

/** Evaluate a whitelisted arithmetic expression. Returns null when unsafe. */
export function evaluate(expr: string, scope: Record<string, number>): number | null {
  if (!calcSafe(expr)) return null
  const names = Object.keys(scope)
  try {
    const body = expr.replace(/\b(min|max|sqrt|abs|log|pow|exp|round)\b/g, 'Math.$1')
    const fn = new Function(...names, `"use strict";return (${body})`) as (...n: number[]) => number
    const v = fn(...names.map((n) => scope[n]))
    return Number.isFinite(v) ? v : null
  } catch {
    return null
  }
}

/** Full evaluation of one calc spec: input resolution + expression. */
export function runCalc(
  calc: SimCalc,
  values: Record<string, number>,
): number | null {
  const scope = resolveInputs(calc, values)
  if (!scope) return null
  return evaluate(calc.expr, scope)
}

/** Which of the calc's inputs are live (slider-bound) parameters? */
export function calcParamIds(calc: SimCalc): string[] {
  return Object.values(calc.inputs)
    .filter((v): v is string => typeof v === 'string' && v.startsWith('@'))
    .map((v) => v.slice(1))
}

export interface RangeVerdict {
  state: 'below' | 'normal' | 'above' | 'none'
  label: string
}

/** Reflect a computed value against its reference interval. */
export function verdictOf(v: number | null, normal?: [number, number]): RangeVerdict {
  if (v == null) return { state: 'none', label: '' }
  if (!normal) return { state: 'none', label: '' }
  if (v < normal[0]) return { state: 'below', label: 'below range' }
  if (v > normal[1]) return { state: 'above', label: 'above range' }
  return { state: 'normal', label: 'in range' }
}

/** Auto-generated discussion for a computed value (locale-aware). */
export function calcDiscussion(
  calc: SimCalc,
  v: number,
  verdict: RangeVerdict,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  const name = calc.result
  const unit = calc.unit === 'ratio' ? '' : calc.unit ? ` ${calc.unit}` : ''
  const digits = calc.digits ?? 2
  const val = v.toFixed(digits)
  if (verdict.state === 'none' || !calc.normal) {
    return t('physio.calcPlain', { name, val, unit })
  }
  const [lo, hi] = calc.normal
  if (verdict.state === 'normal') {
    return t('physio.calcNormal', { name, val, unit, lo, hi })
  }
  const how = v < lo ? t('physio.calcUnder') : t('physio.calcOver')
  const by = v < lo ? lo - v : v - hi
  const unit2 = calc.unit === 'ratio' ? '' : ` ${calc.unit.replace(/[()]/g, '').trim()}`
  return t('physio.calcOut', { name, val, unit, how, lo, hi, by: by.toFixed(digits), unit2 })
}

export function fmtVal(v: number, digits = 2): string {
  return v.toFixed(digits)
}

/**
 * A result name as real LaTeX — `V_loss` becomes `V_{loss}`, `VO₂`/`VO2`
 * become `VO_{2}`, `t½` becomes `t_{1/2}`, trailing digit runs (p50, R0)
 * ride down as subscripts. Multi-letter abbreviations (MAP, INR) stay
 * italic capitals, matching the authored formula strings' typography.
 */
export function mathName(name: string): string {
  // Unicode subscripts and the half glyph fold into real subscript groups.
  let n = name.replace(/([₀₁₂₃₄₅₆₇₈₉])/g, (_, d) => `_{${"₀₁₂₃₄₅₆₇₈₉".indexOf(d)}}`)
  n = n.replace(/½/g, "_{1/2}")
  // Underscore notation splits into base and subscript.
  const under = /^([A-Za-zΔ]+)_([A-Za-z0-9]+)$/.exec(n)
  if (under) {
    return `${under[1]}_{${under[2]}}`
  }
  // A trailing digit run (VO2, p50, R0) rides down as a subscript.
  const digits = /^([A-Za-zΔ]+?)(\d+)$/.exec(n)
  if (digits) {
    return `${digits[1]}_{${digits[2]}}`
  }
  return n
}

/** True when both sides of a division are atomic (a number or a bare name)
 *  — the only case a stacked \frac stays compact and readable. */
function isAtomic(node: MathNode): boolean {
  return node.type === "ConstantNode" || node.type === "SymbolNode"
}

/**
 * Human-readable substitution of a calc expression as real LaTeX — replaces
 * every input variable with its resolved value, then hands the working to
 * mathjs's typesetter (the trusted, battle-tested expression→TeX engine):
 * `pow(PT / PTn, ISI)` with PT 16 / PTn 12 typesets as
 * `\left(\frac{16}{12}\right)^{1.1}`. Chained divisions flatten to `a \div b`
 * instead of nesting stacked fractions three deep, so the working reads as a
 * single line of arithmetic. A parse failure degrades to the flat legacy
 * form — a readout must never blank out.
 */
export function calcSubstitution(calc: SimCalc, scope: Record<string, number>): string {
  const fmt = (n: number) => {
    const s = Math.abs(n) >= 100 ? n.toFixed(0) : String(+n.toFixed(2))
    return s
  }
  const substituted = calc.expr.replace(/[a-zA-Z_][a-zA-Z0-9_]*/g, (name) => {
    if (name in scope) return fmt(scope[name]!)
    return name
  })
  try {
    const tex = parse(substituted).toTex({
      parenthesis: "keep",
      implicit: "hide",
      handler: (node: MathNode, options?: Record<string, unknown>) => {
        // Long division chains render flat; single a/b pairs stack.
        if (node.type === "OperatorNode" && (node as { op?: string }).op === "/") {
          const [l, r] = (node as unknown as { args: MathNode[] }).args
          if (isAtomic(l) && isAtomic(r)) {
            return `\\frac{${l.toTex(options)}}{${r.toTex(options)}}`
          }
          const wrap = (s: string, needs: boolean) => (needs ? `\\left(${s}\\right)` : s)
          const lTex = wrap(l.toTex(options), !isAtomic(l))
          const rTex = wrap(r.toTex(options), !isAtomic(r))
          return `${lTex} \\div ${rTex}`
        }
        return undefined as unknown as string
      },
    })
    return `${mathName(calc.result)} = ${tex}`
  } catch {
    // The flat fallback — the pre-mathjs rendering, kept for safety.
    const flat = substituted
      .replace(/\s*\*\s*/g, " \\times ")
      .replace(/\s*\/\s*/g, " \\div ")
    return `${mathName(calc.result)} = ${flat}`
  }
}
