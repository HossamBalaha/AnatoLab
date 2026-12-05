import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import katex from "katex"
// KaTeX's own stylesheet — the typeset math (fractions, radicals, spacing)
// is meaningless without it. Loaded once here; every consumer inherits it.
import "katex/dist/katex.min.css"
import { cn } from "@/lib/utils"

/**
 * Equation — real LaTeX rendering through KaTeX (the industry-standard,
 * battle-tested math typesetter — no hand-rolled approximation).
 *
 * The lab data's formula strings are LaTeX-flavoured by design
 * (`\frac{GFR}{RPF} ≈ 20%`, `P_{GC}`, `\Pi`, `×`, `÷`, `≈`, …). The few
 * unicode operators KaTeX does not parse natively are normalised in
 * `normalizeLatex` below; everything else goes straight to the typesetter.
 * Rendering failures (an exotic authored string) degrade to the raw source
 * in a math-styled monospace run instead of throwing — a formula card must
 * never blank out a lab page.
 *
 * `equationPlain` stays the screen-reader / speech flat text.
 */

/** Normalise the authored mini-syntax into strict KaTeX source. The
 *  normaliser maps EVERY Unicode glyph KaTeX has no font metrics for onto
 *  its LaTeX command — unmapped glyphs (½, µ, ₂…) render in the system
 *  fallback font and break the LaTeX look mid-formula (the "equations font
 *  is not LaTeX" defect). */
function normalizeLatex(src: string): string {
  return (
    src
      // unicode operators KaTeX does not accept as input
      .replace(/×/g, " \\times ")
      .replace(/÷/g, " \\div ")
      .replace(/−/g, "-")
      .replace(/–/g, "-")
      .replace(/≈/g, " \\approx ")
      .replace(/±/g, " \\pm ")
      .replace(/·/g, " \\cdot ")
      .replace(/→/g, " \\to ")
      .replace(/←/g, " \\leftarrow ")
      .replace(/⇒/g, " \\Rightarrow ")
      .replace(/⇌/g, " \\rightleftharpoons ")
      .replace(/↑/g, " \\uparrow ")
      .replace(/↓/g, " \\downarrow ")
      .replace(/∝/g, " \\propto ")
      .replace(/≤/g, " \\le ")
      .replace(/≥/g, " \\ge ")
      .replace(/≠/g, " \\ne ")
      .replace(/⊥/g, " \\perp ")
      // the bare radical (no group after it) — \sqrt would swallow the "("
      .replace(/√/g, "\\surd ")
      // precomposed mass-flow m-dot — the classic physics notation
      .replace(/ṁ/g, "\\dot m")
      // the diameter sign — the slashed circle reads exactly like the source
      .replace(/Ø/g, "\\varnothing ")
      // prose em-dashes keep their dash reading inside math
      .replace(/—/g, "\\text{ -- }")
      // unicode sub/superscript RUNS collapse into one group each, so
      // ED₅₀ becomes ED_{50} (never ED_{5}_{0} — a double-subscript error).
      // First bracket any bare _x / ^x token — the FULL identifier run, not
      // a single character, so authored `PT_patient` typesets as PT_{patient}
      // (one word) instead of the old PT_{p}atient mash — then map the
      // unicode runs (absorbing an adjacent _ / ^), then merge adjacent
      // same-level groups: authored R_H₂O lands as R_{H2}O — one group.
      .replace(/([_^])([A-Za-z0-9]+)/g, "$1{$2}")
      .replace(/([_^]?)([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)/g, (_m: string, pre: string, run: string) => {
        const digits = run
          .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹".indexOf(d).toString())
          .replace(/⁺/g, "+")
          .replace(/⁻/g, "-")
        return `${pre === "_" ? "_" : "^"}{${digits}}`
      })
      .replace(/([_^]?)([₀₁₂₃₄₅₆₇₈₉]+)/g, (_m: string, pre: string, run: string) => {
        const digits = run.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (d) => "₀₁₂₃₄₅₆₇₈₉".indexOf(d).toString())
        return `${pre === "^" ? "^" : "_"}{${digits}}`
      })
      .replace(/\}_\{/g, "")
      // vulgar fractions ship no Main-Regular metrics — map them onto real
      // fraction stacks so every glyph comes from the KaTeX fonts
      .replace(/½/g, "\\tfrac{1}{2}")
      .replace(/¼/g, "\\tfrac{1}{4}")
      .replace(/¾/g, "\\tfrac{3}{4}")
      .replace(/⅓/g, "\\tfrac{1}{3}")
      .replace(/⅔/g, "\\tfrac{2}{3}")
      // the micro sign has no text-mode metrics — the Greek mu does (the
      // trailing space keeps \mu from swallowing a following letter: µg/L)
      .replace(/µ/g, "\\mu ")
      // the degree sign reads best as a superscripted circle
      .replace(/°/g, "^{\\circ}")
      // stray alignment amps (prose that sneaks into a formula) would abort
      // the parse — escape them so the row degrades to visible text instead
      .replace(/(?<!\\)&/g, "\\&")
      // the combining flow dot (V̇) rides through as literal text
      .replace(/\u0307/g, "\u0307")
      // V̇ and friends: keep as-is (KaTeX renders combining marks in text)
  )
}

