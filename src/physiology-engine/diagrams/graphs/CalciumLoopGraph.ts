import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Three Organs, One Ion — calcium homeostasis as a parathyroid feedback loop.
 * The parathyroid CaSR watches plasma Ca2+; a dip fires PTH within seconds,
 * which orders three organs at once: osteoclasts etch Ca2+ out of the 1 kg
 * bone vault, the distal tubule reclaims filtered Ca2+, and PTH switches on
 * renal 1α-hydroxylase so calcitriol doubles duodenal uptake. The restored
 * pool re-senses; if Ca2+ overshoots, thyroid C cells release the calcitonin
 * brake on the osteoclasts. Struct ids (ca-sensors, bone-vault, renal-reclaim,
 * vit-d, gut-absorb, calcitonin) mirror the calcium-homeostasis lab steps.
 */
export const CalciumLoopGraph: FlowGraphSpec = {
  key: "calcium-loop",
  title: "Calcium homeostasis — the parathyroid loop",
  caption: "Three organs guard one ion — follow the PTH orders",
  direction: "TB",
  nodes: [
    {
      id: "plasmaCa",
      label: "Plasma Ca2+",
      sub: "8.5–10.5 mg/dL — the controlled pool",
      kind: "state",
    },
    {
      id: "caSensors",
      label: "Parathyroid CaSR",
      sub: "chief cells sense a dip in seconds",
      kind: "control",
      struct: "ca-sensors",
    },
    {
      id: "pth",
      label: "PTH",
      sub: "the fast order — seconds, not minutes",
      kind: "signal",
    },
    {
      id: "boneVault",
      label: "Bone vault",
      sub: "osteoclasts etch out the 1 kg reserve",
      kind: "structure",
      struct: "bone-vault",
    },
    {
      id: "renalReclaim",
      label: "Renal reclaim",
      sub: "distal tubule rescue under PTH",
      kind: "structure",
      struct: "renal-reclaim",
    },
    {
      id: "vitD",
      label: "Calcitriol assembly",
      sub: "kidney 1α-hydroxylase, PTH-driven",
      kind: "process",
      struct: "vit-d",
    },
    {
      id: "gutAbsorb",
      label: "Duodenal uptake",
      sub: "calcitriol doubles Ca2+ absorption",
      kind: "structure",
      struct: "gut-absorb",
    },
    {
      id: "calcitonin",
      label: "Calcitonin brake",
      sub: "thyroid C cells cap a Ca2+ spike",
      kind: "signal",
      struct: "calcitonin",
    },
    {
      id: "urinaryLoss",
      label: "Urinary loss",
      sub: "the ~2% of filtered Ca2+ that escapes",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "plasmaCa", to: "caSensors", label: "CaSR reads the level", kind: "sense" },
    { from: "caSensors", to: "pth", label: "a dip fires secretion", kind: "stimulate" },
    { from: "pth", to: "boneVault", label: "osteoclasts on", kind: "stimulate" },
    { from: "pth", to: "renalReclaim", label: "distal rescue", kind: "stimulate" },
    { from: "pth", to: "vitD", label: "1α-hydroxylase on", kind: "stimulate" },
    { from: "vitD", to: "gutAbsorb", label: "calcitriol x2", kind: "stimulate" },
    { from: "boneVault", to: "plasmaCa", label: "Ca2+ released", kind: "flow" },
    { from: "renalReclaim", to: "plasmaCa", label: "Ca2+ reclaimed", kind: "flow" },
    { from: "gutAbsorb", to: "plasmaCa", label: "dietary Ca2+ in", kind: "flow" },
    { from: "plasmaCa", to: "calcitonin", label: "spike alerts C cells", kind: "sense" },
    { from: "calcitonin", to: "boneVault", label: "osteoclasts parked", kind: "inhibit" },
    { from: "renalReclaim", to: "urinaryLoss", label: "~2% escapes", kind: "leak" },
  ],
}
