import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Brain, Contrast, Ear, Eye, Gauge, Gamepad2, Hand, Sparkles, Type, Upload } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useThemeStore, type GazeControl } from "@/stores/theme"
import { SwitchControlRuntime } from "@/lib/switchAccess"
import { GazeRuntimeControl } from "@/lib/eyeTracking"
import { OPEN_EXPLORER_EVENT, isViewerActive } from "@/components/common/StructureExplorer"
import { HapticsEnabled, SetHapticsEnabled } from "@/lib/audioHaptics"
import {
  ImportSignLanguageVideos,
  ListSignLanguageVideos,
  RemoveSignLanguageVideo,
  SIGN_LANGUAGE_UPDATE_EVENT,
  SignLanguageStorageAvailable,
} from "@/lib/a11y/signLanguage"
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

/** The single-switch sweep cadences (ms) — the scanning speed options. */
const SWITCH_SPEEDS: { ms: 800 | 1200 | 1800; labelKey: string }[] = [
  { ms: 800, labelKey: "settings.a11y.switchFast" },
  { ms: 1200, labelKey: "settings.a11y.switchNormal" },
  { ms: 1800, labelKey: "settings.a11y.switchSlow" },
]

/** The gaze-control modes: off, dwell-to-select, dwell + the 3D orbit nudge. */
const GAZE_MODES: { id: GazeControl; labelKey: string }[] = [
  { id: "off", labelKey: "settings.a11y.gazeOff" },
  { id: "dwell", labelKey: "settings.a11y.gazeDwell" },
  { id: "orbit", labelKey: "settings.a11y.gazeOrbit" },
]

/**
 * SignLanguageManager — the local clip pack under the overlay toggle: import
 * the user's own interpretation videos (named after structure ids), show the
 * honest stored count, and remove them. Nothing ships with the app — the
 * pack is entirely device-local.
 */
