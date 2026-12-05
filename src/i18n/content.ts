import i18n, { registerContentWarmer } from '@/i18n'
import { asset } from '@/lib/utils'
import type { AnatomyFile } from '@/types/content'

/**
 * content.ts — the content translation layer (I18N-CONTENT).
 *
 * The content JSONs (anatomy, quizzes, physiology) are i18n-shaped: every
 * human-readable field is `{ en: "…" }`, and hundreds of components read
 * `field.en` directly. Instead of rewriting every call site, this layer
 * MERGES the per-language dictionaries into the loaded objects at fetch
 * time: for every translated key the object's `.en` slot receives the
 * translation (the English original is remembered in a registry), so all
 * existing readers — labels, search index, exports, speech — see the
 * active language with zero component changes and per-key English
 * fallback for anything the dictionary does not carry.
 *
 * Language switches are fully reversible: the registry restores every
 * original before the new dictionary applies, and the anatomy caches +
 * search index rebuild through `relocalizeAnatomy()`.
 *
 * Dictionary scope (honest, stated in the Docs page): the interface ships
 * complete in all 14 languages (src/locales); the content dictionaries
 * carry the atlas surface — structure names and Latin names — PLUS the
 * physiology labs (titles, summaries, parameter/step labels, scenario
 * names) and the histology slides (titles, stains, magnification notes)
 * for the 12 core languages and Arabic, loaded lazily from
 * public/data/i18n/<lang>/anatomy.json only when that language is active.
 * Content outside the dictionaries (quiz stems, case copy) reads English —
 * the merge layer accepts wider dictionaries with no code change.
 */

/** The dictionary shape — "system:sid:field" → the translated string. */
export type ContentDictionary = Record<string, string>

/** One remembered original (object, field) pair for the restore pass. */
interface RestoreSlot {
  obj: Record<string, string>
  field: string
  original: string
}

// the per-language dictionaries, fetched once and cached for the session
const dictionaries = new Map<string, ContentDictionary | null>()
// every mutated (object, field) with its English original — the restore registry
const restoreRegistry: RestoreSlot[] = []

/** The active content language ('en' until i18n says otherwise). */
function contentLanguage(): string {
  const lang = i18n.language ?? 'en'
  // i18next can report 'es-AR' style tags — the dictionary dirs use the base
  return lang.split('-')[0] ?? 'en'
}

/** Fetch (and cache) a language's anatomy dictionary — null when absent. */
async function ensureAnatomyDictionary(lang: string): Promise<ContentDictionary | null> {
  if (dictionaries.has(lang)) return dictionaries.get(lang) ?? null
  const attempt = fetch(asset(`data/i18n/${lang}/anatomy.json`))
    .then((r) => {
      if (!r.ok) throw new Error(`anatomy dictionary fetch failed (${r.status})`)
      return r.json() as Promise<ContentDictionary>
    })
    .catch(() => null)
  // a failed fetch caches null so the session never retries per structure
  void attempt.then((d) => {
    dictionaries.set(lang, d)
    // SYNC-SWITCH: remember the SETTLED VALUE so the languageChanged
    // handler below can apply the appliers SYNCHRONOUSLY when the
    // dictionary was already warmed (the setLanguage path warms BEFORE
    // it flips the language) — the React re-render that follows the
    // language flip then reads already-merged content, never a frame of
    // stale-English leftovers
    settledDictionaries.set(lang, d)
  })
  dictionaries.set(lang, await attempt)
  return dictionaries.get(lang) ?? null
}

/** The SETTLED dictionary values (lang → resolved dictionary or null) —
 *  the synchronous mirror of the promise cache above. */
const settledDictionaries = new Map<string, ContentDictionary | null>()

/** The settled dictionary for a language when one is already resolved
 *  (undefined = still in flight) — lets the language switch apply content
 *  merges in the SAME synchronous tick as the language change. */
function peekActiveDictionary(): ContentDictionary | null | undefined {
  const lang = contentLanguage()
  if (lang === 'en') return null
  return settledDictionaries.get(lang)
}

/** Load the active language's dictionary (null for English — nothing to
 *  merge, the content already IS English). */
