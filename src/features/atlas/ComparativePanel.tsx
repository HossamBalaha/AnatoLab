import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ChevronDown, ChevronRight, GitCompareArrows } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { SkeletonBlock } from "@/components/common/skeleton/SkeletonLoader"
import { loadComparative } from "@/content/loader"
import { systemLabel } from "@/lib/systemLabel"
import { cn } from "@/lib/utils"

/**
 * ComparativePanel — the comparative-anatomy study card: how the human
 * baseline of one system reads against the three mammalian models of
 * pre-clinical bioengineering training — canine, feline and porcine.
 *
 * The summaries live in public/data/comparative-anatomy.json (authored
 * standard veterinary-anatomy knowledge); this panel streams them through
 * the ONE cached loader and renders one trait table per species tab
 * (Trait | Human | Species | Why it matters) beside a Human-baseline tab.
 * The header carries the honest scope note — illustrative comparisons,
 * always to be confirmed against the curriculum's own specimens.
 */

/** One trait comparison row — the human baseline against one species. */
export interface ComparativeTraitRow {
  trait: string
  human: string
  species: string
  note: string
}

/** One species block: its label and its trait rows. */
export interface ComparativeSpecies {
  id: string
  label: string
  rows: ComparativeTraitRow[]
}

/** One system's comparative entry (the JSON's per-system chapter). */
export interface ComparativeEntry {
  id: string
  system: string
  title: { en: string }
  species: ComparativeSpecies[]
}

/** The whole authored file as the loader resolves it. */
export interface ComparativeFile {
  $comment?: string
  entries: ComparativeEntry[]
}

/** The tab model: the human baseline, then every authored species. */
interface TabModel {
  id: string
  label: string
  rows: ComparativeTraitRow[]
  /** the species column header (the human tab reuses the human column) */
  secondColumn: string
}

