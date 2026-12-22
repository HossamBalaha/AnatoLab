import { describe, expect, it } from "vitest"
import {
  ParseSocraticHints,
  SocraticHints,
  SocraticHintsAsync,
  TemplateVignette,
  vignetteSystemPrompt,
  type Vignette,
  type VignetteTier,
} from "@/lib/localAi"
import type { Structure } from "@/types/content"

/**
 * socratic-hints.spec — the contextual hint ladder: every rung is built ONLY
 * from the structure's own card, phrased as a question, and NEVER carries
 * the answer's literal name or Latin. Also covers the vignette tier
 * variations and the model-reply parser's strict contract.
 */

/** A full structure card fixture (femur-like). */
function fixture(over: Partial<Structure> = {}): Structure {
  return {
    id: "femur",
    name: { en: "Femur" },
    latin: { en: "Os femoris" },
    region: "thigh",
    layer: 3,
    paired: true,
    summary: { en: "The thigh bone — the longest and heaviest bone in the body." },
    function: {
      en: "The femur is the lower limb's main strut and the body's premier lever. Its neck angles the shaft inward roughly 125 degrees.",
    },
    deepRef: {
      en: [
        {
          k: "Parts",
          v: "Head, neck, greater and lesser trochanters, shaft with its posterior linea aspera crest, and paired distal condyles.",
        },
        { k: "Landmarks", v: "Greater trochanter as the hip abductors' pulley." },
      ],
    },
    clinical: {
      en: ["A femoral neck fracture in the elderly often follows a low-energy fall from standing height."],
    },
    tags: ["lower-limb", "thigh", "long-bone"],
    relatedIds: ["tibia", "patella", "hip-bone"],
    diagram: "",
    ...over,
  }
}

describe("SocraticHints — the grounded three-rung ladder", () => {
  it("returns exactly three non-empty, question-shaped rungs", () => {
    const hints = SocraticHints(fixture())
    expect(hints).toHaveLength(3)
    for (const hint of hints) {
      expect(hint.trim().length).toBeGreaterThan(10)
      expect(hint).toMatch(/\?\s*$/)
    }
  })

  it("NEVER contains the structure's own name or Latin (case-insensitive)", () => {
    const structure = fixture()
    const hints = SocraticHints(structure)
    for (const hint of hints) {
      expect(hint.toLowerCase()).not.toContain(structure.name.en.toLowerCase())
      expect(hint.toLowerCase()).not.toContain(structure.latin.en.toLowerCase())
      expect(hint.toLowerCase()).not.toContain("os femoris")
    }
  })

  it("survives a card whose every field quotes the name", () => {
    const structure = fixture({
      summary: { en: "The femur is the thigh bone." },
      function: { en: "The femur carries the body's weight to the knee." },
      deepRef: { en: [{ k: "Parts", v: "The femur has a head and a neck. It also has two condyles." }] },
      clinical: { en: ["Femur fractures are common."] },
    })
    for (const hint of SocraticHints(structure)) {
      expect(hint.toLowerCase()).not.toContain("femur")
    }
  })

  it("rung 2 leans on the card's own relationships (relatedIds)", () => {
    const hints = SocraticHints(fixture())
    expect(hints[1]).toContain("tibia")
    expect(hints[1]).toContain("hip bone")
  })

  it("falls back to partOf, then to tags, when relatedIds is empty", () => {
    const viaPartOf = SocraticHints(fixture({ relatedIds: [], partOf: "hip-complex" }))
    expect(viaPartOf[1]).toContain("hip complex")
    const viaTags = SocraticHints(fixture({ relatedIds: [], tags: ["long-bone", "thigh"] }))
    expect(viaTags[1]).toContain("long bone")
  })

  it("uses the function (clinical fallback) for the mechanism rung", () => {
    const withFunction = SocraticHints(fixture())
    expect(withFunction[2]).toContain("125 degrees")
    const noFunction = SocraticHints(
      fixture({ function: { en: "" }, clinical: { en: ["A low-energy fall fractures the neck."] } }),
    )
    expect(noFunction[2]).toContain("low-energy fall")
  })
})