export async function ensureActiveDictionary(): Promise<ContentDictionary | null> {
  const lang = contentLanguage()
  if (lang === 'en') return null
  return ensureAnatomyDictionary(lang)
}

/** The shape a histology slide carries wherever the library is consumed
 *  (kept structurally loose — the canonical type lives in the loader). */
interface HistologySlideLike {
  id: string
  title: string
  stain?: string
  magnification?: string
}

/** HIST-I18N: merge the dictionary's `hist:<id>:title` entries into a slide
 *  list's titles. MUTATES the cached slide objects through the same
 *  restore-registry slot machinery the anatomy names ride — a language
 *  switch restores the English originals first, then this re-merges, so
 *  every consumer (the microanatomy quiz, the atlas deepRef cards) reads
 *  the active language with zero call-site changes. */
export function applyHistologyDictionary(slides: HistologySlideLike[], dict: ContentDictionary): void {
  for (const slide of slides) {
    const titleKey = `hist:${slide.id}:title`
    if (dict[titleKey] != null) {
      mutateSlot(slide as unknown as Record<string, string>, 'title', dict[titleKey]!)
    }
    // HIST-DEEP: the stain and the magnification note ride the same
    // merge (the quiz verdicts and the deepRef cards read both)
    const stainKey = `hist:${slide.id}:stain`
    if (typeof slide.stain === 'string' && dict[stainKey] != null) {
      mutateSlot(slide as unknown as Record<string, string>, 'stain', dict[stainKey]!)
    }
    const magKey = `hist:${slide.id}:magnification`
    if (typeof slide.magnification === 'string' && dict[magKey] != null) {
      mutateSlot(slide as unknown as Record<string, string>, 'magnification', dict[magKey]!)
    }
  }
}

/** Merge a dictionary into ONE physiology lab file: the title, the
 *  summary, every parameter label, every step label and every scenario
 *  short name — the lab's whole visible surface reads in the active
 *  language through the same slot machinery the anatomy names ride. */
export function applyPhysiologyDictionary(file: PhysiologyFileLike, dict: ContentDictionary): void {
  // (the canonical PhysiologyFile's L10n fields are index-signature
  //  compatible through this structural view — the cast is local)
  const topic = file.topic
  const titleKey = `phys:${topic}:title`
  if (file.title && typeof file.title.en === 'string' && dict[titleKey] != null) {
    mutateSlot(file.title as unknown as Record<string, string>, 'en', dict[titleKey]!)
  }
  const summaryKey = `phys:${topic}:summary`
  if (file.summary && typeof file.summary.en === 'string' && dict[summaryKey] != null) {
    mutateSlot(file.summary as unknown as Record<string, string>, 'en', dict[summaryKey]!)
  }
  for (const p of file.params ?? []) {
    const key = `phys:${topic}:param:${p.id}:label`
    if (p.label && typeof p.label.en === 'string' && dict[key] != null) {
      mutateSlot(p.label as unknown as Record<string, string>, 'en', dict[key]!)
    }
  }
  for (const st of file.steps ?? []) {
    const key = `phys:${topic}:step:${st.id}:label`
    if (st.label && typeof st.label.en === 'string' && dict[key] != null) {
      mutateSlot(st.label as unknown as Record<string, string>, 'en', dict[key]!)
    }
  }
  for (const sc of file.scenarios ?? []) {
    const key = `phys:${topic}:scenario:${sc.id}:name`
    if (sc.name && typeof sc.name.en === 'string' && dict[key] != null) {
      mutateSlot(sc.name as unknown as Record<string, string>, 'en', dict[key]!)
    }
  }
}

/** The shape a physiology lab file carries wherever it is consumed (kept
 *  structurally loose — the canonical type lives in the loader). */
export interface PhysiologyFileLike {
  topic: string
  title?: { en?: string } & Record<string, unknown>
  summary?: { en?: string } & Record<string, unknown>
  params?: Array<{ id: string; label?: { en?: string } & Record<string, unknown> } & Record<string, unknown>>
  steps?: Array<{ id: string; label?: { en?: string } & Record<string, unknown> } & Record<string, unknown>>
  scenarios?: Array<{ id: string; name?: { en?: string } & Record<string, unknown> } & Record<string, unknown>>
  [key: string]: unknown
}

