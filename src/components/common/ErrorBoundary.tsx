import { Component, type ErrorInfo, type ReactNode } from 'react'
import i18n from '@/i18n'
import { logError } from '@/lib/errorLog'

/**
 * ErrorBoundary — the last line of defense: a runtime error must degrade
 * to a friendly screen, never a blank page. Uses the global i18n instance
 * directly (class components can't use hooks) so it keeps working even if
 * the render tree around it is broken.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[anatolab] uncaught error:', error, info.componentStack)
    // the privacy-clean local breadcrumb — exportable from Settings → Data
    logError(error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-6" data-testid="error-boundary">
        <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-8 text-center shadow-card">
          <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-surface-2">
            <span className="text-2xl font-black text-primary">!</span>
          </div>
          <h1 className="pt-4 text-2xl font-black tracking-tight">{i18n.t('errorBoundary.title')}</h1>
          <p className="pt-2 text-sm leading-relaxed text-ink-soft">{i18n.t('errorBoundary.body')}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex h-11 items-center rounded-xl bg-primary px-6 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
          >
            {i18n.t('errorBoundary.reload')}
          </button>
          <details className="pt-5 text-left">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-ink-faint">
              {i18n.t('errorBoundary.details')}
            </summary>
            <pre className="al-scroll-soft mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-xs text-ink-faint">
              {this.state.error.message}
            </pre>
          </details>
        </div>
      </div>
    )
  }
}
