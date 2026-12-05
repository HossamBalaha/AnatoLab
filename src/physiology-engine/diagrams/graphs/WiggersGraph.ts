import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Cardiac Cycle — the Wiggers diagram as a left-to-right phase timeline.
 * Atrial systole tops the ventricle off to EDV; S1 (AV valves snap shut) opens
 * isovolumic contraction, where pressure climbs at fixed volume until it beats
 * the aorta (~80 mmHg) and the aortic valve opens into ejection — rapid then
 * reduced, volume sliding down to ESV. S2 closes the semilunar valves and
 * leaves the dicrotic-notch blip on the aortic trace; isovolumic relaxation
 * follows until the AV valves reopen and elastic recoil sucks blood back in.
 * Struct ids (atrial-systole, ivc, ejection, ivd, rapid-filling) mirror the
 * cardiac-cycle lab steps so the walkthrough walks the phases in order.
 */
export const WiggersGraph: FlowGraphSpec = {
  key: "wiggers",
  title: "Cardiac cycle — the Wiggers timeline",
  caption: "AS → IVC → ejection → IVR → filling — valves time it all",
  direction: "LR",
  nodes: [
    {
      id: "atrialSystole",
      label: "Atrial systole",
      sub: "the 'a' kick tops off the last 20% of EDV",
      kind: "event",
      struct: "atrial-systole",
    },
    {
      id: "s1",
      label: "S1: AV valves close",
      sub: "mitral + tricuspid slam shut (lub)",
      kind: "event",
    },
    {
      id: "ivc",
      label: "Isovolumic contraction",
      sub: "all valves shut — volume fixed",
      kind: "event",
      struct: "ivc",
    },
    {
      id: "aorticOpens",
      label: "Aortic valve opens",
      sub: "LVP overtakes the aorta (~80 mmHg)",
      kind: "event",
    },
    {
      id: "ejection",
      label: "Ejection",
      sub: "rapid then reduced; volume slides to ESV",
      kind: "event",
      struct: "ejection",
    },
    {
      id: "s2",
      label: "S2: semilunar valves close",
      sub: "aortic + pulmonic shut (dub)",
      kind: "event",
    },
    {
      id: "dicroticNotch",
      label: "Dicrotic notch",
      sub: "elastic recoil blip on aortic trace",
      kind: "event",
    },
    {
      id: "ivd",
      label: "Isovolumic relaxation",
      sub: "pressure falls fast — volume fixed again",
      kind: "event",
      struct: "ivd",
    },
    {
      id: "rapidFilling",
      label: "Rapid filling + diastasis",
      sub: "elastic recoil sucks blood in; heart rests",
      kind: "event",
      struct: "rapid-filling",
    },
    {
      id: "sv",
      label: "Stroke volume",
      sub: "EDV ~125 − ESV ~50 ≈ 70 mL",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "atrialSystole", to: "s1", label: "diastole ends", kind: "flow" },
    { from: "s1", to: "ivc", label: "crescendo begins", kind: "flow" },
    { from: "ivc", to: "aorticOpens", label: "LVP climbs", kind: "flow" },
    { from: "aorticOpens", to: "ejection", label: "rapid phase", kind: "flow" },
    { from: "ejection", to: "s2", label: "LVP dips below aorta", kind: "flow" },
    { from: "s2", to: "ivd", label: "all valves shut again", kind: "flow" },
    { from: "s2", to: "dicroticNotch", label: "aortic recoil", kind: "flow" },
    { from: "ivd", to: "rapidFilling", label: "AV valves open", kind: "flow" },
    { from: "rapidFilling", to: "atrialSystole", label: "next cycle begins", kind: "flow" },
    { from: "ejection", to: "sv", label: "70 mL out to the body", kind: "flow" },
  ],
}
