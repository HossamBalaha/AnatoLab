import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * One Loop, Two Pumps — the full blood circuit as a left-to-right path.
 * Venous blood returns from the body through the SVC and IVC into the right
 * atrium, crosses the tricuspid valve to the right ventricle (pump #1, low
 * pressure), leaves through the pulmonary valve and arteries, drops CO2 and
 * loads O2 in the lungs, and returns red through the pulmonary veins to the
 * left atrium. Past the mitral valve the left ventricle (pump #2, high
 * pressure) fires it through the aortic valve and aorta back to the body —
 * the two sides beat as one muscle, and a red cell rides the whole loop in
 * about a minute. Struct ids (body, svc-in, ra, rv, pa-out, lungs-gas, pv-in,
 * la, lv, aorta-out and the diagram-level heart-flow-diagram on the red-cell
 * node) mirror the circulation, blood and erythropoiesis lab steps.
 */
export const HeartFlowGraph: FlowGraphSpec = {
  key: "heart-flow-diagram",
  title: "Circulation — dual pump, one loop",
  caption: "Right side to the lungs, left side to the body — one muscle",
  direction: "LR",
  nodes: [
    {
      id: "body",
      label: "Body tissues",
      sub: "systemic capillaries trade O2 for CO2",
      kind: "structure",
      struct: "body",
    },
    {
      id: "venousReturn",
      label: "SVC + IVC return",
      sub: "venous blood drains toward the heart",
      kind: "structure",
      struct: "svc-in",
    },
    {
      id: "ra",
      label: "Right atrium",
      sub: "deoxygenated receiving chamber",
      kind: "structure",
      struct: "ra",
    },
    {
      id: "tricuspid",
      label: "Tricuspid valve",
      sub: "right AV gate into the ventricle",
      kind: "structure",
    },
    {
      id: "rv",
      label: "Right ventricle",
      sub: "pump #1 — low pressure to the lungs",
      kind: "structure",
      struct: "rv",
    },
    {
      id: "pulmonaryValve",
      label: "Pulmonary valve",
      sub: "guards the RV outflow",
      kind: "structure",
    },
    {
      id: "paOut",
      label: "Pulmonary arteries",
      sub: "the only arteries with blue blood",
      kind: "structure",
      struct: "pa-out",
    },
    {
      id: "lungsGas",
      label: "Lungs — gas exchange",
      sub: "O2 in, CO2 out across the alveoli",
      kind: "process",
      struct: "lungs-gas",
    },
    {
      id: "pvIn",
      label: "Pulmonary veins",
      sub: "the only veins with red blood",
      kind: "structure",
      struct: "pv-in",
    },
    {
      id: "la",
      label: "Left atrium",
      sub: "oxygenated receiving chamber",
      kind: "structure",
      struct: "la",
    },
    {
      id: "mitral",
      label: "Mitral valve",
      sub: "left AV gate into the ventricle",
      kind: "structure",
    },
    {
      id: "lv",
      label: "Left ventricle",
      sub: "pump #2 — the pressure workhorse",
      kind: "structure",
      struct: "lv",
    },
    {
      id: "aorticValve",
      label: "Aortic valve",
      sub: "opens when LVP hits ~120 mmHg",
      kind: "structure",
    },
    {
      id: "aortaOut",
      label: "Aorta",
      sub: "the great artery branches to all",
      kind: "structure",
      struct: "aorta-out",
    },
    {
      id: "rbc",
      label: "Red cell round trip",
      sub: "rides the whole loop in ~1 minute",
      kind: "factor",
      struct: "heart-flow-diagram",
    },
  ],
  edges: [
    { from: "body", to: "venousReturn", label: "CO2-laden", kind: "flow" },
    { from: "venousReturn", to: "ra", label: "empties in", kind: "flow" },
    { from: "ra", to: "tricuspid", label: "diastolic fill", kind: "flow" },
    { from: "tricuspid", to: "rv", label: "AV gate open", kind: "flow" },
    { from: "rv", to: "pulmonaryValve", label: "pump #1 fires", kind: "flow" },
    { from: "pulmonaryValve", to: "paOut", label: "outflow free", kind: "flow" },
    { from: "paOut", to: "lungsGas", label: "blue blood climbs", kind: "flow" },
    { from: "lungsGas", to: "pvIn", label: "O2 in, CO2 out", kind: "flow" },
    { from: "pvIn", to: "la", label: "red blood returns", kind: "flow" },
    { from: "la", to: "mitral", label: "diastolic fill", kind: "flow" },
    { from: "mitral", to: "lv", label: "AV gate open", kind: "flow" },
    { from: "lv", to: "aorticValve", label: "pump #2 fires", kind: "flow" },
    { from: "aorticValve", to: "aortaOut", label: "high-pressure exit", kind: "flow" },
    { from: "aortaOut", to: "body", label: "to the tissues", kind: "flow" },
    { from: "lungsGas", to: "rbc", label: "O2 picked up", kind: "flow" },
    { from: "rbc", to: "body", label: "O2 delivered", kind: "flow" },
  ],
}
