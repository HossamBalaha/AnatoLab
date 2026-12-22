import { asset, contentUrl, isSystemId, type SystemId } from '@/lib/utils'
import type { FigureMeta } from '@/components/common/FigureViewer'
import type { HistologySlide } from '@/components/common/HistologyViewer'
import type { ComparativeFile } from '@/features/atlas/ComparativePanel'
import type { SurgicalGuidesFile } from '@/features/atlas/components/SurgicalGuidesPanel'
import { ageAllowsSensitive, useAgeGateStore } from '@/stores/ageGate'
import type { AnatomyFile, PhysiologyFile, QuizFile, Structure, SystemBundle } from '@/types/content'
import { applyAnatomyDictionary, applyHistologyDictionary, applyPhysiologyDictionary, registerContentApplier, warmContentDictionary, type ContentDictionary } from '@/i18n/content'

/** In-memory caches — content is static per build. */
// content is cached per system id; the quiz-only 'general' deck joins the
// same cache under its plain string key
const bundles = new Map<string, SystemBundle>()
const physio = new Map<string, PhysiologyFile>()
// anatomy files cached on their own — the whole-body atlas sweep loads ONLY
// the anatomy JSONs (the explorer tree needs structures, not quiz decks),
// and a later loadSystem() reuses this cache instead of re-fetching
const anatomyFiles = new Map<string, AnatomyFile>()

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`content fetch failed: ${url} (${res.status})`)
  return (await res.json()) as T
}

// the content-translation applier (I18N-CONTENT): on a language switch the
// i18n layer restores every English original, resolves the new dictionary
// and calls this — re-merging it over the cached anatomy files, the cached
// histology titles (HIST-I18N) and dropping the search index so the next
// search rebuilds with the new names
registerContentApplier((dict: ContentDictionary | null) => {
  if (dict == null) {
    // back to English (or no dictionary): the restore already ran — the
    // search index must still rebuild over the English names
    searchIndex = null
    return
  }
  for (const file of anatomyFiles.values()) applyAnatomyDictionary(file, dict)
  for (const bundle of bundles.values()) applyAnatomyDictionary(bundle.anatomy, dict)
  // HIST-I18N: the cached slide list re-titles (and re-stains) in the
  // active language too
  if (histologySlidesCache != null) applyHistologyDictionary(histologySlidesCache, dict)
  // PHYS-I18N: the cached lab files re-title, re-summarize and re-label
  // their params/steps in the active language
  for (const file of physio.values()) applyPhysiologyDictionary(file as unknown as Parameters<typeof applyPhysiologyDictionary>[0], dict)
  searchIndex = null
})

/** Load ONLY a system's anatomy file (cached) — the whole-body atlas sweep's
 *  content fetch. The sweep needs the structures for the explorer tree and
 *  the region cards; pulling the quiz decks too (another ~5 MB across eleven
 *  systems) tripled the cold-cache wait before the workspace could appear.
 *  loadSystem() shares this cache, so a later full load only fetches the
 *  quiz. Throws on a failed fetch — callers decide how to degrade. */
export async function loadAnatomyOnly(system: string): Promise<AnatomyFile> {
  if (!isSystemId(system)) {
    throw new Error(`not a system: ${system}`)
  }
  const cachedAnatomy = anatomyFiles.get(system)
  if (cachedAnatomy) return cachedAnatomy
  const anatomy = await getJson<AnatomyFile>(contentUrl('anatomy', system))
  // I18N-CONTENT: merge the active language's dictionary over the fresh
  // file (English originals ride in the restore registry) so every name
  // and Latin reads in the study language wherever the app touches them
  const dict = await warmContentDictionary()
  if (dict != null) applyAnatomyDictionary(anatomy, dict)
  anatomyFiles.set(system, anatomy)
  return anatomy
}

export async function loadSystem(system: string): Promise<SystemBundle | null> {
  // the 'general' deck is quiz-only: cross-cutting science without an anatomy file
  if (system === 'general') {
    const cached = bundles.get('general')
    if (cached) return cached
    const quiz = await getJson<QuizFile>(contentUrl('quizzes', 'general')).catch(
      () => ({ system: 'general', mcq: [] }) as unknown as QuizFile,
    )
    const bundle: SystemBundle = {
      system: 'general',
      anatomy: { system: 'general', structures: [] } as unknown as AnatomyFile,
      quiz,
    } as unknown as SystemBundle
    bundles.set('general', bundle)
    return bundle
  }
  if (!isSystemId(system)) return null
  const cached = bundles.get(system)
  if (cached) return cached
  // the anatomy rides the shared anatomy-only cache (the atlas body sweep
  // may already have landed it) — only the quiz is a fresh fetch
  const [anatomy, quiz] = await Promise.all([
    loadAnatomyOnly(system),
    getJson<QuizFile>(contentUrl('quizzes', system)).catch(() => ({ system, mcq: [] } as QuizFile)),
  ])
  const bundle: SystemBundle = { system, anatomy, quiz }
  bundles.set(system, bundle)
  return bundle
}

