import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '@/locales/en/ui.json'
import { pdfLatinSafe } from '@/lib/pdfText'
// the per-locale leaf counts (generated) — the honest coverage badge reads
// them instead of forcing every locale JSON into the main chunk
import leafCounts from '@/locales/leafCounts.json'

/**
 * I18N-LAZY: only English (the fallback + default) rides the main bundle —
 * the other thirteen locales load as their own ~40 KB chunks the moment
 * they're needed (boot reads the stored language before the first render,
 * the settings switch loads on demand). This keeps ~1.6 MB of translation
 * JSON out of every visitor's first paint while all 14 languages stay
 * complete and the badge stays honest.
 */
const LAZY_LOCALES: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  ar: () => import('@/locales/ar/ui.json'),
  es: () => import('@/locales/es/ui.json'),
  fr: () => import('@/locales/fr/ui.json'),
  de: () => import('@/locales/de/ui.json'),
  pt: () => import('@/locales/pt/ui.json'),
  it: () => import('@/locales/it/ui.json'),
  ru: () => import('@/locales/ru/ui.json'),
  zh: () => import('@/locales/zh/ui.json'),
  ja: () => import('@/locales/ja/ui.json'),
  ko: () => import('@/locales/ko/ui.json'),
  tr: () => import('@/locales/tr/ui.json'),
  hi: () => import('@/locales/hi/ui.json'),
  ur: () => import('@/locales/ur/ui.json'),
}

/** Loaded-locale memo — a locale's chunk loads at most once per session. */
const loaded = new Set<string>(['en'])

/**
 * UI strings live in src/locales/<lang>/ui.json (bundled) and are mirrored
 * to public/locales for future runtime language loading — the validator
 * fails the build if the mirrors drift apart. Content (anatomy/quiz/
 * physiology JSON) is itself i18n-shaped: every human-readable field is
 * { en: "…" }, so new languages can be added by shipping parallel files —
 * zero code changes (src/i18n/content.ts merges the per-language anatomy
 * dictionaries over the loaded content at fetch time).
 *
 * Languages (I18N-MAJOR + I18N-DEEP): English (default) and العربية (Arabic,
 * full RTL) ship the complete key set — and since the deep-coverage pass,
 * the twelve majors (Español, Français, Deutsch, Português, Italiano,
 * Русский, 中文, 日本語, 한국어, Türkçe, हिन्दी, اردو) ship the complete key
 * set too: the complete interface string set per language, with per-key English
 * fallback keeping any key added mid-cycle honest until its translation
 * lands. The choice persists under `al-language`; switching flips
 * <html dir="rtl"> for right-to-left scripts (Arabic, Urdu) so the whole
 * interface mirrors, while the 3D canvas and its toolbar stay LTR (the
 * `al-ltr-guard` CSS rule) — the anatomy itself never flips. Latin
 * anatomical terms inside RTL text ride in <bdi> isolation so the bidi
 * algorithm renders them correctly. Content translations: the atlas
 * structure names ride public/data/i18n/<lang>/anatomy.json, loaded lazily
 * only when that language is active (see src/i18n/content.ts).
 */

const LANG_KEY = 'al-language'

/** One interface language of the catalog. */
export interface LanguageInfo {
  id: AppLanguage
  /** the language's own name for itself, shown in the picker */
  nativeName: string
  /** the English name, for assistive fallback */
  englishName: string
  /** writing direction applied to <html dir> */
  dir: 'ltr' | 'rtl'
  /** whether this locale ships the FULL key set (true) or the core set
   *  with per-key English fallback (false) — every shipped locale is full
   *  since the I18N-DEEP pass */
  complete: boolean
}

/** The language catalog — order is the picker order (English first, then
 *  the majors by speaker base, RTL scripts flagged). */
