// Pure-math verification for the 3D lab overlays + the mammalian/squid
// membrane models. Run:
//   npx vitest run tests/body-overlays.spec.ts
import { describe, expect, it } from "vitest"
import {
  CircadianLevels,
  DavenportPointFromParams,
  FedDurationHours,
  HeatTint,
  IsoPco2Curve,
  LAB_OVERLAYS,
  LaplaceCollapse,
  MeanAxisVector,
  MmcPhase,
  overlayForTopic,
  PeristalsisWave,
  PkModel,
  RenalKinetics,
  SarcomereOverlap,
  SarcomereState,
  SurfactantTension,
  VcgLoop,
  VesicleRelease,
} from "../src/physiology-engine/bodyOverlays"
import { ApMetrics, MammalianAp, MammalianAp as MammalianApFn, SquidAp } from "../src/physiology-engine/mammalianNeuron"

/* ——— the mammalian vs squid membrane ODE ——— */

describe("mammalian (Wang–Buzsáki) action potential", () => {
  it("fires the fast, narrow warm-blooded spike on a 1 ms pulse", () => {
    const r = MammalianAp(12, 10000)
    const m = ApMetrics(r.t, r.vm)
    // starts at rest and returns near rest
    expect(r.vm[0]).toBeCloseTo(-65, 5)
    expect(r.vm[r.vm.length - 1]!).toBeGreaterThan(-72)
    expect(r.vm[r.vm.length - 1]!).toBeLessThan(-58)
    // the spike: tall, sub-millisecond at 0 mV, very fast upstroke
    expect(m.peakMv).toBeGreaterThan(40)
    expect(m.peakMv).toBeLessThan(60)
    expect(m.durationMs).toBeGreaterThan(0.5)
    expect(m.durationMs).toBeLessThan(1.0)
    expect(m.maxRiseRateMvMs).toBeGreaterThan(600)
  })

  it("is all-or-none: a subthreshold pulse produces no spike", () => {
    const r = MammalianAp(4, 10000)
    const m = ApMetrics(r.t, r.vm)
    expect(m.peakMv).toBeLessThan(-50)
    expect(m.durationMs).toBe(0)
  })

  it("is faster and narrower than the squid axon's spike", () => {
    const mam = ApMetrics(...(r => [r.t, r.vm] as const)(MammalianAp(12, 10000)))
    const sq = ApMetrics(...(r => [r.t, r.vm] as const)(SquidAp(10, 10000)))
    // the squid classic: ~+40 mV peak, ~1 ms wide at 0 mV, slower upstroke
    expect(sq.peakMv).toBeGreaterThan(35)
    expect(sq.peakMv).toBeLessThan(45)
    expect(sq.durationMs).toBeGreaterThan(0.9)
    expect(sq.durationMs).toBeLessThan(1.5)
    expect(sq.maxRiseRateMvMs).toBeGreaterThan(200)
    expect(sq.maxRiseRateMvMs).toBeLessThan(450)
    // the species lesson: taller, narrower, faster
    expect(mam.peakMv).toBeGreaterThan(sq.peakMv)
    expect(mam.durationMs).toBeLessThan(sq.durationMs)
    expect(mam.maxRiseRateMvMs).toBeGreaterThan(sq.maxRiseRateMvMs * 2)
  })

  it("holds a fixed step count contract (dt = 0.01 ms)", () => {
    const r = MammalianApFn(12, 500)
    expect(r.t.length).toBe(500)
    expect(r.t[499]).toBeCloseTo(4.99, 5)
    expect(r.vm.length).toBe(r.t.length)
  })
})

/* ——— the pharmacokinetic compartment model ——— */

