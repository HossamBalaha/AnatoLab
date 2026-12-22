/**
 * desktop/preload.mjs — the scoped desktop bridge.
 *
 * The web app stays a plain static site (no Node access, contextIsolation
 * on); this preload exposes EXACTLY one capability: asking the main
 * process to open another OS window on a route of the same local origin
 * (the multi-monitor detach). Nothing else crosses the bridge — no fs, no
 * shell, no arbitrary IPC channels.
 */
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('anatolabDesktop', {
  isDesktop: true,
  /** Open a detached OS window on an in-app route (e.g. '/atlas/body'). */
  openRoute: (route) => ipcRenderer.invoke('anatolab:open-route', route),
})
