import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  ArrowUpFromLine, Gauge, Layers3, Orbit, Sparkles, SplitSquareVertical, SunMedium, Timer, Wand2, Waves, Zap,
} from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { SIM_SPEED_STEPS } from "@/features/physiology/components/MiniPlayer"
import { EffectPreviewSample } from "@/components/common/Transitions"
import { useThemeStore, type Prefs } from "@/stores/theme"
import { cn } from "@/lib/utils"

/**
 * AnimationsTab — the Settings → Animations surface: the full motion console.
 * Beyond the classic masters (flashcard 3D flip, reduce motion, interface
 * transitions, simulation speed), the tab now tunes the whole transition
 * vocabulary — duration, easing preset, stagger, the page-exchange effect
 * style (slide / fade / zoom / flip / blur), the 3D cinematic focus
 * flights — and switches each decorative animation family (skeleton shimmer,
 * lab ambient sweeps, brand micro-beats) independently. Every control
 * applies instantly and is remembered on the device.
 */

/** The easing preset ladder (Settings → Animations → easing). */
const EASE_PRESETS: { id: Prefs['animEase']; labelKey: string; hintKey: string }[] = [
  { id: 'standard', labelKey: 'settings.animations.easeStandard', hintKey: 'settings.animations.easeStandardHint' },
  { id: 'entrance', labelKey: 'settings.animations.easeEntrance', hintKey: 'settings.animations.easeEntranceHint' },
  { id: 'snappy', labelKey: 'settings.animations.easeSnappy', hintKey: 'settings.animations.easeSnappyHint' },
  { id: 'smooth', labelKey: 'settings.animations.easeSmooth', hintKey: 'settings.animations.easeSmoothHint' },
]

/** The page-exchange effect-style ladder (Settings → Animations → style). */
const STYLE_PRESETS: { id: Prefs['animStyle']; labelKey: string; hintKey: string }[] = [
  { id: 'slide', labelKey: 'settings.animations.styleSlide', hintKey: 'settings.animations.styleSlideHint' },
  { id: 'fade', labelKey: 'settings.animations.styleFade', hintKey: 'settings.animations.styleFadeHint' },
  { id: 'zoom', labelKey: 'settings.animations.styleZoom', hintKey: 'settings.animations.styleZoomHint' },
  { id: 'flip', labelKey: 'settings.animations.styleFlip', hintKey: 'settings.animations.styleFlipHint' },
  { id: 'blur', labelKey: 'settings.animations.styleBlur', hintKey: 'settings.animations.styleBlurHint' },
  { id: 'rise', labelKey: 'settings.animations.styleRise', hintKey: 'settings.animations.styleRiseHint' },
  { id: 'fold', labelKey: 'settings.animations.styleFold', hintKey: 'settings.animations.styleFoldHint' },
  { id: 'glow', labelKey: 'settings.animations.styleGlow', hintKey: 'settings.animations.styleGlowHint' },
]

/** The motion-intensity ladder (Settings → Animations → intensity): the
 *  travel-distance / amplitude multiplier every transition composes from. */
const INTENSITY_PRESETS: { value: number; labelKey: string; hintKey: string }[] = [
  { value: 0.5, labelKey: 'settings.animations.intensitySubtle', hintKey: 'settings.animations.intensitySubtleHint' },
  { value: 1, labelKey: 'settings.animations.intensityStandard', hintKey: 'settings.animations.intensityStandardHint' },
  { value: 1.5, labelKey: 'settings.animations.intensityDramatic', hintKey: 'settings.animations.intensityDramaticHint' },
]

