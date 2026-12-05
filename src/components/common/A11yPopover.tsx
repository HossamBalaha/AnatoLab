import { useTranslation } from 'react-i18next'
import { Accessibility, Contrast, RotateCcw } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useThemeStore } from '@/stores/theme'
import { cn } from '@/lib/utils'

/**
 * A11yPopover — the dedicated accessibility button next to the search icon.
 * One surface, the quick display controls only: font size (A− / % / A+ /
 * reset) and the display toggles (high contrast, colour-blind-safe palette,
 * dyslexia-friendly font, reduced motion, larger focus rings). Everything
 * applies instantly, app-wide, and survives reloads.
 *
 * The reading voice and local-data management live EXCLUSIVELY in the
 * settings dialog (Settings → Reading Voice / Data Management) — they were
 * removed from this popover so the two surfaces never duplicate each other.
 */
export function A11yPopover({ children }: { children?: React.ReactNode }) {
  const { t } = useTranslation()
  const store = useThemeStore()

  const toggle = (key: 'reduceMotion' | 'colorblind' | 'focusRings' | 'readableFont') => (
    <label
      key={key}
      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface p-2.5 transition-colors hover:border-primary/50"
    >
      <span className="grid min-w-0">
        <span className="text-xs font-bold leading-tight">{t(`settings.a11y.${key}.label`)}</span>
        <span className="text-[0.625rem] leading-tight text-ink-faint">
          {t(`settings.a11y.${key}.hint`)}
        </span>
      </span>
      <Switch
        checked={store[key]}
        onCheckedChange={(v) => store.setPref(key, v)}
        aria-label={t(`settings.a11y.${key}.label`)}
      />
    </label>
  )

  return (
    <Popover>
      <PopoverTrigger asChild>
        {children ?? (
          <Button variant="ghost" size="icon" aria-label={t('settings.a11y.title')}>
            <Accessibility className="size-5" />
          </Button>
        )}
      </PopoverTrigger>
      {/* LAY-04: the width never exceeds a 320px viewport (min() keeps the
          comfortable 21.5rem on wider screens) */}
      <PopoverContent className="w-[min(21.5rem,calc(100vw-1.5rem))]" side="bottom" align="end">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
          {t('settings.a11y.title')}
        </p>

        {/* ——— font size stepper ——— */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-2.5">
          <Label className="text-xs font-bold">{t('settings.reading.fontSize')}</Label>
          <div className="flex items-center gap-1.5">
            <Button
              variant="soft"
              size="icon-sm"
              aria-label={t('settings.reading.smaller')}
              disabled={store.fontScale <= 0.875 + 0.001}
              onClick={() => store.bumpFont(-1)}
            >
              <span className="text-[0.6875rem] font-black">A−</span>
            </Button>
            <span
              className="w-12 text-center text-xs font-bold tabular-nums text-ink-soft"
              aria-live="polite"
            >
              {Math.round(store.fontScale * 100)}%
            </span>
            <Button
              variant="soft"
              size="icon-sm"
              aria-label={t('settings.reading.bigger')}
              disabled={store.fontScale >= 1.4 - 0.001}
              onClick={() => store.bumpFont(1)}
            >
              <span className="text-[0.8125rem] font-black">A+</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('settings.reading.resetSize')}
              disabled={Math.abs(store.fontScale - 1) < 0.001}
              onClick={() => store.resetFont()}
            >
              <RotateCcw className="size-3.5" />
            </Button>
          </div>
        </div>

        {/* ——— display toggles (high contrast first) ——— */}
        <div className="grid gap-2 pt-2">
          <label
            className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line bg-surface p-2.5 transition-colors hover:border-primary/50"
          >
            <span className="grid min-w-0">
              <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
                <Contrast className="size-3.5 text-primary" />
                {t('settings.a11y.highContrast.label')}
              </span>
              <span className="text-[0.625rem] leading-tight text-ink-faint">
                {t('settings.a11y.highContrast.hint')}
              </span>
            </span>
            <Switch
              checked={store.theme === 'contrast'}
              onCheckedChange={(on) => {
                if (on) {
                  store.setTheme('contrast')
                  return
                }
                // switching off must leave the contrast theme even if an
                // older preference (or a migrated legacy value) points at it
                const fallbackLight = store.lastLight === 'contrast' ? 'paperwhite' : store.lastLight
                const fallbackDark = store.lastDark === 'contrast' ? 'night' : store.lastDark
                store.setTheme(store.scheme === 'dark' ? fallbackDark : fallbackLight)
              }}
              aria-label={t('settings.a11y.highContrast.label')}
            />
          </label>
          {toggle('readableFont')}
          {toggle('colorblind')}
          {toggle('reduceMotion')}
          {toggle('focusRings')}
        </div>

        <p className={cn('pt-2.5 text-[0.625rem] leading-relaxed text-ink-faint')}>
          {t('settings.a11y.note')}
        </p>
      </PopoverContent>
    </Popover>
  )
}
