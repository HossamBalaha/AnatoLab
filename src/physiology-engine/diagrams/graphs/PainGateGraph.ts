import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * How the Cord Decides What Hurts — gate control. Fast A-delta and slow C
 * fibres feed the transmission (T) cell, but the substantia gelatinosa
 * gate meters what gets through: rubbing rides the A-beta line to swing
 * it shut, while the PAG drives enkephalin down the descending pathway
 * for the same effect. When the gate stays leaky, chronic pain
 * sensitizes. Struct ids mirror the pain-gate-control lab steps so the
 * walkthrough lights each clinical lever in turn.
 */
export const PainGateGraph: FlowGraphSpec = {
  key: "pain-gate",
  title: "Gate control — what the cord lets through",
  caption: "Rub it better: touch and the brain's opioids close the gate",
  direction: "TB",
  nodes: [
    {
      id: "adelta",
      label: "A-delta fibre",
      sub: "myelinated, ~30 m/s — sharp first pain",
      kind: "signal",
      struct: "adelta-fiber",
    },
    {
      id: "cfiber",
      label: "C fibre",
      sub: "unmyelinated, ~2 m/s — aching second pain",
      kind: "signal",
      struct: "c-fiber",
    },
    {
      id: "rubbing",
      label: "Rubbing the skin",
      sub: "TENS and massage ride the Aβ line",
      kind: "event",
    },
    {
      id: "abeta",
      label: "A-beta fibre",
      sub: "large myelinated touch + vibration",
      kind: "signal",
      struct: "abeta-fiber",
    },
    {
      id: "gate",
      label: "The gate",
      sub: "substantia gelatinosa, lamina II",
      kind: "control",
      struct: "gate",
    },
    {
      id: "gateCloses",
      label: "Gate swings shut",
      sub: "rubbing a knock really helps",
      kind: "state",
      struct: "gate-closes",
    },
    {
      id: "tCell",
      label: "T cell",
      sub: "fires only when the gate lets it",
      kind: "signal",
      struct: "t-cell",
    },
    {
      id: "painPerception",
      label: "Pain perception",
      sub: "thalamus + cortex build the 'PAIN'",
      kind: "outcome",
      struct: "pain-perception",
    },
    {
      id: "pag",
      label: "PAG (midbrain)",
      sub: "the brain's own analgesia switch",
      kind: "control",
      struct: "pag",
    },
    {
      id: "descending",
      label: "Descending control",
      sub: "Raphe magnus → dorsal horn, 5-HT",
      kind: "signal",
      struct: "descending-control",
    },
    {
      id: "enkephalin",
      label: "Enkephalin",
      sub: "endogenous opioid at the synapse",
      kind: "factor",
      struct: "enkephalin",
    },
    {
      id: "chronic",
      label: "Chronic sensitization",
      sub: "the gate stays leaky — pain persists",
      kind: "state",
    },
  ],
  edges: [
    { from: "rubbing", to: "abeta", label: "mechanoreceptors fire", kind: "stimulate" },
    { from: "adelta", to: "gate", label: "first pain, sharp", kind: "flow" },
    { from: "cfiber", to: "gate", label: "second pain, ache", kind: "flow" },
    { from: "gate", to: "tCell", label: "what gets through", kind: "flow" },
    { from: "tCell", to: "painPerception", label: "spinothalamic tract", kind: "flow" },
    { from: "abeta", to: "gateCloses", label: "touch activates the inhibitor", kind: "stimulate" },
    { from: "gateCloses", to: "gate", label: "gate slams shut", kind: "inhibit" },
    { from: "pag", to: "descending", label: "analgesia command", kind: "flow" },
    { from: "descending", to: "enkephalin", label: "5-HT release", kind: "stimulate" },
    { from: "enkephalin", to: "tCell", label: "presynaptic lock", kind: "inhibit" },
    { from: "gate", to: "chronic", label: "gate stays leaky", kind: "leak" },
  ],
}