export async function loadPhysio(topic: string): Promise<PhysiologyFile | null> {
  const cached = physio.get(topic)
  if (cached) return cached
  const file = await getJson<PhysiologyFile>(contentUrl('physiology', topic)).catch(() => null)
  if (file) {
    // PHYS-I18N: a fresh lab file merges the ACTIVE language's dictionary
    // before it resolves, so even the very first load reads localized
    const dict = await warmContentDictionary()
    if (dict != null) applyPhysiologyDictionary(file as unknown as Parameters<typeof applyPhysiologyDictionary>[0], dict)
    physio.set(topic, file)
  }
  return file
}

/** Global search index across all systems (built once, on demand). */
export interface SearchRow {
  sid: string
  system: SystemId
  name: string
  latin: string
  summary: string
}
let searchIndex: SearchRow[] | null = null

export async function ensureSearchIndex(): Promise<SearchRow[]> {
  if (searchIndex) return searchIndex
  const all: SearchRow[] = []
  const systems = await Promise.all(
    (
      [
        'skeletal',
        'muscular',
        'cardiovascular',
        'urinary',
        'respiratory',
        'nervous',
        'digestive',
        'endocrine',
        'lymphatic',
        'integumentary',
        'reproductive',
      ] as SystemId[]
    ).map((s) => loadSystem(s).catch(() => null)),
  )
  for (const b of systems) {
    if (!b) continue
    for (const s of b.anatomy.structures) {
      all.push({ sid: s.id, system: b.system, name: s.name.en, latin: s.latin.en, summary: s.summary.en })
    }
  }
  searchIndex = all
  return all
}

export function findStructure(system: SystemId, sid: string): Structure | null {
  const b = bundles.get(system)
  return b?.anatomy.structures.find((s) => s.id === sid) ?? null
}

export function structureByIdGlobal(sid: string): { system: SystemId; structure: Structure } | null {
  // the full bundles first — they carry the same anatomy plus their quiz
  for (const b of bundles.values()) {
    const structure = b.anatomy.structures.find((s) => s.id === sid)
    if (structure) return { system: b.system, structure }
  }
  // then the anatomy-only cache — the whole-body atlas sweep lands every
  // system's anatomy here before any quiz loads, and name resolution (the
  // selection labels, the search palette) must not fall back to raw sids
  // just because the quiz decks have not been fetched yet
  for (const a of anatomyFiles.values()) {
    const structure = a.structures.find((s) => s.id === sid)
    if (structure) return { system: a.system as SystemId, structure }
  }
  return null
}

/* ——— the histology slide library (HST-01) ——— */

/** Module-level promise cache for data/histology.json — the virtual-microscopy
 *  plates the deepRef microanatomy cards open. Success cached forever; a
 *  failed attempt clears itself so a retry fetches again. */
let histologyCache: Promise<HistologySlide[] | null> | null = null

/** The RESOLVED slide list — the language-switch applier re-merges the
 *  active dictionary over these cached objects (HIST-I18N); null while the
 *  first fetch is still in flight or after a failed attempt. */
let histologySlidesCache: HistologySlide[] | null = null

/** Load the histology slide library through the ONE shared cached fetch —
 *  resolves to the slide list, or null when the manifest cannot be fetched
 *  (the deepRef cards degrade to their text-only reading). HIST-I18N: a
 *  fresh list merges the ACTIVE language's dictionary before it resolves,
 *  so even the very first load reads localized titles. */
export function loadHistology(): Promise<HistologySlide[] | null> {
  if (histologyCache == null) {
    const attempt: Promise<HistologySlide[] | null> = fetch(asset('data/histology.json')).then(
      (r) => {
        if (!r.ok) throw new Error(`histology fetch failed: ${r.status}`)
        return r.json() as Promise<{ slides?: HistologySlide[] }>
      },
    )
      .then((m) => m.slides ?? [])
      .then(async (list) => {
        // HIST-I18N: merge the active dictionary over the fresh titles
        const dict = await warmContentDictionary()
        if (dict != null) applyHistologyDictionary(list, dict)
        return list
      })
      .catch(() => null)
    void attempt.then((list) => {
      if (list == null) {
        histologyCache = null
        histologySlidesCache = null
      } else {
        histologySlidesCache = list
      }
    })
    histologyCache = attempt
  }
  return histologyCache
}

