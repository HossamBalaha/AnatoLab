import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AnimatePresence, motion } from 'framer-motion'
import { Accessibility, BookOpen, CalendarClock, Expand, ExternalLink, PersonStanding, FlaskConical, GraduationCap, Info, Layers, LineChart, Menu, Presentation, Radio, Search, Settings2, Stethoscope, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SearchPalette } from '@/components/common/SearchPalette'
import { MatchesShortcut } from '@/lib/shortcuts'
import { SettingsDialog } from '@/components/common/SettingsDialog'
import { ShortcutsOverlay, atlasShortcutSections } from '@/components/common/ShortcutsOverlay'
import { ThemePopover } from '@/components/common/ThemePopover'
import { A11yPopover } from '@/components/common/A11yPopover'
import { BookmarksManager, BookmarksQuickButton } from '@/features/atlas/components/BookmarksManager'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { BrandMark } from '@/components/layout/BrandMark'
import { ResponsiveNav, type NavItem } from '@/components/layout/ResponsiveNav'
import { cn } from '@/lib/utils'
import { desktopBridgeAvailable, detachRouteToNewWindow } from '@/lib/desktopBridge'
import { toast } from 'sonner'

// the primary nav ladder — the study tabs: the whole-body overview and the
// clinical corner ride their own tabs (the reading content the atlas's old
// Details/Clinical workspace tabs carried), and the row itself is
// overflow-aware (NAV-OVERFLOW-01): links that no longer fit collapse into
// the "More" dropdown instead of wrapping or scrolling. PIN-MORE: About
// AnatoLab rides the "More" dropdown at EVERY width (the footer link stays
// too) — the primary row stays a pure study ladder.
const links: Array<{
  to: string
  labelKey: string
  hintKey: string
  Icon: React.ComponentType<{ className?: string }>
  pinned?: boolean
}> = [
  { to: '/overview', labelKey: 'nav.overview', hintKey: 'nav.overviewHint', Icon: Layers },
  { to: '/atlas', labelKey: 'nav.atlas', hintKey: 'nav.atlasHint', Icon: PersonStanding },
  { to: '/explorer', labelKey: 'nav.explorer', hintKey: 'nav.explorerHint', Icon: Expand },
  { to: '/quiz', labelKey: 'nav.quiz', hintKey: 'nav.quizHint', Icon: GraduationCap },
  { to: '/physiology', labelKey: 'nav.physiology', hintKey: 'nav.physiologyHint', Icon: FlaskConical },
  { to: '/clinical', labelKey: 'nav.clinical', hintKey: 'nav.clinicalHint', Icon: Stethoscope },
  { to: '/lessons', labelKey: 'nav.lessons', hintKey: 'nav.lessonsHint', Icon: Presentation },
  { to: '/study', labelKey: 'nav.study', hintKey: 'nav.studyHint', Icon: CalendarClock },
  { to: '/classroom', labelKey: 'nav.classroom', hintKey: 'nav.classroomHint', Icon: Radio },
  { to: '/progress', labelKey: 'nav.progress', hintKey: 'nav.progressHint', Icon: LineChart },
  { to: '/docs', labelKey: 'nav.docs', hintKey: 'nav.docsHint', Icon: BookOpen },
  { to: '/about', labelKey: 'nav.about', hintKey: 'nav.aboutHint', Icon: Info, pinned: true },
]

