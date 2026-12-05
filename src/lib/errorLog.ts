/**
 * errorLog.ts — the local, privacy-clean error breadcrumb.
 *
 * There is no telemetry and no account: runtime failures used to be
 * invisible. Now the last 50 errors (message, stack head, component stack
 * head, route, user agent, timestamp) are kept in localStorage under the
 * `al-` namespace, so they ride along with every normal data export, and
 * Settings → Data can download or clear them alone. Nothing ever leaves the
 * device; there is no network call in this module.
 */

import type { ErrorInfo } from 'react'

const KEY = 'al-error-log'
/** How many entries the ring buffer keeps. */
const MAX_ENTRIES = 50
/** How many characters of each stack survive — diagnostics, not a dump. */
const STACK_HEAD = 400

export interface ErrorEntry {
  ts: string
  message: string
  stack?: string
  componentStack?: string
  route?: string
  userAgent?: string
}

/** Read the current breadcrumb (oldest first). Never throws. */
export function getErrorLog(): ErrorEntry[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ErrorEntry[]) : []
  } catch {
    return []
  }
}

/** How many errors are currently logged. */
export function errorLogCount(): number {
  return getErrorLog().length
}

/** Empty the breadcrumb. */
export function clearErrorLog(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* private mode */
  }
}

/** Normalize any thrown value into a message + stack pair. */
function describe(err: unknown): { message: string; stack?: string } {
  if (err instanceof Error) return { message: err.message, stack: err.stack }
  if (typeof err === 'string') return { message: err }
  try {
    return { message: JSON.stringify(err) }
  } catch {
    return { message: String(err) }
  }
}

/** Append an error to the ring buffer (best-effort, capped). */
export function logError(err: unknown, info?: { componentStack?: ErrorInfo['componentStack'] }): void {
  const { message, stack } = describe(err)
  const entry: ErrorEntry = {
    ts: new Date().toISOString(),
    message: message.slice(0, 300),
    stack: stack?.slice(0, STACK_HEAD),
    componentStack: info?.componentStack?.slice(0, STACK_HEAD),
    route: typeof location !== 'undefined' ? location.hash || location.pathname : undefined,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
  }
  const entries = [...getErrorLog(), entry].slice(-MAX_ENTRIES)
  try {
    localStorage.setItem(KEY, JSON.stringify(entries))
  } catch {
    // storage full / private mode — try again with only the freshest few
    try {
      localStorage.setItem(KEY, JSON.stringify(entries.slice(-10)))
    } catch {
      /* nothing more we can do locally */
    }
  }
}

/** Install the global hooks for errors that escape React (window.onerror +
 * unhandledrejection). Safe to call twice. */
export function installGlobalErrorHooks(): void {
  if (typeof window === 'undefined') return
  window.addEventListener('error', (e) => {
    logError(e.error ?? e.message)
  })
  window.addEventListener('unhandledrejection', (e) => {
    logError(e.reason ?? 'unhandled promise rejection')
  })
}

/** Download the breadcrumb as a standalone diagnostics JSON. */
export function downloadErrorLog(): number {
  const entries = getErrorLog()
  const blob = new Blob(
    [
      JSON.stringify(
        {
          app: 'anatolab-diagnostics',
          generatedAt: new Date().toISOString(),
          note: 'Local diagnostics only — no account, no tracking. The same data is included in the full data export.',
          errors: entries,
        },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'anatolab-diagnostics.json'
  a.click()
  URL.revokeObjectURL(a.href)
  return entries.length
}
