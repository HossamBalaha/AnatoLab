/**
 * labs-interactions.spec.ts — PK-DDI + MULTI-ORGAN: the drug–drug interaction
 * extension of the one-compartment ADME bench (competitive inhibition, enzyme
 * induction, the RK4 mass balance and the exposure readouts), the multi-organ
 * steady-state chain (ventilation → gases → pH → saturation → HR → MAP), and
 * the multi-system-integration lab data the bench ships.
 * Run: npx vitest run tests/labs-interactions.spec.ts
 */
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  EffectiveKe,
  InteractionVerdict,
  PkInteractionState,
  type PkInteractionParams,
} from "@/physiology-engine/pkInteractions"
import {
  MeetsMapTarget,
  MultiOrganState,
  type MultiOrganParams,
} from "@/physiology-engine/multiOrgan"
import type { PhysiologyFile } from "@/types/content"

/** The off-interaction bench baseline (the ans-pharmacology-style defaults). */
const benchParams = (over: Partial<PkInteractionParams> = {}): PkInteractionParams => ({
  dose: 100,
  ka: 1.2,
  keBase: 0.35,
  k12: 0.4,
  k21: 0.6,
  inhibitorKi: 3,
  inhibitorConc: 0,
  inducerFactor: 1,
  vd: 40,
  ...over,
})

/** The multi-organ bench at its textbook defaults. */
const organBench = (over: Partial<MultiOrganParams> = {}): MultiOrganParams => ({
  respRate: 14,
  tidalVolume: 500,
  fio2: 21,
  svrFactor: 1,
  coFactor: 1,
  mapTarget: 90,
  ...over,
})

/* ——— EffectiveKe: the competitive-inhibition term ————————————— */

describe("EffectiveKe — competitive inhibition", () => {
  it("leaves ke exactly unchanged at [I] = 0", () => {
    const ke = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 0, inducerFactor: 1 })
    expect(ke).toBe(0.35)
  })

  it("halves ke at [I] = Ki — the exposure-doubling point", () => {
    const ke = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 3, inducerFactor: 1 })
    expect(ke).toBeCloseTo(0.175, 12)
  })

  it("follows the Michaelis–Menten factor 1 / (1 + [I]/Ki) between and beyond Ki", () => {
    const atHalfKi = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 1.5, inducerFactor: 1 })
    expect(atHalfKi).toBeCloseTo(0.35 / 1.5, 12)
    const atThreeKi = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 9, inducerFactor: 1 })
    expect(atThreeKi).toBeCloseTo(0.35 / 4, 12)
  })

  it("treats a missing inhibitor (Ki ≤ 0) as no interaction", () => {
    const ke = EffectiveKe({ keBase: 0.35, inhibitorKi: 0, inhibitorConc: 5, inducerFactor: 1 })
    expect(ke).toBe(0.35)
  })
})

describe("EffectiveKe — enzyme induction", () => {
  it("scales ke linearly with the inducer factor", () => {
    const doubled = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 0, inducerFactor: 2 })
    expect(doubled).toBeCloseTo(0.7, 12)
    const halved = EffectiveKe({ keBase: 0.35, inhibitorKi: 3, inhibitorConc: 0, inducerFactor: 0.5 })
    expect(halved).toBeCloseTo(0.175, 12)
  })

  it("floors a nonsensical negative induction at zero", () => {
    const ke = EffectiveKe({ keBase: 0.5, inhibitorKi: 0, inhibitorConc: 0, inducerFactor: -3 })
    expect(ke).toBe(0)
  })

  it("multiplies both mechanisms together", () => {
    const ke = EffectiveKe({ keBase: 0.5, inhibitorKi: 3, inhibitorConc: 3, inducerFactor: 1.5 })
    expect(ke).toBeCloseTo(0.375, 12)
  })
})

/* ——— PkInteractionState: the RK4 integrator ———————————————————— */

