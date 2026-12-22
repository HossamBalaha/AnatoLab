/**
 * ankiOcclusion.ts — the pure geometry + media helpers of the flashcard
 * image-occlusion mode (no DOM, no React — fully unit-testable).
 *
 * The occlusion model: the diagram's hotspot pins (percent centres from
 * the manifest) are widened into honest region boxes, occluder rectangles
 * are percent-space boxes the student draws, and a structure is "under the
 * occluder" when the two boxes intersect. The Anki export renders those
 * same occluders as an absolutely-positioned SVG overlay over the shipped
 * media file, so the exported card behaves exactly like the in-app one.
 */

/** One drawn occluder — percent-space (0..100) box over the diagram. */
export interface OccluderRect {
  /** left edge, percent of the image box width. */
  x: number
  /** top edge, percent of the image box height. */
  y: number
  /** width, percent. */
  w: number
  /** height, percent. */
  h: number
  /** fill opacity 0..100 (default 100 = solid). */
  pct?: number
}

/** A diagram region widened from a hotspot pin (percent space). */
export interface RegionBox {
  /** the atlas structure id (null for decorative pins without one). */
  sid: string | null
  /** the human hotspot label. */
  label: string
  x: number
  y: number
  w: number
  h: number
}

/** A percent-space rectangle (occluder or region). */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The default region size around a hotspot centre, in percent. */
export const REGION_W_PCT = 14
export const REGION_H_PCT = 12

/** Clamp a number into 0..100. */
function clamp100(n: number): number {
  return Math.max(0, Math.min(100, n))
}

/** Widen hotspot centre-pins into honest region boxes (percent space). */
export function RegionsFromHotspots(
  hotspots: { x: number; y: number; label: string; sid?: string }[],
  w = REGION_W_PCT,
  h = REGION_H_PCT,
): RegionBox[] {
  return hotspots.map((hs) => ({
    sid: hs.sid ?? null,
    label: hs.label,
    x: clamp100(hs.x - w / 2),
    y: clamp100(hs.y - h / 2),
    w,
    h,
  }))
}

/** Whether two percent-space rectangles overlap (touching edges do not). */
export function RectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** The structure ids whose regions lie under the occluder rectangle —
 *  duplicate sids (one structure pinned twice) resolve once. */
export function OccludedStructs(rect: Rect, regions: RegionBox[]): string[] {
  const out: string[] = []
  for (const region of regions) {
    if (region.sid == null) continue
    if (RectsIntersect(rect, region) && !out.includes(region.sid)) out.push(region.sid)
  }
  return out
}

/** The structure labels whose regions lie under the occluder rectangle —
 *  kept in the manifest's own order, for reveal cards and exports. */
export function OccludedLabels(rect: Rect, regions: RegionBox[]): string[] {
  return regions.filter((r) => r.sid != null && RectsIntersect(rect, r)).map((r) => r.label)
}

/** Render the occluders as an SVG overlay string — the same markup the
 *  in-app preview and the exported Anki note use. The SVG spans the whole
 *  image box (viewBox 0 0 100 100, preserveAspectRatio none) so percent
 *  coordinates map straight onto the artwork. */
export function OccluderOverlaySvg(occluders: OccluderRect[], fill = "#101418"): string {
  const rects = occluders
    .map((o) => {
      const opacity = o.pct == null ? 1 : Math.max(0, Math.min(100, o.pct)) / 100
      return (
        `  <rect x="${round2(o.x)}" y="${round2(o.y)}" width="${round2(o.w)}" height="${round2(o.h)}" ` +
        `fill="${fill}" fill-opacity="${round2(opacity)}" stroke="${fill}" stroke-width="0.4" />`
      )
    })
    .join("\n")
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">` +
    (rects.length > 0 ? `\n${rects}\n` : "") +
    `</svg>`
  )
}

/** Round to 2 decimals for stable generated markup. */
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/** The media filename for one exported image (Anki-safe, no slashes). */
export function MediaFileName(index: number, ext: "svg" | "png"): string {
  return `anatolab-occl-${index}.${ext}`
}

/** The apkg media manifest — a JSON map of zip entry → media filename. */
export function BuildMediaManifest(names: string[]): string {
  const map: Record<string, string> = {}
  names.forEach((name, i) => {
    map[String(i)] = name
  })
  return JSON.stringify(map)
}

/** The exported occlusion card — one Anki note with its image bytes. */
export interface OcclusionCard {
  /** stable id (becomes the note guid seed). */
  id: string
  /** the artwork bytes shipped as the note's media file. */
  imageBytes: Uint8Array
  /** the artwork's file extension. */
  imageExt: "svg" | "png"
  /** the occluder rectangles drawn over the artwork (percent space). */
  occluders: OccluderRect[]
  /** the expected answer (the structure under the occluder). */
  answer: string
  /** Anki tags. */
  tags: string[]
}

// ——— base64 (pure, environment-free — no atob/Buffer dependency) ————————

/** The base64 alphabet. */
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

/** Decode base64 to bytes without atob/Buffer (works in node and browser). */
export function base64ToBytes(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, "")
  // 4 base64 chars → 3 bytes; the padding is reconstructed from the length
  const len = clean.replace(/=+$/, "").length
  const byteLen = Math.floor((len * 3) / 4)
  const out = new Uint8Array(byteLen)
  let acc = 0
  let bits = 0
  let byteIdx = 0
  for (const ch of clean) {
    const v = B64.indexOf(ch)
    if (v < 0) continue
    acc = (acc << 6) | v
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out[byteIdx++] = (acc >> bits) & 0xff
    }
  }
  return out
}

/** Convert a data URL (e.g. a 3D screenshot) into raw bytes. */
export function DataUrlToBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(",")
  if (!dataUrl.startsWith("data:") || comma < 0) return new Uint8Array(0)
  const meta = dataUrl.slice(5, comma)
  let payload = dataUrl.slice(comma + 1)
  if (!meta.includes("base64")) {
    // RFC 2397 non-base64 payloads ride URL-encoded — decode when possible,
    // fall back to the raw text when the caller already decoded it
    try {
      payload = decodeURIComponent(payload)
    } catch {
      /* keep the raw payload */
    }
    return new TextEncoder().encode(payload)
  }
  return base64ToBytes(payload)
}
