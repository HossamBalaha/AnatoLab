import { createRoot } from "react-dom/client"
import { App } from "@/App"
// Bootstrap 5.3 CSS is imported INSIDE globals.css, into a cascade layer
// placed between Tailwind's base and utilities — importing it here again
// (unlayered) would let Bootstrap's reboot beat every Tailwind utility and
// revert the themed design to default Bootstrap looks.
import "@/styles/globals.css"
// Bootstrap 5.3 JS: tabs (data-bs-toggle="tab"), collapse and modal behavior
// for the atlas workspace — imported as a bundle for the interactive components.
import "bootstrap/dist/js/bootstrap.bundle.min.js"
import { prepareI18n } from "@/i18n"
import { initPrefs } from "@/stores/theme"

// runtime diagnostics: the local, privacy-clean error breadcrumb — every
// uncaught error and unhandled rejection is kept locally and exportable
import { installGlobalErrorHooks } from "@/lib/errorLog"
// offline support (production only): register the hand-rolled service worker
import { registerServiceWorker } from "@/lib/swUpdate"
// PRINT-V2: the per-content print pipeline — Ctrl+P and the print buttons
// both flow through beforeprint, where the active page's print scope is
// cloned into the paper portal (lessons print the ONE open lesson, labs
// print their own narrated document).
import { installPrintScopeListeners } from "@/lib/printScope"

initPrefs()
installGlobalErrorHooks()
installPrintScopeListeners()

// StrictMode is deliberately NOT wrapped around <App />: its development-only
// double mount (mount → cleanup → mount) disposes and re-creates every WebGL
// SceneManager, which the 3D atlas reads as a visible scene flash — the eyes
// study view used to load, clear, and load its model again on every visit.
// The app's own loading choreography already guarantees single loads.
//
// I18N-LAZY: the first render waits (a single small chunk for non-English
// users; instantaneous for English) so the app NEVER paints in the wrong
// language — the stored locale's bundle loads before the root mounts.
void prepareI18n().then(() => {
  createRoot(document.getElementById('root')!).render(<App />)

  // offline support (production only): register the hand-rolled service worker
  // (with the "new version available" prompt + one-time reload choreography)
  if (import.meta.env.PROD) {
    registerServiceWorker()
  }
})
