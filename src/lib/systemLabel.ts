import i18n from 'i18next'

/**
 * systemLabel.ts — SYS-I18N: the translated name of a body system.
 *
 * System ids ("cardiovascular", "urinary", …) used to be rendered as raw
 * kebab-case text everywhere (headers, badges, chips, rows), so a Japanese
 * or Arabic interface still read "Cardiovascular" in Latin script. Every
 * visible system label now resolves through the `atlas.systems.<id>` keys
 * carried by ALL 14 locales, falling back to the humanized id only when a
 * key is absent.
 */

/** The translated display name of a system id (camel-cased for display). */
export function systemLabel(s: string): string {
  return i18n.t(`atlas.systems.${s}`, { defaultValue: s.replace(/-/g, ' ') })
}

/** The ENGLISH system name — the printable-artifact fallback (PDF-T): the
 *  jsPDF pipelines cannot draw non-Latin scripts, so their system labels
 *  fall back to English (see src/lib/pdfText.ts). */
export function systemLabelEn(s: string): string {
  return i18n.t(`atlas.systems.${s}`, { defaultValue: s.replace(/-/g, ' '), lng: 'en' })
}