function SignLanguageManager() {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [count, setCount] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [skipped, setSkipped] = useState(0)

  // the registry count follows every import / removal, including the ones
  // other surfaces (the settings data tab, a second tab) perform
  const refresh = useCallback(async () => {
    const idx = await ListSignLanguageVideos()
    setCount(Object.keys(idx).length)
  }, [])

  useEffect(() => {
    void refresh()
    void SignLanguageStorageAvailable().then((ok) => {
      setUnavailable(!ok)
    })
    const onUpdate = () => {
      void refresh()
    }
    window.addEventListener(SIGN_LANGUAGE_UPDATE_EVENT, onUpdate)
    return () => {
      window.removeEventListener(SIGN_LANGUAGE_UPDATE_EVENT, onUpdate)
    }
  }, [refresh])

  const onImport = async (fileList: FileList) => {
    setBusy(true)
    try {
      const result = await ImportSignLanguageVideos(Array.from(fileList))
      setSkipped(result.skipped.length)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  const onRemoveAll = async () => {
    setBusy(true)
    try {
      const idx = await ListSignLanguageVideos()
      for (const termId of Object.keys(idx)) {
        await RemoveSignLanguageVideo(termId)
      }
      setSkipped(0)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
      {/* the hidden picker — a labelled, reachable button triggers it */}
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm"
        multiple
        className="hidden"
        aria-label={t("settings.a11y.signImport")}
        onChange={(e) => {
          const list = e.currentTarget.files
          e.currentTarget.value = ""
          if (list && list.length > 0) void onImport(list)
        }}
      />
      <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.a11y.signImportHint")}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          variant="soft"
          size="sm"
          disabled={unavailable || busy}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="size-3.5" aria-hidden />
          {t("settings.a11y.signImport")}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={!count || busy}
          onClick={() => void onRemoveAll()}
        >
          {t("settings.a11y.signRemoveAll")}
        </Button>
        {count != null && (
          <span className="text-[0.625rem] font-bold tabular-nums text-ink-faint" aria-live="polite">
            {t("settings.a11y.signStored", { n: count })}
          </span>
        )}
      </div>
      {skipped > 0 && (
        <p className="mb-0 text-[0.625rem] leading-relaxed text-amber">
          {t("settings.a11y.signSkipped", { n: skipped })}
        </p>
      )}
      {unavailable && (
        <p className="mb-0 text-[0.625rem] leading-relaxed text-amber">{t("settings.a11y.signUnavailable")}</p>
      )}
    </div>
  )
}

/**
 * A11yTab — the Settings → Accessibility surface: font size stepper,
 * high contrast, dyslexia-friendly font (tuned per script), colour-blind
 * palette, larger focus rings and reduced motion, the cognitive-load
 * profile (focus mode), the sign-language overlay, and the interaction
 * profiles (single-switch scanning, eye tracking, the audio-haptic 3D
 * explorer with its mobile vibration channel) — all applied app-wide
 * instantly.
 */
export function A11yTab() {
  const { t } = useTranslation()
  const store = useThemeStore()
  // the interaction runtimes are global singletons — these control surfaces
  // only sync the persisted preferences (they deliberately keep running
  // after this tab unmounts, like every OS accessibility profile)
  const viewerLive = isViewerActive()
  // the mobile vibration channel is session-scoped (haptics are their own
  // channel, never muted by the motion preferences) — this switch syncs
  // the live module flag only
  const [haptics, setHaptics] = useState(HapticsEnabled())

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

      {/* ——— cognitive load — the focus-mode profile: hides non-essential
          overlays and re-presents dense surfaces as smaller chunks ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Brain className="size-3.5" />
          {t("settings.a11y.cognitiveTitle")}
        </p>
        <ToggleRow
          icon={<Brain className="size-3.5 text-primary" />}
          label={t("settings.a11y.focusMode.label")}
          hint={t("settings.a11y.focusMode.hint")}
          checked={store.focusMode}
          onChange={(v) => store.setPref("focusMode", v)}
        />
      </section>

      {/* ——— sign language — the bring-your-own interpretation pack ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Hand className="size-3.5" />
          {t("settings.a11y.signLanguageTitle")}
        </p>
        <ToggleRow
          icon={<Hand className="size-3.5 text-primary" />}
          label={t("settings.a11y.signLanguage.label")}
          hint={t("settings.a11y.signLanguage.hint")}
          checked={store.signLanguageOverlay}
          onChange={(v) => store.setPref("signLanguageOverlay", v)}
        />
        <SignLanguageManager />
      </section>

      {/* ——— interaction profiles: single-switch scanning, eye tracking,
          and the audio-haptic 3D structure explorer ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Gamepad2 className="size-3.5" />
          {t("settings.a11y.interactionTitle")}
        </p>
        <ToggleRow
          icon={<Gamepad2 className="size-3.5 text-primary" />}
          label={t("settings.switchAccessTitle")}
          hint={t("settings.switchAccessHint")}
          checked={store.switchAccess}
          onChange={(v) => store.setPref("switchAccess", v)}
        />
        {/* the sweep cadence — one relaxed beat per item by default */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <Label className="text-xs font-bold">{t("settings.a11y.switchInterval")}</Label>
          <div className="grid grid-cols-3 gap-1.5">
            {SWITCH_SPEEDS.map(({ ms, labelKey }) => (
              <button
                key={ms}
                type="button"
                disabled={!store.switchAccess}
                onClick={() => store.setPref("switchIntervalMs", ms)}
                aria-pressed={store.switchIntervalMs === ms}
                className={cn(
                  "rounded-xl border px-2 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  store.switchIntervalMs === ms
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-surface text-ink-soft hover:border-primary/50",
                  !store.switchAccess && "cursor-not-allowed opacity-50",
                )}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
        </div>
        {/* the gaze modes: off / dwell-to-select / dwell + orbit nudge */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <Label className="text-xs font-bold">{t("settings.eyetrackTitle")}</Label>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.eyetrackHint")}</p>
          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
            {GAZE_MODES.map(({ id, labelKey }) => (
              <button
                key={id}
                type="button"
                onClick={() => store.setPref("gazeControl", id)}
                aria-pressed={store.gazeControl === id}
                className={cn(
                  "rounded-xl border px-2 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  store.gazeControl === id
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-surface text-ink-soft hover:border-primary/50",
                )}
              >
                {t(labelKey)}
              </button>
            ))}
          </div>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.a11y.gazeNote")}</p>
        </div>
        {/* the audio-haptic 3D structure explorer — the screen-reader 3D
            surface; it needs a live 3D view, so the launcher is honest
            about that instead of silently doing nothing */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="grid min-w-0 gap-0.5">
              <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
                <Ear className="size-3.5 text-primary" />
                {t("settings.a11y.explore3d.label")}
              </span>
              <span className="text-[0.625rem] leading-relaxed text-ink-faint">
                {t("settings.a11y.explore3d.hint")}
              </span>
            </span>
            <Button
              variant="soft"
              size="sm"
              disabled={!viewerLive}
              onClick={(e) => {
                // the explorer rides the newest 3D view; dispatching on the
                // button itself lets it return the focus here on ESC
                e.currentTarget.dispatchEvent(new CustomEvent(OPEN_EXPLORER_EVENT))
              }}
            >
              <Ear className="size-3.5" aria-hidden />
              {t("settings.a11y.explore3d.open")}
            </Button>
          </div>
          {/* the phone vibration channel of the same explorer — session-level
              (haptics are their own channel, never tied to motion prefs) */}
          <div className="flex items-center justify-between gap-3 border-t border-line pt-1.5">
            <span className="grid min-w-0 gap-0.5">
              <span className="flex items-center gap-1.5 text-[0.6875rem] font-bold leading-tight">
                <Gauge className="size-3 text-primary" />
                {t("settings.a11y.explore3d.haptics")}
              </span>
              <span className="text-[0.625rem] leading-relaxed text-ink-faint">
                {t("settings.a11y.explore3d.hapticsHint")}
              </span>
            </span>
            <Switch
              checked={haptics}
              onCheckedChange={(v) => {
                SetHapticsEnabled(v)
                setHaptics(v)
              }}
              aria-label={t("settings.a11y.explore3d.haptics")}
            />
          </div>
          {!viewerLive && (
            <p className="mb-0 text-[0.625rem] leading-relaxed text-amber">{t("settings.a11y.explore3d.none")}</p>
          )}
        </div>
      </section>

      {/* the global interaction runtimes — singleton control surfaces that
          outlive this tab (switch scanning, gaze dwell + orbit) */}
      <SwitchControlRuntime />
      <GazeRuntimeControl />

      <p className={cn("text-[0.625rem] leading-relaxed text-ink-faint")}>{t("settings.a11y.note")}</p>
    </div>
  )
}