describe("PkModel", () => {
  it("starts entirely in the gut", () => {
    const p0 = PkModel({ dose: 100, ka: 1.2, ke: 0.35, t: 0 })
    expect(p0.gut).toBeCloseTo(100, 6)
    expect(p0.plasma).toBeCloseTo(0, 6)
    expect(p0.eliminated).toBeCloseTo(0, 6)
  })

  it("conserves mass exactly at every time point", () => {
    for (const t of [0.5, 1, 2, 4, 8, 16, 24]) {
      const p = PkModel({ dose: 100, ka: 1.2, ke: 0.35, t, k12: 0.25, k21: 0.5 })
      const total = p.gut + p.plasma + p.tissue + p.eliminated
      expect(total).toBeCloseTo(100, 1)
    }
  })

  it("matches the one-compartment oral analytic solution (k12 = 0)", () => {
    const ka = 1.2
    const ke = 0.35
    for (const t of [1, 2, 3, 6]) {
      const p = PkModel({ dose: 100, ka, ke, t })
      expect(p.tissue).toBeCloseTo(0, 6)
      const analytic = (100 * ka) / (ka - ke) * (Math.exp(-ke * t) - Math.exp(-ka * t))
      expect(p.plasma).toBeCloseTo(analytic, 1)
    }
  })

  it("rises then falls through a plasma peak, eliminating monotonically", () => {
    const p1 = PkModel({ dose: 100, ka: 1.2, ke: 0.35, t: 1 })
    const p2 = PkModel({ dose: 100, ka: 1.2, ke: 0.35, t: 2 })
    const p6 = PkModel({ dose: 100, ka: 1.2, ke: 0.35, t: 6 })
    expect(p2.plasma).toBeGreaterThan(p1.plasma)
    expect(p6.plasma).toBeLessThan(p2.plasma)
    expect(p1.eliminated).toBeLessThanOrEqual(p2.eliminated)
    expect(p2.eliminated).toBeLessThanOrEqual(p6.eliminated)
    expect(p6.eliminated).toBeGreaterThan(p2.eliminated)
  })
})

/* ——— Laplace compliance ——— */

describe("LaplaceCollapse", () => {
  it("needs higher pressure for smaller alveoli without surfactant", () => {
    const small = LaplaceCollapse(75, 25, 0, 5)
    const big = LaplaceCollapse(150, 25, 0, 5)
    expect(small.tensionEff).toBeCloseTo(25, 6)
    expect(big.tensionEff).toBeCloseTo(25, 6)
    expect(small.pressureCmH2O).toBeCloseTo(20.4 * 25 / 75, 1)
    expect(big.pressureCmH2O).toBeCloseTo(20.4 * 25 / 150, 1)
    // the small unit collapses first at the same available swing
    expect(small.collapses).toBe(true)
    expect(big.collapses).toBe(false)
  })

  it("surfactant flattens the 2T/r curve — uniform inflation", () => {
    const half = LaplaceCollapse(75, 25, 1, 5)
    const full = LaplaceCollapse(150, 25, 1, 5)
    expect(half.collapses).toBe(false)
    expect(full.collapses).toBe(false)
    // with the surfactant fraction the half-size unit needs the SAME
    // pressure as the full-size one — the teaching point
    expect(half.pressureCmH2O).toBeCloseTo(full.pressureCmH2O, 1)
  })

  it("the preterm floor keeps the effective tension near water", () => {
    expect(SurfactantTension(25, 40)).toBeCloseTo(25, 6)
    expect(SurfactantTension(25, 24)).toBeCloseTo(72, 1)
    expect(SurfactantTension(25, 30)).toBeGreaterThan(40)
    expect(SurfactantTension(25, 34)).toBeCloseTo(25, 6)
  })
})

/* ——— the migrating motor complex ——— */