/** The catalog rows — `complete` is computed from the ACTUAL bundled key
 *  sets (every English leaf present) so the picker's coverage badge is
 *  always honest: it flips to true on its own the moment a locale's
 *  deep-coverage translation carries every key. */
const CATALOG: Array<Omit<LanguageInfo, 'complete'>> = [
  { id: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr' },
  { id: 'ar', nativeName: 'العربية', englishName: 'Arabic', dir: 'rtl' },
  { id: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr' },
  { id: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr' },
  { id: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr' },
  { id: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr' },
  { id: 'it', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr' },
  { id: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr' },
  { id: 'zh', nativeName: '中文', englishName: 'Chinese (Simplified)', dir: 'ltr' },
  { id: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr' },
  { id: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr' },
  { id: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr' },
  { id: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr' },
  { id: 'ur', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl' },
]

/** Count an object's leaf strings (the translation keys). */
function leafCount(tree: unknown): number {
  if (tree == null || typeof tree !== 'object') return 0
  let n = 0
  for (const v of Object.values(tree as Record<string, unknown>)) {
    if (v != null && typeof v === 'object') n += leafCount(v)
    else n++
  }
  return n
}

/** Whether a locale carries every English leaf key (its deep-coverage
 *  completeness — drives the picker's honest coverage badge). The counts
 *  come from the GENERATED src/locales/leafCounts.json so the badge never
 *  needs the locale bundles themselves in memory. */
function isComplete(id: string): boolean {
  if (id === 'en') return true
  const count = (leafCounts as Record<string, number>)[id]
  return count != null && count >= leafCount(en)
}

/** The language catalog — order is the picker order (English first, then
 *  the majors by speaker base, RTL scripts flagged). */
export const LANGUAGES: LanguageInfo[] = CATALOG.map((row) => ({ ...row, complete: isComplete(row.id) }))

export type AppLanguage =
  | 'en' | 'ar' | 'es' | 'fr' | 'de' | 'pt' | 'it' | 'ru' | 'zh' | 'ja' | 'ko' | 'tr' | 'hi' | 'ur'

const LANGS: AppLanguage[] = LANGUAGES.map((l) => l.id)
const RTL: AppLanguage[] = LANGUAGES.filter((l) => l.dir === 'rtl').map((l) => l.id)

/** The language's catalog entry (null for unknown ids). */
export function languageInfo(id: string): LanguageInfo | null {
  return LANGUAGES.find((l) => l.id === id) ?? null
}

/** Read the persisted language (English when unset or unreadable). */
export function readStoredLanguage(): AppLanguage {
  if (typeof localStorage === 'undefined') return 'en'
  try {
    const v = localStorage.getItem(LANG_KEY)
    return LANGS.includes(v as AppLanguage) ? (v as AppLanguage) : 'en'
  } catch {
    return 'en'
  }
}

/** Apply the language's document semantics (lang + writing direction). */
export function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return
  document.documentElement.lang = lang
  // right-to-left scripts (Arabic, Urdu) mirror the whole app; the 3D panes
  // stay LTR (al-ltr-guard)
  document.documentElement.dir = RTL.includes(lang) ? 'rtl' : 'ltr'
}

/** Load a locale's lazy chunk into i18next (memoized — at most once per
 *  language per session; English is always already bundled). Public so the
 *  locale test can prove every catalog id really loads its bundle. */
export async function ensureLocaleLoaded(lang: AppLanguage): Promise<void> {
  if (loaded.has(lang)) return
  const loader = LAZY_LOCALES[lang]
  if (loader == null) {
    loaded.add(lang)
    return
  }
  const mod = await loader()
  i18n.addResourceBundle(lang, 'translation', mod.default, true, true)
  loaded.add(lang)
}

/** Warm the active language's CONTENT dictionary (the histology titles,
 *  the anatomy name overlays) BEFORE the language flips — so the very first
 *  re-render after the switch already reads localized content instead of
 *  flashing English until the async fetch lands (I18N-WARM). English and a
 *  failed fetch both resolve quickly; the switch never dead-ends.
 *
 *  The warmer is REGISTERED BY the content layer (registerContentWarmer
 *  below) instead of imported from it: importing @/i18n/content from here
 *  would close a static cycle (content imports the i18n instance), and the
 *  dynamic import the old code used only earned a build warning — the
 *  content module is statically imported by the content loader anyway, so it
 *  rides the main chunk and its registration always precedes any switch. */
const contentWarmers: Array<() => Promise<unknown>> = []

/** Register the content layer's dictionary warmer (idempotent). */
export function registerContentWarmer(fn: () => Promise<unknown>): void {
  if (!contentWarmers.includes(fn)) contentWarmers.push(fn)
}

async function warmContentBeforeSwitch(): Promise<void> {
  try {
    await Promise.allSettled(contentWarmers.map((warm) => warm()))
  } catch {
    // the content layer is optional to the switch — UI strings still flip
  }
}

/** Persist + activate a language. Safe to call repeatedly. The locale's
 *  chunk loads first so the switch never flashes English fallback keys, and
 *  the content dictionary warms in the same gate (I18N-WARM). */
export function setLanguage(lang: AppLanguage): void {
  if (!LANGS.includes(lang)) return
  try {
    localStorage.setItem(LANG_KEY, lang)
  } catch {
    /* private mode — the session still switches */
  }
  applyDocumentLanguage(lang)
  void ensureLocaleLoaded(lang)
    .then(warmContentBeforeSwitch)
    .then(() => i18n.changeLanguage(lang))
}

/** Boot-time locale readiness: resolves once the STORED language's chunk is
 *  loaded (English resolves immediately — it is already bundled). main.tsx
 *  gates the first render on this so a non-English user's very first paint
 *  is already in their language, with zero flash — content included
 *  (I18N-WARM: the content dictionary warms in the same gate). */
export async function prepareI18n(): Promise<void> {
  const stored = readStoredLanguage()
  if (stored === 'en') return
  await ensureLocaleLoaded(stored)
  await warmContentBeforeSwitch()
  await i18n.changeLanguage(stored)
}

void i18n.use(initReactI18next).init({
  // the stored language is initialized with its bundle still lazy —
  // prepareI18n() (main.tsx) loads it before the first render
  lng: readStoredLanguage(),
  fallbackLng: 'en',
  supportedLngs: LANGS,
  partialBundledLanguages: true,
  resources: {
    en: { translation: en },
  },
  interpolation: { escapeValue: false },
  // silence the "i18next is made possible by Locize" console banner
  showSupportNotice: false,
})

// the document's language/direction follow the persisted choice from the
// first paint (index.html ships lang="en" dir="ltr"; RTL users flip
// before the first meaningful render)
applyDocumentLanguage(readStoredLanguage())

/** The ENGLISH label for any UI key (the i18n fallback source — en/ui.json
 *  rides the main bundle, so this never loads a chunk and never misses). */
export function tEn(key: string, opts?: Record<string, unknown>): string {
  return i18n.t(key, { ...(opts ?? {}), lng: 'en' })
}

/** tPdf — the printable-artifact label translator (PDF-T). jsPDF's built-in
 *  fonts are WinAnsi-only: a label in a non-Latin script (العربية, 中文,
 *  हिन्दी, 日本語…) cannot be drawn by those fonts at all — it would print
 *  as rows of "?". The downloadable/printable paper artifacts therefore
 *  read their labels through THIS translator: the active locale's label
 *  when the fonts can draw it, the English label otherwise — every export
 *  stays a readable document in every language. The SCREEN never uses it
 *  (the DOM renders every script natively). */
export function tPdf(key: string, opts?: Record<string, unknown>): string {
  const loc = i18n.t(key, opts)
  if (pdfLatinSafe(loc)) return loc
  return tEn(key, opts)
}

export default i18n
