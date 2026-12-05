import { type ReactNode } from "react"
import { createPortal } from "react-dom"

/**
 * ModalPortal — renders Bootstrap modal markup through a React portal at
 * document.body. The atlas renders charts, panes and transitions inside
 * ancestors that carry CSS transforms (framer-motion reveals, Bootstrap
 * .tab-pane fades) — any non-none transform on an ancestor turns
 * `position: fixed` descendants into absolutely-positioned ones relative to
 * THAT ancestor, so a modal rendered inline lands off-center and its
 * backdrop misaligns. Portalling to body restores true viewport-fixed
 * positioning for every modal (attribution, fullscreen figure/diagram).
 *
 * The portal mounts on the FIRST render (no mount-state gate): AnatoLab is
 * a pure client-side Vite app — document.body always exists — and a gated
 * portal would leave modal refs null during the first effect pass, breaking
 * useBootstrapModal's one-shot instance creation.
 */
export function ModalPortal({ children }: { children: ReactNode }) {
  // defensive fallback for exotic non-browser environments (tests).
  if (typeof document === "undefined" || !document.body) return null
  return createPortal(children, document.body)
}