describe("MmcPhase + FedDurationHours + PeristalsisWave", () => {
  it("holds the fed pattern for a meal-size-dependent window", () => {
    expect(FedDurationHours(1200)).toBeCloseTo(6, 6)
    expect(FedDurationHours(0)).toBeCloseTo(2, 6)
    expect(MmcPhase(0)).toBe("fed")
    expect(MmcPhase(1)).toBe("fed")
    expect(MmcPhase(FedDurationHours(500) - 0.1)).toBe("fed")
  })

  it("cycles the fasting sweep roughly every 100 minutes", () => {
    const fed = FedDurationHours(500)
    expect(MmcPhase(fed + 1.3)).toBe("fasting")
    expect(MmcPhase(fed + 1.56)).toBe("front")
    // the next cycle's front lands one period later
    expect(MmcPhase(fed + 1.56 + 1.67)).toBe("front")
  })

  it("the peristaltic wave peaks at its traveling position and decays", () => {
    expect(PeristalsisWave(0, 0, 1)).toBeCloseTo(1, 6)
    expect(PeristalsisWave(0.5, 0, 1)).toBeLessThan(0.01)
    expect(PeristalsisWave(0.25, 0.25 * 4.2, 0.8)).toBeCloseTo(0.8, 3)
    expect(PeristalsisWave(0.5, 0.25 * 4.2, 0.8)).toBeLessThan(0.05)
  })
})

/* ——— the circadian hormone rhythms ——— */

describe("CircadianLevels", () => {
  it("cortisol peaks in the early morning and troughs overnight", () => {
    expect(CircadianLevels(8).cortisol).toBeGreaterThan(0.85)
    expect(CircadianLevels(20).cortisol).toBeLessThan(0.2)
  })

  it("melatonin only rises in the dark phase", () => {
    expect(CircadianLevels(2).melatonin).toBeGreaterThan(0.5)
    expect(CircadianLevels(12).melatonin).toBeLessThan(0.05)
    expect(CircadianLevels(22).melatonin).toBeGreaterThan(0.3)
  })

  it("growth hormone pulses in early sleep, TSH overnight", () => {
    expect(CircadianLevels(1).gh).toBeGreaterThan(0.4)
    expect(CircadianLevels(14).gh).toBeLessThan(0.1)
    expect(CircadianLevels(2).tsh).toBeGreaterThan(CircadianLevels(12).tsh)
  })

  it("caffeine lowers daytime alertness", () => {
    expect(CircadianLevels(14, 400).alertness).toBeLessThan(CircadianLevels(14, 0).alertness)
  })
})

/* ——— the Davenport classification ——— */

describe("DavenportPointFromParams + IsoPco2Curve", () => {
  it("reads the lab's real sliders (hco3, pco2) and lands on pH 7.40", () => {
    const p = DavenportPointFromParams({ hco3: 24, pco2: 40 })
    expect(p.ph).toBeCloseTo(7.40, 2)
    expect(p.cls).toBe("normal")
    expect(p.compensated).toBe(false)
  })

  it("classifies the four primary disorders", () => {
    expect(DavenportPointFromParams({ hco3: 12, pco2: 40 }).cls).toBe("metabolic acidosis")
    expect(DavenportPointFromParams({ hco3: 36, pco2: 40 }).cls).toBe("metabolic alkalosis")
    expect(DavenportPointFromParams({ hco3: 24, pco2: 70 }).cls).toBe("respiratory acidosis")
    expect(DavenportPointFromParams({ hco3: 24, pco2: 18 }).cls).toBe("respiratory alkalosis")
    expect(DavenportPointFromParams({ hco3: 36, pco2: 20 }).cls).toBe("mixed alkalosis")
  })

  it("flags a compensated state when the pH is defended", () => {
    const p = DavenportPointFromParams({ hco3: 16, pco2: 27 })
    expect(p.ph).toBeGreaterThan(7.35)
    expect(p.ph).toBeLessThan(7.45)
    expect(p.compensated).toBe(true)
    expect(p.cls).toContain("compensation")
  })

  it("the iso-PCO2 curves are the Henderson–Hasselbalch family", () => {
    const c = IsoPco2Curve(40, 7.0, 7.7, 28)
    expect(c.ph.length).toBe(29)
    const idx40 = c.ph.findIndex((x) => x! >= 7.4)
    expect(c.hco3[idx40]).toBeCloseTo(24, 0)
    // higher PCO2 sits above at the same pH
    const c80 = IsoPco2Curve(80, 7.0, 7.7, 28)
    expect(c80.hco3[idx40]).toBeGreaterThan(c.hco3[idx40]!)
  })
})

