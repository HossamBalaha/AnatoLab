import { describe, expect, it } from "vitest"
import { calcSubstitution, mathName, runCalc, calcSafe, evaluate } from "../src/features/physiology/calc"

/** A minimal SimCalc helper for the substitution tests. */
function calc(expr: string, inputs: Record<string, number | string>, result: string) {
  return { result, inputs, expr } as Parameters<typeof calcSubstitution>[0]
}

describe("mathName — result names as real LaTeX", () => {
  it("splits underscore notation into subscripts", () => {
    expect(mathName("V_loss")).toBe("V_{loss}")
    expect(mathName("E_max")).toBe("E_{max}")
    expect(mathName("t_half")).toBe("t_{half}")
  })

  it("folds unicode subscripts and the half glyph", () => {
    expect(mathName("VO₂")).toBe("VO_{2}")
    expect(mathName("t½")).toBe("t_{1/2}")
  })

  it("rides trailing digit runs down as subscripts", () => {
    expect(mathName("VO2")).toBe("VO_{2}")
    expect(mathName("p50")).toBe("p_{50}")
    expect(mathName("R0")).toBe("R_{0}")
  })

  it("leaves plain abbreviations and single letters alone", () => {
    expect(mathName("INR")).toBe("INR")
    expect(mathName("MAP")).toBe("MAP")
    expect(mathName("P")).toBe("P")
  })
})

describe("calcSubstitution — the working typeset through mathjs", () => {
  it("renders pow() as a stacked fraction raised to a power", () => {
    const out = calcSubstitution(calc("pow(PT / PTn, ISI)", { PT: 16, PTn: 12, ISI: 1.1 }, "INR"), {
      PT: 16,
      PTn: 12,
      ISI: 1.1,
    })
    expect(out).toBe("INR = \\left(\\frac{16}{12}\\right)^{1.1}")
  })

  it("subscripts the result name and renders sqrt as a radical", () => {
    const out = calcSubstitution(calc("sqrt(2 * 9.8 * h)", { h: 2 }, "V_loss"), { h: 2 })
    expect(out).toBe("V_{loss} = \\sqrt{2\\cdot9.8\\cdot2}")
  })

  it("flattens chained divisions instead of nesting fractions", () => {
    const out = calcSubstitution(calc("a * 100 / b * 2", { a: 4, b: 10 }, "FF"), { a: 4, b: 10 })
    expect(out).not.toContain("\\frac{\\frac")
    expect(out).toContain("\\div")
  })

  it("keeps a simple a / b pair as a stacked fraction", () => {
    const out = calcSubstitution(calc("60 / HR", { HR: 72 }, "CI"), { HR: 72 })
    expect(out).toContain("\\frac{60}{72}")
  })

  it("never returns pow( or a raw * in the typeset output", () => {
    const out = calcSubstitution(
      calc("dP * 1333 * 3.14159 * pow(r / 10, 4) / (8 * eta * 1) * t * 60 / 1000", {
        dP: 93,
        r: 0.4,
        eta: 0.035,
        t: 1,
      }, "V_loss"),
      { dP: 93, r: 0.4, eta: 0.035, t: 1 },
    )
    expect(out).not.toContain("pow(")
    expect(out).not.toContain("*")
    expect(out).toContain("\\frac{0.4}{10}")
    expect(out).toContain("^{4}")
  })

  it("degrades to the flat legacy form on an unparseable expression", () => {
    const out = calcSubstitution(calc("?? ??", {}, "X"), {})
    expect(out).toContain("X =")
  })
})

describe("calc engine invariants (unchanged)", () => {
  it("still evaluates the whitelisted arithmetic", () => {
    expect(runCalc(calc("HR * SV / 1000", { HR: 72, SV: 70 }, "CO"), { HR: 72, SV: 70 })).toBeCloseTo(5.04)
  })

  it("still rejects unsafe expressions", () => {
    expect(calcSafe("window.alert(1)")).toBe(false)
    expect(evaluate("2 + 2", {})).toBe(4)
  })
})
