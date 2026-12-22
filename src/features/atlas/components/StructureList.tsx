import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownAZ, Bookmark, ChevronDown, ChevronsDownUp, ChevronsUpDown, Filter, ListTree } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { masteryPct, useProgressStore } from '@/stores/progress'
import type { Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/** i18n keys for the layer tier of the tree — each value indexes into the
 *  atlas.layerNames translation block (A11Y-02). The keys are the SAME
 *  vocabulary the body-layers toolbar chips use (Skin / Surface / Muscles /
 *  Deep / Organs) so the tree tier and the toolbar always read as one
 *  system — the old Surface/Superficial/Intermediate/Visceral wording
 *  diverged from the chips and read as two different ladders. */
const LAYER_LABELS: Record<number, string> = {
  0: 'skin',
  1: 'surface',
  2: 'muscles',
  3: 'deep',
  4: 'organs',
}

/** Depth order for the layer tier of the tree (skin → organs). */
const LAYER_ORDER = [0, 1, 2, 3, 4]

/** The selection-flash class — an INSET background pulse (see .al-row-flash
 *  in globals.css). The old approach painted a ring-2 box-shadow OUTSIDE the
 *  row box, which bled over the rail's scrollbar and the neighbouring rows;
 *  the inset pulse stays strictly inside the row's own rounded box. */
const FLASH_CLASS = "al-row-flash"

/** Scroll the list so the selected row settles ~two rows from the top of
 *  the rail's viewport — a smooth glide (respects reduced motion), never a
 *  jump-to-edge. `block: "nearest"` only ever nudged the row to the visible
 *  edge, so a 3D pick deep in a long tree landed flush at the top or bottom
 *  with no sense of context; parking it third gives the eye the rows above
 *  it (the group headers it lives under) and a clear motion of arrival. */
function glideRowIntoView(row: HTMLElement) {
  // find the owning scroller: the nearest ancestor that actually scrolls
  // (the app's ScrollArea renders a plain inner overflow-y-auto viewport —
  // no data attributes to lean on, so probe the computed overflow + extent)
  let scroller: HTMLElement | null = row.parentElement
  while (scroller != null && scroller !== document.body) {
    const style = window.getComputedStyle(scroller)
    const scrollsY =
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      scroller.scrollHeight > scroller.clientHeight + 4
    if (scrollsY) break
    scroller = scroller.parentElement
  }
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (scroller == null) {
    // no owning scroller found — fall back to the native nearest-edge glide
    row.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
    return
  }
  const scrollerTop = scroller.getBoundingClientRect().top
  const rowTop = row.getBoundingClientRect().top
  const currentOffset = rowTop - scrollerTop
  if (currentOffset >= 24 && currentOffset <= scroller.clientHeight - 48) {
    // already visible with context above it — no scroll needed
    return
  }
  // park the row two row-heights (~4.5rem) below the viewport's top edge
  const targetOffset = currentOffset - 72
  const clamped = Math.max(
    0,
    Math.min(scroller.scrollHeight - scroller.clientHeight, scroller.scrollTop + targetOffset),
  )
  scroller.scrollTo({ top: clamped, behavior: reduced ? 'auto' : 'smooth' })
}

export type StructureSort = 'region' | 'az' | 'mastery'

/** One node of the layer tier's render plan — either a plain structure row
 *  or a collapsible "part of" family: the parent structure's own row with
 *  its constituent parts nested beneath (the sub-sub-section tier — the
 *  manubrium and xiphoid process under the sternum, the chambers and
 *  valves under the heart, the histology under its tissue). */
export type TierNode =
  | { kind: 'row'; s: Structure }
  | { kind: 'family'; parent: Structure; children: TierNode[]; key: string }

/** Build the render plan for one tier: items whose `partOf` parent
 *  sits in the SAME tier nest under the parent's family node (recursively —
 *  a family child can itself be a parent, e.g. Long bone > Compact bone >
 *  Osteon); items whose parent lives elsewhere (a different region or depth
 *  class) render as plain rows so the region/layer taxonomy stays honest.
 *  Exported so the explorer rail nests the same part-of families (the
 *  sub-sub-sub-section tier) instead of a flat list. */
export function buildTierPlan(items: Structure[], tierKey: string): TierNode[] {
  const byId = new Map(items.map((s) => [s.id, s]))
  // children grouped by their (in-tier) parent id
  const childrenOf = new Map<string, Structure[]>()
  for (const s of items) {
    const parent = s.partOf != null ? byId.get(s.partOf) : undefined
    if (parent == null) continue
    const arr = childrenOf.get(parent.id) ?? []
    arr.push(s)
    childrenOf.set(parent.id, arr)
  }
  const build = (s: Structure, depth: number): TierNode => {
    const kids = childrenOf.get(s.id)
    if (kids == null || kids.length === 0 || depth >= 3) {
      return { kind: 'row', s }
    }
    return {
      kind: 'family',
      parent: s,
      key: `${tierKey}:${s.id}`,
      children: [...kids].sort((a, b) => a.name.en.localeCompare(b.name.en)).map((c) => build(c, depth + 1)),
    }
  }
  // roots: items that are nobody's in-tier child, in name order
  const isChild = new Set<string>()
  for (const list of childrenOf.values()) {
    for (const c of list) isChild.add(c.id)
  }
  const roots = items.filter((s) => !isChild.has(s.id))
  return roots.map((s) => build(s, 0))
}

/** Collect every family key in a render plan (the Collapse-all book). */
function tierPlanKeys(plan: TierNode[], out: string[] = []): string[] {
  for (const node of plan) {
    if (node.kind === 'family') {
      out.push(node.key)
      tierPlanKeys(node.children, out)
    }
  }
  return out
}

/** Structure-row buttons currently reachable — skips rows hidden inside a
 *  collapsed group (NAV-04 keeps them mounted but inert). */
function visibleRowButtons(root: ParentNode): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll<HTMLButtonElement>("button[data-sid]")).filter((btn) => {
    const holder = btn.closest<HTMLElement>(".al-collapse")
    return holder == null || holder.dataset.open !== "false"
  })
}