/* ——— renal bead kinetics ——— */

describe("RenalKinetics", () => {
  it("defaults: filtration fraction ~1/6, urea-like reabsorption, small secretion", () => {
    const k = RenalKinetics({ gfr: 100, rpf: 600, urineFlow: 1 })
    expect(k.filteredFrac).toBeCloseTo(1 / 6, 3)
    expect(k.reabsorbedFrac).toBeGreaterThan(0.55)
    expect(k.reabsorbedFrac).toBeLessThan(0.7)
    expect(k.secretedFrac).toBeGreaterThan(0)
    expect(k.secretedFrac).toBeLessThan(0.05)
    expect(k.clearanceMlMin).toBeGreaterThan(30)
    expect(k.clearanceMlMin).toBeLessThan(70)
  })

  it("flow-dependence and hyperfiltration behave as taught", () => {
    const lowFlow = RenalKinetics({ gfr: 100, rpf: 600, urineFlow: 0.2 })
    const highFlow = RenalKinetics({ gfr: 100, rpf: 600, urineFlow: 8 })
    expect(lowFlow.reabsorbedFrac).toBeGreaterThan(highFlow.reabsorbedFrac)
    const healthy = RenalKinetics({ gfr: 120, rpf: 600, urineFlow: 1 })
    const failing = RenalKinetics({ gfr: 40, rpf: 400, urineFlow: 1 })
    expect(failing.secretedFrac).toBeGreaterThan(healthy.secretedFrac)
  })
})

/* ——— sarcomere sliding filament ——— */

describe("SarcomereState + SarcomereOverlap", () => {
  it("the Gordon curve: plateau 2.0–2.2 µm, zero below 1.6 and above 3.6", () => {
    expect(SarcomereOverlap(1.5)).toBe(0)
    expect(SarcomereOverlap(1.6)).toBeCloseTo(0, 6)
    expect(SarcomereOverlap(2.0)).toBeCloseTo(1, 6)
    expect(SarcomereOverlap(2.1)).toBe(1)
    expect(SarcomereOverlap(2.2)).toBe(1)
    expect(SarcomereOverlap(3.0)).toBeGreaterThan(0.3)
    expect(SarcomereOverlap(3.6)).toBeCloseTo(0, 6)
  })

  it("one twitch: overlap, ATP cycling and Ca²⁺ gating multiply", () => {
    const rest = SarcomereState(0, 1, 1)
    const peak = SarcomereState(1, 1, 1)
    expect(rest.lengthUm).toBeCloseTo(2.4, 6)
    expect(peak.lengthUm).toBeCloseTo(1.8, 6)
    expect(rest.overlapFrac).toBeGreaterThan(0.8)
    expect(peak.overlapFrac).toBeCloseTo(0.5, 6)
    expect(peak.forcePct).toBeCloseTo(0.5, 6)
    // no calcium → no cross-bridge force regardless of overlap
    expect(SarcomereState(1, 1, 0).forcePct).toBe(0)
    expect(SarcomereState(1, 0.2, 1).forcePct).toBeLessThan(0.12)
  })
})

/* ——— vesicle turnover ——— */

describe("VesicleRelease", () => {
  it("quiet rates never deplete the readily-releasable pool", () => {
    const r = VesicleRelease(1, 0.5, 100)
    expect(r.events).toBeGreaterThan(10)
    expect(r.events).toBeLessThan(100)
    expect(r.depleted).toBe(false)
  })

  it("high rates depress the pool below 30 % of reserve", () => {
    const r = VesicleRelease(20, 0.9, 100)
    expect(r.events).toBeGreaterThan(50)
    expect(r.depleted).toBe(true)
  })
})

