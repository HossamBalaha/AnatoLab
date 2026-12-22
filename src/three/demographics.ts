import { ancestorSidsOf } from "./partGroups"

/**
 * demographics.ts — illustrative pediatric proportional scaling (DEMO-3D).
 *
 * The profile numbers encode general pediatric proportion knowledge (a
 * school-age child is roughly three-quarters of adult stature with a
 * relatively larger head; an infant roughly half adult stature with a head
 * approaching a quarter of body length and open fontanelles). They are
 * ILLUSTRATIVE teaching proportions, not patient-specific growth data — the
 * UI surfaces exactly that framing. Pure data + classifiers: the SceneManager
 * consumes the spec and rescales the live scene; tests assert the numbers.
 */

/** The three proportion profiles the atlas stages. */
export type DemographicProfile = "adult" | "child" | "infant"

/** One profile's proportion spec. */
export interface DemographicSpec {
  /** uniform whole-body scale relative to the adult atlas (head included) */
  bodyScale: number
  /** extra head-region scale relative to the scaled body */
  headScale: number
  /** limb proportion factor (surfaced for UI/tests — the rescale pass applies
   *  the uniform body scale and the head-region emphasis) */
  limbScale: number
  /** relative chest width factor (illustrative profile data) */
  chestRatio: number
  /** true while the cranial fontanelles are still open (infant) */
  fontanelle: boolean
  /** a stable English descriptor for consoles and tests (the UI translates) */
  label: string
}

/** The spec of each profile — deterministic, memoized by construction. */
export function DemographicSpecOf(profile: DemographicProfile): DemographicSpec {
  if (profile === "child") {
    // a school-age child (~7 y): ~72% of adult stature, a head ~22% larger
    // relative to the body, limbs close to adult proportion
    return {
      bodyScale: 0.72,
      headScale: 1.22,
      limbScale: 0.95,
      chestRatio: 0.92,
      fontanelle: false,
      label: "Child (~7 years) proportions",
    }
  }
  if (profile === "infant") {
    // an infant: ~52% of adult stature, a head ~60% larger relative to the
    // body, fontanelles still open — the profile data the UI can annotate
    return {
      bodyScale: 0.52,
      headScale: 1.6,
      limbScale: 0.85,
      chestRatio: 0.86,
      fontanelle: true,
      label: "Infant proportions",
    }
  }
  return {
    bodyScale: 1,
    headScale: 1,
    limbScale: 1,
    chestRatio: 1,
    fontanelle: false,
    label: "Adult proportions",
  }
}

/** The sid tokens that mark a head-region structure — the canonical teaching
 *  vocabulary of the atlas sids (skull, cranium, brain, face, mandible) plus
 *  the closely-bound neighbors the head anchor must carry along (cerebellum,
 *  eyes, ears, nasal structures, teeth, tongue) and the individual skull
 *  bones the real-mesh body and the skeletal page ship (frontal, temporal,
 *  occipital, zygomatic, maxilla, sphenoid, ethmoid, vomer, palatine,
 *  lacrimal, hyoid — the per-bone sids, since no single "skull" mesh exists
 *  there; every one of these tokens resolves to head-region content only).
 *  Whole-token matching keeps look-alike substrings ("surface" vs "face",
 *  "femoral") out of the set. */
const HEAD_SID_TOKENS = new Set([
  "skull", "cranium", "cranial", "brain", "brainstem", "face", "facial", "mandible",
  "cerebellum", "cerebrum", "cerebral", "eye", "eyes", "ear", "ears", "nasal", "nose",
  "teeth", "tooth", "tongue", "mouth", "salivary", "parotid", "pituitary",
  "hypothalamus", "thalamus", "olfactory",
  "frontal", "temporal", "occipital", "zygomatic", "maxilla", "sphenoid", "ethmoid",
  "vomer", "palatine", "lacrimal", "hyoid",
])

/** Whole sids that are head-region even though their bare token collides with
 *  body-region structures: "parietal" is the cranium's roof bone, but the
 *  same token rides "parietal-pleura" (thoracic) and "parietal-cells"
 *  (gastric) — those must stay body-region, so the bone matches by its
 *  EXACT sid, never by token. */
const HEAD_WHOLE_SIDS = new Set(["parietal"])

/** True when a structure belongs to the head region: one of its own sid tokens
 *  matches the head vocabulary, or it resolves through the part-of graph into
 *  a head structure (the eye's lens, the brain's lobes, the scalp around the
 *  skull) — the partGroups data drives the relation, untouched. */
export function IsHeadRegionSid(sid: string): boolean {
  if (HEAD_WHOLE_SIDS.has(sid)) return true
  for (const token of sid.split("-")) {
    if (HEAD_SID_TOKENS.has(token)) return true
  }
  for (const ancestor of ancestorSidsOf(sid)) {
    for (const token of ancestor.split("-")) {
      if (HEAD_SID_TOKENS.has(token)) return true
    }
  }
  return false
}
