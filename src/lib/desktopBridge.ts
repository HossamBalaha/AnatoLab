/** The desktop bridge's renderer-side shape (desktop/preload.mjs exposes it
 *  only inside the packaged app; the same code runs as a plain web page in
 *  the browser, where the bridge is simply absent). */
export interface AnatoLabDesktopBridge {
  readonly isDesktop: true
  /** Ask the desktop shell to open a detached OS window on an in-app route
   *  (the multi-monitor detach — e.g. '/atlas/body' on the second monitor).
   *  Resolves false when the shell refuses (unknown route, no origin). */
  openRoute(route: string): Promise<boolean>
}

declare global {
  interface Window {
    anatolabDesktop?: AnatoLabDesktopBridge
  }
}

/** True when the page runs inside the packaged desktop shell. */
export function desktopBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && window.anatolabDesktop != null && window.anatolabDesktop.isDesktop === true
}

/** Open a route in a detached OS window (multi-monitor support). Resolves
 *  false in the browser (no shell) or when the shell declines. */
export async function detachRouteToNewWindow(route: string): Promise<boolean> {
  if (!desktopBridgeAvailable() || typeof route !== 'string' || !route.startsWith('/') || route.includes('..')) return false
  try {
    return (await window.anatolabDesktop!.openRoute(route)) === true
  } catch {
    return false
  }
}
