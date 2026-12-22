/**
 * labs-scenario.spec.ts — the hidden-diagnosis stress deck: the eight authored
 * deranged states, the seeded dealer's determinism, the bounds-respecting
 * applier (clamping + slider-grid snapping), the physiological directions of
 * every delta and the reveal data structure — plus the deck's honest
 * interaction with the real shipped benches.
 * Run: npx vitest run tests/labs-scenario.spec.ts
 */
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import {
  ApplyScenario,
  RandomScenario,
  RandomScenarioForLab,
  ScenariosForLab,
  StabilizationOffenders,
  STRESS_SCENARIOS,
} from "@/physiology-engine/scenarioRandomizer"
import { MultiOrganState, MeetsMapTarget, type MultiOrganParams } from "@/physiology-engine/multiOrgan"
import type { PhysiologyFile, SimParam } from "@/types/content"

/** A fabricated slider param (the shape every lab's own params carry). */
const P = (
  id: string,
  min: number,
  max: number,
  step: number,
  def: number,
  normal?: [number, number],
): SimParam => ({
  id,
  label: { en: id },
  unit: "×",
  min,
  max,
  step,
  default: def,
  ...(normal ? { normal } : {}),
})

/** A cardio-shaped bench carrying every param id the deck can reach. */
const cardioBench = (): SimParam[] => [
  P("hr", 40, 190, 1, 72, [60, 100]),
  P("sv", 20, 120, 5, 70, [55, 100]),
  P("co", 0.5, 3, 0.05, 1, [0.8, 1.2]),
  P("svr", 0.4, 3, 0.05, 1, [0.8, 1.2]),
  P("resp-rate", 4, 30, 0.5, 14, [12, 20]),
  P("tidal-volume", 200, 1200, 25, 500, [400, 600]),
]

/** The scenario row lookup (fails loudly on a typo'd id in the table). */
const scenarioById = (id: string) => {
  const s = STRESS_SCENARIOS.find((x) => x.id === id)
  expect(s, `scenario ${id} exists in the deck`).toBeDefined()
  return s!
}

/** The stated physiological direction of every delta, scenario by scenario. */
const DIRECTION_TABLE: Record<string, Array<[string, "up" | "down"]>> = {
  hemorrhage: [
    ["hr", "up"],
    ["sv", "down"],
    ["co", "down"],
    ["svr", "up"],
    ["resp-rate", "up"],
  ],
  dehydration: [
    ["hr", "up"],
    ["sv", "down"],
    ["co", "down"],
    ["svr", "up"],
  ],
  hyperthermia: [
    ["hr", "up"],
    ["co", "up"],
    ["resp-rate", "up"],
    ["svr", "down"],
  ],
  hypoventilation: [
    ["resp-rate", "down"],
    ["tidal-volume", "down"],
  ],
  anemia: [
    ["hr", "up"],
    ["co", "up"],
  ],
  thyrotoxicosis: [
    ["hr", "up"],
    ["co", "up"],
    ["svr", "down"],
    ["resp-rate", "up"],
  ],
  "sepsis-vasodilation": [
    ["svr", "down"],
    ["hr", "up"],
    ["co", "up"],
  ],
  "exercise-demand": [
    ["co", "up"],
    ["hr", "up"],
    ["svr", "down"],
    ["resp-rate", "up"],
    ["tidal-volume", "up"],
  ],
}

/* ——— the deck's data integrity ———————————————————————— */

describe("STRESS_SCENARIOS — the deck", () => {
  it("carries eight authored scenarios with unique, non-empty ids and titles", () => {
    expect(STRESS_SCENARIOS.length).toBe(8)
    const ids = new Set<string>()
    for (const s of STRESS_SCENARIOS) {
      expect(s.id.length).toBeGreaterThan(0)
      expect(s.title.length).toBeGreaterThan(0)
      expect(ids.has(s.id), `duplicate scenario id ${s.id}`).toBe(false)
      ids.add(s.id)
    }
  })

  it("keys every paramDeltas entry by a non-empty param id with a finite multiplier", () => {
    for (const s of STRESS_SCENARIOS) {
      const keys = Object.keys(s.paramDeltas)
      expect(keys.length, `${s.id} carries no deltas`).toBeGreaterThan(0)
      for (const key of keys) {
        expect(key.length).toBeGreaterThan(0)
        const mult = s.paramDeltas[key]!
        expect(Number.isFinite(mult), `${s.id} delta ${key}`).toBe(true)
        expect(mult).toBeGreaterThan(0)
      }
    }
  })

  it("carries the reveal data: expected findings and a teaching note key", () => {
    for (const s of STRESS_SCENARIOS) {
      expect(s.expectedFindings.length, `${s.id} reveals no findings`).toBeGreaterThan(0)
      for (const key of s.expectedFindings) {
        expect(key.length).toBeGreaterThan(0)
      }
      expect(s.teachingNoteKey.length).toBeGreaterThan(0)
      expect(s.introKey.length).toBeGreaterThan(0)
    }
  })
})