/* ——— the cardiac electrical axis ——— */

describe("MeanAxisVector + VcgLoop", () => {
  it("the mean axis is quiet in diastole, QRS-dominant near +60°", () => {
    expect(MeanAxisVector(0.75).magnitude).toBeCloseTo(0, 6)
    const qrs = MeanAxisVector(0.18)
    expect(qrs.magnitude).toBeGreaterThan(0.6)
    expect(qrs.angleDeg).toBeGreaterThan(45)
    expect(qrs.angleDeg).toBeLessThan(95)
    // P and T waves are the small loops
    expect(MeanAxisVector(0.05).magnitude).toBeGreaterThan(0)
    expect(MeanAxisVector(0.05).magnitude).toBeLessThan(0.4)
    expect(MeanAxisVector(0.45).magnitude).toBeGreaterThan(0)
    expect(MeanAxisVector(0.45).magnitude).toBeLessThan(0.5)
  })

  it("the VCG loop is closed: it returns to the origin after each complex", () => {
    const p = VcgLoop(0.16)
    expect(Math.hypot(p.x, p.y)).toBeGreaterThan(0.4)
    expect(VcgLoop(0.3)).toEqual({ x: 0, y: 0 })
    expect(VcgLoop(0.95)).toEqual({ x: 0, y: 0 })
  })
})

/* ——— the thermoregulation tint ——— */

describe("HeatTint", () => {
  it("maps 35 °C to cold blue, 40 °C to hot red, 37 °C neutral", () => {
    const cold = HeatTint(35, 0)
    const hot = HeatTint(40, 1)
    const mid = HeatTint(37, 0.5)
    expect(cold.b).toBeGreaterThan(cold.r)
    expect(hot.r).toBeGreaterThan(hot.b)
    expect(mid.g).toBeGreaterThan(mid.r)
    expect(mid.g).toBeGreaterThan(mid.b)
  })

  it("skin blood flow pushes the tint toward the hot end", () => {
    const dry = HeatTint(36.5, 0)
    const flushed = HeatTint(36.5, 1)
    expect(flushed.r).toBeGreaterThan(dry.r)
  })
})

/* ——— the registry ——— */

describe("the overlay registry", () => {
  it("resolves every authored lab to its overlay (first match wins)", () => {
    expect(overlayForTopic("renal-clearance")?.id).toBe("renal-clearance")
    expect(overlayForTopic("sarcomere-length-tension")?.id).toBe("sarcomere")
    expect(overlayForTopic("force-velocity-power")?.id).toBe("sarcomere")
    expect(overlayForTopic("muscle-contraction")?.id).toBe("sarcomere")
    expect(overlayForTopic("digestion-transit")?.id).toBe("gi-motility")
    expect(overlayForTopic("endocrine-feedback")?.id).toBe("endocrine-circadian")
    expect(overlayForTopic("sleep-circadian")?.id).toBe("endocrine-circadian")
    expect(overlayForTopic("surfactant-compliance")?.id).toBe("surfactant")
    expect(overlayForTopic("cardiac-cycle")?.id).toBe("cardiac-electro")
    expect(overlayForTopic("hemodynamics-lab")?.id).toBe("cardiac-electro")
    expect(overlayForTopic("synaptic-transmission")?.id).toBe("synaptic")
    expect(overlayForTopic("thermoregulation")?.id).toBe("thermo")
    expect(overlayForTopic("ans-pharmacology")?.id).toBe("pk")
  })

  it("stays silent for topics without an authored overlay", () => {
    expect(overlayForTopic("systemic-circulation")).toBeNull()
    expect(overlayForTopic("vision-optics")).toBeNull()
  })

  it("every spec declares at least one topic and ids are unique", () => {
    const ids = LAB_OVERLAYS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of LAB_OVERLAYS) expect(s.matchTopics.length).toBeGreaterThan(0)
  })
})
