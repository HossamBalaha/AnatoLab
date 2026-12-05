import { asset } from "@/lib/utils"
import { ageAllowsSensitive, isAgeSensitiveDiagram, useAgeGateStore } from "@/stores/ageGate"

/**
 * diagrams.ts — the real-diagram manifest loader and resolver.
 *
 * Every 2D anatomical diagram in the atlas now resolves through
 * `public/data/diagrams.json`: a catalog of 62 openly-licensed, medically
 * accurate illustrations (Blausen Medical Gallery, Gray's Anatomy 1918,
 * OpenStax, NIH/NCI, Servier Medical Art, Cancer Research UK) with full
 * per-image attribution, hotspot regions and structure mapping.
 *
 * Resolution order for any diagram reference (specific beats generic):
 *   1. structure id  (structureMap) — the most specific real image
 *   2. legacy key    (keyAliases)   — old custom-SVG keys upgrade to real images
 *   3. raw diagram id               — a direct real-diagram id
 *   4. system id     (systemMap)    — the system's default real image
 *      (sex-aware for the reproductive system: the male body model shows
 *      the male diagram, female/both keep the female default)
 *   5. null → the caller falls back to the remaining physiology process
 *      schematics (`public/assets/diagrams/*.svg`), which are interactive
 *      teaching charts rather than anatomical illustrations.
 *
 * The legacy key outranks the system default on purpose: a structure that
 * carries its own diagram key (e.g. every bone-microanatomy structure keyed
 * "bone-histology") must show ITS illustration, never the system-wide one.
 */

export interface DiagramHotspot {
  /** center of the region, percent from the left edge of the image */
  x: number
  /** center of the region, percent from the top edge of the image */
  y: number
  /** human label shown on the pin */
  label: string
  /** atlas structure id — clicking the pin selects this structure */
  sid?: string
}

export interface RealDiagram {
  id: string
  file: string
  /** remote Wikimedia Commons hotlink URL (Special:FilePath) — preferred source. */
  url?: string
  title: string
  system: string
  credit: string
  license: string
  sourceName: string
  sourceUrl: string
  sourceTitle?: string
  width: number
  height: number
  hotspots?: DiagramHotspot[]
}

interface DiagramManifest {
  diagrams: RealDiagram[]
  structureMap: Record<string, string>
  systemMap: Record<string, string>
  keyAliases: Record<string, string>
}

let manifest: DiagramManifest | null = null
let manifestPromise: Promise<DiagramManifest | null> | null = null
let manifestFailed = false

/** Whether the last manifest fetch ended in a hard (retryable) failure. */
export function diagramManifestFailed(): boolean {
  return manifestFailed
}

/** Load (once) and cache the diagram manifest. */
export function loadDiagramManifest(): Promise<DiagramManifest | null> {
  if (manifest) return Promise.resolve(manifest)
  if (manifestPromise) return manifestPromise
  manifestFailed = false
  manifestPromise = fetch(asset("data/diagrams.json"))
    .then((r) => r.json() as Promise<DiagramManifest>)
    .then((m) => {
      manifest = m
      return m
    })
    .catch(() => {
      // A failed fetch resets the cache so a retry can genuinely re-fetch.
      manifestPromise = null
      manifestFailed = true
      return null
    })
  return manifestPromise
}

/** Synchronous manifest access (null until loaded). */
export function diagramManifest(): DiagramManifest | null {
  return manifest
}

function byId(id: string): RealDiagram | null {
  // the age-sensitive plates (the breast and the reproductive system images)
  // never resolve under a non-adult confirmed age — the content threshold
  // hides these regions in EVERY 2D view, not just the 3D ones
  if (isAgeSensitiveDiagram(id) && !ageAllowsSensitive(useAgeGateStore.getState().age)) {
    return null
  }
  return manifest?.diagrams.find((d) => d.id === id) ?? null
}

/**
 * Resolve the best real diagram for an atlas structure: the structure's own
 * mapping, then the legacy diagram key it carries in the content database
 * (alias first, then a raw real-diagram id — specific beats generic), then
 * the system default (sex-aware for the reproductive system — the male body
 * model shows the male diagram, female/both keep the female default).
 */
export function resolveDiagramFor(opts: {
  sid?: string | null
  system?: string | null
  legacyKey?: string | null
  /** body-model selection — steers the reproductive system default. */
  sex?: "both" | "female" | "male"
}): RealDiagram | null {
  const m = manifest
  if (!m) return null
  if (opts.sid && m.structureMap[opts.sid]) {
    const hit = byId(m.structureMap[opts.sid]!)
    if (hit) return hit
  }
  // the structure's own legacy key beats the system-wide default — the
  // twelve bone-microanatomy structures keyed "bone-histology" show their
  // histology plate instead of the whole-skeleton system image
  if (opts.legacyKey) {
    const alias = m.keyAliases[opts.legacyKey]
    if (alias) {
      const hit = byId(alias)
      if (hit) return hit
    }
    const direct = byId(opts.legacyKey)
    if (direct) return direct
  }
  // sex-aware system default: the male body model tries the male
  // reproductive diagram first (female/both already match the systemMap).
  if (opts.system === "reproductive" && opts.sex === "male") {
    const male = byId("repro-male")
    if (male) return male
  }
  if (opts.system && m.systemMap[opts.system]) {
    const hit = byId(m.systemMap[opts.system]!)
    if (hit) return hit
  }
  return null
}

/**
 * Resolve a bare diagram key (used by the physiology labs and quiz pages):
 * legacy keys upgrade to real images, direct real ids resolve, everything
 * else (the interactive physiology process charts) returns null so the
 * caller keeps its SVG pipeline.
 */
export function resolveDiagramKey(key: string): RealDiagram | null {
  const m = manifest
  if (!m) return null
  const alias = m.keyAliases[key]
  if (alias) {
    const hit = byId(alias)
    if (hit) return hit
  }
  return byId(key)
}

/** The artwork URL — the remote Commons hotlink (IMG-HL: the plates load
 *  straight from their original website; nothing is bundled in the repo).
 *  The local asset path only ever serves a manifest entry that carries no
 *  hotlink at all. */
export function diagramFileUrl(d: RealDiagram): string {
  return d.url ?? asset(d.file)
}

/** The manifest's own file path as a URL — kept for provenance display and
 *  the rare no-hotlink entry only: the real plates are never stored in the
 *  repo, so this is NOT a fallback the app serves for a dead remote (the
 *  stages' retry cards own that failure instead). */
export function localDiagramFileUrl(d: RealDiagram): string {
  return asset(d.file)
}

/** All real diagrams tagged for a system (the Real Figures-style gallery) —
 *  the age-sensitive plates leave the list under a non-adult age. */
export function diagramsForSystem(system: string): RealDiagram[] {
  const adult = ageAllowsSensitive(useAgeGateStore.getState().age)
  return (
    manifest?.diagrams.filter((d) => d.system === system && (adult || !isAgeSensitiveDiagram(d.id))) ?? []
  )
}
