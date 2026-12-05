import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * Smell Left, Taste Right — chemoreception. Two senses built from
 * dissolved molecules: odourants bind ciliated receptors whose axons
 * thread the cribriform plate to a bulb that skips the thalamus and lands
 * directly in the limbic system, while tastants enter buds on the tongue,
 * split into five primary tastes and climb the classical brainstem
 * relay. Both adapt fast, and together they build flavor. Struct ids
 * mirror the chemoreception lab steps so the walkthrough lights each
 * stage of both pathways in turn.
 */
export const ChemoreceptionMapGraph: FlowGraphSpec = {
  key: "chemoreception-map",
  title: "Chemoreception — olfaction and gustation",
  caption: "Two molecule senses: one skips the thalamus, one does not",
  direction: "TB",
  nodes: [
    {
      id: "odorant",
      label: "Odorant molecules",
      sub: "dissolved in the nasal mucus",
      kind: "factor",
    },
    {
      id: "olfactoryEpithelium",
      label: "Olfactory epithelium",
      sub: "ciliated cells, renewed every ~60 days",
      kind: "structure",
      struct: "olfactory-epithelium",
    },
    {
      id: "cribriformPlate",
      label: "Cribriform plate",
      sub: "axons squeeze through; fracture = anosmia",
      kind: "structure",
      struct: "cribriform",
    },
    {
      id: "olfactoryBulb",
      label: "Olfactory bulb",
      sub: "first synapse — glomeruli sort it",
      kind: "structure",
      struct: "olfactory-bulb",
    },
    {
      id: "olfactoryPath",
      label: "Olfactory pathway",
      sub: "the only sense that skips the thalamus",
      kind: "signal",
      struct: "olfactory-path",
    },
    {
      id: "scentMemory",
      label: "Scent + memory",
      sub: "direct limbic access teleports you back",
      kind: "outcome",
    },
    {
      id: "tastants",
      label: "Tastants in saliva",
      sub: "only dissolved molecules can be tasted",
      kind: "factor",
    },
    {
      id: "papillae",
      label: "Tongue papillae",
      sub: "fungiform, foliate, circumvallate",
      kind: "structure",
      struct: "papillae",
    },
    {
      id: "tasteBud",
      label: "Taste bud",
      sub: "50–100 cells; microvilli in the pore",
      kind: "structure",
      struct: "taste-bud",
    },
    {
      id: "fiveTastes",
      label: "Five primary tastes",
      sub: "sweet, sour, salty, bitter, umami",
      kind: "factor",
      struct: "five-tastes",
    },
    {
      id: "tastePath",
      label: "Taste pathway",
      sub: "nerves VII, IX and X",
      kind: "signal",
      struct: "taste-path",
    },
    {
      id: "flavor",
      label: "Flavor",
      sub: "taste + retronasal smell + texture",
      kind: "outcome",
    },
    {
      id: "adaptation",
      label: "Fast adaptation",
      sub: "smell halves in ~1 s, taste in minutes",
      kind: "state",
    },
  ],
  edges: [
    { from: "odorant", to: "olfactoryEpithelium", label: "binds receptor proteins", kind: "flow" },
    { from: "olfactoryEpithelium", to: "cribriformPlate", label: "axons thread the holes", kind: "flow" },
    { from: "cribriformPlate", to: "olfactoryBulb", kind: "flow" },
    { from: "olfactoryBulb", to: "olfactoryPath", label: "skips the thalamus", kind: "flow" },
    { from: "olfactoryPath", to: "scentMemory", label: "amygdala + hippocampus", kind: "flow" },
    { from: "olfactoryPath", to: "flavor", label: "retronasal smell joins in", kind: "flow" },
    { from: "tastants", to: "papillae", label: "washes the ridges", kind: "flow" },
    { from: "papillae", to: "tasteBud", label: "~10 000 buds live here", kind: "flow" },
    { from: "tasteBud", to: "fiveTastes", label: "microvilli transduce", kind: "flow" },
    { from: "fiveTastes", to: "tastePath", label: "each with its own transducer", kind: "flow" },
    { from: "tastePath", to: "flavor", label: "thalamus → cortex", kind: "flow" },
    { from: "olfactoryEpithelium", to: "adaptation", label: "smell halves in ~1 s", kind: "leak" },
    { from: "tasteBud", to: "adaptation", label: "taste fades in minutes", kind: "leak" },
  ],
}
