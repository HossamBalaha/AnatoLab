import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  Bookmark, ChevronDown, ChevronRight, Droplets, ExternalLink,
  Layers3, Lightbulb, Microscope, Sprout, Zap,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { FadeIn } from '@/components/common/Transitions'
import { SpeakButton } from '@/components/common/SpeakButton'
import { AskAiMenu, SearchOnlineMenu } from '@/components/common/ResearchMenu'
import { HistologyViewer, type HistologySlide } from '@/components/common/HistologyViewer'
import { slidesForStructure } from '@/content/loader'
import { useProgressStore } from '@/stores/progress'
import { asset } from '@/lib/utils'
import type { DeepRefItem, Structure } from '@/types/content'
import { cn } from '@/lib/utils'

/** Curated NIH 3D model deep links per structure — the openly licensed,
 *  government-hosted reference meshes (3d.nih.gov, public entry pages) that
 *  pair best with this atlas' real meshes. Surfaced as an optional
 *  "View in NIH 3D" chip on the matching structure's card so the public
 *  NIH library is reachable from the atlas itself, not only settings. */
const NIH_LINKS: Record<string, string> = {
  "right-atrium": "https://3d.nih.gov/entries/3DPX-022787",
  "right-ventricle": "https://3d.nih.gov/entries/3DPX-022787",
  "left-atrium": "https://3d.nih.gov/entries/3DPX-022787",
  "left-ventricle": "https://3d.nih.gov/entries/3DPX-022787",
  "interventricular-septum": "https://3d.nih.gov/entries/3DPX-022787",
  "cerebrum": "https://3d.nih.gov/entries/3DPX-021161",
  "cerebellum": "https://3d.nih.gov/entries/3DPX-021161",
  "brainstem": "https://3d.nih.gov/entries/3DPX-021161",
  "brain-ventricles": "https://3d.nih.gov/entries/3DPX-021161",
  "frontal": "https://3d.nih.gov/entries/3DPX-003118",
  "parietal": "https://3d.nih.gov/entries/3DPX-003118",
  "temporal": "https://3d.nih.gov/entries/3DPX-003118",
  "occipital": "https://3d.nih.gov/entries/3DPX-003118",
  "hip-bone": "https://3d.nih.gov/entries/15682",
  "lungs": "https://3d.nih.gov/entries/3DPX-023212",
  "lung": "https://3d.nih.gov/entries/3DPX-023212",
  "kidney": "https://3d.nih.gov/entries/3DPX-019550",
}

/** i18n keys for the dissection-depth tier — each value indexes into the
 *  atlas.layerNames translation block (A11Y-02). The keys share the ONE
 *  unified layer vocabulary with the toolbar chips and the tree tiers
 *  (Skin / Surface / Muscles / Deep / Organs). */
const LAYER_LABELS: Record<number, string> = {
  0: 'skin',
  1: 'surface',
  2: 'muscles',
  3: 'deep',
  4: 'organs',
}

/* ---------- standardized deep-dive sections ---------- */
const SECTION_OF: { match: RegExp; id: string; icon: typeof Layers3 }[] = [
  { match: /blood supply|arterial supply|venous drainage|vascular|vessels?/i, id: 'blood', icon: Droplets },
  { match: /innervation|nerve supply|nerves?/i, id: 'innervation', icon: Zap },
  { match: /histology|microscopy|microstructure|cells?/i, id: 'histology', icon: Microscope },
  { match: /development|embryolog|congenital/i, id: 'development', icon: Sprout },
  { match: /.*/i, id: 'anatomy', icon: Layers3 },
]
const SECTION_TITLES: Record<string, string> = {
  anatomy: 'atlas.secAnatomy',
  blood: 'atlas.secBlood',
  innervation: 'atlas.secInnervation',
  histology: 'atlas.secHistology',
  development: 'atlas.secDevelopment',
}

function sectionOf(item: DeepRefItem) {
  return SECTION_OF.find((s) => s.id !== 'anatomy' && s.match.test(item.k))?.id ?? 'anatomy'
}

/** Key facts: up to five bullets between the summary and the deep blocks —
 *  the first sentence of each deep-reference item, always COMPLETE: never
 *  capped in length, never ellipsized; a fact is a whole sentence or nothing. */