describe("PkInteractionState — the RK4 state", () => {
  it("starts at rest at t = 0 (nothing absorbed, nothing eliminated)", () => {
    const s = PkInteractionState(benchParams(), 0)
    expect(s.gut).toBe(100)
    expect(s.plasma).toBe(0)
    expect(s.tissue).toBe(0)
    expect(s.eliminated).toBe(0)
    expect(s.concentration).toBe(0)
    expect(s.cMax).toBe(0)
    expect(s.cMaxT).toBe(0)
    expect(s.auc).toBe(0)
  })

  it("keeps the mass balance gut + plasma + tissue + eliminated ≈ dose at several horizons", () => {
    for (const t of [0.5, 3, 8, 24]) {
      const s = PkInteractionState(benchParams(), t)
      const total = s.gut + s.plasma + s.tissue + s.eliminated
      expect(Math.abs(total - 100), `mass balance at t=${t}`).toBeLessThanOrEqual(0.01)
    }
  })

  it("keeps the mass balance with BOTH interaction mechanisms live", () => {
    const p = benchParams({
      dose: 120,
      ka: 1.5,
      keBase: 0.4,
      k12: 0.3,
      k21: 0.5,
      inhibitorKi: 2.5,
      inhibitorConc: 5,
      inducerFactor: 1.3,
      vd: 30,
    })
    for (const t of [1, 6, 12, 24]) {
      const s = PkInteractionState(p, t)
      const total = s.gut + s.plasma + s.tissue + s.eliminated
      expect(Math.abs(total - 120), `mass balance at t=${t}`).toBeLessThanOrEqual(0.01)
    }
  })

  it("reports the concentration as the plasma amount over vd", () => {
    const s = PkInteractionState(benchParams(), 5)
    expect(s.concentration).toBeCloseTo(s.plasma / 40, 4)
  })

  it("accumulates AUC monotonically with time", () => {
    const horizons = [3, 6, 12, 24]
    const aucs = horizons.map((t) => PkInteractionState(benchParams(), t).auc)
    for (let i = 1; i < aucs.length; i++) {
      expect(aucs[i]!).toBeGreaterThanOrEqual(aucs[i - 1]!)
    }
    expect(aucs[aucs.length - 1]!).toBeGreaterThan(aucs[0]!)
  })

  it("peaks inside the horizon (Cmax ≥ the end concentration, Tmax ≤ t)", () => {
    for (const t of [2, 6, 24]) {
      const s = PkInteractionState(benchParams(), t)
      expect(s.cMax).toBeGreaterThanOrEqual(s.concentration)
      expect(s.cMaxT).toBeGreaterThanOrEqual(0)
      expect(s.cMaxT).toBeLessThanOrEqual(t)
    }
  })

  it("scales Cmax and AUC exactly with the dose (linear PK)", () => {
    const doses = [25, 50, 100, 200]
    const states = doses.map((dose) => PkInteractionState(benchParams({ dose }), 24))
    for (let i = 1; i < states.length; i++) {
      expect(states[i]!.auc).toBeGreaterThan(states[i - 1]!.auc)
      expect(states[i]!.cMax).toBeGreaterThan(states[i - 1]!.cMax)
      // a linear ODE system: exposure and peak scale exactly with the dose
      // (the AUC rounds to 3 decimals, so its ratio is a hair coarser)
      const aucRatio = states[i]!.auc / states[i - 1]!.auc
      const cMaxRatio = states[i]!.cMax / states[i - 1]!.cMax
      expect(aucRatio).toBeCloseTo(2, 2)
      expect(cMaxRatio).toBeCloseTo(2, 3)
    }
    // the peak TIME is a property of the kinetics, never of the dose
    const times = new Set(states.map((s) => s.cMaxT))
    expect(times.size).toBe(1)
  })
})

/* ——— InteractionVerdict: the 24 h exposure bands ——————————————— */

describe("InteractionVerdict — the 24 h exposure verdict", () => {
  it("reads no-material-interaction with the bench at its off-interaction defaults", () => {
    expect(InteractionVerdict(benchParams())).toBe("no-material-interaction")
  })

  it("reads concentration-doubled when the inhibitor sits at [I] = Ki", () => {
    expect(InteractionVerdict(benchParams({ inhibitorConc: 3 }))).toBe("concentration-doubled")
  })

  it("reads exposure-raised past the 25 % clinical alert on a mild inhibition", () => {
    expect(InteractionVerdict(benchParams({ inhibitorConc: 1 }))).toBe("exposure-raised")
  })

  it("reads exposure-lowered when an inducer speeds elimination", () => {
    expect(InteractionVerdict(benchParams({ inducerFactor: 2 }))).toBe("exposure-lowered")
  })
})

/* ——— MultiOrganState: the chain directions ——————————————————— */

