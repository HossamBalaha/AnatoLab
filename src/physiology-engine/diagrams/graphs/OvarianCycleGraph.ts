import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * One Loop, Two Organs — the ovarian and menstrual cycles. The ovary and
 * the endometrium run in lockstep under four hormones: FSH recruits the
 * follicle cohort, the winner's estrogen rebuilds the lining and then
 * flips to positive feedback to fire the LH surge, the corpus luteum's
 * progesterone rules a fixed luteal fortnight, and its collapse restarts
 * menses — unless embryonic hCG rescues the luteum and cancels the bleed.
 * Struct ids mirror the lab steps of the cycle and pregnancy lessons so
 * the walkthrough lights each phase up in turn.
 */
export const OvarianCycleGraph: FlowGraphSpec = {
  key: "ovarian-cycle",
  title: "The ovarian and menstrual cycles",
  caption: "One cycle, two organs, four hormones",
  direction: "TB",
  nodes: [
    {
      id: "menses",
      label: "Menses",
      sub: "days 1-5: progesterone collapse sheds lining",
      kind: "event",
      struct: "menses",
    },
    {
      id: "follicular",
      label: "Follicular phase",
      sub: "days 1-13: the follicle race, estrogen climbs",
      kind: "process",
      struct: "follicular",
    },
    {
      id: "ovulation",
      label: "Ovulation",
      sub: "~day 14: the egg is released",
      kind: "event",
      struct: "ovulation",
    },
    {
      id: "luteal",
      label: "Luteal phase",
      sub: "fixed ~14 days of progesterone rule",
      kind: "process",
      struct: "luteal",
    },
    {
      id: "fsh",
      label: "FSH",
      sub: "pituitary: recruits the follicle cohort",
      kind: "signal",
    },
    {
      id: "follicle",
      label: "Growing follicle",
      sub: "the dominant one wins the race",
      kind: "structure",
    },
    {
      id: "estrogen",
      label: "Estrogen",
      sub: "rebuilds the lining; peaks near day 13",
      kind: "factor",
    },
    {
      id: "lhSurge",
      label: "LH surge",
      sub: "the positive-feedback flip fires it",
      kind: "signal",
    },
    {
      id: "corpusLuteum",
      label: "Corpus luteum",
      sub: "the follicle's progesterone afterlife",
      kind: "structure",
    },
    {
      id: "progesterone",
      label: "Progesterone",
      sub: "secretory lining; basal temperature up",
      kind: "factor",
    },
    {
      id: "endometrium",
      label: "Endometrium",
      sub: "sheds, rebuilds, secretes — tracks hormones",
      kind: "structure",
    },
    {
      id: "pregnancy",
      label: "Pregnancy (hCG)",
      sub: "embryo hCG rescues the corpus luteum",
      kind: "outcome",
      struct: "ovarian-cycle",
    },
  ],
  edges: [
    { from: "menses", to: "follicular", label: "the race begins", kind: "flow" },
    { from: "follicular", to: "ovulation", label: "~day 14", kind: "flow" },
    { from: "ovulation", to: "luteal", label: "luteum forms", kind: "flow" },
    { from: "luteal", to: "menses", label: "no hCG → collapse", kind: "flow" },
    { from: "fsh", to: "follicle", label: "recruits the cohort", kind: "stimulate" },
    { from: "follicle", to: "estrogen", label: "output climbs", kind: "flow" },
    { from: "estrogen", to: "endometrium", label: "proliferative rebuild", kind: "stimulate" },
    { from: "estrogen", to: "lhSurge", label: "threshold flip: positive", kind: "stimulate" },
    { from: "lhSurge", to: "ovulation", label: "the trigger", kind: "stimulate" },
    { from: "ovulation", to: "corpusLuteum", label: "luteinizes", kind: "flow" },
    { from: "corpusLuteum", to: "progesterone", label: "P4 output", kind: "flow" },
    { from: "progesterone", to: "endometrium", label: "secretory transform", kind: "stimulate" },
    { from: "endometrium", to: "menses", label: "stratum functionalis sheds", kind: "flow" },
    { from: "estrogen", to: "fsh", label: "dominant follicle selected", kind: "inhibit" },
    { from: "progesterone", to: "fsh", label: "negative feedback", kind: "inhibit" },
    { from: "corpusLuteum", to: "pregnancy", label: "hCG arrives", kind: "flow" },
    { from: "pregnancy", to: "progesterone", label: "luteo-placental shift", kind: "stimulate" },
    { from: "pregnancy", to: "menses", label: "menses cancelled", kind: "inhibit" },
  ],
}