function keyFactsOf(s: Structure): string[] {
  const facts: string[] = []
  for (const item of s.deepRef.en) {
    if (facts.length >= 5) break
    // Take the first complete sentence verbatim — no length cap, no "…".
    const first = item.v.split(/(?<=[.!?])\s/)[0] ?? item.v
    if (first.trim().length > 12) facts.push(first.trim())
  }
  return facts
}

/* ---------- etymology index (successful fetches cached once per session;
   a failed fetch is never cached, so retries genuinely re-fetch) ---------- */
let etymologyCache: Record<string, string> | null = null

async function etymologyOf(sid: string): Promise<{ text: string | null; failed: boolean }> {
  if (!etymologyCache) {
    try {
      // only a successful fetch is written into the session cache.
      etymologyCache = await fetch(asset("data/etymology.json")).then((r) => r.json())
    } catch {
      // a failed fetch falls through to a retryable state instead of
      // poisoning the cache with an empty object for the whole session.
      return { text: null, failed: true }
    }
  }
  return { text: etymologyCache?.[sid] ?? null, failed: false }
}

/* ---------- collapsible ---------- */
function Section({
  title,
  icon: Icon,
  defaultOpen = false,
  children,
}: {
  title: string
  icon: typeof Layers3
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left transition-colors hover:bg-surface-2/60"
      >
        <Icon className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1 break-words text-xs font-bold uppercase tracking-wider text-ink-soft">{title}</span>
        {open ? <ChevronDown className="size-4 text-ink-faint" /> : <ChevronRight className="size-4 text-ink-faint" />}
      </button>
      {open && <div className="grid min-w-0 gap-3 border-t border-line/60 px-3.5 py-3">{children}</div>}
    </div>
  )
}

/* NAV-07: the dead navigation props are gone — this reading card renders
 * exactly one structure; the quiz links and related-structure jumps it
 * once promised live in ClinicalPanel, which owns its own props. */
