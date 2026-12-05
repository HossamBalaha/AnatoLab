import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { Bookmark, BookOpen, X } from "lucide-react"
import { SYSTEM_ICONS } from "@/features/atlas/components/SystemNav"
import { AskAiMenu, SearchOnlineMenu } from "@/components/common/ResearchMenu"
import { useProgressStore } from "@/stores/progress"
import { cn } from "@/lib/utils"
import type { Structure } from "@/types/content"
import type { SystemId } from "@/lib/utils"

/**
 * AtlasSelectionCard — the floating study card over the atlas 3D canvas: the
 * SAME compact presentation the explorer's canvas carries (icon + name +
 * latin header, the system badge, the one-paragraph summary, the bookmark
 * toggle, the research cluster), so picking a structure on the atlas mesh
 * reads instantly without leaving the model tab. The primary action opens
 * the reading pane's Details tab for the full deep dive.
 */
export function AtlasSelectionCard({
  structure,
  system,
  onClear,
  onOpenDetails,
}: {
  structure: Structure
  system: SystemId
  onClear: () => void
  onOpenDetails: () => void
}) {
  const { t } = useTranslation()
  // the bookmark state rides the shared progress store.
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const toggleBookmark = useProgressStore((s) => s.toggleBookmark)
  const bookmarked = bookmarks.includes(structure.id)
  const Icon = SYSTEM_ICONS[system] ?? BookOpen
  return (
    <div
      className="absolute right-3 top-3 z-20 w-72 max-w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl border border-line bg-surface/95 shadow-card backdrop-blur-md"
      data-testid="atlas-selection-card"
      role="region"
      aria-label={t("atlas.selectionCard")}
    >
      <div className="flex items-start gap-2.5 border-b border-line/60 bg-surface-2/40 px-3.5 py-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-black text-ink">{structure.name.en}</p>
          <p className="truncate text-xs italic text-ink-faint">{structure.latin.en}</p>
        </div>
        {/* the bookmark toggle — saves this structure to the local collection */}
        <button
          type="button"
          onClick={() => {
            toggleBookmark(structure.id)
            if (!bookmarked) {
              toast.success(t("atlas.bookmarksAdded"))
            }
          }}
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
            bookmarked ? "text-amber hover:bg-amber/10" : "text-ink-faint hover:bg-surface-2 hover:text-ink",
          )}
          aria-label={bookmarked ? t("atlas.bookmarkRemove") : t("atlas.bookmark")}
          aria-pressed={bookmarked}
          title={bookmarked ? t("atlas.bookmarkRemove") : t("atlas.bookmark")}
        >
          <Bookmark className={cn("size-4", bookmarked && "fill-amber")} aria-hidden />
        </button>
        <button
          type="button"
          onClick={onClear}
          className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
          aria-label={t("common.clear")}
        >
          <X className="size-3.5" aria-hidden />
        </button>
      </div>
      <div className="grid gap-2.5 px-3.5 py-3">
        <span className="w-fit rounded-full bg-primary-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-primary">
          {system.replace(/-/g, " ")}
        </span>
        <p className="m-0 text-xs leading-relaxed text-ink-soft">{structure.summary.en}</p>
        {/* the deep-dive primary — opens the reading pane's Details tab */}
        <button
          type="button"
          onClick={onOpenDetails}
          className="d-inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-ink shadow-sm transition-all hover:brightness-105"
        >
          <BookOpen className="size-3.5" aria-hidden />
          {t("atlas.openDetails")}
        </button>
        {/* the research cluster — the selected structure on the public web
            and in the AI study assistants */}
        <div className="grid grid-cols-2 gap-2">
          <SearchOnlineMenu
            name={structure.name.en}
            latin={structure.latin.en}
            className="h-8 w-full justify-center px-2 text-[0.6875rem]"
          />
          <AskAiMenu
            name={structure.name.en}
            latin={structure.latin.en}
            className="h-8 w-full justify-center px-2 text-[0.6875rem]"
          />
        </div>
      </div>
    </div>
  )
}