describe("MultiOrganState — the cardiopulmonary chain directions", () => {
  it("↑respiratory rate → ↓PCO₂ → ↑pH (hyperventilation vs hypoventilation)", () => {
    const fast = MultiOrganState(organBench({ respRate: 24 }))
    const slow = MultiOrganState(organBench({ respRate: 8 }))
    expect(fast.pco2).toBeLessThan(slow.pco2)
    expect(fast.ph).toBeGreaterThan(slow.ph)
    expect(fast.po2).toBeGreaterThan(slow.po2)
    expect(fast.va).toBeGreaterThan(slow.va)
  })

  it("classifies the acute panel honestly on both sides", () => {
    const fast = MultiOrganState(organBench({ respRate: 24 }))
    const slow = MultiOrganState(organBench({ respRate: 8 }))
    expect(fast.phClass).toBe("respiratory alkalosis")
    expect(slow.phClass).toBe("respiratory acidosis")
  })

  it("hypoventilating the tidal volume retains CO₂ and sinks the pH the same way", () => {
    const shallow = MultiOrganState(organBench({ tidalVolume: 300 }))
    const normal = MultiOrganState(organBench())
    expect(shallow.pco2).toBeGreaterThan(normal.pco2)
    expect(shallow.ph).toBeLessThan(normal.ph)
    expect(shallow.saturation).toBeLessThan(normal.saturation)
  })

  it("↓SVR → ↓MAP through the Ohm's-law coupling (and vice versa)", () => {
    const dilated = MultiOrganState(organBench({ svrFactor: 0.6 }))
    const constricted = MultiOrganState(organBench({ svrFactor: 1.6 }))
    const base = MultiOrganState(organBench())
    expect(dilated.map).toBeLessThan(base.map)
    expect(constricted.map).toBeGreaterThan(base.map)
  })

  it("hypoxia below the 92 % chemoreflex threshold raises the heart rate", () => {
    const hypoxic = MultiOrganState(organBench({ fio2: 15, respRate: 12 }))
    const normoxic = MultiOrganState(organBench({ fio2: 21, respRate: 12 }))
    expect(hypoxic.saturation).toBeLessThan(92)
    expect(normoxic.saturation).toBeGreaterThanOrEqual(92)
    expect(hypoxic.hr).toBeGreaterThan(normoxic.hr)
  })

  it("sweeps monotonically over the respiratory-rate range", () => {
    let prev = MultiOrganState(organBench({ respRate: 6 }))
    for (let rr = 8; rr <= 30; rr += 2) {
      const s = MultiOrganState(organBench({ respRate: rr }))
      expect(s.pco2).toBeLessThanOrEqual(prev.pco2)
      expect(s.ph).toBeGreaterThanOrEqual(prev.ph)
      expect(s.po2).toBeGreaterThanOrEqual(prev.po2)
      expect(s.saturation).toBeGreaterThanOrEqual(prev.saturation)
      expect(s.va).toBeGreaterThanOrEqual(prev.va)
      prev = s
    }
  })

  it("sweeps MAP monotonically over the SVR range", () => {
    let prev = MultiOrganState(organBench({ svrFactor: 0.4 }))
    for (let svr = 0.6; svr <= 3.01; svr += 0.2) {
      const s = MultiOrganState(organBench({ svrFactor: svr }))
      expect(s.map).toBeGreaterThanOrEqual(prev.map)
      prev = s
    }
  })

  it("MeetsMapTarget reads the honest organ-perfusion verdict", () => {
    const base = MultiOrganState(organBench())
    expect(MeetsMapTarget(organBench(), base.map)).toBe(true)
    expect(MeetsMapTarget(organBench({ mapTarget: 95 }), base.map)).toBe(false)
  })
})

/* ——— the shipped lab data ————————————————————————————————— */

describe("the multi-system-integration lab data", () => {
  const lab = JSON.parse(
    readFileSync(join("public/data/physiology/multi-system-integration.json"), "utf8"),
  ) as PhysiologyFile
  const index = JSON.parse(
    readFileSync(join("public/data/physiology/index.json"), "utf8"),
  ) as { topics: string[]; bySystem: Record<string, string[]> }

  it("parses and declares its topic in the physiology index", () => {
    expect(lab.topic).toBe("multi-system-integration")
    expect(index.topics).toContain(lab.topic)
    expect(index.bySystem["overview"]).toContain(lab.topic)
  })

  it("carries slider params whose defaults sit inside their own bounds", () => {
    expect(lab.params.length).toBeGreaterThanOrEqual(5)
    for (const p of lab.params) {
      expect(p.min).toBeLessThanOrEqual(p.default)
      expect(p.default).toBeLessThanOrEqual(p.max)
      if (p.normal != null) {
        expect(p.normal[0]).toBeLessThanOrEqual(p.normal[1])
      }
    }
  })

  it("resolves every formula calculator's @paramId against the declared params", () => {
    const paramIds = new Set(lab.params.map((p) => p.id))
    expect(lab.formulas.length).toBeGreaterThan(0)
    for (const f of lab.formulas) {
      if (f.calc == null) continue
      expect(f.calc.expr.length).toBeGreaterThan(0)
      for (const [name, value] of Object.entries(f.calc.inputs)) {
        if (typeof value === "string" && value.startsWith("@")) {
          expect(paramIds.has(value.slice(1)), `${f.id} input ${name} → ${value}`).toBe(true)
        }
      }
    }
  })
})
