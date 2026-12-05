import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import {
  Bot, BrainCircuit, Check, Chrome, Compass, Copy, ExternalLink, FileSearch, Globe, Search, Sparkles,
} from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

/**
 * ResearchMenu — the shared "Search online" + "Ask AI" research cluster for
 * the selected anatomical structure, used by BOTH the Explorer's floating
 * details card and the atlas's Details pane:
 *
 *  - "Search online" opens the structure on the public web (Wikipedia's
 *    encyclopedic article search, a general Google search, or PubMed's
 *    biomedical literature) in a new tab;
 *  - "Ask AI" opens a chat assistant (ChatGPT, Claude, Copilot, Perplexity,
 *    or Gemini) with a pre-filled anatomy study prompt. Services that
 *    accept a query parameter open with the prompt already typed; for the
 *    ones that do not, the prompt is copied to the clipboard and the toast
 *    says to paste it.
 *
 * Nothing is invented: the prompt is composed from the structure's own name
 * and Latin nomenclature, and every target is a plain public URL.
 */

/** One research target — a public web destination with a query template. */
interface ResearchTarget {
  id: string
  nameKey: string
  icon: typeof Globe
  /** the URL template with the encoded query; null = clipboard service */
  url: ((q: string) => string) | null
  /** when true the clipboard carries the prompt and the toast explains it */
  clipboard?: boolean
}

/** The web-search destinations of the "Search online" menu. */
const SEARCH_TARGETS: ResearchTarget[] = [
  {
    id: "wikipedia",
    nameKey: "research.searchWikipedia",
    icon: Compass,
    url: (q) => `https://en.wikipedia.org/w/index.php?search=${q}`,
  },
  {
    id: "google",
    nameKey: "research.searchGoogle",
    icon: Globe,
    url: (q) => `https://www.google.com/search?q=${q}`,
  },
  {
    id: "pubmed",
    nameKey: "research.searchPubmed",
    icon: FileSearch,
    url: (q) => `https://pubmed.ncbi.nlm.nih.gov/?term=${q}`,
  },
]

/** The chat-assistant destinations of the "Ask AI" menu. */
const AI_TARGETS: ResearchTarget[] = [
  {
    id: "chatgpt",
    nameKey: "research.aiChatgpt",
    icon: Sparkles,
    url: (q) => `https://chatgpt.com/?q=${q}`,
  },
  {
    id: "claude",
    nameKey: "research.aiClaude",
    icon: Bot,
    url: (q) => `https://claude.ai/new?q=${q}`,
  },
  {
    id: "copilot",
    nameKey: "research.aiCopilot",
    icon: Chrome,
    url: (q) => `https://copilot.microsoft.com/?q=${q}`,
  },
  {
    id: "perplexity",
    nameKey: "research.aiPerplexity",
    icon: BrainCircuit,
    url: (q) => `https://www.perplexity.ai/search?q=${q}`,
  },
  {
    // Gemini has no public query-parameter prefill — the prompt rides the
    // clipboard and the toast explains the paste
    id: "gemini",
    nameKey: "research.aiGemini",
    icon: Sparkles,
    url: () => "https://gemini.google.com/app",
    clipboard: true,
  },
]

/** One menu row — the shared atom of both research popovers. */
function ResearchRow({
  target,
  query,
  onDone,
}: {
  target: ResearchTarget
  /** the fully composed, URL-ENCODED query string (or the prompt to copy) */
  query: string
  /** called after the target opens (closes the popover) */
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)
  const Icon = target.icon
  return (
    <button
      type="button"
      onClick={() => {
        // the clipboard services copy the prompt first, then open
        if (target.clipboard) {
          void navigator.clipboard
            ?.writeText(decodeURIComponent(query))
            .then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
              toast.success(t("research.promptCopied"))
            })
            .catch(() => {
              toast.error(t("research.copyFailed"))
            })
        }
        const url = target.url ? target.url(query) : null
        if (url) {
          window.open(url, "_blank", "noopener,noreferrer")
        }
        onDone?.()
      }}
      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-bold text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
    >
      <Icon className="size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{t(target.nameKey)}</span>
      {target.clipboard ? (
        copied ? (
          <Check className="size-3.5 shrink-0 text-primary" aria-hidden />
        ) : (
          <Copy className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
        )
      ) : (
        <ExternalLink className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
      )}
    </button>
  )
}

/** The shared popover shell. */
function ResearchPopover({
  label,
  icon: Icon,
  targets,
  query,
  menuLabel,
  className,
}: {
  label: string
  icon: typeof Globe
  targets: ResearchTarget[]
  /** the URL-encoded query every target opens with */
  query: string
  menuLabel: string
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "d-inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary",
            className,
          )}
          title={label}
          aria-label={label}
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-2" aria-label={menuLabel}>
        <div className="grid gap-0.5">
          {targets.map((target) => (
            <ResearchRow key={target.id} target={target} query={query} />
          ))}
        </div>
        <p className="mb-0 px-2.5 pb-1 pt-2 text-[0.625rem] leading-relaxed text-ink-faint">
          {t("research.note")}
        </p>
      </PopoverContent>
    </Popover>
  )
}

/** The study prompt composed from the structure's own names — the question
 *  every AI target receives (URL-encoded for the prefill services). */
function studyPrompt(name: string, latin: string | null | undefined): string {
  const latinPart = latin && latin.trim().length > 0 ? ` (${latin.trim()})` : ""
  return `Explain the anatomy and physiology of the ${name}${latinPart} for a first-year medical student: location, structure, function, blood supply, innervation, and one clinical note.`
}

/** "Search online" — the selected structure on the public web. */
export function SearchOnlineMenu({
  name,
  latin,
  className,
}: {
  name: string
  latin?: string | null
  className?: string
}) {
  const { t } = useTranslation()
  const latinPart = latin && latin.trim().length > 0 ? ` ${latin.trim()}` : ""
  const query = encodeURIComponent(`${name}${latinPart} anatomy`)
  return (
    <ResearchPopover
      label={t("research.searchOnline")}
      icon={Search}
      targets={SEARCH_TARGETS}
      query={query}
      menuLabel={t("research.searchOnline")}
      className={className}
    />
  )
}

/** "Ask AI" — the selected structure explained by a chat assistant. */
export function AskAiMenu({
  name,
  latin,
  className,
}: {
  name: string
  latin?: string | null
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <ResearchPopover
      label={t("research.askAi")}
      icon={BrainCircuit}
      targets={AI_TARGETS}
      query={encodeURIComponent(studyPrompt(name, latin))}
      menuLabel={t("research.askAi")}
      className={className}
    />
  )
}