export function TopBar() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  // the bookmarks manager dialog — the collection's global home (next to search)
  const [bookmarksOpen, setBookmarksOpen] = useState(false)
  const location = useLocation()
  // the multi-monitor detach button only exists inside the desktop shell
  const isDesktopShell = desktopBridgeAvailable()

  useEffect(() => setOpen(false), [location.pathname])

  // Active-route matching for the nav links (the mobile drawer below).
  const isActive = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`)

  // the overflow-aware ladder's items — translated labels + hints (the
  // pinned flag travels so ResponsiveNav can lift About into "More").
  const navItems: NavItem[] = links.map(({ to, labelKey, hintKey, Icon, pinned }) => ({
    to,
    label: t(labelKey),
    hint: t(hintKey),
    Icon,
    pinned,
  }))

  // global shortcuts: Ctrl/⌘+K opens the palette, '/' focuses its filter,
  // '?' opens the cheatsheet — available on every page, not just the atlas
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // the bindings resolve through the central shortcut registry, so the
      // active profile (left-handed / vim / custom remaps) governs the keys
      if (MatchesShortcut(e, 'command-palette')) {
        e.preventDefault()
        setSearchOpen(true)
        return
      }
      const el = e.target as HTMLElement | null
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      if (typing) return
      if (MatchesShortcut(e, 'search')) {
        e.preventDefault()
        setSearchOpen(true)
      } else if (MatchesShortcut(e, 'shortcuts-help')) {
        e.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-surface/85 backdrop-blur-md">
      {/* header row ladder — every spacing class below avoids Bootstrap's
          own !important spacing utilities (.px-3/.px-4/.gap-2/.gap-3): those
          collide by name and pin the row at one value, which is why the old
          sm:px-6/sm:gap-3 steps never engaged. 16px breathing below sm, 24px
          from sm up so the bar's content aligns with the 24px page margins
          every page section renders. */}
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-[0.5rem] px-[1rem] sm:gap-[0.75rem] sm:px-6">
        {/* brand lockup — the AnatoSlice-A mark + wordmark; the mark stays
            theme-aware (text-primary) and lifts subtly (scale 1.04 over
            200 ms) on hover/focus as a micro-interaction, suppressed under
            reduced-motion, while the text block shrinks and truncates so
            long locale names can never push the row wider than the
            viewport; the title exposes the full name a truncated wordmark
            hides. */}
        <Link
          to="/"
          className="group flex min-w-0 items-center gap-2.5"
          title={t('app.name')}
        >
          <BrandMark className="size-8 shrink-0 text-primary motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:scale-[1.04] motion-safe:group-focus-visible:scale-[1.04]" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-[0.9375rem] font-extrabold tracking-tight">
              {t('app.name')}
            </span>
            <span className="hidden truncate text-[0.6875rem] font-medium text-ink-faint sm:block">
              {t('app.tagline')}
            </span>
          </span>
        </Link>

        {/* primary nav ladder — overflow-aware (NAV-OVERFLOW-01): the links
            that fit render directly (labels from xl up, icon squares with
            tooltips below that), and whatever no longer fits collapses into
            the "More" dropdown — never a wrap, never a horizontal scroll. */}
        <ResponsiveNav items={navItems} />

        {/* ——— quick controls: search • bookmarks • theme • accessibility • settings ——— */}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSearchOpen(true)}
                aria-label={t('nav.search')}
              >
                <Search className="size-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('nav.search')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('nav.searchShortcut')}</p>
            </TooltipContent>
          </Tooltip>

          {/* the multi-monitor detach — opens the current view in its own OS
              window on the other monitor (desktop shell only; the browser
              hides the button entirely) */}
          {isDesktopShell && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('shell.detach')}
                  onClick={() => {
                    void detachRouteToNewWindow(location.pathname).then((ok) => {
                      if (!ok) toast.error(t('shell.detachFailed'))
                    })
                  }}
                >
                  <ExternalLink className="size-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p className="font-bold">{t('shell.detach')}</p>
                <p className="text-[0.6875rem] opacity-80">{t('shell.detachHint')}</p>
              </TooltipContent>
            </Tooltip>
          )}

          {/* the saved-structures collection — the bookmarks live HERE, beside
              the search, reachable from every view (no longer scoped to the
              explorer rail or the atlas sidebar) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <BookmarksQuickButton onOpen={() => setBookmarksOpen(true)} />
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('atlas.bookmarksTitle')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('atlas.bookmarksHint')}</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <ThemePopover>
                <Button variant="ghost" size="icon" aria-label={t('settings.themes.title')}>
                  <span aria-hidden className="grid size-5 place-items-center">
                    <span className="flex -space-x-1">
                      <span className="size-2.5 rounded-full bg-[#e8604c] ring-1 ring-black/10" />
                      <span className="size-2.5 rounded-full bg-[#0e8f86] ring-1 ring-black/10" />
                      <span className="size-2.5 rounded-full bg-[#e3c34d] ring-1 ring-black/10" />
                    </span>
                  </span>
                </Button>
              </ThemePopover>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('settings.themes.title')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('settings.themes.hint')}</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <A11yPopover>
                <Button variant="ghost" size="icon" aria-label={t('settings.a11y.title')}>
                  <Accessibility className="size-5" />
                </Button>
              </A11yPopover>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('settings.a11y.title')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('settings.a11y.hint')}</p>
            </TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSettingsOpen(true)}
                aria-label={t('settings.title')}
              >
                <Settings2 className="size-5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-bold">{t('settings.title')}</p>
              <p className="text-[0.6875rem] opacity-80">{t('settings.subtitle')}</p>
            </TooltipContent>
          </Tooltip>

          {/* the drawer toggle's accessible name routes through i18n and
              reflects its state (A11Y-05). */}
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={open ? t('shell.closeMenu') : t('shell.openMenu')}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {open && (
          <motion.nav
            aria-label={t('nav.mobile')}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden border-t border-line md:hidden"
          >
            <div className="grid gap-1 p-4">
              {links.map(({ to, labelKey, hintKey, Icon }) => {
                const active = isActive(to)
                return (
                  <Link
                    key={to}
                    to={to}
                    className={cn(
                      'flex h-11 items-center gap-3 whitespace-nowrap rounded-xl px-4 text-sm font-semibold',
                      active
                        ? 'bg-primary-soft text-primary'
                        : 'text-ink-soft hover:bg-surface-2',
                    )}
                    aria-current={active ? 'page' : undefined}
                    title={t(hintKey)}
                  >
                    <Icon className="size-4 shrink-0" />
                    {t(labelKey)}
                  </Link>
                )
              })}
            </div>
          </motion.nav>
        )}
      </AnimatePresence>

      <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
      {/* the bookmarks manager dialog — the collection's global home */}
      <BookmarksManager open={bookmarksOpen} onOpenChange={setBookmarksOpen} />
      <ShortcutsOverlay
        open={shortcutsOpen}
        onOpenChange={setShortcutsOpen}
        sections={atlasShortcutSections()}
      />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </header>
  )
}
