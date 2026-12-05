import i18n from '@/i18n'

/**
 * swUpdate.ts — the service-worker update choreography (production only).
 *
 * The worker itself no longer calls skipWaiting unconditionally: a
 * replacement install WAITS until the running page accepts the update
 * prompt and posts SKIP_WAITING back. That way a returning visitor is told
 * "a new version is available" instead of being surprise-reloaded mid-quiz,
 * and stale-cache users can never run the old app indefinitely.
 */

/** Reload once when the new worker takes control (the loop guard keeps a
 * double controllerchange from reloading twice). */
let reloaded = false

/** Show the update prompt toast and let the user decide. */
function promptUpdate(waiting: ServiceWorker) {
  // dynamic import keeps sonner out of the entry chunk if it isn't already there
  void import('sonner').then(({ toast }) => {
    toast.info(i18n.t('shell.updateAvailable'), {
      description: i18n.t('shell.updateHint'),
      duration: 12000,
      action: {
        label: i18n.t('shell.updateApply'),
        onClick: () => {
          waiting.postMessage({ type: 'SKIP_WAITING' })
        },
      },
    })
  })
}

/** Register the worker and watch for updates. Best-effort by design. */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return

  // whether a worker ALREADY controlled this page when we arrived: the
  // first-ever install claims the page (controllerchange fires once as the
  // newborn worker takes control) and must NOT reload — a replace of an
  // existing controller is the only reload-worthy event (the accepted update)
  let hadController = !!navigator.serviceWorker.controller

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        // a worker might already be waiting when the page loads (the prompt
        // was missed on a previous visit) — surface it immediately
        if (registration.waiting && navigator.serviceWorker.controller) {
          promptUpdate(registration.waiting)
          return
        }

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing
          if (!installing) return
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              promptUpdate(installing)
            }
          })
        })
      })
      .catch(() => {
        /* offline support is best-effort */
      })

    // the accepted update (or any REPLACE of an existing controller) swaps
    // in the new app exactly once — the first-activation claim never reloads
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController) {
        hadController = true
        return
      }
      if (reloaded) return
      reloaded = true
      window.location.reload()
    })
  })
}