export function ComparativePanel({
  system,
  className,
  defaultOpen = false,
}: {
  /** the system whose entry the panel shows (an atlas SystemId) */
  system: string
  className?: string
  defaultOpen?: boolean
}) {
  const { t } = useTranslation()
  const [file, setFile] = useState<ComparativeFile | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(defaultOpen)
  const [tab, setTab] = useState<string>("human")

  // the shared cached fetch — one request per session, retried on failure
  useEffect(() => {
    let alive = true
    loadComparative().then((res) => {
      if (!alive) return
      if (res == null) setFailed(true)
      else setFile(res)
    })
    return () => {
      alive = false
    }
  }, [])

  // this system's authored entry — the panel renders only for covered systems
  const entry = useMemo(() => file?.entries.find((e) => e.system === system) ?? null, [file, system])

  // the tab model: the human baseline first (the union of every trait with
  // its human value), then one tab per species carrying that species' rows
  const tabs = useMemo<TabModel[]>(() => {
    if (entry == null) return []
    const out: TabModel[] = [
      {
        id: "human",
        label: t("comparative.humanTab"),
        rows: entry.species.flatMap((s) =>
          s.rows.map((r) => ({ trait: r.trait, human: r.human, species: r.human, note: r.note })),
        ),
        secondColumn: t("comparative.humanColumn"),
      },
    ]
    for (const sp of entry.species) {
      out.push({ id: sp.id, label: sp.label, rows: sp.rows, secondColumn: sp.label })
    }
    return out
  }, [entry, t])

  // the human tab deduplicates by trait (species tables may repeat one)
  const activeTab = useMemo(() => tabs.find((x) => x.id === tab) ?? tabs[0] ?? null, [tabs, tab])

  // the honest states before the table: the streaming skeleton, the retry
  // card, and the quiet "not authored" line for uncovered systems
  if (failed) {
    return (
      <div className={cn("al-card grid gap-1.5 p-3", className)} role="alert" data-testid="comparative-panel">
        <p className="m-0 text-xs text-ink-soft">{t("comparative.loadFailed")}</p>
      </div>
    )
  }
  if (file == null) {
    return (
      <div className={cn("al-card grid gap-2 p-3", className)} role="status" aria-label={t("comparative.loadingA11y")} data-testid="comparative-panel">
        <SkeletonBlock className="al-skel-line h-5 w-44 rounded-md" />
        <SkeletonBlock className="al-skel-line h-3 w-full rounded-full" />
        <SkeletonBlock className="al-skel-line h-3 w-3/4 rounded-full" delay={90} />
        <SkeletonBlock className="al-skel-line h-3 w-5/6 rounded-full" delay={180} />
      </div>
    )
  }
  if (entry == null) {
    return (
      <p className={cn("m-0 flex items-center gap-1.5 text-[0.6875rem] text-ink-faint", className)}>
        <GitCompareArrows className="size-3.5 shrink-0" aria-hidden />
        {t("comparative.noEntry")}
      </p>
    )
  }

  return (
    <div className={cn("al-card overflow-hidden", className)} data-testid="comparative-panel">
      {/* the collapsible header — the mode name, the honest scope note */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="comparative-panel-body"
        className="flex w-full items-center gap-2 p-3 text-left transition-colors hover:bg-surface-2/60"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary" aria-hidden>
          <GitCompareArrows className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-black uppercase tracking-wider text-ink-soft">{t("comparative.title")}</span>
          <span className="block truncate text-[0.6875rem] text-ink-faint">{entry.title.en}</span>
        </span>
        <Badge variant="outline" className="shrink-0">
          {systemLabel(system)}
        </Badge>
        {open ? (
          <ChevronDown className="size-4 shrink-0 text-ink-faint" aria-hidden />
        ) : (
          <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden />
        )}
      </button>

      {open && (
        <div id="comparative-panel-body" className="grid gap-3 border-t border-line/60 p-3">
          <p className="m-0 rounded-xl border border-amber/40 bg-amber-soft/40 px-2.5 py-2 text-[0.6875rem] leading-relaxed text-ink-soft">
            {t("comparative.honestNote")}
          </p>

          {/* the species tabs — the human baseline plus every authored species */}
          <div role="tablist" aria-label={t("comparative.title")} className="flex flex-wrap gap-1">
            {tabs.map((x) => {
              const active = x.id === activeTab?.id
              return (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(x.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-[0.6875rem] font-bold transition-colors",
                    active
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-line bg-surface text-ink-soft hover:bg-bg-soft",
                  )}
                >
                  {x.label}
                </button>
              )
            })}
          </div>

          {/* the trait table — a real <table> for the role="table" semantics */}
          {activeTab != null && (
            <div role="tabpanel" className="al-scroll-soft overflow-x-auto rounded-xl border border-line">
              <table className="w-full border-collapse text-left text-[0.6875rem]">
                <thead>
                  <tr className="bg-bg-soft/60">
                    <th scope="col" className="px-2.5 py-2 font-black uppercase tracking-wider text-ink-faint">
                      {t("comparative.traitColumn")}
                    </th>
                    <th scope="col" className="px-2.5 py-2 font-black uppercase tracking-wider text-ink-faint">
                      {t("comparative.humanColumn")}
                    </th>
                    <th scope="col" className="px-2.5 py-2 font-black uppercase tracking-wider text-ink-faint">
                      {activeTab.secondColumn}
                    </th>
                    <th scope="col" className="px-2.5 py-2 font-black uppercase tracking-wider text-ink-faint">
                      {t("comparative.whyColumn")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {activeTab.rows.map((row, i) => (
                    <tr key={`${row.trait}-${i}`} className={i % 2 === 1 ? "bg-bg-soft/30" : undefined}>
                      <td className="px-2.5 py-2 align-top font-bold text-ink">{row.trait}</td>
                      <td className="px-2.5 py-2 align-top leading-snug text-ink-soft">{row.human}</td>
                      <td className="px-2.5 py-2 align-top leading-snug text-ink-soft">{row.species}</td>
                      <td className="px-2.5 py-2 align-top leading-snug text-ink-faint">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="m-0 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
            {t("comparative.rowsOf", { n: activeTab?.rows.length ?? 0 })} · {t("comparative.subtitle", { system: systemLabel(system) })}
          </p>
        </div>
      )}
    </div>
  )
}