/**
 * StructureList — the collapsible left rail of the atlas workspace: a
 * hierarchical Region → Layer → Items tree with per-group counts, collapse
 * state, three sort orders (persisted), a filter box (`/` focuses it) and
 * full keyboard walking (↑/↓ moves, ←/→ collapses/expands, Enter opens) in
 * EVERY sort mode. Arrow handling is scoped to the list itself so the
 * reading panes and the tab bar keep their own arrow keys (NAV-02); in
 * A–Z and mastery sorts the tree flattens to a single list — the hierarchy
 * is the region view's job.
 */
export function StructureList({
  structures,
  selected,
  onSelect,
  nameFilter,
  onFilter,
  /** extra headline above the tree (e.g. "Head & Neck · 23 structures") */
  heading,
  /** the active narrowing scope (body mode): a chip explaining the subset
   *  plus the action that returns the full list */
  scopeChip,
  className,
  filterRef,
  sort,
  onSort,
}: {
  structures: Structure[]
  selected: string | null
  onSelect: (sid: string) => void
  nameFilter: string
  onFilter: (q: string) => void
  heading?: string
  scopeChip?: { label: string; actionLabel: string; onClear: () => void }
  className?: string
  filterRef?: React.RefObject<HTMLInputElement | null>
  sort: StructureSort
  onSort: (s: StructureSort) => void
}) {
  const { t } = useTranslation()
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const mastery = useProgressStore((s) => s.mastery)
  const toggleBookmark = useProgressStore((s) => s.toggleBookmark)
  // the list root — the keyboard walker collects rows from here so it works
  // in the region-tree branch AND the flat A–Z/mastery branch (NAV-01).
  const rootRef = useRef<HTMLDivElement>(null)
  // ——— the collapsed-group book (lifted state): keys are "r:<region>" for
  // the region tier and "l:<region>:<layer>" for the layer tier. Lifting
  // the state up here is what makes the one-click Collapse all / Expand all
  // possible — every group toggle routes through one set. ———
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggleGroup = (key: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const collapseAll = () => setCollapsed(new Set(groupKeys))
  const expandAll = () => setCollapsed(new Set())

  const groups = useMemo(() => {
    const q = nameFilter.trim().toLowerCase()
    const filtered = q
      ? structures.filter(
          (s) =>
            s.name.en.toLowerCase().includes(q) ||
            s.latin.en.toLowerCase().includes(q) ||
            s.id.includes(q),
        )
      : structures
    const byRegion = new Map<string, Structure[]>()
    for (const s of filtered) {
      const arr = byRegion.get(s.region) ?? []
      arr.push(s)
      byRegion.set(s.region, arr)
    }
    let entries: [string, Structure[]][] = Array.from(byRegion.entries())
    if (sort === 'az') {
      entries = [[t('atlas.allStructures'), [...filtered].sort((a, b) => a.name.en.localeCompare(b.name.en))]]
    } else if (sort === 'mastery') {
      entries = [[
        t('atlas.allStructures'),
        [...filtered].sort((a, b) => masteryPct(mastery[a.id]) - masteryPct(mastery[b.id])),
      ]]
    } else {
      for (const [, list] of entries) list.sort((a, b) => a.name.en.localeCompare(b.name.en))
    }
    return entries
  }, [structures, nameFilter, sort, mastery, t])

  // the complete key book for the CURRENT groups — Collapse all flips every
  // key into the collapsed set, Expand all empties it. The layer keys mirror
  // EXACTLY what LayerGroup derives: `${regionKey}:${layer}` where regionKey
  // is already "r:<region>" — so a layer key reads "r:<region>:<layer>" — and
  // the family keys append the parent structure id ("r:<region>:<layer>:<sid>").
  const groupKeys = useMemo(() => {
    const keys: string[] = []
    for (const [region, items] of groups) {
      keys.push(`r:${region}`)
      const layers = new Set(items.map((s) => s.layer))
      for (const layer of layers) {
        const layerKey = `r:${region}:${layer}`
        keys.push(layerKey)
        const layerItems = items.filter((s) => s.layer === layer)
        tierPlanKeys(buildTierPlan(layerItems, layerKey), keys)
      }
    }
    return keys
  }, [groups])

  // keyboard (NAV-01/02/05): "/" focuses the filter from anywhere on the
  // page; ↑/↓ walk the visible structure rows in every sort mode; ←/→
  // collapse/expand the region and layer groups — arrow handling only fires
  // while focus lives inside this list so other surfaces keep their keys.
  useEffect(() => {
    const isField = (el: HTMLElement | null): boolean =>
      el != null && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      // "/" — the documented filter shortcut: jumps focus into the filter
      // box unless a field already owns the keystroke (NAV-05).
      if (e.key === "/" && !isField(el) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (filterRef?.current != null) {
          e.preventDefault()
          filterRef.current.focus()
        }
        return
      }
      // Arrow walking is scoped to this list (NAV-02) — never hijack the
      // arrows of the reading panes, the tab bar or any other surface.
      const root = rootRef.current
      if (!root || !el || !root.contains(el)) {
        return
      }
      if (isField(el)) {
        // from the filter box, ↓ lands on the first visible structure row.
        if (e.key === "ArrowDown") {
          e.preventDefault()
          visibleRowButtons(root)[0]?.focus()
        }
        return
      }
      const active = document.activeElement as HTMLElement | null
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const rows = visibleRowButtons(root)
        if (rows.length === 0) {
          return
        }
        const idx = rows.findIndex((b) => b === active)
        const next =
          e.key === "ArrowDown"
            ? idx < 0 ? 0 : Math.min(rows.length - 1, idx + 1)
            : idx < 0 ? rows.length - 1 : Math.max(0, idx - 1)
        rows[next]?.focus()
        e.preventDefault()
        return
      }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        const onToggle = active != null && active.hasAttribute("data-tree-toggle")
        if (e.key === "ArrowRight") {
          if (!onToggle || active == null) {
            return
          }
          if (active.getAttribute("aria-expanded") === "true") {
            // step into an already-open group's first visible row.
            const group = active.parentElement
            if (group != null) {
              e.preventDefault()
              visibleRowButtons(group)[0]?.focus()
            }
            return
          }
          // expand a collapsed group.
          e.preventDefault()
          active.click()
          return
        }
        // ArrowLeft — collapse an open group, otherwise climb to the parent
        // group's toggle (the group-skip move).
        if (onToggle && active != null && active.getAttribute("aria-expanded") === "true") {
          e.preventDefault()
          active.click()
          return
        }
        const parentGroup = active?.closest(".al-collapse")?.parentElement ?? null
        const parentToggle =
          parentGroup?.querySelector<HTMLElement>("button[data-tree-toggle]") ?? null
        if (parentToggle != null) {
          e.preventDefault()
          parentToggle.focus()
        }
      }
    }
    document.addEventListener("keydown", onKey)
    return () => document.removeEventListener("keydown", onKey)
  }, [filterRef])

  // scroll-to-selected (NAV): whenever the selection lands — from the 3D
  // canvas, a deep link or the tree itself — the matching row glides to the
  // third row of the rail and pulses a soft inset highlight so the eye finds
  // it in the long list.
  const flashTimer = useRef<number | null>(null)
  useEffect(() => {
    if (selected == null) {
      return
    }
    const root = rootRef.current
    if (root == null) {
      return
    }
    const row = root.querySelector<HTMLButtonElement>(`button[data-sid="${CSS.escape(selected)}"]`)
    if (row == null) {
      return
    }
    // the smooth glide parks the row ~two rows from the rail's top edge
    glideRowIntoView(row)
    // the pulse rides the row's card wrapper (the div around the row button)
    // — strictly INSIDE its box, so it can never overlap the scrollbar
    const card = row.parentElement
    card?.classList.remove(FLASH_CLASS)
    // reflow restarts the keyframe animation when the same row re-picks
    void card?.offsetWidth
    card?.classList.add(FLASH_CLASS)
    if (flashTimer.current != null) {
      window.clearTimeout(flashTimer.current)
    }
    flashTimer.current = window.setTimeout(() => {
      card?.classList.remove(FLASH_CLASS)
    }, 1600)
    return () => {
      if (flashTimer.current != null) {
        window.clearTimeout(flashTimer.current)
      }
      card?.classList.remove(FLASH_CLASS)
    }
    // `structures` re-runs the glide when the TREE content moves under the
    // selection — body mode narrows the list to the picked structure's own
    // system a render AFTER the selection lands, and the first glide (over
    // the full 641-row tree) would otherwise leave the row stranded off
    // screen once the shortened tree clamps the scroll position.
  }, [selected, structures])

  return (
    <Card ref={rootRef} className={cn('flex min-h-0 flex-col', className)}>
      {/* p-3 (tailwind-merged over the CardHeader base's p-5): the base's
          p-5 rendered 48px via Bootstrap's !important and ate ~70px of the
          capped rail budget before the tree even started. */}
      <CardHeader className="gap-2 p-3 pb-2">
        {heading && (
          <CardTitle className="flex items-center gap-2 text-sm">
            <ListTree className="size-4 text-primary" />
            {heading}
          </CardTitle>
        )}
        {/* the scope chip — explains WHY the tree is narrowed and offers the
            one-click return to the full body / region list */}
        {scopeChip && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary-soft px-2.5 py-1.5">
            <span className="min-w-0 truncate text-[0.6875rem] font-bold capitalize text-[color:color-mix(in_srgb,var(--primary)_55%,var(--ink))]">
              <Filter className="mr-1 inline size-3 shrink-0" aria-hidden />
              {scopeChip.label}
            </span>
            <button
              type="button"
              onClick={scopeChip.onClear}
              className="shrink-0 rounded-full border border-primary/50 bg-surface px-2 py-0.5 text-[0.625rem] font-black text-primary transition-colors hover:bg-primary hover:text-primary-ink"
            >
              {scopeChip.actionLabel}
            </button>
          </div>
        )}
        {/* search — Bootstrap form-control, themed by the app palette */}
        <input
          ref={filterRef}
          type="search"
          value={nameFilter}
          onChange={(e) => onFilter(e.target.value)}
          className="form-control form-control-sm"
          placeholder={t('atlas.filterPlaceholder')}
          aria-label={t('atlas.filterPlaceholder')}
        />
        {/* sort control — persisted, Pixel-Arcade style — paired with the
            one-click Collapse all / Expand all for the region/layer tree
            (region sort only: the flat A–Z/mastery sorts carry no groups) */}
        <div className="flex items-center gap-1.5">
          <div
            className="flex flex-1 items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5"
            role="group"
            aria-label={t('atlas.sortLabel')}
          >
            {(
              [
                ['region', t('atlas.sortRegion')],
                ['az', t('atlas.sortAz')],
                ['mastery', t('atlas.sortMastery')],
              ] as [StructureSort, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onSort(id)}
                aria-pressed={sort === id}
                className={cn(
                  'flex-1 whitespace-nowrap rounded-md px-2 py-1 text-[0.625rem] font-bold transition-colors',
                  sort === id ? 'bg-primary text-primary-ink' : 'text-ink-faint hover:text-ink',
                )}
              >
                {id === 'az' && <ArrowDownAZ className="mr-1 inline size-3" />}
                {label}
              </button>
            ))}
          </div>
          {sort === 'region' && (
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t('atlas.treeToggles')}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={expandAll}
                    aria-label={t('atlas.expandAll')}
                    title={t('atlas.expandAll')}
                    className={cn(
                      'grid size-6 place-items-center rounded-md transition-colors',
                      collapsed.size === 0 ? 'text-ink-faint' : 'text-primary hover:bg-primary-soft',
                    )}
                  >
                    <ChevronsUpDown className="size-3.5" aria-hidden />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{t('atlas.expandAll')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={collapseAll}
                    aria-label={t('atlas.collapseAll')}
                    title={t('atlas.collapseAll')}
                    className={cn(
                      'grid size-6 place-items-center rounded-md transition-colors',
                      collapsed.size > 0 ? 'text-ink-faint' : 'text-primary hover:bg-primary-soft',
                    )}
                  >
                    <ChevronsDownUp className="size-3.5" aria-hidden />
                  </button>
                </TooltipTrigger>
                <TooltipContent>{t('atlas.collapseAll')}</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>
      </CardHeader>
      {/* flex flex-col + flex-1 on the content and min-h-0/flex-1 on the
          ScrollArea: the whole chain is flex-resolved (no percentage
          heights), so the tree caps at the rail's height and scrolls
          INSIDE the viewport instead of extending the page. */}
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">
        <ScrollArea className="al-list-scroll min-h-0 flex-1 rounded-2xl bg-surface-2/40 p-2">
          {groups.length === 0 && <p className="p-4 text-sm text-ink-faint">{t('atlas.noMatch')}</p>}
          <TooltipProvider>
            {sort === 'region'
              ? groups.map(([region, items]) => (
                  <RegionGroup
                    key={region}
                    region={region}
                    items={items}
                    selected={selected}
                    onSelect={onSelect}
                    bookmarks={bookmarks}
                    toggleBookmark={toggleBookmark}
                    mastery={mastery}
                    collapsed={collapsed}
                    onToggleGroup={toggleGroup}
                  />
                ))
              : (
                  <ul className="flex flex-col gap-0.5 pl-0" data-testid="tree-flat">
                    {groups[0]?.[1].map((s) => (
                      <StructureRow
                        key={s.id}
                        s={s}
                        selected={selected}
                        onSelect={onSelect}
                        bookmarks={bookmarks}
                        toggleBookmark={toggleBookmark}
                        mastery={mastery}
                      />
                    ))}
                  </ul>
                )}
          </TooltipProvider>
        </ScrollArea>
      </CardContent>
    </Card>
  )
}

