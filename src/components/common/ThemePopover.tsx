import { useTranslation } from 'react-i18next'
import { Check, Moon, Shuffle, Sun } from 'lucide-react'
import { toast } from 'sonner'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import {
  ACCENT_SWATCHES, FONT_PAIRS, THEMES, useThemeStore, type ThemeId,
} from '@/stores/theme'
import { cn } from '@/lib/utils'

/** Swatch dots per theme (bg / primary / accent). */
export const SWATCH: Record<ThemeId, string[]> = {
  minimal: ['#fafafa', '#0f766e', '#dc2626'],
  paperwhite: ['#f8f6f1', '#0e8f86', '#e8604c'],
  clinical: ['#f2f6fa', '#0f6cbd', '#cd4b3d'],
  night: ['#0c1210', '#3fd0be', '#ff8a77'],
  sepia: ['#f3ecdc', '#946200', '#a63d2f'],
  forest: ['#0d1410', '#7fd98a', '#f0b26b'],
  sunset: ['#171014', '#ff9e7a', '#c99bff'],
  ocean: ['#061218', '#35c4ec', '#ff7e67'],
  arctic: ['#f2f7fa', '#1d6f9e', '#d76a4a'],
  mono: ['#f5f5f3', '#262626', '#b04a2f'],
  coffee: ['#f6efe6', '#7a4a21', '#2e6e62'],
  news: ['#fafaf8', '#1f3a5f', '#a03028'],
  contrast: ['#ffffff', '#004ea8', '#a8000a'],
  // e-ink Paper — pure black ink dots on a white paper chip (A11Y e-ink)
  eink: ['#ffffff', '#000000', '#000000'],
  'solarized-light': ['#fdf6e3', '#1e8577', '#c25c1c'],
  'solarized-dark': ['#002b36', '#2aa198', '#ef9750'],
  'github-dark': ['#0d1117', '#4ca6ff', '#f78166'],
  monokai: ['#23231e', '#a3d937', '#f75f75'],
  matrix: ['#030904', '#2bd66f', '#e3c34d'],
  cyberpunk: ['#08060f', '#ff2fb3', '#22d3ee'],
  'retro-arcade': ['#101418', '#ffb000', '#4fbf9f'],
  aurora: ['#0b1020', '#6ee7d8', '#a78bfa'],
  dracula: ['#191a21', '#bd93f9', '#ff79c6'],
  nord: ['#242933', '#88c0d0', '#81a1c1'],
  sakura: ['#fdf6f7', '#c2447c', '#7c5cc2'],
  dune: ['#f8f2e7', '#a1662b', '#3f7d5f'],
  custom: ['#f6f6f4', '#6366f1', '#ec4899'],
}

/**
 * ThemePopover — the palette button next to the search icon: THE appearance
 * surface. The curated theme catalog as live swatches, the custom-accent
 * builder, the font pairing, the light/dark base and a randomize action —
 * everything applies (and persists) immediately. This is the dedicated
 * home for appearance; the Settings dialog stays focused on app logic.
 */
