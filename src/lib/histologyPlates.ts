import { asset } from "@/lib/utils"

/**
 * histologyPlates.ts — the vendored offline plate pack (HISTO-PACK).
 *
 * The slide library hot-links its micrographs from their sources, which
 * keeps the licensing surface small but leaves the block-face viewer
 * dependent on the network. This pack ships twelve SCHEMATIC plates
 * authored in-repo (public/assets/plates) — original two-tone drawings with
 * labeled leader lines, no photographic content — so the block-face viewer
 * and the histology stage keep working fully offline. The vendored plates
 * are labeled for what they are: schematic illustrations beside the real
 * micrographs, never instead of them when the remote is reachable.
 *
 * The pack's licensing story: the drawings are original project artwork
 * (same license as the app's content), so vendoring them changes nothing
 * about the repository's third-party license surface.
 */

/** One vendored plate: which slide it substitutes for, and under which file. */
export interface HistologyPlate {
  /** the histology.json slide id this plate covers */
  slideId: string
  /** the in-repo file, relative to public/assets/ (the pack's root) */
  file: string
  /** what the badge says when the schematic is shown */
  labelKey: string
}

/** The shipped pack — one plate per covered slide id. */
export const PLATE_PACK: HistologyPlate[] = [
  { slideId: "hist-skin", file: "plates/hist-skin.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-compact-bone", file: "plates/hist-compact-bone.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-skeletal-muscle", file: "plates/hist-skeletal-muscle.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-blood-smear", file: "plates/hist-blood-smear.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-aorta", file: "plates/hist-aorta.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-alveolus", file: "plates/hist-alveolus.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-stomach", file: "plates/hist-stomach.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-small-intestine", file: "plates/hist-small-intestine.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-colon", file: "plates/hist-colon.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-liver", file: "plates/hist-liver.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-kidney", file: "plates/hist-kidney.svg", labelKey: "histo.platePackBadge" },
  { slideId: "hist-lymph-node", file: "plates/hist-lymph-node.svg", labelKey: "histo.platePackBadge" },
]

/** The resolved URL of one plate's file (the asset helper handles the base path). */
function plateUrl(file: string): string {
  return asset(`assets/${file}`)
}

/** The vendored plate for one slide id, or null when the pack does not cover it. */
export function PlateForSlide(slideId: string): { url: string; labelKey: string } | null {
  const plate = PLATE_PACK.find((p) => p.slideId === slideId)
  return plate ? { url: plateUrl(plate.file), labelKey: plate.labelKey } : null
}

/** Whether the pack carries a plate for one slide id. */
export function SlideHasPlate(slideId: string): boolean {
  return PLATE_PACK.some((p) => p.slideId === slideId)
}

/** The pack's coverage readout — the Data tab and the block-face header show it. */
export function PlatePackCoverage(): { covered: number; total: number } {
  return { covered: PLATE_PACK.length, total: 24 }
}
