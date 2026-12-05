/**
 * newTab.ts — open-route-in-new-tab navigation (NEW-TAB-01).
 *
 * Cross-feature jumps ("Open in lab", "Quiz the system", "Open in the 3D
 * atlas", plan blocks, gap recommendations…) used to REPLACE the current
 * tab, so the place the reader was holding — the lesson mid-lecture, the
 * explorer tree, the atlas pin — was lost behind the destination. Every
 * such jump now opens the destination in a NEW browser tab and the origin
 * stays exactly where it was.
 *
 * The app rides a HashRouter, so a route URL is the current pathname plus
 * the '#/route' hash; building it from the live location keeps any base
 * path (GitHub Pages, preview deploys) intact. Pop-up blockers never
 * interfere because the call always runs inside a real click handler.
 */

/** Open an in-app route (`'/physiology/x'`, `'/quiz/mcq/skeletal'`…) in a
 *  new browser tab. Returns false when the browser refused the window. */
export function openRouteNewTab(to: string): boolean {
  const route = to.startsWith('#') ? to : `#${to}`
  const url = `${window.location.pathname}${window.location.search}${route}`
  const win = window.open(url, '_blank', 'noopener,noreferrer')
  return win != null
}
