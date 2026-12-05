import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Blood-Pressure Brake — the baroreflex arc as a negative-feedback loop.
 * A rise in MAP stretches the carotid sinus and aortic arch receptors; CN IX
 * and CN X afferents carry the traffic to the NTS, which compares it against
 * the ~100 mmHg set point. The NTS excites the vagal brake on the SA node and,
 * through the CVLM, silences the RVLM sympathetic drive — so heart rate,
 * contractility and vessel tone are all trimmed back and MAP returns to
 * target, closing the loop within about two beats (a dip, as on standing,
 * simply runs the arc in reverse). Struct ids (carotid-sinus,
 * aortic-arch-receptors, afferent-nerve, nts, setpoint, both outflow limbs,
 * both effectors and the corrected pressure) mirror the baroreflex lab steps.
 */
export const BaroreflexArcGraph: FlowGraphSpec = {
  key: "baroreflex-arc",
  title: "Baroreflex — the blood-pressure brake",
  caption: "A MAP rise is sensed, integrated and braked within ~2 beats",
  direction: "TB",
  nodes: [
    {
      id: "mapRise",
      label: "Arterial pressure rises",
      sub: "MAP climbs above the set point",
      kind: "event",
    },
    {
      id: "carotidSinus",
      label: "Carotid sinus",
      sub: "stretch sensors at the bifurcation",
      kind: "structure",
      struct: "carotid-sinus",
    },
    {
      id: "aorticArch",
      label: "Aortic arch receptors",
      sub: "arch-wall sensors on the vagal branch",
      kind: "structure",
      struct: "aortic-arch-receptors",
    },
    {
      id: "afferentNerve",
      label: "Afferent fibers CN IX + X",
      sub: "glossopharyngeal + vagus traffic",
      kind: "signal",
      struct: "afferent-nerve",
    },
    {
      id: "nts",
      label: "NTS",
      sub: "medulla — the integrating center",
      kind: "control",
      struct: "nts",
    },
    {
      id: "setpoint",
      label: "MAP set point",
      sub: "~100 mmHg — the comparator",
      kind: "state",
      struct: "setpoint",
    },
    {
      id: "cvlm",
      label: "CVLM",
      sub: "inhibits RVLM, the sympathetic driver",
      kind: "control",
    },
    {
      id: "parasympatheticOutflow",
      label: "Parasympathetic limb",
      sub: "vagal brake on the SA node — seconds",
      kind: "signal",
      struct: "parasympathetic-outflow",
    },
    {
      id: "sympatheticOutflow",
      label: "Sympathetic limb",
      sub: "withdrawn — arterioles open, tone drops",
      kind: "signal",
      struct: "sympathetic-outflow",
    },
    {
      id: "effectorHeart",
      label: "Heart",
      sub: "rate + contractility, trimmed in one beat",
      kind: "structure",
      struct: "effector-heart",
    },
    {
      id: "effectorVessels",
      label: "Vessels",
      sub: "diameter resets resistance, hence MAP",
      kind: "structure",
      struct: "effector-vessels",
    },
    {
      id: "mapReturn",
      label: "MAP returns to set point",
      sub: "loop closes within ~2 beats",
      kind: "outcome",
      struct: "map-output",
    },
  ],
  edges: [
    { from: "mapRise", to: "carotidSinus", label: "wall stretch rises", kind: "sense" },
    { from: "mapRise", to: "aorticArch", label: "wall stretch rises", kind: "sense" },
    { from: "carotidSinus", to: "afferentNerve", label: "CN IX", kind: "flow" },
    { from: "aorticArch", to: "afferentNerve", label: "CN X", kind: "flow" },
    { from: "afferentNerve", to: "nts", label: "traffic increases", kind: "sense" },
    { from: "setpoint", to: "nts", label: "compare", kind: "flow" },
    { from: "nts", to: "cvlm", label: "excites", kind: "stimulate" },
    { from: "cvlm", to: "sympatheticOutflow", label: "RVLM silenced", kind: "inhibit" },
    { from: "nts", to: "parasympatheticOutflow", label: "vagus on", kind: "stimulate" },
    { from: "parasympatheticOutflow", to: "effectorHeart", label: "SA node brake", kind: "inhibit" },
    { from: "sympatheticOutflow", to: "effectorHeart", label: "drive withdrawn", kind: "inhibit" },
    { from: "sympatheticOutflow", to: "effectorVessels", label: "vasodilation", kind: "inhibit" },
    { from: "effectorHeart", to: "mapReturn", label: "CO falls", kind: "flow" },
    { from: "effectorVessels", to: "mapReturn", label: "TPR falls", kind: "flow" },
    { from: "mapReturn", to: "carotidSinus", label: "re-stretched", kind: "sense" },
  ],
}