/* ——— the seeded dealer ———————————————————————————————— */

describe("RandomScenario — the seeded deal", () => {
  it("deals the same scenario for the same seed, every time", () => {
    for (const seed of [0, 1, 7, 42, 99, -3, 1234]) {
      expect(RandomScenario(seed).id).toBe(RandomScenario(seed).id)
    }
  })

  it("deals only from the deck", () => {
    for (let seed = 0; seed < 50; seed++) {
      const dealt = RandomScenario(seed)
      expect(STRESS_SCENARIOS.some((s) => s.id === dealt.id)).toBe(true)
    }
  })

  it("deals more than one scenario across the seed space", () => {
    const ids = new Set<string>()
    for (let seed = 0; seed < 100; seed++) ids.add(RandomScenario(seed).id)
    expect(ids.size).toBeGreaterThan(1)
  })
})

/* ——— the applier ———————————————————————————————————— */

describe("ApplyScenario — bounds, grid and skips", () => {
  it("multiplies each default, clamps to the param's own bounds and snaps to its slider grid", () => {
    const out = ApplyScenario(cardioBench(), scenarioById("hemorrhage"))
    // 72 × 1.4 = 100.8 → snapped onto the 1-bpm grid anchored at min 40
    expect(out["hr"]).toBe(101)
    // 70 × 0.35 = 24.5 → inside the bounds, snapped onto the 5-grid anchored at min 20
    expect(out["sv"]).toBe(25)
    // 1 × 0.4 = 0.4 → clamped up to the min 0.5
    expect(out["co"]).toBe(0.5)
    // 1 × 1.6 = 1.6 → inside the bounds, snapped onto the 0.05 grid at 1.6
    expect(out["svr"]).toBe(1.6)
    // 14 × 1.1 = 15.4 → snapped to the 0.5 grid anchored at min 4 → 15.5
    expect(out["resp-rate"]).toBe(15.5)
  })

  it("clamps a delta that overshoots the param's max", () => {
    const tight = [P("hr", 40, 90, 1, 80)]
    const out = ApplyScenario(tight, scenarioById("exercise-demand"))
    // 80 × 1.6 = 128 → clamped down to the max 90
    expect(out["hr"]).toBe(90)
  })

  it("skips param ids the lab does not carry", () => {
    const unrelated = [P("hb", 10, 20, 1, 15)]
    expect(ApplyScenario(unrelated, scenarioById("hemorrhage"))).toEqual({})
    const cardio = ApplyScenario(cardioBench(), scenarioById("hemorrhage"))
    expect("tidal-volume" in cardio).toBe(false)
  })

  it("lands every applied value inside its bounds and on its own slider grid", () => {
    const params = cardioBench()
    for (const s of STRESS_SCENARIOS) {
      const out = ApplyScenario(params, s)
      for (const p of params) {
        const v = out[p.id]
        if (v == null) continue
        expect(v, `${s.id} applied ${p.id} below its min`).toBeGreaterThanOrEqual(p.min)
        expect(v, `${s.id} applied ${p.id} above its max`).toBeLessThanOrEqual(p.max)
        const gridSteps = (v - p.min) / p.step
        expect(Math.abs(gridSteps - Math.round(gridSteps)), `${s.id} applied ${p.id} off-grid`).toBeLessThan(1e-6)
      }
    }
  })
})

/* ——— the physiological directions ———————————————————— */