/** Merge a dictionary into ONE anatomy file's structures. Every hit
 *  overwrites the `.en` slot (remembering the original), so name.en and
 *  latin.en read in the active language everywhere the app touches them. */
export function applyAnatomyDictionary(file: AnatomyFile, dict: ContentDictionary): void {
  const system = file.system
  for (const s of file.structures) {
    const nameKey = `${system}:${s.id}:name`
    const latinKey = `${system}:${s.id}:latin`
    if (s.name && typeof s.name.en === 'string' && dict[nameKey] != null) {
      mutateSlot(s.name as unknown as Record<string, string>, 'en', dict[nameKey]!)
    }
    if (s.latin && typeof s.latin.en === 'string' && dict[latinKey] != null) {
      mutateSlot(s.latin as unknown as Record<string, string>, 'en', dict[latinKey]!)
    }
  }
}

/** Overwrite one (object, field) slot remembering the first original. */
function mutateSlot(obj: Record<string, string>, field: string, value: string): void {
  const existing = restoreRegistry.find((slot) => slot.obj === obj && slot.field === field)
  if (existing == null) {
    restoreRegistry.push({ obj, field, original: obj[field]! })
  }
  obj[field] = value
}

/** Restore EVERY mutated slot to its English original (the pre-pass of a
 *  language switch — the new dictionary then applies onto clean English). */
export function restoreContentOriginals(): void {
  for (const slot of restoreRegistry) {
    slot.obj[slot.field] = slot.original
  }
}

/** Preload the active dictionary into the cache (call from the content
 *  loader before the first anatomy apply). Safe to call repeatedly. */
export function warmContentDictionary(): Promise<ContentDictionary | null> {
  return ensureActiveDictionary()
}

/* ————— the language-switch choreography —————————————————————————————
 *
 * The content loader registers an applier here (its caches are its own);
 * on every i18next language change the originals restore first, the new
 * dictionary resolves, then each registered applier re-merges it over the
 * cached files and rebuilds what depends on the names (the search index). */

/** One registered cache applier (from the content loader). */
type ContentApplier = (dict: ContentDictionary | null) => void
const appliers: ContentApplier[] = []

/** Register the loader's cache applier (idempotent, keeps first binding). */
export function registerContentApplier(fn: ContentApplier): void {
  if (!appliers.includes(fn)) appliers.push(fn)
}

// the live switch: restore English, resolve the new dictionary, re-merge.
// SYNC-SWITCH (the stale-English frame fix): the UI chrome flips languages
// synchronously (i18next's languageChanged re-renders every useTranslation
// consumer in the same tick), but the content re-merge used to ride a
// promise `.then()` — one microtask later — so the re-render read the
// RESTORED ENGLISH content and the freshly-merged names only landed on
// the NEXT unrelated re-render: "many words are not translated when
// selecting another language", exactly as reported. When the dictionary
// is already settled (the setLanguage path warms it BEFORE the flip), the
// appliers now run in the SAME synchronous tick — the re-render that
// follows reads the merged content. The async fallback stays for the
// cold path (a flip nobody warmed).
void i18n.on('languageChanged', () => {
  restoreContentOriginals()
  const applyAll = (dict: ContentDictionary | null): void => {
    for (const apply of appliers) apply(dict)
  }
  const settled = peekActiveDictionary()
  if (settled !== undefined) {
    applyAll(settled)
    return
  }
  // the cold path: the merge lands a microtask later, so the page needs
  // one more render pass — a tiny window event the app shell bumps on
  // (SYNC-SWITCH's async twin)
  void ensureActiveDictionary().then((dict) => {
    applyAll(dict)
    try {
      window.dispatchEvent(new Event('al-content-relocalized'))
    } catch {
      /* a headless env without window never blocks the merge */
    }
  })
})

/*
 * The registration handshake (the I18N-WARM cycle fix): i18n/index.ts cannot
 * import this module (a static cycle — this file imports the i18n instance),
 * so it exposes registerContentWarmer and THIS module registers its own
 * dictionary warmer at evaluation time. The content loader imports this file
 * statically, so the registration always precedes any language switch.
 */
registerContentWarmer(() => warmContentDictionary())
