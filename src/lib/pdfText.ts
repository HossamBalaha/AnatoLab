/**
 * pdfText.ts — the WinAnsi-safe text sanitizer shared by every jsPDF
 * pipeline (reportPdf, lessonPdf). jsPDF's built-in helvetica is a
 * WinAnsi-encoded vector font: anything outside that repertoire (Greek
 * letters, arrows, superscripts, or the glyphs of the non-Latin locales)
 * prints as stray glyphs. Every string drawn through this map lands as a
 * close printable relative — or '?' as the honest last resort — so each
 * PDF line stays legible in every language.
 */

/** WinAnsi-safe text for jsPDF's built-in fonts. */
export function pdfSafeText(text: string): string {
  // the replacement table — every common math/typography glyph maps to its
  // closest printable ASCII relative.
  const map: Record<string, string> = {
    "\u2248": "~", "\u2243": "~", "\u2261": "=",
    "\u2014": " - ", "\u2013": "-", "\u2212": "-", "\u00a0": " ",
    // the typographic quotes — jsPDF's helvetica CANNOT draw curly quotes
    // (they printed as literal '?' rows: "?a-wave? kick"), so every curly
    // twin maps to its straight ASCII quote
    "\u2018": "'", "\u2019": "'", "\u201a": ",", "\u201b": "'",
    "\u201c": '"', "\u201d": '"', "\u201e": '"', "\u201f": '"',
    "\u2032": "'", "\u2033": '"', "\u2034": "'''",
    // the hyphen-lookalikes (figure dashes, non-breaking hyphens)
    "\u2010": "-", "\u2011": "-", "\u2012": "-", "\u2015": "-",
    "\u2192": "->", "\u2190": "<-", "\u21d2": "=>", "\u2194": "<->",
    "\u2265": ">=", "\u2264": "<=", "\u2260": "!=",
    "\u00b1": "+/-", "\u221d": "oo", "\u221e": "inf",
    "\u0394": "Delta", "\u03b1": "alpha", "\u03b2": "beta", "\u03b3": "gamma",
    "\u03b8": "theta", "\u03bb": "lambda", "\u03c1": "rho", "\u03c3": "sigma",
    "\u03c4": "tau", "\u03c9": "omega", "\u03c0": "pi", "\u03bc": "u",
    "\u2070": "^0", "\u00b9": "^1", "\u00b2": "^2", "\u00b3": "^3",
    "\u2074": "^4", "\u2075": "^5", "\u2080": "0", "\u2081": "1",
    "\u2082": "2", "\u2083": "3", "\u2085": "5",
    "\u2022": "-", "\u25b8": ">", "\u00b7": "*", "\u2026": "...",
  }
  let out = ""
  for (const ch of text) {
    out += map[ch] ?? (ch.charCodeAt(0) > 0 && ch.charCodeAt(0) < 256 ? ch : "?")
  }
  return out
}

/** Whether a string is printable AS-IS by jsPDF's built-in fonts — i.e.
 *  sanitizing it would not collapse any character to "?". Non-Latin
 *  scripts (العربية, 中文, हिन्दी, 日本語…) never are: they would print as
 *  rows of "?", so their printable artifacts fall back to English labels
 *  (see pdfTextsFallback / tPdf) — a readable paper in every language. */
export function pdfLatinSafe(text: string): boolean {
  if (text == null || text.length === 0) return true
  const before = (text.match(/\?/g) ?? []).length
  const after = (pdfSafeText(text).match(/\?/g) ?? []).length
  return after <= before
}

/** Swap every NON-printable label of a pre-translated text bundle for its
 *  English twin — jsPDF's built-in fonts cannot draw non-Latin scripts at
 *  all, and a paper of "?" rows is worse than an English label. Applied at
 *  the PDF layer only: the screen keeps its localized labels. */
export function pdfTextsFallback<T extends object>(texts: T, english: Partial<T>): T {
  const out = { ...texts }
  for (const k of Object.keys(english) as (keyof T)[]) {
    const v = texts[k]
    const e = english[k]
    if (typeof v === "string" && v.length > 0 && e != null && !pdfLatinSafe(v)) {
      ;(out as Record<string, unknown>)[k as string] = e
    }
  }
  return out
}