/** Render a LaTeX source string to KaTeX HTML — null on any parse failure. */
function renderKatex(src: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(src, {
      displayMode,
      throwOnError: true,
      strict: false,
      trust: false,
      output: "html",
    })
  } catch {
    return null
  }
}

/** Escape a raw string for KaTeX text mode so the FALLBACK path still
 *  renders in the KaTeX serif (the LaTeX font) instead of the monospace
 *  system font — an authored string that fails math parsing shows as
 *  typeset text, keeping the visual language of every equation card. */
function escapeForKatexText(src: string): string {
  return (
    src
      // metric-less unicode mapped to plain text for the degraded path
      .replace(/½/g, "1/2")
      .replace(/¼/g, "1/4")
      .replace(/¾/g, "3/4")
      .replace(/⅓/g, "1/3")
      .replace(/⅔/g, "2/3")
      .replace(/µ/g, "u")
      .replace(/°/g, " deg")
      .replace(/×/g, "x")
      .replace(/÷/g, "/")
      // KaTeX specials — backslash FIRST so the inserted escapes stay raw
      .replace(/\\/g, "\\textbackslash ")
      .replace(/([&%$#_{}])/g, "\\$1")
      .replace(/~/g, "\\textasciitilde ")
      .replace(/\^/g, "\\textasciicircum ")
  )
}

/** Screen-reader friendly flattening of the source string. */
export function equationPlain(src: string): string {
  return (
    src
      .replace(/\\(?:text|mathrm|operatorname)\{([^{}]*)\}/g, "$1")
      .replace(/\\(?:bar|overline)\{([^{}]*)\}/g, "mean $1")
      .replace(/\\sqrt\{([^{}]*)\}/g, "square root of ($1)")
      .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1) / ($2)")
      .replace(/\\left\s*([([|])\s*/g, "$1")
      .replace(/\\right\s*([)\]|])\s*/g, "$1")
      .replace(/\\times/g, "×")
      .replace(/\\cdot/g, "·")
      .replace(/\\div/g, "÷")
      .replace(/\\approx/g, "≈")
      .replace(/\\Delta/g, "Δ")
      .replace(/\\Pi/g, "Π")
      .replace(/\\rightleftharpoons/g, "in equilibrium with")
      .replace(/\\Rightarrow/g, "implies")
      .replace(/\\%/g, "%")
      .replace(/\\([a-zA-Z]+)/g, "$1")
      .replace(/[{}]/g, "")
      .replace(/[_^]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  )
}

export function Equation({
  src,
  className,
  label,
  display = false,
}: {
  src: string
  className?: string
  label?: string
  /** display mode centers the formula on its own line with larger glyphs */
  display?: boolean
}) {
  // typeset once per source string — memoized so slider-driven re-renders
  // of the measurements strip never re-run the typesetter needlessly.
  // The fallback ALSO goes through KaTeX (escaped text mode): the raw source
  // renders in the LaTeX serif face rather than a monospace system font, so
  // even a failed parse keeps the equations' typographic language.
  const html = useMemo(() => {
    const direct = renderKatex(normalizeLatex(src), display)
    if (direct) return direct
    return renderKatex(`\\text{${escapeForKatexText(src)}}`, display)
  }, [src, display])
  return (
    <span
      className={cn("al-eq max-w-full", display ? "block text-center" : "inline-block align-middle", className)}
      role="math"
      aria-label={label ?? equationPlain(src)}
      // KaTeX output is generated locally from bundled, authored content
      // (never user input) — rendering it as trusted HTML is the library's
      // documented integration pattern.
      dangerouslySetInnerHTML={
        html
          ? { __html: html }
          : // parse failure — degrade to the raw source in math styling
            { __html: `<span class="al-eq-raw">${src.replace(/</g, "&lt;")}</span>` }
      }
    />
  )
}

/**
 * FitEquation — the scrollbar-free equation block: the formula renders at
 * natural size and, when it would run wider than its container, scales
 * down (never sideways-scrolled, never clipped) so every derivation reads
 * in full. The old `.al-eq-scroll` wrapper turned its host into a scroll
 * container on BOTH axes (CSS promotes the untouched `overflow-y: visible`
 * to `auto` once `overflow-x` scrolls), which is exactly where the stray
 * horizontal AND vertical formula scrollbars came from. This component
 * centers the math, gives it a taller breathing row, and measures with a
 * ResizeObserver so zoom/DPI changes re-fit live.
 */
export function FitEquation({
  src,
  label,
  display = true,
  children,
  className,
  innerClassName,
  onScale,
}: {
  src: string
  label?: string
  /** display mode centers the formula with larger glyphs (the default —
   *  the fit block is a display surface) */
  display?: boolean
  /** optional extra content riding the same row (the speak button etc.) */
  children?: ReactNode
  className?: string
  /** classes for the inner equation itself */
  innerClassName?: string
  /** reports the live fit scale (LESSON-EQ-FULL): hosts let an equation
   *  that shrinks below a readable threshold take the full row instead of
   *  an unreadable mini-render. Fires only on real changes. */
  onScale?: (scale: number) => void
}) {
  const outerRef = useRef<HTMLDivElement>(null)
  const innerRef = useRef<HTMLSpanElement>(null)
  // the fit scale — 1 renders at natural size; below 1 the long equation
  // shrinks to the container's width
  const [scale, setScale] = useState(1)
  // the last scale reported upstream (avoids callback chatter)
  const reportedRef = useRef(1)

  useEffect(() => {
    if (onScale == null) return
    if (Math.abs(reportedRef.current - scale) > 0.004) {
      reportedRef.current = scale
      onScale(scale)
    }
  }, [scale, onScale])

  useEffect(() => {
    const outer = outerRef.current
    const inner = innerRef.current
    if (outer == null || inner == null) return
    const refit = () => {
      // offsetWidth is the LAYOUT width — CSS transforms never affect it,
      // so this is always the equation's natural (unscaled) width
      const natural = inner.offsetWidth
      const available = outer.clientWidth
      const next = available > 0 && natural > available ? available / natural : 1
      setScale((prev) => (Math.abs(prev - next) > 0.004 ? next : prev))
    }
    const ro = new ResizeObserver(() => refit())
    ro.observe(outer)
    ro.observe(inner)
    refit()
    return () => ro.disconnect()
  }, [src, display])

  return (
    <div
      ref={outerRef}
      className={cn(
        "al-eq-fit grid place-items-center gap-2 overflow-hidden px-2.5 py-3",
        className,
      )}
      // LESSON-EQ-SCALE: a heavily shrunken equation is a readability
      // defect, not a layout success — expose the live scale so hosts can
      // react (the lesson cards promote a shrunken formula to the full row)
      data-eq-scale={scale < 1 ? scale.toFixed(2) : undefined}
    >
      <span
        ref={innerRef}
        className="inline-flex origin-center items-center justify-center transition-transform duration-150 ease-out"
        style={scale < 1 ? { transform: `scale(${scale})` } : undefined}
      >
        <Equation src={src} label={label} display={display} className={innerClassName} />
      </span>
      {children}
    </div>
  )
}
