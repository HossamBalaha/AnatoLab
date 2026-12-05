import { useCallback, useEffect } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router-dom"
import { Mic } from "lucide-react"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useThemeStore } from "@/stores/theme"
import { useVoiceNavigation } from "@/lib/voiceNav"
import { cn } from "@/lib/utils"

/**
 * VoiceNavButton — the floating microphone that drives voice navigation.
 *
 * It is OPT-IN: the persisted `voiceNav` preference (off by default, the
 * same al-prefs store every other preference lives in) gates the control —
 * the home page's entry chip or the Shift+V shortcut turns it on. Once on,
 * the button sits fixed at the viewport's bottom LEFT with the same margins
 * and z-tier as the back-to-top control (which owns the bottom RIGHT), so
 * the two floating affordances can never collide; a pulsing primary state
 * marks listening, suppressed under the app's reduce-motion preference.
 *
 * Shift+V toggles listening (and first enables the feature when the
 * preference is still off); the control carries aria-pressed, a tooltip
 * with its label and the grammar hint, and honest degradation — a browser
 * without SpeechRecognition (Firefox, Safari) renders it disabled with the
 * Chromium notice as its tooltip instead of a dead button.
 */
export function VoiceNavButton() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const voiceNav = useThemeStore((s) => s.voiceNav)
  const reduceMotion = useThemeStore((s) => s.reduceMotion)
  const setPref = useThemeStore((s) => s.setPref)
  const { supported, listening, start, stop } = useVoiceNavigation({ navigate })

  const toggleListening = useCallback(() => {
    if (!supported) return
    if (listening) stop()
    else start()
  }, [supported, listening, start, stop])

  // the global shortcut: Shift+V toggles the mic — and enables the feature
  // first when the preference is still off. Ignored while typing so the
  // shortcut never eats a capital V in an input.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key !== "V" && e.key !== "v") return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return
      e.preventDefault()
      if (!voiceNav) {
        setPref("voiceNav", true)
        start()
        return
      }
      toggleListening()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [voiceNav, setPref, start, toggleListening])

  if (!voiceNav) return null

  const label = listening ? t("voice.navListening") : t("voice.navMic")
  const hint = supported ? t("voice.navMicHint") : t("voice.navUnsupported")

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={toggleListening}
          disabled={!supported}
          aria-label={label}
          aria-pressed={listening}
          data-testid="voice-nav-mic"
          className={cn(
            "fixed bottom-[1.25rem] left-[1.25rem] z-30 grid size-11 place-items-center rounded-full border shadow-card backdrop-blur-md transition-all duration-300",
            "hover:-translate-y-0.5 hover:border-primary hover:bg-primary-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            listening
              ? "border-primary bg-primary text-primary-ink"
              : "border-line bg-surface/95 text-primary",
            !reduceMotion && listening && "animate-pulse",
            !supported && "cursor-not-allowed opacity-60 hover:translate-y-0 hover:border-line hover:bg-surface/95",
          )}
        >
          <Mic className="size-5" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{label}</p>
        <p className="max-w-56 text-[0.6875rem] leading-snug opacity-80">{hint}</p>
      </TooltipContent>
    </Tooltip>
  )
}
