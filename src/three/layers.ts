import { LAYER_BY_SID } from "./layerMap"

/**
 * layers.ts — the canonical body-layer resolver shared by EVERY part source
 * (procedural builders, BodyParts3D real meshes, the female supplements and
 * the runtime-downloaded NIH/HRA specimens).
 *
 * The generated LAYER_BY_SID table is the single source of truth for every
 * sid the content carries; unknown sids (a supplement's own furniture, an
 * HRA specimen node) fall back to a keyword rule chain that mirrors the same
 * taxonomy, and only when even that fails does the caller's own hint win.
 *
 * The five depth classes (the canonical layer taxonomy):
 *   0 Skin    — the integument: skin, hair, nails, cutaneous glands.
 *   1 Surface — the subcutaneous soft-tissue layer: superficial veins,
 *               adipose tissue, the breast. No muscles, no organs.
 *   2 Muscles — skeletal muscle tissue only: every named muscle, the
 *               diaphragm, the sphincters, muscle connective tissue.
 *   3 Deep    — the deep framework: bones, cartilage, joints, teeth,
 *               blood/lymphatic conduits, peripheral nerves, meninges.
 *   4 Organs  — internal organs: viscera, heart, brain/CNS organs, sensory
 *               organs, glands, lymph nodes, histology.
 */

/** Keyword fallbacks for sids the generated table does not carry. */
const KEYWORD_LAYERS: [RegExp, number][] = [
  [/skin|integument|nail|hair|epiderm|derm/, 0],
  [/muscle|muscular|sphincter|diaphragm|fascia|aponeuro/, 2],
  [
    /artery|arteries|vein|veins|venous|capillar|venule|arteriole|vasa|vasorum|aorta|vascular/,
    3,
  ],
  [/nerve|nerv|plexus|tract|mening|mater|root/, 3],
  [/bone|skeleton|cartilage|joint|vertebr|skull|cranium|rib|pelvis|femur|tibia|tooth|teeth|dental/, 3],
  [/lymphatic|duct/, 3],
]

/**
 * Resolve the canonical layer for a structure id. `fallback` (the caller's
 * own hint) is only honored when neither the table nor the keyword chain
 * recognizes the sid, and is clamped into the 0..4 ladder either way.
 */
export function canonicalLayerOf(sid: string, fallback?: number): number {
  const known = LAYER_BY_SID[sid]
  if (typeof known === "number") return known
  for (const [pattern, layer] of KEYWORD_LAYERS) {
    if (pattern.test(sid)) return layer
  }
  if (typeof fallback === "number" && Number.isFinite(fallback)) {
    return Math.max(0, Math.min(4, Math.round(fallback)))
  }
  return 4
}
