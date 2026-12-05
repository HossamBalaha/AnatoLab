import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Three Shunts, One Breath — fetal circulation. The placenta is lung, gut
 * and kidney at once, so the fetus routes blood around the liver (ductus
 * venosus), around the lungs (ductus arteriosus) and straight across the
 * atrial septum (foramen ovale) to deliver its best blood to the brain.
 * The first breath flips the pressures and all three shunts close — or,
 * when the ductus refuses, the machine-like murmur of a PDA. Struct ids
 * mirror the fetal-circulation lab steps so the walkthrough lights each
 * stage of the journey in turn.
 */
export const FetalShuntsGraph: FlowGraphSpec = {
  key: "fetal-shunts",
  title: "Fetal circulation — the three shunts",
  caption: "Three bypasses, one breath changes everything",
  direction: "LR",
  nodes: [
    {
      id: "placenta",
      label: "Placenta",
      sub: "the fetal lung, gut and kidney at once",
      kind: "structure",
      struct: "placenta-fetal",
    },
    {
      id: "umbilicalVein",
      label: "Umbilical vein",
      sub: "80% O2 — the fetus' best blood",
      kind: "structure",
      struct: "umbilical-vein-f",
    },
    {
      id: "ductusVenosus",
      label: "Ductus venosus",
      sub: "shunt 1 — half the flow skips the liver",
      kind: "structure",
      struct: "ductus-venosus-f",
    },
    {
      id: "liver",
      label: "Liver via portal sinus",
      sub: "receives the slower share, drains to IVC",
      kind: "structure",
      struct: "liver-bypass",
    },
    {
      id: "ivc",
      label: "IVC",
      sub: "mixes with lower-body venous return",
      kind: "structure",
      struct: "ivc-f",
    },
    {
      id: "ra",
      label: "Right atrium",
      sub: "placental blood meets body blood",
      kind: "structure",
      struct: "ra-f",
    },
    {
      id: "foramenOvale",
      label: "Foramen ovale",
      sub: "shunt 2 — aims the stream across to the LA",
      kind: "structure",
      struct: "foramen-ovale-f",
    },
    {
      id: "la",
      label: "Left atrium",
      sub: "the oxygenated shortcut arrives",
      kind: "structure",
      struct: "la-f",
    },
    {
      id: "lv",
      label: "Left ventricle",
      sub: "pumps to brain and coronaries first",
      kind: "structure",
      struct: "lv-f",
    },
    {
      id: "aorta",
      label: "Ascending aorta",
      sub: "the best blood goes to heart and head",
      kind: "structure",
      struct: "aorta-f",
    },
    {
      id: "rv",
      label: "Right ventricle",
      sub: "pumps into the pulmonary artery",
      kind: "structure",
    },
    {
      id: "lungs",
      label: "Lungs (bypassed)",
      sub: "high resistance — only 10% of output",
      kind: "structure",
      struct: "pulmonary-bypass",
    },
    {
      id: "ductusArteriosus",
      label: "Ductus arteriosus",
      sub: "shunt 3 — diverts to the descending aorta",
      kind: "structure",
      struct: "ductus-arteriosus-f",
    },
    {
      id: "firstBreath",
      label: "First breath",
      sub: "PVR falls below systemic — pressure flips",
      kind: "event",
      struct: "first-breath",
    },
    {
      id: "shuntsClose",
      label: "Shunts close",
      sub: "foramen seals in hours, ductus in days",
      kind: "process",
      struct: "shunts-close",
    },
    {
      id: "patentDuctus",
      label: "Patent ductus (PDA)",
      sub: "machine-like murmur; never closed",
      kind: "outcome",
      struct: "patent-ductus-risk",
    },
  ],
  edges: [
    { from: "placenta", to: "umbilicalVein", label: "O2 in, CO2 + waste out", kind: "flow" },
    { from: "umbilicalVein", to: "ductusVenosus", label: "half the flow", kind: "leak" },
    { from: "umbilicalVein", to: "liver", label: "the slower share", kind: "flow" },
    { from: "liver", to: "ivc", label: "hepatic veins", kind: "flow" },
    { from: "ductusVenosus", to: "ivc", kind: "flow" },
    { from: "ivc", to: "ra", label: "Eustachian valve aims it", kind: "flow" },
    { from: "ra", to: "foramenOvale", kind: "flow" },
    { from: "foramenOvale", to: "la", kind: "flow" },
    { from: "la", to: "lv", kind: "flow" },
    { from: "lv", to: "aorta", label: "brain + coronaries first", kind: "flow" },
    { from: "ra", to: "rv", kind: "flow" },
    { from: "rv", to: "lungs", label: "only ~10% of output", kind: "flow" },
    { from: "lungs", to: "la", label: "pulmonary veins", kind: "flow" },
    { from: "rv", to: "ductusArteriosus", label: "high PVR diverts it", kind: "leak" },
    { from: "ductusArteriosus", to: "aorta", label: "past the head vessels", kind: "flow" },
    { from: "firstBreath", to: "lungs", label: "vessels open, flow jumps", kind: "stimulate" },
    { from: "firstBreath", to: "shuntsClose", label: "pressure flip + O2 rise", kind: "flow" },
    { from: "shuntsClose", to: "patentDuctus", label: "if closure fails", kind: "leak" },
  ],
}
