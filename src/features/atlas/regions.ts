/**
 * Region-first exploration — the cross-system map of the body.
 * The atlas starts from the whole body and splits it into region cards
 * (Head & Neck, Thorax, …); a region view shows ONLY that region's parts,
 * across every system.
 */
import type { Structure, SystemId } from '@/types/content'

export interface RegionDef {
  id: string
  label: string
  /** the fine-grained region tags (from the anatomy data) folded into it */
  includes: string[]
  /** silhouette highlight parts (see BodySilhouette) */
  silhouette: string[]
  blurb: string
}

export const REGIONS: RegionDef[] = [
  {
    id: 'head-neck',
    label: 'Head & Neck',
    // 'head' is the fine-grained tag carried by 50 intracranial/facial
    // structures (nervous 31, endocrine 15, digestive 4) — without it they
    // never match any region card.
    includes: ['head-neck', 'head', 'neck'],
    silhouette: ['head', 'neck'],
    blurb: 'Skull, brain, face, senses and the cervical spine.',
  },
  {
    id: 'thorax',
    label: 'Thorax',
    includes: ['thorax', 'chest'],
    silhouette: ['chest'],
    blurb: 'Heart, great vessels, lungs and the rib cage around them.',
  },
  {
    id: 'abdomen',
    label: 'Abdomen',
    // 'abdomen-pelvis' carries the ileum and the ileocecal valve — the
    // distal bowel spans the abdominal floor into the right iliac fossa
    // (the final region-coverage audit caught them unreachable in any card)
    includes: ['abdomen', 'abdomen-pelvis'],
    silhouette: ['abdomen'],
    blurb: 'Digestive organs, kidneys and the great abdominal vessels.',
  },
  {
    id: 'pelvis',
    label: 'Pelvis',
    includes: ['pelvis'],
    silhouette: ['pelvis'],
    blurb: 'Pelvic girdle, bladder, reproductive organs and floor.',
  },
  {
    id: 'back',
    label: 'Back & Trunk',
    includes: ['back', 'trunk'],
    silhouette: ['back'],
    blurb: 'Spine, deep back muscles and the trunk wall.',
  },
  {
    id: 'upper-limb',
    label: 'Upper Limb',
    // 'fingertips' carries the Meissner corpuscles — the tactile end organs
    // of the finger pads (the final region-coverage audit)
    includes: ['upper-limb', 'shoulder', 'upper-arm', 'forearm', 'hand', 'fingertips'],
    silhouette: ['armL', 'armR'],
    blurb: 'Shoulder girdle, arm, forearm and hand.',
  },
  {
    id: 'lower-limb',
    label: 'Lower Limb',
    includes: ['lower-limb', 'hip', 'thigh', 'knee', 'leg', 'foot'],
    silhouette: ['legL', 'legR'],
    blurb: 'Hip, thigh, leg and foot — the weight-bearing limb.',
  },
  {
    id: 'whole-body',
    label: 'Whole body',
    // the spanning surface tags fold here (the final region-coverage
    // audit): 'hands-feet' — the stratum lucidum of thick palm-and-sole
    // skin; 'axilla-groin' — the apocrine glands of the axillary and
    // inguinal regions. Both genuinely span the limb cards, so the
    // cross-system "Whole body" card is their one honest home.
    includes: ['whole-body', 'hands-feet', 'axilla-groin'],
    silhouette: ['head', 'chest', 'abdomen', 'pelvis', 'armL', 'armR', 'legL', 'legR'],
    blurb: 'Structures that span regions — skin, marrow, the trunk wall.',
  },
]

export interface RegionEntry {
  structure: Structure
  system: SystemId
}

/** Group loaded structures by the coarse region cards. */
export function byRegion(entries: RegionEntry[]): Map<string, RegionEntry[]> {
  const map = new Map<string, RegionEntry[]>()
  for (const r of REGIONS) map.set(r.id, [])
  for (const e of entries) {
    const region = REGIONS.find((r) => r.includes.includes(e.structure.region))
    if (region) map.get(region.id)!.push(e)
  }
  for (const list of map.values()) list.sort((a, b) => a.structure.name.en.localeCompare(b.structure.name.en))
  return map
}

