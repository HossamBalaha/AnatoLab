/**
 * labCards.ts — the SR lab decks (LAB-SR-01): the physiology labs' formula
 * cards and scenario verdicts turned into SM-2 flashcards, tied into the
 * same daily-rounds queue every other card rides.
 *
 * The deck is DERIVED, never shipped as data: each lab's formulas and
 * scenarios convert into card items at load time, keyed into the generic
 * progress-store flashcard map (`lab-<topic>-f-<formulaId>` /
 * `lab-<topic>-s-<scenarioId>`). The moment a card is graded — in the lab
 * (a scenario verdict) or in the flashcards session — the SAME SM-2
 * engine and the SAME daily-rounds queue schedule it; no second system.
 */
import { equationPlain } from "@/components/common/Equation"
import { asset } from "@/lib/utils"
import { formulaTitle } from "./formulaMeta"
import type { PhysiologyFile } from "@/types/content"

/** The shape the flashcards session consumes (the deck item contract of
 *  FlashcardsPage — kept structurally identical so the session UI, the
 *  scheduler order and the reports all work unchanged). */
export interface LabCardItem {
  id: string
  kind: "lab"
  system: string
  front: string
  latin?: string
  back: string
  ref?: { k: string; v: string }
  clinical?: string
  tag: string
  topic: string
}

/** The stable SM-2 key of a lab formula card — the one true spelling the
 *  lab (the EquationCard "add to rounds" gesture) and the flashcards
 *  session both grade against, so a card scheduled in the lab resurfaces
 *  in the deck with its history intact. */
export function labFormulaCardId(topic: string, formulaId: string): string {
  return `lab-${topic}-f-${formulaId}`
}

/** The stable SM-2 key of a lab scenario card (the scenario verdicts). */
export function labScenarioCardId(topic: string, scenarioId: string): string {
  return `lab-${topic}-s-${scenarioId}`
}

/** True when a progress-store flashcard key belongs to the lab decks. */
export function isLabCardId(key: string): boolean {
  return key.startsWith("lab-") && key.includes("-f-") || key.startsWith("lab-") && key.includes("-s-")
}

/** The first one or two complete sentences of a prose block — the honest
 *  back-of-card excerpt without ellipsizing a fact mid-sentence. */
function firstSentences(text: string, max = 2): string {
  const parts = text.split(/(?<=[.!?])\s/)
  const out: string[] = []
  for (const p of parts) {
    if (p.trim().length === 0) continue
    out.push(p.trim())
    if (out.length >= max) break
  }
  return out.join(" ")
}

/** Convert ONE lab file into its deck items: a card per formula (front:
 *  the relation's own question — name + principal symbol, back: the
 *  equation in plain text + what it relates) and a card per scenario
 *  (front: the patient question, back: the correct option + the
 *  explanation). Pure over the file — derived, never stored. */
export function buildLabCards(file: PhysiologyFile): LabCardItem[] {
  const items: LabCardItem[] = []
  for (const f of file.formulas ?? []) {
    const title = formulaTitle(f)
    const symbol = f.calc?.result ?? f.vars?.[0]?.k ?? ""
    // the readable equation — the same flat text the screen readers speak
    const plain = equationPlain(f.expr.en).replace(/\s+/g, " ").trim()
    items.push({
      id: labFormulaCardId(file.topic, f.id),
      kind: "lab",
      system: file.system,
      topic: file.topic,
      front: `${title} — what does the ${symbol || "relation"} equation say?`,
      back: `${plain}.${f.note?.en ? ` ${firstSentences(f.note.en, 1)}` : ""}`.trim(),
      ref: f.vars?.[1] ? { k: f.vars[1].k, v: f.vars[1].v.en } : undefined,
      tag: "formula",
    })
  }
  for (const s of file.scenarios ?? []) {
    const correct = s.options.en[s.answer] ?? ""
    items.push({
      id: labScenarioCardId(file.topic, s.id),
      kind: "lab",
      system: file.system,
      topic: file.topic,
      front: s.question.en,
      back: `${correct}. ${firstSentences(s.explanation.en, 1)}`.trim(),
      clinical: s.structure,
      tag: "scenario",
    })
  }
  return items
}

/** The topics every system's lab deck draws from — read through the
 *  shared bySystem registry (data/physiology/index.json, generated). */
export interface PhysioIndex {
  topics?: string[]
  bySystem?: Record<string, string[]>
}

let indexCache: Promise<PhysioIndex | null> | null = null

/** Load the physiology lab index (ONE shared cached fetch; a failure clears
 *  itself so a retry genuinely re-fetches). */
export function loadPhysioIndex(): Promise<PhysioIndex | null> {
  if (indexCache == null) {
    const attempt = fetch(asset("data/physiology/index.json"))
      .then((r) => {
        if (!r.ok) throw new Error(`physio index fetch failed: ${r.status}`)
        return r.json() as Promise<PhysioIndex>
      })
      .catch(() => null)
    void attempt.then((idx) => {
      if (idx == null) indexCache = null
    })
    indexCache = attempt
  }
  return indexCache
}
