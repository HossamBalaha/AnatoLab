import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Filtrate's Journey — the nephron as a reclamation plant. The
 * glomerulus filters 180 L of plasma a day, and every station downstream
 * claws water and solutes back: the PCT takes the bulk, the loop of Henle
 * builds the medullary salt cone, the DCT fine-tunes, and the collecting
 * duct — under ADH and aldosterone — decides the final volume. Struct ids
 * mirror the lab steps of the nephron-transport, clearance, electrolyte and
 * fluid-compartment lessons so the walkthrough lights each segment up in
 * turn.
 */
export const NephronFlowGraph: FlowGraphSpec = {
  key: "nephron-flow",
  title: "Nephron — filtrate path",
  caption: "180 L filtered, ~1.5 L voided — reabsorption is the story",
  direction: "LR",
  nodes: [
    {
      id: "nephron",
      label: "The nephron",
      sub: "180 L in, ~1.5 L out — reabsorption rules",
      kind: "state",
      struct: "nephron-flow",
    },
    {
      id: "glomerulus",
      label: "Glomerulus",
      sub: "pressure filter; cells + protein stay",
      kind: "structure",
      struct: "glomerulus",
    },
    {
      id: "pct",
      label: "Proximal tubule",
      sub: "reclaims ~65%: glucose, Na+, water",
      kind: "structure",
      struct: "pct",
    },
    {
      id: "loopDesc",
      label: "Descending limb",
      sub: "water leaves; filtrate concentrates",
      kind: "structure",
      struct: "loop-desc",
    },
    {
      id: "loopAsc",
      label: "Ascending limb",
      sub: "pumps NaCl out; water cannot follow",
      kind: "structure",
      struct: "loop-asc",
    },
    {
      id: "dct",
      label: "Distal tubule",
      sub: "fine-tunes Na+, K+ and Ca2+",
      kind: "structure",
      struct: "dct",
    },
    {
      id: "cd",
      label: "Collecting duct",
      sub: "ADH decides the final volume",
      kind: "structure",
      struct: "cd",
    },
    {
      id: "out",
      label: "Calyx → ureter",
      sub: "ureter drains it to the bladder",
      kind: "structure",
      struct: "out",
    },
    {
      id: "urine",
      label: "Urine",
      sub: "~1.5 L/day — the 1% not reclaimed",
      kind: "outcome",
    },
    {
      id: "reabsorb",
      label: "Back to blood",
      sub: "the 99% reclaimed by capillaries",
      kind: "outcome",
    },
    {
      id: "adh",
      label: "ADH",
      sub: "pituitary signal; opens water channels",
      kind: "signal",
    },
    {
      id: "aldosterone",
      label: "Aldosterone",
      sub: "adrenal signal: reclaim Na+, dump K+",
      kind: "signal",
    },
    {
      id: "gradient",
      label: "Medullary gradient",
      sub: "the salt cone the loop builds",
      kind: "state",
    },
  ],
  edges: [
    { from: "nephron", to: "glomerulus", label: "filtration begins", kind: "flow" },
    { from: "glomerulus", to: "pct", label: "180 L/day filtrate", kind: "flow" },
    { from: "pct", to: "loopDesc", label: "one-third the volume", kind: "flow" },
    { from: "loopDesc", to: "loopAsc", label: "U-turn at the tip", kind: "flow" },
    { from: "loopAsc", to: "dct", label: "now dilute", kind: "flow" },
    { from: "dct", to: "cd", label: "fine-tuned filtrate", kind: "flow" },
    { from: "cd", to: "out", label: "final urine", kind: "flow" },
    { from: "out", to: "urine", label: "voided", kind: "flow" },
    { from: "pct", to: "reabsorb", label: "glucose, Na+, water", kind: "leak" },
    { from: "loopDesc", to: "reabsorb", label: "water follows the cone", kind: "leak" },
    { from: "loopAsc", to: "gradient", label: "countercurrent multiplier", kind: "stimulate" },
    { from: "gradient", to: "cd", label: "osmotic pull on water", kind: "stimulate" },
    { from: "adh", to: "cd", label: "aquaporins open", kind: "stimulate" },
    { from: "aldosterone", to: "dct", label: "Na+ in, K+ out", kind: "stimulate" },
    { from: "aldosterone", to: "cd", label: "final Na+ polish", kind: "stimulate" },
  ],
}
