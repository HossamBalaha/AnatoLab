import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Signal Wave — a neuronal action potential as a left-to-right timeline.
 * The membrane holds −70 mV at rest until a graded stimulus crosses the −55 mV
 * threshold; voltage-gated Na+ channels snap open (upstroke), inactivate at the
 * +30 mV peak, K+ efflux repolarizes and overshoots into the refractory
 * undershoot, and the Na/K pump settles the membrane back to rest so the cycle
 * can fire again. Struct ids (resting, depolarization, channels, peak,
 * repolarization, hyperpolarization) mirror the action-potential lab steps so
 * the walkthrough lights each phase up in turn.
 */
export const ActionPotentialGraph: FlowGraphSpec = {
  key: "action-potential-diagram",
  title: "Action potential — the signal wave",
  caption: "All-or-none: one threshold, one spike — coded in frequency",
  direction: "LR",
  nodes: [
    {
      id: "resting",
      label: "Resting −70 mV",
      sub: "K+ leak out; Na/K pump holds the gradient",
      kind: "state",
      struct: "resting",
    },
    {
      id: "stimulus",
      label: "Stimulus arrives",
      sub: "graded depolarizing input",
      kind: "event",
    },
    {
      id: "threshold",
      label: "Threshold −55 mV",
      sub: "the all-or-none point of no return",
      kind: "event",
    },
    {
      id: "depolarization",
      label: "Depolarization upstroke",
      sub: "voltage-gated Na+ channels snap open",
      kind: "event",
      struct: "depolarization",
    },
    {
      id: "peak",
      label: "Peak +30 mV",
      sub: "Na+ gates inactivate at the top",
      kind: "event",
      struct: "peak",
    },
    {
      id: "repolarization",
      label: "Repolarization",
      sub: "K+ floods out, membrane falls",
      kind: "event",
      struct: "repolarization",
    },
    {
      id: "hyperpolarization",
      label: "Hyperpolarization",
      sub: "undershoot — the refractory period",
      kind: "event",
      struct: "hyperpolarization",
    },
    {
      id: "settling",
      label: "Settles back to rest",
      sub: "pump restores the gradients",
      kind: "state",
    },
    {
      id: "channels",
      label: "Voltage-gated channels",
      sub: "Na+ in, K+ out, Na/K pump — the hardware",
      kind: "factor",
      struct: "channels",
    },
    {
      id: "coding",
      label: "Frequency coding",
      sub: "intensity rides spike rate, not size",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "resting", to: "stimulus", label: "input arrives", kind: "flow" },
    { from: "stimulus", to: "threshold", label: "summation", kind: "flow" },
    { from: "threshold", to: "depolarization", label: "all-or-none", kind: "flow" },
    { from: "depolarization", to: "peak", label: "Na+ influx", kind: "flow" },
    { from: "peak", to: "repolarization", label: "Na+ inactivated", kind: "flow" },
    { from: "repolarization", to: "hyperpolarization", label: "K+ overshoot", kind: "flow" },
    { from: "hyperpolarization", to: "settling", label: "gates reset", kind: "flow" },
    { from: "settling", to: "resting", label: "ready for the next spike", kind: "flow" },
    { from: "channels", to: "depolarization", label: "Na+ rush in", kind: "stimulate" },
    { from: "channels", to: "repolarization", label: "K+ flows out", kind: "stimulate" },
    { from: "channels", to: "resting", label: "Na/K pump", kind: "stimulate" },
    { from: "stimulus", to: "coding", label: "strength sets rate", kind: "flow" },
    { from: "hyperpolarization", to: "coding", label: "refractory caps rate", kind: "flow" },
  ],
}
