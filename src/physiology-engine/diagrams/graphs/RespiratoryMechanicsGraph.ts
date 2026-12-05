import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Bellows — respiratory mechanics as one pressure loop. The medulla
 * fires the diaphragm; flattening it enlarges the thorax, the pleural
 * tether swings more negative, the alveoli expand, and air follows the
 * pressure gradient through the airway. Relaxing the diaphragm hands the
 * job to elastic recoil, and quiet expiration costs nothing. Chemoreceptor
 * feedback closes the loop, and over days at altitude the kidney resets
 * the bicarbonate book. Struct ids mirror the lab steps of the mechanics,
 * surfactant and altitude lessons so the walkthrough lights each part up
 * in turn.
 */
export const RespiratoryMechanicsGraph: FlowGraphSpec = {
  key: "respiratory-mechanics-diagram",
  title: "Respiratory mechanics — the bellows",
  caption: "Pressure gradients, not suction, move every breath",
  direction: "TB",
  nodes: [
    {
      id: "bellows",
      label: "The bellows model",
      sub: "ΔP drives flow; P_atm halves at altitude",
      kind: "state",
      struct: "respiratory-mechanics-diagram",
    },
    {
      id: "medulla",
      label: "Breath controller",
      sub: "medulla paces the rhythm, CO2 sets depth",
      kind: "control",
    },
    {
      id: "chemo",
      label: "Chemoreceptors",
      sub: "taste CO2 and pH in blood and brain",
      kind: "signal",
    },
    {
      id: "diaphragm",
      label: "Diaphragm",
      sub: "the piston — flattens when it fires",
      kind: "structure",
      struct: "diaphragm",
    },
    {
      id: "inspiration",
      label: "Inspiration",
      sub: "active — air in (P_alv < P_atm)",
      kind: "event",
      struct: "inspiration",
    },
    {
      id: "expiration",
      label: "Quiet expiration",
      sub: "passive — air out (P_alv > P_atm)",
      kind: "event",
      struct: "expiration",
    },
    {
      id: "pleural",
      label: "Pleural pressure",
      sub: "-5 → -8 cmH2O, the negative tether",
      kind: "state",
      struct: "pleural",
    },
    {
      id: "alveoli",
      label: "Alveoli",
      sub: "where the pressure swing happens",
      kind: "structure",
      struct: "alveoli",
    },
    {
      id: "air",
      label: "Airway",
      sub: "the conduit — mouth to alveolus",
      kind: "structure",
      struct: "air",
    },
    {
      id: "atmos",
      label: "Atmosphere (P_atm)",
      sub: "the reference pressure: 760 mmHg",
      kind: "state",
    },
    {
      id: "renalComp",
      label: "Renal compensation",
      sub: "days at altitude: HCO3- out, pH resets",
      kind: "control",
      struct: "nephron-flow",
    },
  ],
  edges: [
    { from: "bellows", to: "air", label: "flow = ΔP / R", kind: "flow" },
    { from: "atmos", to: "air", label: "the pressure source", kind: "flow" },
    { from: "medulla", to: "diaphragm", label: "phrenic nerve", kind: "stimulate" },
    { from: "diaphragm", to: "inspiration", label: "flattens: active work", kind: "flow" },
    { from: "diaphragm", to: "expiration", label: "relaxes: recoil is free", kind: "flow" },
    { from: "inspiration", to: "pleural", label: "volume up: P_pl to -8", kind: "flow" },
    { from: "expiration", to: "pleural", label: "volume down: P_pl to -5", kind: "flow" },
    { from: "pleural", to: "alveoli", label: "the tether swings P_alv", kind: "flow" },
    { from: "air", to: "alveoli", label: "two-way: ΔP sets direction", kind: "flow" },
    { from: "alveoli", to: "chemo", label: "CO2 and pH report", kind: "sense" },
    { from: "chemo", to: "medulla", label: "sets rate and depth", kind: "stimulate" },
    { from: "chemo", to: "renalComp", label: "days of hypocapnia", kind: "stimulate" },
    { from: "renalComp", to: "medulla", label: "HCO3- out: pH resets", kind: "sense" },
  ],
}
