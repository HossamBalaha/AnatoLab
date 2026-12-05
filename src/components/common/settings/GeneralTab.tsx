import { useTranslation } from "react-i18next"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Download, Globe, Keyboard, Library, Mouse, Palette, Type, Sparkles, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Tip } from "@/components/ui/tooltip"
import { ShortcutsOverlay, atlasShortcutSections } from "@/components/common/ShortcutsOverlay"
import { SWATCH, ThemePopover } from "@/components/common/ThemePopover"
import { setLanguage, LANGUAGES } from "@/i18n"
import { useThemeStore } from "@/stores/theme"
import { useAgeGateStore } from "@/stores/ageGate"
import { cn } from "@/lib/utils"

const SHORTCUTS: [string, string][] = [
  ["Ctrl / ⌘ + K", "nav.searchShortcut"],
  ["← →", "viewer.nav.skLeftRight"],
  ["↑ ↓", "viewer.nav.skUpDown"],
  ["Shift + ← → ↑ ↓", "viewer.nav.skPan"],
  ["+ / −", "viewer.nav.skZoom"],
  ["0", "viewer.nav.skReset"],
]

/** The export-density ladder (Settings → General → Export) — every PNG export
 *  (lab graphs, 3D stills, progress charts) renders at the chosen DPI and
 *  stamps it into the file. The screen band (96–384) plus the two print-grade
 *  densities 600 and 720 DPI for professional print pipelines and
 *  poster-sized lab graphs. */
const EXPORT_DPI_STEPS: number[] = [96, 150, 192, 288, 384, 600, 720]

/**
 * GeneralTab — the Settings → General surface: app behaviour, an
 * appearance summary (current theme, font pairing and text scale, with the
 * toolbar palette one click away), a live snapshot of the content library
 * and the keyboard reference. The full Appearance & Accessibility surfaces
 * stay in the top-bar popovers (palette + accessibility icons).
 */