/** A labelled switch row — the shared atom of the animation console. */
function AnimSwitchRow({
  icon: Icon,
  label,
  hint,
  checked,
  onCheckedChange,
  disabled,
}: {
  icon: typeof Sparkles
  label: string
  hint: string
  checked: boolean
  onCheckedChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <div
      className={cn(
        "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      <span className="grid min-w-0 gap-0.5" onClick={() => onCheckedChange(!checked)}>
        <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
          <Icon className="size-3.5 text-primary" />
          {label}
        </span>
        <span className="text-[0.625rem] leading-relaxed text-ink-faint">{hint}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onCheckedChange} aria-label={label} />
    </div>
  )
}

export function AnimationsTab() {
  const { t } = useTranslation()
  const store = useThemeStore()
  // the live-preview swap key — bumping it replays the composed effect
  const [previewKey, setPreviewKey] = useState(0)

  return (
    <div className="grid gap-3">
      {/* ——— the masters ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Sparkles className="size-3.5" />
          {t("settings.animations.title")}
        </p>
        <AnimSwitchRow
          icon={Layers3}
          label={t("settings.animations.flip.label")}
          hint={t("settings.animations.flip.hint")}
          checked={store.flashcardFlip}
          onCheckedChange={(v) => store.setPref("flashcardFlip", v)}
        />
        <AnimSwitchRow
          icon={Gauge}
          label={t("settings.a11y.reduceMotion.label")}
          hint={t("settings.animations.reduceMotion.hint")}
          checked={store.reduceMotion}
          onCheckedChange={(v) => store.setPref("reduceMotion", v)}
        />
        <AnimSwitchRow
          icon={Zap}
          label={t("settings.animations.transitions.label")}
          hint={t("settings.animations.transitions.hint")}
          checked={store.pageTransitions}
          onCheckedChange={(v) => store.setPref("pageTransitions", v)}
        />
      </section>

      {/* ——— the transition vocabulary ————————————————————————
          Duration, easing, stagger and the page-exchange effect style:
          every interface transition (the atlas workspace exchanges, the
          panes, the staggered card shelves) composes from these tokens. */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Wand2 className="size-3.5" />
          {t("settings.animations.vocabTitle")}
        </p>
        {/* duration */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <Timer className="size-3.5 text-primary" />
              {t("settings.animations.duration.label")}
            </span>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.6875rem] font-black tabular-nums text-primary">
              {store.animDuration} ms
            </span>
          </div>
          <Slider
            value={[store.animDuration]}
            min={150}
            max={600}
            step={10}
            onValueChange={(v) => store.setPref("animDuration", v[0] ?? 300)}
            aria-label={t("settings.animations.duration.label")}
            disabled={!store.pageTransitions || store.reduceMotion}
          />
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.duration.hint")}
          </p>
        </div>
        {/* stagger */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <SplitSquareVertical className="size-3.5 text-primary" />
              {t("settings.animations.stagger.label")}
            </span>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.6875rem] font-black tabular-nums text-primary">
              {store.animStagger} ms
            </span>
          </div>
          <Slider
            value={[store.animStagger]}
            min={0}
            max={150}
            step={5}
            onValueChange={(v) => store.setPref("animStagger", v[0] ?? 50)}
            aria-label={t("settings.animations.stagger.label")}
            disabled={store.reduceMotion}
          />
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.stagger.hint")}
          </p>
        </div>
        {/* easing preset */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            <Waves className="size-3.5 text-primary" />
            {t("settings.animations.easeTitle")}
          </span>
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("settings.animations.easeTitle")}>
            {EASE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => store.setPref("animEase", p.id)}
                aria-pressed={store.animEase === p.id}
                title={t(p.hintKey)}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  store.animEase === p.id
                    ? "bg-primary text-primary-ink shadow-sm"
                    : "bg-surface text-ink-faint hover:text-ink",
                )}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.easeHint")}
          </p>
        </div>
        {/* the page-exchange effect style */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            <Sparkles className="size-3.5 text-primary" />
            {t("settings.animations.styleTitle")}
          </span>
          <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("settings.animations.styleTitle")}>
            {STYLE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => store.setPref("animStyle", p.id)}
                aria-pressed={store.animStyle === p.id}
                title={t(p.hintKey)}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  store.animStyle === p.id
                    ? "bg-primary text-primary-ink shadow-sm"
                    : "bg-surface text-ink-faint hover:text-ink",
                )}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.styleHint")}
          </p>
        </div>
        {/* the motion-intensity multiplier — the granular travel-distance
            control every effect style composes from */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <Gauge className="size-3.5 text-primary" />
              {t("settings.animations.intensity.label")}
            </span>
            <span className="rounded-full bg-primary-soft px-2 py-0.5 font-mono text-[0.6875rem] font-black tabular-nums text-primary">
              ×{store.animIntensity.toFixed(1)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t("settings.animations.intensity.label")}>
            {INTENSITY_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => store.setPref("animIntensity", p.value)}
                aria-pressed={store.animIntensity === p.value}
                title={t(p.hintKey)}
                className={cn(
                  "rounded-lg px-2 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  store.animIntensity === p.value
                    ? "bg-primary text-primary-ink shadow-sm"
                    : "bg-surface text-ink-faint hover:text-ink",
                )}
              >
                {t(p.labelKey)}
              </button>
            ))}
          </div>
          <Slider
            value={[store.animIntensity]}
            min={0.5}
            max={1.5}
            step={0.1}
            onValueChange={(v) => store.setPref("animIntensity", v[0] ?? 1)}
            aria-label={t("settings.animations.intensity.label")}
            disabled={!store.pageTransitions || store.reduceMotion}
          />
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.intensity.hint")}
          </p>
        </div>
        {/* a live preview of the composed effect — the two-panel view-exchange
            stage replays the current style, duration, easing and intensity
            continuously (and on demand via Play), so the preview shows what
            the settings DO, not just what they say */}
        <div className="grid gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <SunMedium className="size-3.5 text-primary" />
              {t("settings.animations.preview.label")}
            </span>
            <button
              type="button"
              onClick={() => setPreviewKey((k) => k + 1)}
              className="d-inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              <ArrowUpFromLine className="size-3.5" aria-hidden />
              {t("settings.animations.preview.play")}
            </button>
          </div>
          <EffectPreviewSample playToken={previewKey} />
          <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">
            {t("settings.animations.preview.sample")} {t("settings.animations.preview.autoNote")}
          </p>
        </div>
      </section>

      {/* ——— the 3D + decorative families ———————————————————— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Orbit className="size-3.5" />
          {t("settings.animations.familyTitle")}
        </p>
        <AnimSwitchRow
          icon={Orbit}
          label={t("settings.animations.focusFlight.label")}
          hint={t("settings.animations.focusFlight.hint")}
          checked={store.focusFlight}
          onCheckedChange={(v) => store.setPref("focusFlight", v)}
          disabled={store.reduceMotion}
        />
        <AnimSwitchRow
          icon={Layers3}
          label={t("settings.animations.skeletonAnim.label")}
          hint={t("settings.animations.skeletonAnim.hint")}
          checked={store.skeletonAnim}
          onCheckedChange={(v) => store.setPref("skeletonAnim", v)}
        />
        <AnimSwitchRow
          icon={Waves}
          label={t("settings.animations.ambientAnim.label")}
          hint={t("settings.animations.ambientAnim.hint")}
          checked={store.ambientAnim}
          onCheckedChange={(v) => store.setPref("ambientAnim", v)}
        />
        <AnimSwitchRow
          icon={Sparkles}
          label={t("settings.animations.microAnim.label")}
          hint={t("settings.animations.microAnim.hint")}
          checked={store.microAnim}
          onCheckedChange={(v) => store.setPref("microAnim", v)}
        />
      </section>

      {/* ——— the simulation speed ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Timer className="size-3.5" />
          {t("settings.animations.speedTitle")}
        </p>
        <div className="flex items-center gap-1.5 rounded-2xl border border-line bg-surface-2/50 p-1" role="group" aria-label={t("settings.animations.speedTitle")}>
          {SIM_SPEED_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => store.setPref("simSpeed", s)}
              aria-pressed={store.simSpeed === s}
              className={cn(
                "flex-1 rounded-lg px-2 py-2 text-[0.6875rem] font-bold tabular-nums transition-colors",
                store.simSpeed === s ? "bg-primary text-primary-ink shadow-sm" : "text-ink-faint hover:text-ink",
              )}
            >
              {s}x
            </button>
          ))}
        </div>
        <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.animations.speedHint")}</p>
      </section>
      <p className="mb-0 text-[0.625rem] leading-relaxed text-ink-faint">{t("settings.animations.note")}</p>
    </div>
  )
}