describe("the deltas' physiological directions", () => {
  it("moves every stated key in the stated direction", () => {
    for (const s of STRESS_SCENARIOS) {
      const expected = DIRECTION_TABLE[s.id]!
      expect(expected.length, `${s.id} missing from the direction table`).toBeGreaterThan(0)
      for (const [paramId, dir] of expected) {
        const mult = s.paramDeltas[paramId]
        expect(mult, `${s.id} carries no ${paramId} delta`).toBeDefined()
        if (dir === "up") {
          expect(mult!, `${s.id} ${paramId} should rise`).toBeGreaterThan(1)
        } else {
          expect(mult!, `${s.id} ${paramId} should fall`).toBeLessThan(1)
        }
      }
    }
  })

  it("hemorrhage destabilizes the cardio bench: applied values leave their normal bands", () => {
    const params = cardioBench()
    const applied = ApplyScenario(params, scenarioById("hemorrhage"))
    const offenders = StabilizationOffenders(params, applied)
    expect(offenders.length).toBeGreaterThan(0)
    expect(offenders).toContain("sv")
    expect(offenders).toContain("svr")
  })

  it("hemorrhage on the real multi-organ bench: pressure sags and the perfusion target flips", () => {
    const lab = JSON.parse(
      readFileSync(join("public/data/physiology/multi-system-integration.json"), "utf8"),
    ) as PhysiologyFile
    const applied = ApplyScenario(lab.params, scenarioById("hemorrhage"))
    const toBench = (v: Record<string, number>): MultiOrganParams => ({
      respRate: v["resp-rate"] ?? 14,
      tidalVolume: v["tidal-volume"] ?? 500,
      fio2: v["fio2"] ?? 21,
      svrFactor: v["svr"] ?? 1,
      coFactor: v["co"] ?? 1,
      mapTarget: v["map-target"] ?? 90,
    })
    const baseline = MultiOrganState(toBench({}))
    const bled = MultiOrganState(toBench(applied))
    // the compensation cannot fully cover a 60 % output: MAP falls
    expect(bled.map).toBeLessThan(baseline.map)
    expect(MeetsMapTarget(toBench({}), baseline.map)).toBe(true)
    expect(MeetsMapTarget(toBench(applied), bled.map)).toBe(false)
  })
})

/* ——— the per-lab pool and the offenders ————————————————— */

describe("ScenariosForLab / RandomScenarioForLab", () => {
  it("pools only scenarios that touch the bench AND push a banded param out of band", () => {
    const params = cardioBench()
    const pool = ScenariosForLab(params)
    expect(pool.length).toBeGreaterThan(0)
    expect(pool.length).toBeLessThan(STRESS_SCENARIOS.length)
    for (const s of pool) {
      // touches at least one of the bench's own params
      expect(params.some((p) => Number.isFinite(s.paramDeltas[p.id]))).toBe(true)
      // and its applied values destabilize at least one normal band
      expect(StabilizationOffenders(params, ApplyScenario(params, s)).length).toBeGreaterThan(0)
    }
    // every excluded scenario keeps every banded param inside its band
    const poolIds = new Set(pool.map((s) => s.id))
    for (const s of STRESS_SCENARIOS) {
      if (poolIds.has(s.id)) continue
      expect(StabilizationOffenders(params, ApplyScenario(params, s))).toEqual([])
    }
  })

  it("deals null when no scenario of the deck can reach the bench", () => {
    const unrelated = [P("hb", 10, 20, 1, 15, [12, 18])]
    expect(ScenariosForLab(unrelated)).toEqual([])
    expect(RandomScenarioForLab(unrelated, 7)).toBeNull()
  })

  it("deals deterministically per seed from the reachable pool", () => {
    const lab = JSON.parse(
      readFileSync(join("public/data/physiology/multi-system-integration.json"), "utf8"),
    ) as PhysiologyFile
    const poolIds = new Set(ScenariosForLab(lab.params).map((s) => s.id))
    for (const seed of [3, 7, 21, 99]) {
      const dealt = RandomScenarioForLab(lab.params, seed)
      expect(dealt).not.toBeNull()
      expect(poolIds.has(dealt!.id), `seed ${seed} dealt outside the pool`).toBe(true)
      expect(RandomScenarioForLab(lab.params, seed)!.id).toBe(dealt!.id)
    }
  })
})

describe("StabilizationOffenders", () => {
  it("flags exactly the banded params sitting outside their normal band", () => {
    const params = [P("hr", 40, 190, 1, 72, [60, 100]), P("sv", 20, 120, 5, 70), P("svr", 0.4, 3, 0.05, 1, [0.8, 1.2])]
    // everything inside its band — no offenders
    expect(StabilizationOffenders(params, { hr: 72, sv: 70, svr: 1 })).toEqual([])
    // one low — flagged; the un-banded sv never flags however far it strays
    const offenders = StabilizationOffenders(params, { hr: 50, sv: 999, svr: 1 })
    expect(offenders).toEqual(["hr"])
  })
})
