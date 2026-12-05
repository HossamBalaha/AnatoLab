/**
 * localData.ts — shared local-data management helpers (export / import /
 * storage health / reset-all). Used by the Settings → Data tab AND the
 * top-bar accessibility popover, so both surfaces stay in lock-step.
 */

/** localStorage key that remembers when the user last exported a backup. */
export const LAST_EXPORT_KEY = 'al-last-export'

/** How much local storage the app's own keys occupy, in KB (one decimal). */
export function localDataHealth(): { kb: number } | null {
  if (typeof localStorage === 'undefined') return null
  let bytes = 0
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith('al-')) bytes += (localStorage.getItem(k) ?? '').length + k.length
    }
  } catch {
    return null
  }
  return { kb: Math.round(bytes / 102.4) / 10 }
}

/** Best-effort storage quota in MB (~5 MB fallback when the API is absent). */
export async function storageQuotaMb(): Promise<number> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const e = await navigator.storage.estimate()
      if (e.quota) return Math.max(1, Math.round(e.quota / (1024 * 1024)))
    }
  } catch {
    /* keep the fallback */
  }
  return 5
}

/** Human-friendly quota label: MB below 1 GB, GB above (5 MB, 512 MB, 10.0 GB). */
export function formatQuota(mb: number): string {
  if (mb < 1024) return `${mb} MB`
  const gb = mb / 1024
  return `${gb >= 10 ? gb.toFixed(0) : gb.toFixed(1)} GB`
}

/** Stamp the last-export marker and return it (YYYY-MM-DD). */
function stampExport(): string {
  const stamp = new Date().toISOString().slice(0, 10)
  try {
    localStorage.setItem(LAST_EXPORT_KEY, stamp)
  } catch {
    /* private mode */
  }
  return stamp
}

/** Read the last-export marker, if any. */
export function lastExportDate(): string | null {
  try {
    return localStorage.getItem(LAST_EXPORT_KEY)
  } catch {
    return null
  }
}

/** Export every al-* key to a downloaded JSON backup. Returns the stamp. */
export function exportLocalData(): string {
  const dump: Record<string, unknown> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith('al-')) dump[k] = localStorage.getItem(k)
  }
  const blob = new Blob(
    [JSON.stringify({ app: 'anatolab', exportedAt: new Date().toISOString(), data: dump }, null, 2)],
    { type: 'application/json' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'anatolab-data.json'
  a.click()
  URL.revokeObjectURL(a.href)
  return stampExport()
}

/** Import a previously exported backup (validated). Reloads on success. */
export async function importLocalData(file: File): Promise<void> {
  const txt = await file.text()
  const parsed = JSON.parse(txt) as { app?: string; data?: Record<string, string> }
  if (parsed.app !== 'anatolab' || !parsed.data) throw new Error('bad file')
  for (const [k, v] of Object.entries(parsed.data)) {
    if (k.startsWith('al-')) localStorage.setItem(k, v)
  }
  window.location.reload()
}

/** Erase EVERYTHING the app stored (prefs, progress, notebook, decks). */
export function resetAllLocalData() {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k?.startsWith('al-')) keys.push(k)
  }
  for (const k of keys) localStorage.removeItem(k)
  window.location.reload()
}
