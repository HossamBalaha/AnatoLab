import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Sound → Pressure → Voltage — the auditory path. The outer ear funnels
 * air ripples onto the tympanic membrane, the ossicle lever gears the
 * motion up for fluid at the oval window, the travelling wave peaks along
 * the basilar membrane, hair cells transduce bending into spikes, and the
 * tonotopic map survives every relay up to the cortex. Struct ids mirror
 * the hearing-cochlea lab steps so the walkthrough lights each link of
 * the chain in turn.
 */
export const HearingPathGraph: FlowGraphSpec = {
  key: "hearing-path",
  title: "Hearing — from sound wave to nerve impulse",
  caption: "From air pressure to nerve impulses, stage by stage",
  direction: "LR",
  nodes: [
    {
      id: "soundWave",
      label: "Sound wave",
      sub: "air pressure ripples at ~343 m/s",
      kind: "event",
    },
    {
      id: "outerEar",
      label: "Outer ear",
      sub: "auricle collects, canal focuses",
      kind: "structure",
      struct: "outer-ear",
    },
    {
      id: "tympanic",
      label: "Tympanic membrane",
      sub: "1 cm² cone vibrates with pressure",
      kind: "structure",
      struct: "tympanic",
    },
    {
      id: "ossicles",
      label: "Ossicles",
      sub: "malleus → incus → stapes",
      kind: "structure",
      struct: "ossicles",
    },
    {
      id: "ovalWindow",
      label: "Oval window",
      sub: "stapes footplate, ~20× smaller area",
      kind: "structure",
      struct: "oval-window",
    },
    {
      id: "cochlea",
      label: "Cochlea",
      sub: "2.5 turns — scala vestibuli to tympani",
      kind: "structure",
      struct: "cochlea",
    },
    {
      id: "roundWindow",
      label: "Round window",
      sub: "bulges out — pressure relief",
      kind: "structure",
      struct: "round-window",
    },
    {
      id: "basilarMembrane",
      label: "Basilar membrane",
      sub: "stiff base = high Hz, floppy apex = low",
      kind: "structure",
    },
    {
      id: "organOfCorti",
      label: "Organ of Corti",
      sub: "hair cells ride the membrane",
      kind: "process",
      struct: "organ-of-corti",
    },
    {
      id: "auditoryNerve",
      label: "Auditory nerve",
      sub: "30 000 fibres → cochlear nuclei",
      kind: "signal",
      struct: "auditory-nerve",
    },
    {
      id: "cortex",
      label: "Auditory cortex",
      sub: "place + rate code pitch; rate = loudness",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "soundWave", to: "outerEar", kind: "flow" },
    { from: "outerEar", to: "tympanic", label: "funnelled onto the cone", kind: "flow" },
    { from: "tympanic", to: "ossicles", label: "vibration", kind: "flow" },
    { from: "ossicles", to: "ovalWindow", label: "lever 1.3×, area 17×", kind: "flow" },
    { from: "ovalWindow", to: "cochlea", label: "piston into perilymph", kind: "flow" },
    { from: "cochlea", to: "roundWindow", label: "incompressible fluid relief", kind: "leak" },
    { from: "cochlea", to: "basilarMembrane", label: "travelling wave peaks", kind: "flow" },
    { from: "basilarMembrane", to: "organOfCorti", label: "hair cells deflected", kind: "stimulate" },
    { from: "organOfCorti", to: "auditoryNerve", label: "K+ → glutamate → spikes", kind: "flow" },
    { from: "auditoryNerve", to: "cortex", label: "tonotopy kept at each relay", kind: "flow" },
  ],
}
