import { useState } from "react"
import { useTranslation } from "react-i18next"
import {
  Accessibility,
  Database,
  Palette,
  PersonStanding,
  Search,
  Settings2,
  Sparkles,
  Volume2,
} from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Tip } from "@/components/ui/tooltip"
import { GeneralTab } from "./settings/GeneralTab"
import { A11yTab } from "./settings/A11yTab"
import { AnimationsTab } from "./settings/AnimationsTab"
import { SeoTab } from "./settings/SeoTab"
import { VoiceTab } from "./settings/VoiceTab"
import { ModelTab } from "./settings/ModelTab"
import { DataTab } from "./settings/DataTab"
import { cn } from "@/lib/utils"

type SectionId = "general" | "a11y" | "model" | "animations" | "voice" | "seo" | "data"

/**
 * SettingsDialog — the app-logic console: General (behaviour +
 * performance), Accessibility, 3D Models (body model, quality,
 * transparency), Animations, Reading Voice, SEO & Sharing, and Data
 * Management. Appearance also lives in its top-bar popover (the swatch icon
 * sits beside the settings gear); the accessibility popover reuses the same
 * A11yTab surface mounted here.
 */
export function SettingsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation()
  const [section, setSection] = useState<SectionId>("general")

  const SECTIONS: { id: SectionId; label: string; hint: string; Icon: typeof Palette }[] = [
    { id: "general", label: t("settings.tabs.general"), hint: t("settings.tabs.generalHint"), Icon: Palette },
    { id: "a11y", label: t("settings.tabs.a11y"), hint: t("settings.tabs.a11yHint"), Icon: Accessibility },
    { id: "model", label: t("settings.tabs.model"), hint: t("settings.tabs.modelHint"), Icon: PersonStanding },
    { id: "animations", label: t("settings.tabs.animations"), hint: t("settings.tabs.animationsHint"), Icon: Sparkles },
    { id: "voice", label: t("settings.tabs.voice"), hint: t("settings.tabs.voiceHint"), Icon: Volume2 },
    { id: "seo", label: t("settings.tabs.seo"), hint: t("settings.tabs.seoHint"), Icon: Search },
    { id: "data", label: t("settings.tabs.data"), hint: t("settings.tabs.dataHint"), Icon: Database },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] min-h-[70vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
        {/* p-4, not p-5: Bootstrap's .p-5 ships with !important inside
          @layer bootstrap, so Tailwind's 20px p-5 silently renders as 48px —
          a dead band half that size ate the modal's capped vertical budget. */}
        {/* mb-0 (tailwind-merged over the DialogHeader's base mb-4): the
          header is a bordered band inside the vertical-tab layout — the
          base's 16px margin stacked with p-4 into a ~41px dead zone below
          the subtitle. */}
        <DialogHeader className="mb-0 border-b border-line p-4">
          <DialogTitle className="flex items-center gap-2 text-lg font-black tracking-tight">
            <Settings2 className="size-5 text-primary" />
            {t("settings.title")}
          </DialogTitle>
          <DialogDescription className="mb-0">{t("settings.subtitle")}</DialogDescription>
        </DialogHeader>

        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[14.5rem_minmax(0,1fr)]">
          {/* ——— sidebar navigation (desktop) — the vertical tab list with
              the accent left-border active indicator, unified with the
              content surface (same background family, one radius). ——— */}
          <nav
            aria-label={t("settings.title")}
            className="al-scroll-soft hidden min-h-0 flex-col gap-1 overflow-y-auto border-r border-line bg-bg-soft/60 p-3 md:flex"
          >
            {SECTIONS.map(({ id, label, hint, Icon }) => (
              <Tip key={id} label={label} hint={hint} side="right">
                <button
                  type="button"
                  onClick={() => setSection(id)}
                  aria-current={section === id}
                  className={cn(
                    "relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-colors",
                    section === id
                      ? "bg-primary-soft text-primary shadow-sm"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {/* the active-tab left border indicator — the accent rail */}
                  <span
                    aria-hidden
                    className={cn(
                      "absolute inset-y-1.5 left-0 w-1 rounded-full transition-opacity",
                      section === id ? "bg-primary opacity-100" : "opacity-0",
                    )}
                  />
                  <Icon
                    className={cn("size-4 shrink-0", section === id ? "text-primary" : "text-ink-faint")}
                    aria-hidden
                  />
                  {label}
                </button>
              </Tip>
            ))}
          </nav>

          {/* ——— pill scroller (mobile) ——— */}
          <div className="al-scroll-soft flex gap-1.5 overflow-x-auto border-b border-line p-2.5 md:hidden">
            {SECTIONS.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={section === id}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.6875rem] font-bold transition-colors",
                  section === id ? "bg-primary text-primary-ink shadow-sm" : "bg-surface-2 text-ink-soft",
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* ——— active section (p-4 for the same !important-padding reason
              as the header above) ——— */}
          <div className="al-scroll-soft min-h-0 overflow-y-auto p-4">
            {section === "general" && <GeneralTab />}
            {section === "a11y" && <A11yTab />}
            {section === "model" && <ModelTab />}
            {section === "animations" && <AnimationsTab />}
            {section === "voice" && <VoiceTab />}
            {section === "seo" && <SeoTab />}
            {section === "data" && <DataTab />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
