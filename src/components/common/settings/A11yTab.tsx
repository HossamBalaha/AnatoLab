import { useTranslation } from "react-i18next"
import { Contrast, Eye, Gauge, Sparkles, Type } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useThemeStore } from "@/stores/theme"
import { cn } from "@/lib/utils"

/** One labeled toggle row shared by the a11y and animations tabs. */
function ToggleRow({
  icon,
  label,
  hint,
  checked,
  onChange,
}: {
  icon: React.ReactNode
  label: string
  hint: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    // A plain div wrapper — a native <label> forwarded a second click onto
    // the Radix Switch (the AtlasControls double-toggle bug); the text side
    // toggles through the same onChange path instead (Task 6 hardening).
    <div className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50">
      <span className="grid min-w-0 gap-0.5" onClick={() => onChange(!checked)}>
        <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
          {icon}
          {label}
        </span>
        <span className="text-[0.625rem] leading-relaxed text-ink-faint">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}

/**
 * A11yTab — the Settings → Accessibility surface: font size stepper,
 * high contrast, dyslexia-friendly font, colour-blind-safe palette, larger
 * focus rings and reduced motion, all applied app-wide instantly.
 */
export function A11yTab() {
  const { t } = useTranslation()
  const store = useThemeStore()

  return (
    <div className="grid gap-3">
      {/* font size stepper */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Type className="size-3.5" />
          {t("settings.reading.title")}
        </p>
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/50 p-3">
          <Label className="text-xs font-bold">{t("settings.reading.fontSize")}</Label>
          <div className="flex items-center gap-1.5">
            <Button
              variant="soft"
              size="icon-sm"
              aria-label={t("settings.reading.smaller")}
              disabled={store.fontScale <= 0.875 + 0.001}
              onClick={() => store.bumpFont(-1)}
            >
              <span className="text-[0.6875rem] font-black">A−</span>
            </Button>
            <span className="w-12 text-center text-xs font-bold tabular-nums text-ink-soft" aria-live="polite">
              {Math.round(store.fontScale * 100)}%
            </span>
            <Button
              variant="soft"
              size="icon-sm"
              aria-label={t("settings.reading.bigger")}
              disabled={store.fontScale >= 1.4 - 0.001}
              onClick={() => store.bumpFont(1)}
            >
              <span className="text-[0.8125rem] font-black">A+</span>
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("settings.reading.resetSize")}
              disabled={Math.abs(store.fontScale - 1) < 0.001}
              onClick={() => store.resetFont()}
            >
              <span className="text-[0.6875rem] font-black">1×</span>
            </Button>
          </div>
        </div>
      </section>

      {/* display toggles — high contrast first (the a11y headline feature) */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Eye className="size-3.5" />
          {t("settings.a11y.displayTitle")}
        </p>
        <ToggleRow
          icon={<Contrast className="size-3.5 text-primary" />}
          label={t("settings.a11y.highContrast.label")}
          hint={t("settings.a11y.highContrast.hint")}
          checked={store.theme === "contrast"}
          onChange={(on) => {
            if (on) {
              store.setTheme("contrast")
              return
            }
            // switching off must land on a theme that is NOT high contrast
            const fallbackLight = store.lastLight === "contrast" ? "paperwhite" : store.lastLight
            const fallbackDark = store.lastDark === "contrast" ? "night" : store.lastDark
            store.setTheme(store.scheme === "dark" ? fallbackDark : fallbackLight)
          }}
        />
        <ToggleRow
          icon={<Type className="size-3.5 text-primary" />}
          label={t("settings.a11y.readableFont.label")}
          hint={t("settings.a11y.readableFont.hint")}
          checked={store.readableFont}
          onChange={(v) => store.setPref("readableFont", v)}
        />
        <ToggleRow
          icon={<Eye className="size-3.5 text-primary" />}
          label={t("settings.a11y.colorblind.label")}
          hint={t("settings.a11y.colorblind.hint")}
          checked={store.colorblind}
          onChange={(v) => store.setPref("colorblind", v)}
        />
        <ToggleRow
          icon={<Sparkles className="size-3.5 text-primary" />}
          label={t("settings.a11y.focusRings.label")}
          hint={t("settings.a11y.focusRings.hint")}
          checked={store.focusRings}
          onChange={(v) => store.setPref("focusRings", v)}
        />
        <ToggleRow
          icon={<Gauge className="size-3.5 text-primary" />}
          label={t("settings.a11y.reduceMotion.label")}
          hint={t("settings.a11y.reduceMotion.hint")}
          checked={store.reduceMotion}
          onChange={(v) => store.setPref("reduceMotion", v)}
        />
      </section>

      <p className={cn("text-[0.625rem] leading-relaxed text-ink-faint")}>{t("settings.a11y.note")}</p>
    </div>
  )
}