export function ThemePopover({ children }: { children?: React.ReactNode }) {
  const { t } = useTranslation()
  const store = useThemeStore()

  return (
    <Popover>
      <PopoverTrigger asChild>
        {children ?? (
          <Button variant="ghost" size="icon" aria-label={t('settings.themes.title')}>
            <span aria-hidden className="grid size-5 place-items-center">
              <span className="flex -space-x-1">
                <span className="size-2.5 rounded-full bg-[#e8604c] ring-1 ring-black/10" />
                <span className="size-2.5 rounded-full bg-[#0e8f86] ring-1 ring-black/10" />
                <span className="size-2.5 rounded-full bg-[#e3c34d] ring-1 ring-black/10" />
              </span>
            </span>
          </Button>
        )}
      </PopoverTrigger>
      {/* LAY-04 + the width fix: the popover is WIDE (up to 34rem) so the
          catalog lays out 4–5 swatches per row and the whole list stays
          SHORT — the old 21.5rem / 3-up grid stacked ~9 rows tall and the
          frame ran past the bottom edge of the page ("the list is hidden at
          the bottom"). The height is bounded (max 30rem AND the space under
          the top bar), the theme catalog owns the ONLY scrollable region,
          and the base/font/random controls stay PINNED at the bottom —
          always reachable, never cut. */}
      <PopoverContent className="flex max-h-[min(30rem,calc(100vh-7rem))] w-[min(34rem,calc(100vw-1.5rem))] flex-col gap-0 overflow-hidden p-3">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          {t('settings.themes.title')}
        </p>

        {/* the theme catalog — the ONLY scrollable region, compact 4-up
            grid (3-up on narrow screens) so the visible window carries the
            whole catalog with little or no scrolling */}
        <div
          className="mt-2 min-h-0 flex-1 al-scroll-soft overflow-y-auto overscroll-contain pr-1"
          role="group"
          aria-label={t('settings.themes.title')}
        >
          <div className="grid grid-cols-3 gap-1.5 pb-1 sm:grid-cols-4 lg:grid-cols-5">
            {THEMES.map((th) => {
              const [bg, primary, accent] = SWATCH[th.id]
              return (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => store.setTheme(th.id)}
                  aria-pressed={store.theme === th.id}
                  title={t(th.blurbKey)}
                  className={cn(
                    'relative flex flex-col items-start gap-1 rounded-lg border p-2 text-left transition-all hover:border-primary',
                    store.theme === th.id ? 'border-primary bg-primary-soft' : 'border-line bg-surface',
                  )}
                >
                  {/* preview line 1 — the bg chip plus the primary and accent dots */}
                  <span className="flex w-full items-center gap-1" aria-hidden>
                    <span
                      className="h-3 w-6 rounded-sm border border-black/10"
                      style={{ background: bg }}
                    />
                    <span
                      className="size-3 rounded-full border border-black/10"
                      style={{ background: primary }}
                    />
                    <span
                      className="size-3 rounded-full border border-black/10"
                      style={{ background: accent }}
                    />
                  </span>
                  {/* preview line 2 — the theme name */}
                  <span className="text-[0.625rem] font-bold leading-tight">
                    {t(`settings.themes.${th.id}`)}
                  </span>
                  {store.theme === th.id && (
                    <Check className="absolute right-1 top-1 size-3 text-primary" aria-hidden />
                  )}
                </button>
              )
            })}

            {/* custom — the accent builder card */}
            <div
              className={cn(
                'relative flex flex-col items-start gap-1 rounded-lg border p-2 text-left transition-all',
                store.theme === 'custom' ? 'border-primary bg-primary-soft' : 'border-line bg-surface',
              )}
            >
              <button
                type="button"
                onClick={() => store.setTheme('custom')}
                aria-pressed={store.theme === 'custom'}
                className="flex w-full flex-col items-start gap-1 text-left"
              >
                {/* preview line 1 — the bg chip plus the primary and accent dots */}
                <span className="flex w-full items-center gap-1" aria-hidden>
                  <span
                    className="h-3 w-6 rounded-sm border border-black/10"
                    style={{ background: SWATCH.custom[0] }}
                  />
                  <span
                    className="size-3 rounded-full border border-black/10"
                    style={{ background: SWATCH.custom[1] }}
                  />
                  <span
                    className="size-3 rounded-full border border-black/10"
                    style={{ background: SWATCH.custom[2] }}
                  />
                </span>
                {/* preview line 2 — the theme name */}
                <span className="text-[0.625rem] font-bold leading-tight">
                  {t('settings.themes.custom')}
                </span>
              </button>
              {store.theme === 'custom' && (
                <Check className="absolute right-1 top-1 size-3 text-primary" aria-hidden />
              )}
              <div className="flex flex-wrap gap-1 pt-0.5" role="group" aria-label={t('settings.themes.accent')}>
                {ACCENT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => store.setAccent(hex)}
                    aria-label={`${t('settings.themes.accent')} ${hex}`}
                    aria-pressed={store.accent.toLowerCase() === hex}
                    className={cn(
                      'size-3.5 rounded-full border border-black/15 transition-transform hover:scale-110',
                      store.accent.toLowerCase() === hex && store.theme === 'custom' && 'ring-2 ring-ring ring-offset-1',
                    )}
                    style={{ background: hex }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* the pinned footer — base mode, fonts and randomize stay in view
            whatever the catalog's scroll position is */}
        <div className="mt-2 shrink-0 border-t border-line pt-2.5">
          {/* base — quick light/dark flip */}
          <p className="pb-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('settings.themes.base')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant={store.scheme === 'light' ? 'default' : 'soft'}
              onClick={() => (store.scheme === 'light' ? undefined : store.toggleScheme())}
              aria-pressed={store.scheme === 'light'}
            >
              <Sun className="size-4" />
              {t('common.theme.light')}
            </Button>
            <Button
              variant={store.scheme === 'dark' ? 'default' : 'soft'}
              onClick={() => (store.scheme === 'dark' ? undefined : store.toggleScheme())}
              aria-pressed={store.scheme === 'dark'}
            >
              <Moon className="size-4" />
              {t('common.theme.dark')}
            </Button>
          </div>

          {/* font pairing */}
          <p className="pb-1.5 pt-3 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('settings.fonts.title')}
          </p>
          <div
            className="flex items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5"
            role="group"
            aria-label={t('settings.fonts.title')}
          >
            {FONT_PAIRS.map(({ id, labelKey }) => (
              <button
                key={id}
                type="button"
                onClick={() => store.setFontPair(id)}
                aria-pressed={store.fontPair === id}
                title={t(`settings.fonts.${id}Hint`)}
                className={cn(
                  'flex-1 rounded-md px-1.5 py-1 text-[0.625rem] font-bold capitalize transition-colors',
                  store.fontPair === id ? 'bg-primary text-primary-ink shadow-sm' : 'text-ink-faint hover:text-ink',
                )}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            className="mt-3 w-full"
            onClick={() => {
              store.randomize()
              toast.success(t('settings.themes.randomized'))
            }}
          >
            <Shuffle className="size-4" />
            {t('settings.themes.randomize')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