describe("ParseSocraticHints — the model-reply contract", () => {
  const structure = fixture()

  it("accepts {hints: [...]} objects", () => {
    const out = ParseSocraticHints('{"hints": ["Where does it sit?", "What is it next to?", "What does it do?"]}', structure)
    expect(out).toEqual(["Where does it sit?", "What is it next to?", "What does it do?"])
  })

  it("accepts bare JSON arrays and strips code fences", () => {
    const out = ParseSocraticHints('```json\n["One?", "Two?"]\n```', structure)
    expect(out).toEqual(["One?", "Two?"])
  })

  it("sanitizes the answer's name out of the model's hints", () => {
    const out = ParseSocraticHints('{"hints": ["The femur sits in the thigh.", "Think of Os femoris."]}', structure)
    expect(out).toEqual(["It sits in the thigh.", "Think of it."])
  })

  it("rejects anything that is not 1-3 strings (the caller falls back)", () => {
    expect(ParseSocraticHints("no json here", structure)).toBeNull()
    expect(ParseSocraticHints('{"hints": []}', structure)).toBeNull()
    expect(ParseSocraticHints('{"hints": [1, 2, 3]}', structure)).toBeNull()
    expect(ParseSocraticHints('{"hints": "just one string"}', structure)).toBeNull()
  })
})

describe("SocraticHintsAsync — the honest fallback", () => {
  it("falls back to the local ladder when the endpoint is unreachable", async () => {
    const structure = fixture()
    const out = await SocraticHintsAsync(structure, "Which bone is the longest?", {
      baseUrl: "http://127.0.0.1:1",
      model: "test",
    })
    expect(out).toHaveLength(3)
    for (const hint of out) {
      expect(hint.toLowerCase()).not.toContain("femur")
    }
  })
})

describe("the vignette tiers — framing + distractor mix", () => {
  const structure = fixture()
  const distractors = [
    fixture({ id: "tibia", name: { en: "Tibia" }, tags: ["lower-limb", "long-bone"] }),
    fixture({ id: "fibula", name: { en: "Fibula" }, tags: ["lower-limb", "long-bone"] }),
    fixture({ id: "radius", name: { en: "Radius" }, tags: ["upper-limb"] }),
    fixture({ id: "clavicle", name: { en: "Clavicle" }, tags: ["upper-limb"] }),
  ]

  it("every tier keeps the strict vignette shape (four options, one answer)", () => {
    for (const tier of ["foundational", "intermediate", "advanced"] as const) {
      const v: Vignette = TemplateVignette(structure, distractors, 7, tier)
      expect(v.options).toHaveLength(4)
      expect(v.options[v.answerIndex]).toBe("Femur")
      expect(v.source).toBe("notes")
    }
  })

  it("the tiers vary the question framing (mechanism vs management)", () => {
    const basic = TemplateVignette(structure, distractors, 7, "foundational")
    const mechanism = TemplateVignette(structure, distractors, 7, "intermediate")
    const management = TemplateVignette(structure, distractors, 7, "advanced")
    expect(basic.question).toContain("most likely involved")
    expect(mechanism.question).toContain("normal function")
    expect(management.question).toContain("management")
    expect(management.presentation).toContain("evaluation and management")
  })

  it("the clinical-management tier leads with the look-alike distractors", () => {
    const basic = TemplateVignette(structure, distractors, 7, "foundational")
    const advanced = TemplateVignette(structure, distractors, 7, "advanced")
    // the shared-tag neighbours (tibia, fibula) sit in the advanced option set
    expect(advanced.options).toEqual(expect.arrayContaining(["Tibia", "Fibula"]))
    // while the basic-science tier prefers separable options (fewer than all
    // three look-alikes make the cut)
    const lookAlikes = basic.options.filter((o) => o === "Tibia" || o === "Fibula").length
    expect(lookAlikes).toBeLessThanOrEqual(2)
  })

  it("vignetteSystemPrompt carries the tier's framing instruction", () => {
    const basic = vignetteSystemPrompt([structure], "foundational")
    const advanced = vignetteSystemPrompt([structure], "advanced")
    expect(basic).toContain("board-style basic science")
    expect(advanced).toContain("board-style clinical management")
    // both embed the real card (grounding) and forbid invention
    for (const prompt of [basic, advanced]) {
      expect(prompt).toContain("Femur")
      expect(prompt).toContain("never invent")
    }
  })

  it("the default tier stays the original basic-science framing (backward compatible)", () => {
    const defaulted = TemplateVignette(structure, distractors, 7)
    expect(defaulted.question).toBe("Which structure is most likely involved?")
    const tiered: Vignette = TemplateVignette(structure, distractors, 7, "foundational" as VignetteTier)
    expect(defaulted).toEqual(tiered)
  })
})
