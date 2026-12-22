import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Keyboard, RotateCcw, Settings2 } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import {
  ActiveBindings,
  BUILT_IN_PROFILES,
  BuildBindingFromEvent,
  ClearProfileCustom,
  DisplayBinding,
  LoadShortcutConfig,
  SetActiveProfile,
  SetCustomBinding,
  ShortcutActionLabelKeys,
  SHORTCUT_ACTIONS,
  SubscribeShortcuts,
  type ShortcutAction,
  type ShortcutConfig,
} from '@/lib/shortcuts'

export interface ShortcutSection {
  titleKey: string
  items: [string, string][] // [keys, labelKey]
}

/** One registry row's kbd chips — the binding's alternates each get a chip,
 *  an unbound action says so honestly. */
function BindingChips({ binding, unbound }: { binding: string; unbound: string }) {
  const chips = DisplayBinding(binding)
  if (chips.length === 0) {
    return <span className="text-[0.6875rem] font-semibold text-ink-faint">{unbound}</span>
  }
  return (
    <span className="flex flex-wrap items-center justify-end gap-1">
      {chips.map((chip) => (
        <kbd
          key={chip}
          className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-ink-soft"
        >
          {chip}
        </kbd>
      ))}
    </span>
  )
}

/**
 * ShortcutsOverlay — the `?` cheatsheet, now the LIVE keyboard registry
 * (KEY-PROFILES): every global action and its active binding from the
 * central registry, a profile switcher (default / one right hand / vim),
 * and Customize rows that remap an action by listening for the next
 * keypress. The in-context shortcuts callers pass through `sections`
 * (the 3D viewer, the atlas list, the lab player) render below — those
 * are page-local and stay where they are bound.
 */
export function ShortcutsOverlay({
  open,
  onOpenChange,
  sections,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  /** the in-context (page-local) shortcut tables the callers pass today. */
  sections?: ShortcutSection[]
}) {
  const { t } = useTranslation()
  const [config, setConfig] = useState<ShortcutConfig>(() => LoadShortcutConfig())
  // the action whose row is listening for its replacement keypress
  const [listenAction, setListenAction] = useState<ShortcutAction | null>(null)

  // live: any registry change (a switch, a remap, a reset) re-renders
  useEffect(() => {
    const stop = SubscribeShortcuts(() => setConfig(LoadShortcutConfig()))
    return stop
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  // the Customize capture: while a row is armed, the NEXT keypress becomes
  // its binding (captured before any other listener, including this dialog's
  // own Escape-close and the TopBar's global bindings). Escape cancels.
  useEffect(() => {
    if (listenAction == null) return
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') {
        setListenAction(null)
        return
      }
      const binding = BuildBindingFromEvent(e)
      if (binding.length === 0) return
      SetCustomBinding(config.profileId, listenAction, binding)
      setListenAction(null)
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [listenAction, config.profileId])

  const bindings = ActiveBindings(config)
  const activeProfile = BUILT_IN_PROFILES.find((p) => p.id === config.profileId) ?? BUILT_IN_PROFILES[0]!
  const overrides = config.custom[activeProfile.id] ?? {}
  const hasCustom = Object.values(overrides).some((v) => v != null)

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
          {/* ——— the profile switcher (KEY-PROFILES) ——— */}
          <section className="grid gap-1.5">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t('platform.shortcuts.profileLabel')}
            </p>
            <p className="mb-0 text-[0.6875rem] leading-relaxed text-ink-faint">{t('platform.shortcuts.profileHint')}</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('platform.shortcuts.profileLabel')}>
              {BUILT_IN_PROFILES.map((profile) => {
                const active = profile.id === config.profileId
                return (
                  <Button
                    key={profile.id}
                    variant={active ? 'soft' : 'ghost'}
                    className={active ? 'h-7 border border-primary/40 px-2.5 text-[0.6875rem] text-primary' : 'h-7 px-2.5 text-[0.6875rem]'}
                    aria-pressed={active}
                    onClick={() => SetActiveProfile(profile.id)}
                  >
                    {t(profile.labelKey)}
                  </Button>
                )
              })}
            </div>
            {hasCustom && (
              <Button
                variant="ghost"
                className="h-7 w-fit px-2.5 text-[0.6875rem]"
                onClick={() => ClearProfileCustom(config.profileId)}
              >
                <RotateCcw className="size-3.5" aria-hidden />
                {t('platform.shortcuts.resetProfile')}
              </Button>
            )}
          </section>

          {/* ——— the registry rows: one per global action ——— */}
          <section className="grid gap-1">
            <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t('settings.shortcuts.titleEverywhere')}
            </p>
            {SHORTCUT_ACTIONS.map((action) => {
              const custom = overrides[action]
              const listening = listenAction === action
              return (
                <div
                  key={action}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/40 px-2.5 py-1.5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-ink-soft">{t(ShortcutActionLabelKeys[action])}</span>
                    {/* the honest provenance badge: which profile (or custom
                        override) the live binding comes from */}
                    <span className="mt-0.5 flex items-center gap-1.5">
                      <span className="rounded-full border border-line bg-surface px-1.5 py-px text-[0.5625rem] font-bold uppercase tracking-wide text-ink-faint">
                        {t('platform.shortcuts.fromProfile')} · {t(activeProfile.labelKey)}
                      </span>
                      {custom != null && (
                        <span className="rounded-full border border-primary/30 bg-primary-soft/50 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-primary">
                          {t('platform.shortcuts.customBadge')}
                        </span>
                      )}
                    </span>
                  </span>
                  {listening ? (
                    <span className="shrink-0 animate-pulse text-[0.6875rem] font-bold text-primary">
                      {t('platform.shortcuts.listening')}
                    </span>
                  ) : (
                    <BindingChips binding={bindings[action]} unbound={t('platform.shortcuts.unbound')} />
                  )}
                  <span className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      className="h-7 px-2 text-[0.625rem]"
                      aria-label={`${t('platform.shortcuts.customize')} — ${t(ShortcutActionLabelKeys[action])}`}
                      onClick={() => setListenAction(listening ? null : action)}
                    >
                      <Settings2 className="size-3.5" aria-hidden />
                      {listening ? t('platform.shortcuts.cancel') : t('platform.shortcuts.customize')}
                    </Button>
                    {custom != null && (
                      <Button
                        variant="ghost"
                        className="h-7 px-2 text-[0.625rem]"
                        aria-label={`${t('platform.shortcuts.resetRow')} — ${t(ShortcutActionLabelKeys[action])}`}
                        onClick={() => SetCustomBinding(config.profileId, action, '')}
                      >
                        <RotateCcw className="size-3.5" aria-hidden />
                        {t('platform.shortcuts.resetRow')}
                      </Button>
                    )}
                  </span>
                </div>
              )
            })}
          </section>

          {/* ——— the in-context tables the callers pass (viewer, atlas, labs) ——— */}
          {sections != null && sections.length > 0 && (
            <section className="grid gap-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-faint">
                {t('platform.shortcuts.contextTitle')}
              </p>
              {sections.map((sec) => (
                <div key={sec.titleKey} className="grid gap-1.5">
                  <p className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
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
                </div>
              ))}
            </section>
          )}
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