/** The slide(s) a structure's deepRef microanatomy card opens — matched by
 *  the slide's structure anchors (an atlas sid), age-gated exactly like the
 *  atlas plates (the reproductive slides stay behind the 18+ threshold). */
export async function slidesForStructure(sid: string): Promise<HistologySlide[]> {
  const adult = ageAllowsSensitive(useAgeGateStore.getState().age)
  const all = await loadHistology()
  if (all == null) return []
  return all.filter((s) => s.structures.includes(sid) && (adult || !s.ageSensitive))
}

/* ——— the content-depth study files (authored public/data sets) ——— */

/** Module-level promise cache for data/comparative-anatomy.json — the
 *  authored human-vs-canine/feline/porcine summaries the atlas comparative
 *  panel reads. Success cached forever; a failed attempt clears itself so
 *  a retry fetches again (the panel's honest retry card). */
let comparativeCache: Promise<ComparativeFile | null> | null = null

/** Load the comparative-anatomy file through the ONE shared cached fetch —
 *  resolves to the file, or null when it cannot be fetched (the comparative
 *  panel degrades to its retry card). */
export function loadComparative(): Promise<ComparativeFile | null> {
  if (comparativeCache == null) {
    const attempt: Promise<ComparativeFile | null> = fetch(asset('data/comparative-anatomy.json')).then(
      (r) => {
        if (!r.ok) throw new Error(`comparative fetch failed: ${r.status}`)
        return r.json() as Promise<ComparativeFile>
      },
    ).catch(() => null)
    // a failed attempt must not poison the cache — clear it once it settles
    void attempt.then((file) => {
      if (file == null) comparativeCache = null
    })
    comparativeCache = attempt
  }
  return comparativeCache
}

/** Module-level promise cache for data/surgical-guides.json — the authored
 *  step-by-step procedure walk-throughs the surgical panel steps through. */
let surgicalCache: Promise<SurgicalGuidesFile | null> | null = null

/** Load the surgical-guides file through the ONE shared cached fetch —
 *  resolves to the file, or null when it cannot be fetched (the panel
 *  degrades to its retry card). */
export function loadSurgicalGuides(): Promise<SurgicalGuidesFile | null> {
  if (surgicalCache == null) {
    const attempt: Promise<SurgicalGuidesFile | null> = fetch(asset('data/surgical-guides.json')).then(
      (r) => {
        if (!r.ok) throw new Error(`surgical guides fetch failed: ${r.status}`)
        return r.json() as Promise<SurgicalGuidesFile>
      },
    ).catch(() => null)
    // a failed attempt must not poison the cache — clear it once it settles
    void attempt.then((file) => {
      if (file == null) surgicalCache = null
    })
    surgicalCache = attempt
  }
  return surgicalCache
}


/* ——— the real-figures manifest (DATA-08) ——— */

/** Module-level promise cache for data/figures.json — ONE fetch shared by the
 *  atlas page (tab badge + WebGL fallback figure) and the figures pane.
 *  Success is cached forever; a failed attempt clears the cache so the next
 *  caller (e.g. the figures pane's retry) fetches again. */
let figuresCache: Promise<FigureMeta[] | null> | null = null

/** Load the real-figures manifest through the ONE shared cached fetch —
 *  resolves to the figure list, or null when the manifest cannot be fetched
 *  (both call sites degrade gracefully and share this failure state). */
export function loadFigures(): Promise<FigureMeta[] | null> {
  if (figuresCache == null) {
    // Mirror the loadModelManifest pattern: cache the in-flight promise so
    // concurrent callers share one request.
    const attempt: Promise<FigureMeta[] | null> = fetch(asset('data/figures.json')).then(
      (r) => {
        if (!r.ok) throw new Error(`figures fetch failed: ${r.status}`)
        return r.json() as Promise<{ figures?: FigureMeta[] }>
      },
    )
      .then((m) => m.figures ?? [])
      .catch(() => null)
    // A failed attempt must not poison the cache — clear it once it settles
    // so the next loadFigures() call retries the fetch.
    void attempt.then((list) => {
      if (list == null) {
        figuresCache = null
      }
    })
    figuresCache = attempt
  }
  return figuresCache
}
