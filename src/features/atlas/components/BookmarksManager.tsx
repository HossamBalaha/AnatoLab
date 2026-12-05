import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Bookmark, BookmarkX, Focus, HardDrive, Search, Trash2, X } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { SYSTEM_ICONS } from "@/features/atlas/components/SystemNav"
import { loadSystem } from "@/content/loader"
import { SYSTEMS, cn, type SystemId } from "@/lib/utils"
import { useProgressStore } from "@/stores/progress"
import type { Structure } from "@/types/content"

/**
 * BookmarksManager — the study collection of saved structures.
 *
 * WHERE BOOKMARKS LIVE: the bookmark list persists in the browser's
 * localStorage under the "al-progress" key (the zustand persist store the
 * whole progress system shares) — the same local-first contract as mastery,
 * flashcards and exams: nothing is uploaded, nothing leaves the device, and
 * a reload restores the collection exactly.
 *
 * WHAT HAPPENS AFTER BOOKMARKING (the post-bookmark workflow): the toggle
 * confirms with a toast that names the next step, the rail/toolbar button
 * carries a live count badge, and this manager lists every saved structure
 * with one-click navigation into the full 3D study workspace
 * (/atlas/:system/:structure), a per-row remove, a filter box and a
 * one-click "Remove all". Removing a bookmark from here updates every
 * bookmark toggle across the app live (the shared progress store).
 */

/** One resolved bookmark row — the structure plus its owning system. */
interface BookmarkEntry {
  structure: Structure
  system: SystemId
}

/** The module-level structure pool cache — every system's structures,
 *  loaded once per session and shared by every manager instance. */
let structurePoolCache: Map<string, BookmarkEntry> | null = null
let structurePoolPromise: Promise<Map<string, BookmarkEntry>> | null = null

/** Load every system's structures once and index them by structure id. */
function loadStructurePool(): Promise<Map<string, BookmarkEntry>> {
  // A warm cache resolves immediately.
  if (structurePoolCache) {
    return Promise.resolve(structurePoolCache)
  }
  // A in-flight promise is shared by concurrent callers.
  if (structurePoolPromise) {
    return structurePoolPromise
  }
  structurePoolPromise = Promise.all(SYSTEMS.map((s) => loadSystem(s).catch(() => null))).then((bundles) => {
    const pool = new Map<string, BookmarkEntry>()
    for (const bundle of bundles) {
      if (!bundle) {
        continue
      }
      for (const structure of bundle.anatomy.structures) {
        pool.set(structure.id, { structure, system: bundle.system })
      }
    }
    structurePoolCache = pool
    return pool
  })
  return structurePoolPromise
}

/** The toolbar trigger — a bookmark chip with the live count badge. */
export function BookmarksButton({
  onOpen,
  className,
}: {
  onOpen: () => void
  className?: string
}) {
  const { t } = useTranslation()
  // The live bookmark count rides the shared progress store.
  const count = useProgressStore((s) => s.bookmarks.length)
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "d-inline-flex h-9 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary",
        className,
      )}
      title={t("atlas.bookmarksTitle")}
      aria-label={t("atlas.bookmarksTitle")}
    >
      <Bookmark className="size-3.5" aria-hidden />
      <span className="hidden sm:inline">{t("atlas.bookmarksTitle")}</span>
      {count > 0 && (
        <span className="rounded-full bg-primary-soft px-1.5 py-px text-[0.5625rem] font-black tabular-nums text-primary">
          {count}
        </span>
      )}
    </button>
  )
}

/**
 * BookmarksQuickButton — the compact icon trigger that lives in the global
 * top bar RIGHT BESIDE the search button (the bookmarks collection's new
 * home): one square ghost-button the same size as its search neighbour, the
 * live count riding as a corner badge so the saved collection is reachable
 * from EVERY view, not only the explorer and the atlas.
 */