function RegionGroup({
  region,
  items,
  selected,
  onSelect,
  bookmarks,
  toggleBookmark,
  mastery,
  collapsed,
  onToggleGroup,
}: {
  region: string
  items: Structure[]
  selected: string | null
  onSelect: (sid: string) => void
  bookmarks: string[]
  toggleBookmark: (sid: string) => void
  mastery: Record<string, { seen: number; correct: number; wrong: number; lastSeen: string }>
  collapsed: Set<string>
  onToggleGroup: (key: string) => void
}) {
  const groupKey = `r:${region}`
  const open = !collapsed.has(groupKey)
  // second tier: layer buckets inside the region (surface → visceral)
  const layers = useMemo(() => {
    const byLayer = new Map<number, Structure[]>()
    for (const s of items) {
      const arr = byLayer.get(s.layer) ?? []
      arr.push(s)
      byLayer.set(s.layer, arr)
    }
    return LAYER_ORDER
      .filter((l) => byLayer.has(l))
      .map((l) => [l, byLayer.get(l)!] as const)
  }, [items])
  return (
    <section className="mb-2 border-t border-line pt-2.5 first:border-t-0 first:pt-0">
      {/* the region heading — the tree's TOP tier: a TINTED BAND in the app's
          primary color (rounded, uppercase, count chip), clearly a section
          title and unmistakably distinct from the coral layer subheadings and
          the plain item rows below; the stronger border-t keeps the divider
          between region parts readable at a glance */}
      <button
        type="button"
        data-tree-toggle="true"
        onClick={() => onToggleGroup(groupKey)}
        aria-expanded={open}
        className="group flex w-full items-center gap-1.5 rounded-lg bg-primary-soft/70 px-2 py-1.5 text-left transition-colors hover:bg-primary-soft"
      >
        <ChevronDown
          className={cn('size-3.5 shrink-0 text-primary/80 transition-transform', !open && '-rotate-90')}
        />
        <span className="flex-1 truncate text-[0.6875rem] font-black uppercase tracking-widest text-primary">
          {region.replace(/-/g, ' ')}
        </span>
        <span className="shrink-0 rounded-full border border-primary/30 bg-surface px-1.5 py-0.5 text-[0.5625rem] font-black text-primary">
          {items.length}
        </span>
      </button>
      {/* collapsible layer list — always mounted, height animated via
          grid-rows; a collapsed group is inert and aria-hidden so its rows
          leave the tab order entirely (NAV-04) */}
      <div className="al-collapse" data-open={open} inert={!open} aria-hidden={!open}>
        <div className="al-collapse-inner">
          <ul className="flex flex-col gap-0.5 pt-1">
            {layers.map(([layer, layerItems]) => (
              <LayerGroup
                key={layer}
                layer={layer}
                regionKey={groupKey}
                items={layerItems}
                selected={selected}
                onSelect={onSelect}
                bookmarks={bookmarks}
                toggleBookmark={toggleBookmark}
                mastery={mastery}
                collapsed={collapsed}
                onToggleGroup={onToggleGroup}
              />
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

function LayerGroup({
  layer,
  regionKey,
  items,
  selected,
  onSelect,
  bookmarks,
  toggleBookmark,
  mastery,
  collapsed,
  onToggleGroup,
}: {
  layer: number
  regionKey: string
  items: Structure[]
  selected: string | null
  onSelect: (sid: string) => void
  bookmarks: string[]
  toggleBookmark: (sid: string) => void
  mastery: Record<string, { seen: number; correct: number; wrong: number; lastSeen: string }>
  collapsed: Set<string>
  onToggleGroup: (key: string) => void
}) {
  const { t } = useTranslation()
  const groupKey = `${regionKey}:${layer}`
  const open = !collapsed.has(groupKey)
  // the layer name routes through i18n (A11Y-02) — the constant holds the
  // atlas.layerNames key and unknown layers fall back to their raw number.
  const layerKey = LAYER_LABELS[layer]
  const layerName = layerKey != null ? t(`atlas.layerNames.${layerKey}`) : String(layer)
  // the tier's render plan — plain rows plus the part-of families (the
  // sub-sub-section tier); mirrors the groupKeys computation exactly
  const plan = useMemo(
    () => buildTierPlan(items, groupKey),
    [items, groupKey],
  )
  return (
    <li className="mb-1 border-l-2 border-accent/40 pl-1.5">
      {/* the layer subheading — the tree's SECOND tier: the app's SECOND
          accent (coral) on a small left-barred label, deliberately a
          different hue from the teal region band so heading / subheading /
          item read as three distinct levels at a glance */}
      <button
        type="button"
        data-tree-toggle="true"
        onClick={() => onToggleGroup(groupKey)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-2"
      >
        <ChevronDown
          className={cn('size-3 text-accent/90 transition-transform', !open && '-rotate-90')}
        />
        <span className="flex-1 text-[0.6875rem] font-bold capitalize tracking-wide text-[color:color-mix(in_srgb,var(--accent)_50%,var(--ink))]">
          {t('atlas.layerTier', { layer: layerName })}
        </span>
        <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[0.5625rem] font-black text-[color:color-mix(in_srgb,var(--accent)_50%,var(--ink))]">
          {items.length}
        </span>
      </button>
      {/* collapsible structure rows — always mounted, height animated via
          grid-rows; a collapsed group is inert and aria-hidden so its rows
          leave the tab order entirely (NAV-04). Inside the tier the part-of
          families nest under their parent (the sub-sub-section tier) */}
      <div className="al-collapse" data-open={open} inert={!open} aria-hidden={!open}>
        <div className="al-collapse-inner">
          <ul className="flex flex-col gap-0.5 border-l border-line/70 pl-1.5 pt-0.5">
            <TierNodes
              plan={plan}
              selected={selected}
              onSelect={onSelect}
              bookmarks={bookmarks}
              toggleBookmark={toggleBookmark}
              mastery={mastery}
              collapsed={collapsed}
              onToggleGroup={onToggleGroup}
            />
          </ul>
        </div>
      </div>
    </li>
  )
}

/** Render one tier's plan: plain rows and collapsible part-of families. */
function TierNodes({
  plan,
  selected,
  onSelect,
  bookmarks,
  toggleBookmark,
  mastery,
  collapsed,
  onToggleGroup,
}: {
  plan: TierNode[]
  selected: string | null
  onSelect: (sid: string) => void
  bookmarks: string[]
  toggleBookmark: (sid: string) => void
  mastery: Record<string, { seen: number; correct: number; wrong: number; lastSeen: string }>
  collapsed: Set<string>
  onToggleGroup: (key: string) => void
}) {
  const { t } = useTranslation()
  return (
    <>
      {plan.map((node) =>
        node.kind === 'row' ? (
          <StructureRow
            key={node.s.id}
            s={node.s}
            selected={selected}
            onSelect={onSelect}
            bookmarks={bookmarks}
            toggleBookmark={toggleBookmark}
            mastery={mastery}
          />
        ) : (
          <li key={node.key} className="rounded-xl">
            {/* the family header — the parent's own selectable row with a
                chevron that folds its parts away (the sub-sub-section) */}
            <div
              className={cn(
                'group flex items-center gap-1 rounded-xl',
                selected === node.parent.id && 'bg-primary-soft',
              )}
            >
              <button
                type="button"
                data-tree-toggle="true"
                onClick={() => onToggleGroup(node.key)}
                aria-expanded={!collapsed.has(node.key)}
                aria-label={t('atlas.partFamily', { parent: node.parent.name.en, count: node.children.length })}
                className="grid size-6 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-surface-2 hover:text-primary"
              >
                <ChevronDown
                  className={cn('size-3.5 transition-transform', collapsed.has(node.key) && '-rotate-90')}
                  aria-hidden
                />
              </button>
              <div className="min-w-0 flex-1">
                <StructureRow
                  s={node.parent}
                  selected={selected}
                  onSelect={onSelect}
                  bookmarks={bookmarks}
                  toggleBookmark={toggleBookmark}
                  mastery={mastery}
                  bare
                />
              </div>
            </div>
            {/* the nested parts — same collapse grammar as the upper tiers */}
            <div className="al-collapse" data-open={!collapsed.has(node.key)} inert={collapsed.has(node.key)} aria-hidden={collapsed.has(node.key)}>
              <div className="al-collapse-inner">
                <ul className="ml-3 flex flex-col gap-0.5 border-l border-primary/25 pl-1.5 pt-0.5">
                  <TierNodes
                    plan={node.children}
                    selected={selected}
                    onSelect={onSelect}
                    bookmarks={bookmarks}
                    toggleBookmark={toggleBookmark}
                    mastery={mastery}
                    collapsed={collapsed}
                    onToggleGroup={onToggleGroup}
                  />
                </ul>
              </div>
            </div>
          </li>
        ),
      )}
    </>
  )
}

function StructureRow({
  s,
  selected,
  onSelect,
  bookmarks,
  toggleBookmark,
  mastery,
  bare = false,
}: {
  s: Structure
  selected: string | null
  onSelect: (sid: string) => void
  bookmarks: string[]
  toggleBookmark: (sid: string) => void
  mastery: Record<string, { seen: number; correct: number; wrong: number; lastSeen: string }>
  /** a row rendered INSIDE another row's shell (the part-of family's parent
   *      row) must not bring its own <li> - an <li> may never nest directly
   *      inside another <li> (the browser's hydration warning on the tree) */
  bare?: boolean
}) {
  const { t } = useTranslation()
  const pct = masteryPct(mastery[s.id])
  const isSel = selected === s.id
  // the family-parent row rides inside the family's own <li> - bare skips
  // the list-item shell so the nesting stays valid HTML
  const row = (
    <div
        className={cn(
          'group flex items-center gap-2 rounded-xl px-2 py-2 text-sm',
          isSel ? 'bg-primary-soft text-primary' : 'hover:bg-surface-2',
        )}
      >
        <button
          data-sid={s.id}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
          onClick={() => onSelect(s.id)}
          aria-pressed={isSel}
        >
          <span
            aria-hidden
            className={cn(
              'size-2 shrink-0 rounded-full',
              pct >= 0.8 ? 'bg-primary' : pct > 0 ? 'bg-amber' : 'bg-line-strong',
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{s.name.en}</span>
            <span className="block truncate text-xs text-ink-faint">{s.latin.en}</span>
          </span>
        </button>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-surface-2"
              aria-label={bookmarks.includes(s.id) ? t("atlas.bookmarkRemove") : t("atlas.bookmark")}
              onClick={() => toggleBookmark(s.id)}
            >
              <Bookmark
                className={cn('size-4', bookmarks.includes(s.id) ? 'fill-amber text-amber' : 'text-ink-faint')}
              />
            </button>
          </TooltipTrigger>
          <TooltipContent>{t('atlas.bookmark')}</TooltipContent>
        </Tooltip>
    </div>
  )
  return bare ? row : <li>{row}</li>
}