export function InfoPanel({
  structure,
  className,
}: {
  structure: Structure
  className?: string
}) {
  const { t } = useTranslation()
  const bookmarks = useProgressStore((s) => s.bookmarks)
  const toggleBookmark = useProgressStore((s) => s.toggleBookmark)
  const [etymology, setEtymology] = useState<string | null>(null)
  // a hard fetch failure keeps the etymology "unavailable" but retryable.
  const [etymFailed, setEtymFailed] = useState(false)
  // bumping this counter re-runs the fetch effect (the small retry callback).
  const [etymAttempt, setEtymAttempt] = useState(0)
  const [expandAll, setExpandAll] = useState(false)
  // the virtual-microscopy slide(s) this structure's deepRef microanatomy
  // card opens (HST-01) — resolved through the shared loader, age-gated like
  // the atlas plates; empty when the library carries no match for the sid.
  const [slides, setSlides] = useState<HistologySlide[]>([])

  useEffect(() => {
    let alive = true
    // each structure change (or retry) starts from a clean, non-failed state.
    setEtymFailed(false)
    void etymologyOf(structure.id).then((res) => {
      if (!alive) {
        return
      }
      setEtymology(res.text)
      setEtymFailed(res.failed)
    })
    return () => {
      alive = false
    }
  }, [structure.id, etymAttempt])

  useEffect(() => {
    let alive = true
    void slidesForStructure(structure.id).then((next) => {
      if (alive) setSlides(next)
    })
    return () => {
      alive = false
    }
  }, [structure.id])

  const facts = useMemo(() => keyFactsOf(structure), [structure])
  const sections = useMemo(() => {
    const groups = new Map<string, DeepRefItem[]>()
    for (const item of structure.deepRef.en) {
      const sec = sectionOf(item)
      const arr = groups.get(sec) ?? []
      arr.push(item)
      groups.set(sec, arr)
    }
    return Array.from(groups.entries())
  }, [structure])

  // the layer chip name routes through i18n (A11Y-02) — the constant holds
  // the atlas.layerNames key and unknown layers fall back to their raw number.
  const layerKey = LAYER_LABELS[structure.layer]
  const layerName = layerKey != null ? t(`atlas.layerNames.${layerKey}`) : String(structure.layer)
  // the optional NIH 3D reference-model deep link for this structure
  const nihLink = NIH_LINKS[structure.id] ?? null

  return (
    <Card className={cn("flex min-h-0 min-w-0 flex-col", className)}>
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <CardTitle className="flex flex-wrap items-baseline gap-x-3">
              <span className="flex min-w-0 items-center gap-1.5 break-words">
                {structure.name.en}
                <SpeakButton
                  id={`pron-${structure.id}`}
                  text={`${structure.name.en}. ${structure.latin.en}.`}
                  label={t('atlas.pronounce')}
                  size="sm"
                  className="self-center"
                />
              </span>
              <span className="min-w-0 break-words text-sm font-medium italic text-ink-faint">{structure.latin.en}</span>
            </CardTitle>
            {/* etymology — the cheapest memory aid in anatomy */}
            {etymology && (
              <p className="flex min-w-0 items-start gap-1.5 pt-1.5 text-xs leading-relaxed text-ink-soft">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-amber" />
                <span className="min-w-0 break-words">{etymology}</span>
              </p>
            )}
            {/* the etymology index failed to load — a small retry affordance
                instead of a silent blank for the rest of the session. */}
            {!etymology && etymFailed && (
              <p className="flex min-w-0 items-start gap-1.5 pt-1.5 text-xs leading-relaxed text-ink-faint">
                <Lightbulb className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0 break-words">{t("common.error")}</span>
                <button
                  type="button"
                  onClick={() => setEtymAttempt((n) => n + 1)}
                  className="shrink-0 font-bold text-ink-soft transition-colors hover:text-primary"
                >
                  {t("common.retry")}
                </button>
              </p>
            )}
            {/* de-noised chips: region + layer + paired only — the layer and
                paired labels route through i18n (A11Y-02). */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge>{structure.region.replace(/-/g, ' ')}</Badge>
              <Badge variant="outline">{layerName}</Badge>
              {structure.paired && <Badge variant="outline">{t('atlas.pairedBadge')}</Badge>}
              {/* the optional NIH 3D deep link — the public government-hosted
                  reference model for this structure, opened in a new tab */}
              {nihLink && (
                <a
                  href={nihLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-surface px-2.5 py-0.5 text-[0.625rem] font-bold text-primary transition-colors hover:border-primary hover:bg-[color:color-mix(in_srgb,var(--primary)_85%,var(--ink))] hover:text-primary-ink"
                >
                  <ExternalLink className="size-3 shrink-0" aria-hidden />
                  {t('atlas.nihLink')}
                </a>
              )}
            </div>
          </div>
          {/* the research cluster + the bookmark toggle now share the header's
              right-hand column (RES-PLACE): the user asked for Search online /
              Ask AI right at the latin name / bookmark — one compact strip on
              the title row instead of a full-width extra row below the chips. */}
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="flex items-center gap-1.5">
              <SearchOnlineMenu name={structure.name.en} latin={structure.latin.en} className="h-7 px-2.5 text-[0.625rem]" />
              <AskAiMenu name={structure.name.en} latin={structure.latin.en} className="h-7 px-2.5 text-[0.625rem]" />
            </div>
            <button
              className="grid size-11 place-items-center rounded-xl hover:bg-surface-2"
              aria-label={bookmarks.includes(structure.id) ? t('atlas.bookmarkRemove') : t('atlas.bookmark')}
              onClick={() => {
                toggleBookmark(structure.id)
                if (!bookmarks.includes(structure.id)) {
                  toast.success(t('atlas.bookmarksAdded'))
                }
              }}
            >
              <Bookmark
                className={cn(
                  'size-4',
                  bookmarks.includes(structure.id) ? 'fill-amber text-amber' : 'text-ink-faint',
                )}
              />
            </button>
          </div>
        </div>
      </CardHeader>

      {/* LAY-01: no overflow-y-auto here — the card has no bounded height in
          natural page flow, so a scroll class is dead styling that would
          silently clip if a parent ever gained a height. */}
      <CardContent className="grid min-h-0 min-w-0 flex-1 content-start gap-4 break-words pr-1">
        {/* each block rises in with a 50 ms stagger — the selection transition */}
        {/* summary */}
        <FadeIn delay={0} className="min-w-0">
        <section>
          <h4 className="flex items-center justify-between gap-2 pb-1 text-xs font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.summary')}
            <SpeakButton id={`sum-${structure.id}`} text={structure.summary.en} size="sm" />
          </h4>
          <p className="break-words text-[15px] leading-relaxed">{structure.summary.en}</p>
        </section>
        </FadeIn>

        {/* function */}
        <FadeIn delay={50} className="min-w-0">
        <section>
          <h4 className="flex items-center justify-between gap-2 pb-1 text-xs font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.function')}
            <SpeakButton id={`fn-${structure.id}`} text={structure.function.en} size="sm" />
          </h4>
          <p className="break-words text-[15px] leading-relaxed text-ink-soft">{structure.function.en}</p>
        </section>
        </FadeIn>

        <FadeIn delay={100} className="min-w-0">
        <Separator />
        </FadeIn>

        {/* key facts — the tier between summary and deep blocks */}
        {facts.length > 0 && (
          <FadeIn delay={150} className="min-w-0">
          <section>
            <h4 className="pb-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t('atlas.keyFacts')}
            </h4>
            <ul className="grid gap-1">
              {facts.map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-soft">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span className="min-w-0 flex-1 break-words">{f}</span>
                </li>
              ))}
            </ul>
          </section>
          </FadeIn>
        )}

        {/* microanatomy slide — the virtual-microscopy plate for this
            structure's deepRef histology (HST-01): pan/zoom stage, live
            magnification badge, the stain label and the source credit.
            The plate hot-links straight from its original website. */}
        {slides.length > 0 && (
          <FadeIn delay={175} className="min-w-0">
          <section className="grid gap-2">
            <h4 className="flex items-center gap-1.5 pb-1 text-xs font-bold uppercase tracking-wider text-ink-faint">
              <Microscope className="size-3.5 text-primary" aria-hidden />
              {t('histo.cardTitle')}
            </h4>
            <HistologyViewer slide={slides[0]} />
            {slides.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {slides.map((sl, i) => (
                  <button
                    key={sl.id}
                    type="button"
                    aria-pressed={sl.id === slides[0].id}
                    onClick={() => setSlides((prev) => {
                      const next = [...prev]
                      const [pick] = next.splice(i, 1)
                      return [pick, ...next]
                    })}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[0.625rem] font-bold transition-colors',
                      i === 0
                        ? 'border-primary/50 bg-primary-soft text-primary'
                        : 'border-line bg-surface text-ink-soft hover:border-primary hover:text-primary',
                    )}
                  >
                    {sl.title.split('—')[0].trim()}
                  </button>
                ))}
              </div>
            )}
          </section>
          </FadeIn>
        )}

        {/* deep dive — progressive disclosure: named sections, first open */}
        <FadeIn delay={200} className="min-w-0 grid gap-2">
        <section className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-ink-faint">
              {t('atlas.deepDive')}
            </h4>
            <button
              type="button"
              onClick={() => setExpandAll((v) => !v)}
              className="rounded-full border border-line px-2.5 py-1 text-[0.625rem] font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
            >
              {expandAll ? t('atlas.collapseAll') : t('atlas.expandAll')}
            </button>
          </div>
          {sections.map(([secId, items], si) => (
            <DeepSection
              key={secId}
              secId={secId}
              items={items}
              sid={structure.id}
              forceOpen={expandAll}
              defaultOpen={si === 0}
            />
          ))}
        </section>
        </FadeIn>
      </CardContent>
    </Card>
  )
}

