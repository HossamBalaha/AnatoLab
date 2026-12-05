import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Sealing the Pipes — Hemostasis. The classic three-response cascade:
 * spasm → platelet plug → coagulation (extrinsic + intrinsic converge on the
 * common pathway) → fibrin mesh → fibrinolysis. Struct ids mirror the lab
 * steps of the hemostasis lesson (spasm, plug, extrinsic, intrinsic, common,
 * fibrin, fibrinolysis) so the walkthrough lights each stage up in turn.
 */
export const ClottingCascadeGraph: FlowGraphSpec = {
  key: "clotting-cascade",
  title: "Hemostasis — the clotting cascade",
  caption: "Spasm, plug, clot, then cleanup — follow the animated flow",
  direction: "LR",
  nodes: [
    {
      id: "injury",
      label: "Vessel injury",
      sub: "endothelium tears; collagen exposed",
      kind: "event",
    },
    {
      id: "spasm",
      label: "Vascular spasm",
      sub: "endothelins + pain reflex clamp the vessel",
      kind: "event",
      struct: "spasm",
    },
    {
      id: "vwf",
      label: "vWF + collagen",
      sub: "glue anchors platelets to the wound",
      kind: "factor",
    },
    {
      id: "platelets",
      label: "Activated platelets",
      sub: "ADP + TXA2 recruit their neighbours",
      kind: "factor",
    },
    {
      id: "plug",
      label: "Platelet plug",
      sub: "sticky seal — the first response, seconds",
      kind: "process",
      struct: "plug",
    },
    {
      id: "extrinsic",
      label: "Extrinsic pathway",
      sub: "tissue factor → VII → X, fast (seconds)",
      kind: "process",
      struct: "extrinsic",
    },
    {
      id: "intrinsic",
      label: "Intrinsic pathway",
      sub: "XII → XI → IX → X, slower (minutes)",
      kind: "process",
      struct: "intrinsic",
    },
    {
      id: "common",
      label: "Common pathway",
      sub: "X + Va + Ca2+ → prothrombinase",
      kind: "process",
      struct: "common",
    },
    {
      id: "thrombin",
      label: "Thrombin",
      sub: "cuts fibrinogen; XIII cross-links strands",
      kind: "factor",
    },
    {
      id: "fibrin",
      label: "Fibrin mesh",
      sub: "the stable clot — RBCs trapped in the net",
      kind: "outcome",
      struct: "fibrin",
    },
    {
      id: "healing",
      label: "Wall repairs",
      sub: "endothelium regrows over the wound",
      kind: "state",
    },
    {
      id: "fibrinolysis",
      label: "Fibrinolysis",
      sub: "tPA → plasmin dismantles the clot",
      kind: "process",
      struct: "fibrinolysis",
    },
  ],
  edges: [
    { from: "injury", to: "spasm", label: "seconds", kind: "flow" },
    { from: "injury", to: "vwf", kind: "flow" },
    { from: "spasm", to: "plug", label: "narrows the leak", kind: "flow" },
    { from: "vwf", to: "platelets", kind: "stimulate" },
    { from: "platelets", to: "plug", kind: "flow" },
    { from: "injury", to: "extrinsic", label: "crushed cells → TF", kind: "flow" },
    { from: "vwf", to: "intrinsic", label: "contact activation", kind: "flow" },
    { from: "extrinsic", to: "common", kind: "flow" },
    { from: "intrinsic", to: "common", kind: "flow" },
    { from: "common", to: "thrombin", label: "II → IIa", kind: "flow" },
    { from: "thrombin", to: "fibrin", kind: "stimulate" },
    { from: "fibrin", to: "healing", kind: "flow" },
    { from: "healing", to: "fibrinolysis", label: "tPA + plasmin", kind: "flow" },
  ],
}
