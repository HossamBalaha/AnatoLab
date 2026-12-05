import type { FlowGraphSpec } from "../FlowGraphTypes"

/**
 * The Food's Route — digestion as a transit map. The tube is a production
 * line: mouth and esophagus pass it along, the stomach batches it in acid,
 * the duodenum is the mixing junction where bile and pancreatic juice land,
 * the jejunum and ileum harvest the cargo, and the colon reclaims water
 * before the exit. Struct ids mirror the lab steps of the digestion, bile,
 * pancreatic-enzyme, lipid, protein and gastric-acid lessons so the
 * walkthrough lights each station up in turn.
 */
export const DigestionPathGraph: FlowGraphSpec = {
  key: "digestion-path-diagram",
  title: "Digestion — transit and stations",
  caption: "Stomach ~1-4 h · small bowel ~3-5 h · colon 12-48 h",
  direction: "LR",
  nodes: [
    {
      id: "mouth",
      label: "Mouth",
      sub: "chew + saliva; amylase starts starch",
      kind: "structure",
      struct: "mouth",
    },
    {
      id: "esophagus",
      label: "Esophagus",
      sub: "peristaltic conveyor — no digestion here",
      kind: "structure",
    },
    {
      id: "gastricAcid",
      label: "Gastric acid",
      sub: "gastrin + histamine + ACh drive the pump",
      kind: "factor",
      struct: "digestion-path-diagram",
    },
    {
      id: "stomach",
      label: "Stomach",
      sub: "HCl + pepsin churn the meal into chyme",
      kind: "structure",
      struct: "stomach",
    },
    {
      id: "bile",
      label: "Bile",
      sub: "emulsifies fat; the gallbladder stores it",
      kind: "factor",
    },
    {
      id: "pancreaticJuice",
      label: "Pancreatic juice",
      sub: "amylase, trypsin, lipase + bicarbonate",
      kind: "factor",
    },
    {
      id: "duodenum",
      label: "Duodenum",
      sub: "the mixing junction — everything arrives",
      kind: "structure",
      struct: "duodenum",
    },
    {
      id: "jejunum",
      label: "Jejunum",
      sub: "bulk absorption floor — long villi",
      kind: "structure",
      struct: "jejunum",
    },
    {
      id: "ileum",
      label: "Ileum",
      sub: "B12 + bile salts; ends at the valve",
      kind: "structure",
      struct: "ileum",
    },
    {
      id: "colon",
      label: "Colon",
      sub: "reclaims water + K/Na; microbiome ferments",
      kind: "structure",
      struct: "colon",
    },
    {
      id: "microbiome",
      label: "Colonic microbiome",
      sub: "ferments fiber into SCFAs + vitamin K",
      kind: "factor",
    },
    {
      id: "absorb",
      label: "Portal absorption",
      sub: "nutrients → portal vein → liver first-pass",
      kind: "outcome",
      struct: "absorb",
    },
    {
      id: "stool",
      label: "Rectum + feces",
      sub: "the undigested residue exits",
      kind: "outcome",
    },
  ],
  edges: [
    { from: "mouth", to: "esophagus", label: "the bolus", kind: "flow" },
    { from: "esophagus", to: "stomach", label: "peristalsis", kind: "flow" },
    { from: "gastricAcid", to: "stomach", label: "acidifies to pH ~2", kind: "stimulate" },
    { from: "stomach", to: "duodenum", label: "chyme, ~1-4 h", kind: "flow" },
    { from: "bile", to: "duodenum", label: "CCK squirts the dose", kind: "stimulate" },
    { from: "pancreaticJuice", to: "duodenum", label: "secretin + CCK", kind: "stimulate" },
    { from: "duodenum", to: "jejunum", label: "small bowel ~3-5 h", kind: "flow" },
    { from: "jejunum", to: "ileum", kind: "flow" },
    { from: "jejunum", to: "absorb", label: "sugars + amino acids", kind: "flow" },
    { from: "ileum", to: "absorb", label: "B12 + bile salts", kind: "flow" },
    { from: "ileum", to: "bile", label: "95% reclaimed", kind: "sense" },
    { from: "ileum", to: "colon", label: "ileocecal valve", kind: "flow" },
    { from: "microbiome", to: "colon", label: "ferments the rest", kind: "stimulate" },
    { from: "colon", to: "absorb", label: "water + salts", kind: "flow" },
    { from: "colon", to: "stool", label: "12-48 h later", kind: "leak" },
  ],
}