function DeepSection({
  secId,
  items,
  sid,
  forceOpen,
  defaultOpen,
}: {
  secId: string
  items: DeepRefItem[]
  sid: string
  forceOpen: boolean
  defaultOpen: boolean
}) {
  const { t } = useTranslation()
  const icon = SECTION_OF.find((s) => s.id === secId)?.icon ?? Layers3
  if (forceOpen) {
    return (
      <div className="grid gap-3 rounded-xl border border-line bg-surface px-3.5 py-3">
        {items.map((item) => (
          <DeepItem key={item.k} item={item} sid={sid} />
        ))}
      </div>
    )
  }
  return (
    <Section title={t(SECTION_TITLES[secId] ?? 'atlas.secAnatomy')} icon={icon} defaultOpen={defaultOpen}>
      {items.map((item) => (
        <DeepItem key={item.k} item={item} sid={sid} />
      ))}
    </Section>
  )
}

function DeepItem({ item, sid }: { item: DeepRefItem; sid: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2 pb-0.5">
        <p className="min-w-0 break-words text-[0.6875rem] font-black uppercase tracking-wider text-primary">{item.k}</p>
        <SpeakButton id={`deep-${sid}-${item.k}`} text={`${item.k}. ${item.v}`} size="sm" />
      </div>
      <p className="break-words text-[13px] leading-relaxed text-ink-soft">{item.v}</p>
    </div>
  )
}
