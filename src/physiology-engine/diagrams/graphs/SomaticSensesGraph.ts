import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Receptors, Thresholds, Pathways — the somatic senses. A stimulus is
 * transduced by one of five receptor families, mapped by depth in the
 * skin and by temperature band; firing adapts at each receptor's own
 * pace, and nociceptive input rides fast A-delta or slow C fibres into
 * the dorsal horn gate — where rubbing and endorphins apply the brake
 * before the thalamus and cortex make anything conscious. Struct ids
 * mirror the somatic-senses lab steps so the walkthrough lights each
 * panel of the survey in turn.
 */
export const SomaticSensesGraph: FlowGraphSpec = {
  key: "somatic-senses-diagram",
  title: "Somatic senses — from receptor to perception",
  caption: "Receptors, thresholds, adaptation, then the gate",
  direction: "TB",
  nodes: [
    {
      id: "stimulus",
      label: "Stimulus",
      sub: "touch, temperature or tissue damage",
      kind: "event",
    },
    {
      id: "receptorBasics",
      label: "Receptor basics",
      sub: "receptor → afferent fibre → cortex",
      kind: "process",
      struct: "receptor-basics",
    },
    {
      id: "receptorTypes",
      label: "Five receptor families",
      sub: "chemo, noci, thermo, mechano, photo",
      kind: "factor",
      struct: "receptor-types",
    },
    {
      id: "somaticGroups",
      label: "Three somatic groups",
      sub: "extero-, viscero-, proprio-ceptive",
      kind: "state",
      struct: "somatic-groups",
    },
    {
      id: "touchPressure",
      label: "Touch & pressure by depth",
      sub: "free endings, Meissner, Pacinian",
      kind: "structure",
      struct: "touch-pressure",
    },
    {
      id: "temperatureBands",
      label: "Temperature bands",
      sub: "cold pain <10°, cold, quiet, warm, >45°",
      kind: "state",
      struct: "temperature-bands",
    },
    {
      id: "adaptation",
      label: "Sensory adaptation",
      sub: "Pacinian quits fast; nociceptors never",
      kind: "state",
      struct: "adaptation",
    },
    {
      id: "fastSlow",
      label: "Two roads of pain",
      sub: "Aδ 30 m/s sharp; C 2 m/s diffuse",
      kind: "signal",
      struct: "fast-slow",
    },
    {
      id: "referredPain",
      label: "Referred pain",
      sub: "viscus + skin share a cord segment",
      kind: "outcome",
      struct: "referred-pain",
    },
    {
      id: "gateControl",
      label: "Dorsal horn gate",
      sub: "enkephalins + serotonin inhibit here",
      kind: "control",
      struct: "gate-control",
    },
    {
      id: "rubbing",
      label: "Rubbing the injury",
      sub: "feeds mechanoreceptors to the gate",
      kind: "event",
    },
    {
      id: "endorphins",
      label: "Endorphins",
      sub: "descend from the brain to close it",
      kind: "factor",
    },
    {
      id: "thalamusCortex",
      label: "Thalamus → cortex",
      sub: "thalamus begins it, cortex judges it",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "stimulus", to: "receptorBasics", label: "transduction", kind: "flow" },
    { from: "receptorBasics", to: "receptorTypes", label: "five ways in", kind: "flow" },
    { from: "receptorBasics", to: "somaticGroups", label: "surface, viscera, muscle", kind: "flow" },
    { from: "receptorTypes", to: "touchPressure", label: "mechanoreceptors", kind: "flow" },
    { from: "receptorTypes", to: "temperatureBands", label: "thermoreceptors", kind: "flow" },
    { from: "receptorTypes", to: "fastSlow", label: "nociceptors", kind: "flow" },
    { from: "touchPressure", to: "adaptation", label: "Pacinian: fast off", kind: "leak" },
    { from: "temperatureBands", to: "adaptation", label: "constant temp goes quiet", kind: "leak" },
    { from: "somaticGroups", to: "referredPain", label: "visceroceptive line", kind: "sense" },
    { from: "fastSlow", to: "referredPain", label: "visceral C shares the segment", kind: "flow" },
    { from: "fastSlow", to: "gateControl", label: "Aδ + C fibres arrive", kind: "flow" },
    { from: "rubbing", to: "gateControl", label: "mechano input closes it", kind: "inhibit" },
    { from: "endorphins", to: "gateControl", label: "the descending brake", kind: "inhibit" },
    { from: "gateControl", to: "thalamusCortex", label: "spinothalamic ascent", kind: "flow" },
    { from: "referredPain", to: "thalamusCortex", label: "the brain blames the skin", kind: "flow" },
  ],
}