export function GeneralTab() {
  const { t, i18n } = useTranslation()
  const store = useThemeStore()
  const age = useAgeGateStore((s) => s.age)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [stats, setStats] = useState<{
    structures: number
    labs: number
    questions: number
    flashcards: number
  } | null>(null)

  // live content snapshot from the shipped stats manifest
  useEffect(() => {
    let alive = true
    fetch(new URL('data/stats.json', document.baseURI).href)
      .then((r) => r.json())
      .then((s) => {
        if (alive) setStats(s)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const statRows: [string, number | undefined][] = [
    [t('settings.general.statStructures'), stats?.structures],
    [t('settings.general.statLabs'), stats?.labs],
    [t('settings.general.statQuestions'), stats?.questions],
    [t('settings.general.statFlashcards'), stats?.flashcards],
  ]

  return (
    <div className="grid gap-3">
      {/* ——— behaviour ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Sparkles className="size-3.5" />
          {t("settings.general.behaviourTitle")}
        </p>
        {/* ——— the language switcher (I18N-MAJOR): English and العربية ship
            the full key set; twelve more majors carry the core interface with
            per-key English fallback — the badge on each chip says which. ——— */}
        <div className="flex flex-col gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="grid min-w-0 gap-0.5">
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <Globe className="size-3.5" aria-hidden />
                {t("settings.general.language")}
              </span>
              <span className="text-[0.625rem] leading-relaxed text-ink-faint">
                {t("settings.general.languageHint")}
              </span>
            </span>
          </div>
          <div
            className="grid grid-cols-3 gap-1 sm:grid-cols-4"
            role="radiogroup"
            aria-label={t("settings.general.language")}
          >
            {LANGUAGES.map((lang) => {
              const active = i18n.language === lang.id
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`lang-${lang.id}`}
                  className={cn(
                    "flex min-w-0 flex-col items-center gap-0.5 rounded-xl border px-2 py-1.5 transition-colors",
                    active
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-line bg-surface text-ink-soft hover:border-primary/60 hover:text-ink",
                    lang.dir === "rtl" && "dir-rtl",
                  )}
                  onClick={() => {
                    setLanguage(lang.id)
                    toast.success(t("settings.general.languageSet"))
                  }}
                >
                  <span className="truncate text-xs font-bold" dir={lang.dir}>
                    {lang.nativeName}
                  </span>
                  <span
                    className={cn(
                      "text-[0.5625rem] font-bold uppercase tracking-wider",
                      active ? "text-primary/80" : "text-ink-faint",
                    )}
                  >
                    {lang.complete ? "100%" : "core"}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3">
          <span className="grid min-w-0 gap-0.5">
            <span className="text-xs font-bold">{t("settings.general.mouseHints")}</span>
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">
              {t("settings.general.mouseHintsHint")}
            </span>
          </span>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5"
            onClick={() => {
              try {
                localStorage.removeItem("al-mouse-hints-dismissed")
              } catch {
                /* private mode */
              }
              // Broadcast the reset so a mounted MouseHints chip re-shows
              // immediately instead of waiting for the next atlas mount.
              window.dispatchEvent(new CustomEvent("al-mouse-hints-reset"))
              // Visible confirmation — the restore otherwise gives no feedback.
              toast.success(t("settings.general.mouseHintsRestored"))
            }}
          >
            <Mouse className="size-3.5" />
            {t("settings.general.mouseHintsAgain")}
          </Button>
        </div>
      </section>

      <Separator />

      {/* ——— export density — the DPI every PNG export carries ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Download className="size-3.5" />
          {t("settings.export.title")}
        </p>
        <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="grid min-w-0 gap-0.5">
              <span className="text-xs font-bold">{t("settings.export.dpi.label")}</span>
              <span className="text-[0.625rem] leading-relaxed text-ink-faint">
                {t("settings.export.dpi.hint")}
              </span>
            </span>
            <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 font-mono text-xs font-black tabular-nums text-primary">
              {store.exportDpi}
            </span>
          </div>
          <div
            className="grid grid-cols-4 gap-1 sm:grid-cols-7"
            role="group"
            aria-label={t("settings.export.dpi.label")}
          >
            {EXPORT_DPI_STEPS.map((dpi) => (
              <button
                key={dpi}
                type="button"
                onClick={() => store.setPref("exportDpi", dpi)}
                aria-pressed={store.exportDpi === dpi}
                title={t("settings.export.dpi.stepHint", { count: Math.round(dpi / 96) })}
                className={cn(
                  "rounded-lg px-1 py-1.5 font-mono text-[0.6875rem] font-bold tabular-nums transition-colors",
                  store.exportDpi === dpi
                    ? "bg-primary text-primary-ink shadow-sm"
                    : "bg-surface text-ink-faint hover:text-ink",
                )}
              >
                {dpi}
              </button>
            ))}
          </div>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.export.dpi.note")}
          </p>
        </div>
      </section>

      <Separator />

      {/* ——— age confirmation — the entry interview's answer ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <UserRound className="size-3.5" />
          {t("settings.age.title")}
        </p>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3">
          <span className="grid min-w-0 gap-0.5">
            <span className="text-xs font-bold">{t("settings.age.label")}</span>
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">
              {t("settings.age.hint")}
            </span>
          </span>
          <Button
            variant="outline"
            size="sm"
            className="shrink-0 gap-1.5"
            onClick={() => {
              // re-open the entry interview — the overlay owns the viewport
              // until the new age is confirmed
              useAgeGateStore.getState().reset()
              toast.info(t("settings.age.reasked"))
            }}
          >
            <UserRound className="size-3.5" />
            {age != null ? t("settings.age.change", { count: age }) : t("settings.age.set")}
          </Button>
        </div>
      </section>

      <Separator />

      {/* ——— appearance summary — the current look at a glance, with the
          toolbar palette one click away ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Palette className="size-3.5" />
          {t("settings.appearance.title")}
        </p>
        <div className="grid gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.appearance.summary")}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <div className="grid gap-1 rounded-xl border border-line bg-surface p-2.5">
              <span className="flex items-center gap-1.5 text-[0.625rem] font-bold text-ink-faint">
                <Palette className="size-3" />
                {t("settings.appearance.theme")}
              </span>
              <span className="flex min-w-0 items-center gap-1.5">
                <span className="flex shrink-0 gap-1" aria-hidden>
                  {(SWATCH[store.theme] ?? SWATCH.custom).map((c) => (
                    <span key={c} className="size-3 rounded-full border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                <span className="truncate text-xs font-bold">{t(`settings.themes.${store.theme}`)}</span>
              </span>
            </div>
            <div className="grid gap-1 rounded-xl border border-line bg-surface p-2.5">
              <span className="flex items-center gap-1.5 text-[0.625rem] font-bold text-ink-faint">
                <Type className="size-3" />
                {t("settings.appearance.fonts")}
              </span>
              <span className="truncate text-xs font-bold">{t(`settings.fonts.${store.fontPair}`)}</span>
            </div>
            <div className="grid gap-1 rounded-xl border border-line bg-surface p-2.5">
              <span className="flex items-center gap-1.5 text-[0.625rem] font-bold text-ink-faint">
                <Sparkles className="size-3" />
                {t("settings.appearance.scale")}
              </span>
              <span className="text-xs font-bold tabular-nums">{Math.round(store.fontScale * 100)}%</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="max-w-md text-[0.625rem] leading-relaxed text-ink-faint">
              {t("settings.appearance.a11y")}
            </span>
            {/* the button opens the exact same toolbar palette popover */}
            <ThemePopover>
              <Tip label={t("settings.appearance.change")} hint={t("settings.appearance.a11y")}>
                <Button variant="outline" size="sm" className="shrink-0 gap-1.5">
                  <Palette className="size-3.5" />
                  {t("settings.appearance.change")}
                </Button>
              </Tip>
            </ThemePopover>
          </div>
        </div>
      </section>

      <Separator />

      {/* ——— content snapshot ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Library className="size-3.5" />
          {t("settings.general.statsTitle")}
        </p>
        <div className="grid grid-cols-2 gap-2">
          {statRows.map(([label, value]) => (
            <div
              key={label}
              className={cn(
                "grid gap-0.5 rounded-2xl border border-line bg-surface-2/50 p-2.5",
                value == null && "animate-pulse",
              )}
            >
              <span className="text-lg font-black tabular-nums leading-none text-primary">
                {value == null ? "—" : value.toLocaleString()}
              </span>
              <span className="text-[0.625rem] font-bold text-ink-faint">{label}</span>
            </div>
          ))}
        </div>
      </section>

      <Separator />

      {/* ——— shortcuts ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Keyboard className="size-3.5" />
          {t("settings.shortcuts.title")}
        </p>
        <div className="grid gap-1.5">
          {SHORTCUTS.map(([key, labelKey]) => (
            <div key={key} className="flex items-center justify-between gap-3">
              <span className="text-xs text-ink-soft">{t(labelKey)}</span>
              <kbd className="rounded-md border border-line bg-surface-2 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-ink-soft">
                {key}
              </kbd>
            </div>
          ))}
        </div>
        <Tip label={t("settings.shortcuts.openAll")} hint={t("settings.shortcuts.title")}>
          <Button
            type="button"
            variant="outline"
            onClick={() => setShortcutsOpen(true)}
            className="justify-self-start rounded-xl border border-line-strong bg-surface px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-surface-2"
          >
            {t("settings.shortcuts.openAll")}
          </Button>
        </Tip>
      </section>

      <ShortcutsOverlay open={shortcutsOpen} onOpenChange={setShortcutsOpen} sections={atlasShortcutSections()} />
    </div>
  )
}
