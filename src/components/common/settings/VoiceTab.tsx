import { useTranslation } from "react-i18next"
import { AudioWaveform } from "lucide-react"
import { VoicePicker } from "./VoicePicker"

/**
 * VoiceTab — the Settings → Voice surface: the humanized reading-style
 * presets, precise rate/pitch/volume sliders, the natural sentence
 * breathing toggle and the voice engine list. The controls themselves live
 * in the shared VoicePicker so the surfaces can never drift apart.
 */
export function VoiceTab() {
  const { t } = useTranslation()
  return (
    <div className="grid gap-3">
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <AudioWaveform className="size-3.5" />
          {t("settings.tabs.voice")}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t("settings.voiceIntro")}</p>
      </section>
      <VoicePicker />
    </div>
  )
}
