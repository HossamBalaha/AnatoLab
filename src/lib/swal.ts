/**
 * labSwal — the app's themed SweetAlert2 gateway.
 *
 * Every lab dialog (scenario verdicts, self-check results, the reset-bench
 * confirmation) rides ONE preconfigured Swal mixin so the popups read as
 * native instruments of the lab theme: the popup surface, title, text,
 * icons and buttons all derive from the app's CSS custom properties
 * (--surface / --ink / --primary …), which means every theme — light,
 * dark, contrast — restyles the alerts with zero extra work.
 *
 * Usage:
 *   import { labSwal, swalVerdict, swalConfirm } from '@/lib/swal'
 *   await swalVerdict(true, 'Called it', '…explanation…')
 *   if (await swalConfirm('Reset?', 'All sliders return to defaults.')) …
 */
import Swal from "sweetalert2"
import "sweetalert2/dist/sweetalert2.min.css"
import i18n from "@/i18n"

/** The live UI-dictionary read — every Swal button label rides i18next so a
 *  language switch re-reads them on the NEXT popup (SWAL-I18N: the old
 *  hardcoded "OK" / "Cancel" stayed English in all 14 languages). */
const tr = (key: string, fallback: string): string => {
  const value = i18n.t(key)
  // i18next returns the key itself when the bundle is missing — fall back
  return value === key ? fallback : value
}

/** the shared, theme-true mixin — compact Bootstrap-scale metrics, no
 *  default white chrome, buttons styled by the app's own .al-swal-btn */
const labSwal = Swal.mixin({
  buttonsStyling: false,
  customClass: {
    popup: "al-swal-popup",
    title: "al-swal-title",
    htmlContainer: "al-swal-html",
    confirmButton: "al-swal-btn al-swal-btn-primary",
    denyButton: "al-swal-btn al-swal-btn-ghost",
    cancelButton: "al-swal-btn al-swal-btn-ghost",
    icon: "al-swal-icon",
  },
  showClass: { popup: "al-swal-in" },
  hideClass: { popup: "al-swal-out" },
  // focus stays on the page's own controls — the popup is feedback, not a
  // form (keyboard users can still Tab into the buttons)
  focusConfirm: false,
})

export { labSwal }

/** one verdict popup — success / error with an optional explanation body. */
export function swalVerdict(ok: boolean, title: string, html: string): Promise<void> {
  return labSwal
    .fire({
      icon: ok ? "success" : "error",
      title,
      html: html ? `<p class="al-swal-explain">${html}</p>` : "",
      confirmButtonText: tr("common.ok", "OK"),
    })
    .then(() => undefined)
}

/** a themed confirm — resolves true only on the primary button. */
export function swalConfirm(title: string, text: string, confirmLabel: string): Promise<boolean> {
  return labSwal
    .fire({
      icon: "question",
      title,
      text,
      showCancelButton: true,
      confirmButtonText: confirmLabel,
      cancelButtonText: tr("common.cancel", "Cancel"),
    })
    .then((r) => r.isConfirmed)
}

/** a small themed score popup (the self-check completion). */
export function swalScore(title: string, html: string, confirmLabel: string): Promise<void> {
  return labSwal
    .fire({
      icon: "success",
      title,
      html,
      confirmButtonText: confirmLabel,
    })
    .then(() => undefined)
}
