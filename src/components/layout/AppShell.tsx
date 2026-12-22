import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MonitorSmartphone, X } from 'lucide-react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { TopBar } from '@/components/layout/TopBar'
import { Footer } from '@/components/layout/Footer'
import { ScrollTopButton } from '@/components/common/ScrollTopButton'
import { VoiceNavButton } from '@/components/common/VoiceNavButton'
import { FocusAnnouncer } from '@/components/common/FocusAnnouncer'
import { SignLanguageOverlay } from '@/components/common/SignLanguageOverlay'

const NUDGE_KEY = 'al-desktop-nudge-dismissed'

/**
 * A polite, dismissible note for small screens: everything works on a
 * phone or tablet, but the 3D atlas and lab benches are at their best on
 * a desktop. Remembered in localStorage — never nagging twice.
 */
function DesktopNudge() {
  const { t } = useTranslation()
  const [show, setShow] = useState(false)

  useEffect(() => {
    try {
      if (!localStorage.getItem(NUDGE_KEY)) setShow(true)
    } catch {
      /* private mode — show it, it is only a hint */
      setShow(true)
    }
  }, [])

  if (!show) return null
  return (
    <aside
      className="border-b border-line bg-primary-soft/60 px-4 py-2.5 lg:hidden"
      role="note"
      aria-label={t('nudge.title')}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2.5">
        <MonitorSmartphone className="size-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1 text-[0.6875rem] font-semibold leading-snug text-ink-soft">
          <span className="font-black text-primary">{t('nudge.title')}</span>{' '}
          {t('nudge.body')}
        </p>
        <button
          type="button"
          onClick={() => {
            try {
              localStorage.setItem(NUDGE_KEY, '1')
            } catch {
              /* private mode */
            }
            setShow(false)
          }}
          aria-label={t('nudge.dismiss')}
          className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </aside>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col bg-bg text-ink">
        {/* the skip link's label routes through i18n (A11Y-05). */}
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-ink"
        >
          {t('shell.skipToContent')}
        </a>
        <TopBar />
        <DesktopNudge />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        {/* the floating back-to-top control — bottom right of the viewport,
            summoned only by the MAIN page's own scroll (300 px+) */}
        <ScrollTopButton />
        {/* the floating voice-navigation mic — bottom LEFT (never overlapping
            the back-to-top control), shown only when the opt-in voiceNav
            preference is on; degrade-disabled where no SpeechRecognition */}
        <VoiceNavButton />
        {/* the polite focus live region — announces WHICH structure the atlas
            focused (finer granularity than the loading-episode announcer), and
            the sign-language PiP follows the same debounced event stream */}
        <FocusAnnouncer />
        <SignLanguageOverlay />
      </div>
    </TooltipProvider>
  )
}