export function BookmarksQuickButton({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation()
  // The live bookmark count rides the shared progress store.
  const count = useProgressStore((s) => s.bookmarks.length)
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative grid size-9 place-items-center rounded-xl text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
      title={t("atlas.bookmarksTitle")}
      aria-label={t("atlas.bookmarksTitle")}
      aria-haspopup="dialog"
    >
      <Bookmark className="size-5" aria-hidden />
      {count > 0 && (
        <span
          className="absolute -right-0.5 -top-0.5 grid min-w-[1.1rem] place-items-center rounded-full bg-primary px-1 text-[0.5625rem] font-black tabular-nums text-primary-ink shadow-sm"
          aria-hidden
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </button>
  )
}

/** The full bookmarks manager dialog. */
export function BookmarksManager({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation()
  // The persisted bookmark list plus its mutations (the shared store).
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const removeBookmark = useProgressStore((s) => s.removeBookmark)
  const clearBookmarks = useProgressStore((s) => s.clearBookmarks)
  // The resolved structure pool — null until every bundle has landed.
  const [pool, setPool] = useState<Map<string, BookmarkEntry> | null>(structurePoolCache)
  // The filter query over names, Latin names and systems.
  const [query, setQuery] = useState("")

  // Resolve the structure pool on first open (cached thereafter).
  useEffect(() => {
    if (!open || pool != null) {
      return
    }
    let alive = true
    void loadStructurePool().then((resolved) => {
      if (alive) {
        setPool(resolved)
      }
    })
    return () => {
      alive = false
    }
  }, [open, pool])

  // The resolved rows in the store's save order (newest last).
  const rows = useMemo<BookmarkEntry[]>(() => {
    if (pool == null) {
      return []
    }
    return bookmarks
      .map((sid) => pool.get(sid))
      .filter((entry): entry is BookmarkEntry => entry != null)
  }, [bookmarks, pool])

  // The filter matches — name, Latin and system contains, capped for the list.
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q.length === 0) {
      return rows
    }
    return rows.filter(
      (entry) =>
        entry.structure.name.en.toLowerCase().includes(q) ||
        entry.structure.latin.en.toLowerCase().includes(q) ||
        entry.system.replace(/-/g, " ").includes(q),
    )
  }, [rows, query])

  // The remove-one and clear-all actions confirm through toasts.
  const handleRemove = (sid: string) => {
    removeBookmark(sid)
    toast.success(t("atlas.bookmarksRemoved"))
  }
  const handleClear = () => {
    clearBookmarks()
    toast.success(t("atlas.bookmarksCleared"))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <Bookmark className="size-5 text-primary" aria-hidden />
            {t("atlas.bookmarksTitle")}
            {bookmarks.length > 0 && (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-black tabular-nums text-primary">
                {t("atlas.bookmarksCount", { count: bookmarks.length })}
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="flex items-start gap-1.5">
            <HardDrive className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
            {t("atlas.bookmarksHint")}
          </DialogDescription>
        </DialogHeader>

        {/* the filter box — matches names, Latin names and systems */}
        {bookmarks.length > 0 && (
          <div className="relative mb-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-8 text-sm font-semibold text-ink placeholder:font-normal placeholder:text-ink-faint focus:border-primary focus:outline-none"
              placeholder={t("atlas.bookmarksSearch")}
              aria-label={t("atlas.bookmarksSearch")}
            />
            {query.length > 0 && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-lg text-ink-faint hover:bg-surface-2 hover:text-ink"
                aria-label={t("common.clear")}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </div>
        )}

        {/* the collection */}
        {pool == null && bookmarks.length > 0 ? (
          // the resolution skeleton — the pool is still loading
          <div className="grid gap-1.5" role="status" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonBlock key={i} className="h-14 w-full rounded-xl" delay={i * 40} />
            ))}
          </div>
        ) : rows.length === 0 ? (
          // the empty state — the post-bookmarking workflow explained
          <div className="grid min-h-[180px] place-items-center rounded-2xl border border-dashed border-line bg-surface/60 p-6 text-center">
            <div className="grid justify-center gap-2">
              <Bookmark className="mx-auto size-8 text-ink-faint" aria-hidden />
              <p className="max-w-sm text-sm leading-relaxed text-ink-soft">{t("atlas.bookmarksEmpty")}</p>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-faint">{t("atlas.noMatch")}</p>
        ) : (
          <ul className="al-scroll-soft grid max-h-[46vh] gap-1.5 overflow-y-auto pr-1" aria-label={t("atlas.bookmarksTitle")}>
            {filtered.map(({ structure, system }) => {
              const Icon = SYSTEM_ICONS[system]
              return (
                <li
                  key={structure.id}
                  className="flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-ink">{structure.name.en}</span>
                    <span className="block truncate text-[0.6875rem] italic text-ink-faint">
                      {structure.latin.en} · {system.replace(/-/g, " ")}
                    </span>
                  </span>
                  {/* the post-bookmark action — jump straight into the
                      reading card on the study-tools tab */}
                  <Link
                    to={`/overview?read=${structure.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onOpenChange(false)}
                    className="d-inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-2.5 py-1.5 text-[0.6875rem] font-bold text-primary-ink shadow-sm transition-all hover:brightness-105"
                    title={t("atlas.bookmarksOpen")}
                  >
                    <Focus className="size-3.5" aria-hidden />
                    <span className="hidden sm:inline">{t("atlas.bookmarksOpen")}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleRemove(structure.id)}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-danger/10 hover:text-danger"
                    aria-label={t("atlas.bookmarksRemove")}
                    title={t("atlas.bookmarksRemove")}
                  >
                    <BookmarkX className="size-4" aria-hidden />
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {/* the footer — the count, the storage note and the clear-all */}
        {rows.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
            <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold text-ink-faint">
              <HardDrive className="size-3.5 text-primary" aria-hidden />
              {t("atlas.bookmarksStoredLocally")}
            </span>
            <button
              type="button"
              onClick={handleClear}
              className="d-inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-[0.6875rem] font-bold text-ink-soft transition-colors hover:border-danger hover:text-danger"
            >
              <Trash2 className="size-3.5" aria-hidden />
              {t("atlas.bookmarksClear")}
            </button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
