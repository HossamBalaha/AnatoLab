import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Command Chains — the endocrine axes. One architecture repeated three
 * times: the hypothalamus pulses a releasing hormone, the pituitary answers
 * with a trophin, the target gland (adrenal, thyroid, gonads) secretes its
 * product into the blood, and the product feeds back on the top of the loop
 * to hold the setpoint. Struct ids mirror the lab steps of the endocrine,
 * adrenal, thyroid, growth-hormone and counter-regulation lessons so the
 * walkthrough lights each tier of the cascade up in turn.
 */
export const EndocrineAxisGraph: FlowGraphSpec = {
  key: "endocrine-axis-diagram",
  title: "Endocrine axes — the control loops",
  caption: "A cascaded controller — the product reports to the top",
  direction: "TB",
  nodes: [
    {
      id: "axis",
      label: "The endocrine axis",
      sub: "cascaded controller: brain → gland → blood",
      kind: "control",
      struct: "endocrine-axis-diagram",
    },
    {
      id: "hypothalamus",
      label: "Hypothalamus",
      sub: "pulses CRH, TRH and GnRH downward",
      kind: "control",
      struct: "hypothalamus",
    },
    {
      id: "pituitary",
      label: "Pituitary",
      sub: "answers: ACTH, TSH, LH + FSH",
      kind: "control",
      struct: "pituitary",
    },
    {
      id: "adrenal",
      label: "Adrenal cortex",
      sub: "ACTH drives cortisol synthesis",
      kind: "structure",
      struct: "adrenal",
    },
    {
      id: "thyroid",
      label: "Thyroid",
      sub: "TSH drives T4 and T3 output",
      kind: "structure",
      struct: "thyroid",
    },
    {
      id: "gonads",
      label: "Gonads",
      sub: "LH + FSH drive steroids, gametes",
      kind: "structure",
    },
    {
      id: "cortisol",
      label: "Cortisol",
      sub: "stress hormone; mobilizes fuel",
      kind: "factor",
    },
    {
      id: "thyroidHormones",
      label: "T4 / T3",
      sub: "set the whole body's basal rate",
      kind: "factor",
    },
    {
      id: "sexSteroids",
      label: "Sex steroids",
      sub: "testosterone, estradiol, inhibin",
      kind: "factor",
    },
    {
      id: "tissues",
      label: "Target tissues",
      sub: "metabolism, stress response, gametes",
      kind: "outcome",
    },
    {
      id: "feedback",
      label: "Negative feedback",
      sub: "the thermostat logic — product dampens",
      kind: "state",
      struct: "feedback",
    },
  ],
  edges: [
    { from: "axis", to: "hypothalamus", label: "setpoint", kind: "stimulate" },
    { from: "hypothalamus", to: "pituitary", label: "CRH · TRH · GnRH", kind: "stimulate" },
    { from: "pituitary", to: "adrenal", label: "ACTH", kind: "stimulate" },
    { from: "pituitary", to: "thyroid", label: "TSH", kind: "stimulate" },
    { from: "pituitary", to: "gonads", label: "LH + FSH", kind: "stimulate" },
    { from: "adrenal", to: "cortisol", label: "made on demand", kind: "flow" },
    { from: "thyroid", to: "thyroidHormones", label: "follicle output", kind: "flow" },
    { from: "gonads", to: "sexSteroids", label: "steroidogenesis", kind: "flow" },
    { from: "cortisol", to: "tissues", label: "fuel + salt handling", kind: "flow" },
    { from: "thyroidHormones", to: "tissues", label: "basal metabolic rate", kind: "flow" },
    { from: "sexSteroids", to: "tissues", label: "reproduction, growth", kind: "flow" },
    { from: "cortisol", to: "feedback", label: "blood level rises", kind: "sense" },
    { from: "thyroidHormones", to: "feedback", label: "thyroxine climbs", kind: "sense" },
    { from: "sexSteroids", to: "feedback", label: "inhibin reports", kind: "sense" },
    { from: "feedback", to: "hypothalamus", label: "dampens releasing hormones", kind: "inhibit" },
    { from: "feedback", to: "pituitary", label: "dampens ACTH, TSH, LH", kind: "inhibit" },
  ],
}
