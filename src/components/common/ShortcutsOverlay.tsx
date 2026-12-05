import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export interface ShortcutSection {
  titleKey: string
  items: [string, string][] // [keys, labelKey]
}

/**
 * ShortcutsOverlay — the `?` cheatsheet: every keyboard shortcut in one
 * place, discoverable instead of secret.
 */
export function ShortcutsOverlay({
  open,
  onOpenChange,
  sections,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  sections: ShortcutSection[]
}) {
  const { t } = useTranslation()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="al-scroll-soft max-h-[80vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-black tracking-tight">
            <Keyboard className="size-5 text-primary" />
            {t('settings.shortcuts.title')}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 p-1">
          {sections.map((sec) => (
            <section key={sec.titleKey} className="grid gap-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                {t(sec.titleKey)}
              </p>
              {sec.items.map(([keys, labelKey]) => (
                <div key={keys} className="flex items-center justify-between gap-3">
                  <span className="text-xs text-ink-soft">{t(labelKey)}</span>
                  <kbd className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-ink-soft">
                    {keys}
                  </kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** Shared sections used by both the Atlas and the settings dialog. */
export function atlasShortcutSections(): ShortcutSection[] {
  return [
    {
      titleKey: 'settings.shortcuts.titleEverywhere',
      items: [
        ['Ctrl / ⌘ + K', 'nav.searchShortcut'],
        ['?', 'settings.shortcuts.cheats'],
        ['/', 'settings.shortcuts.filter'],
      ],
    },
    {
      titleKey: 'settings.shortcuts.titleViewer',
      items: [
        ['← → ↑ ↓', 'viewer.nav.skLeftRight'],
        ['Shift + ← → ↑ ↓', 'viewer.nav.skPan'],
        ['+ / −', 'viewer.nav.skZoom'],
        ['0', 'viewer.nav.skReset'],
      ],
    },
    {
      titleKey: 'settings.shortcuts.titleAtlas',
      items: [
        ['↑ / ↓', 'settings.shortcuts.walkList'],
        ['Enter', 'settings.shortcuts.openSelected'],
      ],
    },
    {
      titleKey: 'settings.shortcuts.titleLab',
      items: [
        ['Space', 'settings.shortcuts.playPause'],
        ['← / →', 'settings.shortcuts.stepPrevNext'],
        [', / .', 'settings.shortcuts.frameStep'],
        ['N', 'settings.shortcuts.narrate'],
      ],
    },
  ]
}
