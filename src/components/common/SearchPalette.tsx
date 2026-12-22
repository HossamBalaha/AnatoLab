import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { Command } from 'cmdk'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ArrowRight, Box, FlaskConical, Landmark, Search, Sparkles, Zap } from 'lucide-react'
import { toast } from 'sonner'
import { ensureSearchIndex, loadPhysio, type SearchRow } from '@/content/loader'
import { loadLocalAiConfig } from '@/lib/localAi'
import { SkeletonBlock } from '@/components/common/skeleton/SkeletonLoader'
import { SYSTEM_ICONS } from '@/features/atlas/components/SystemNav'
import { asset, pascalLabel, SYSTEMS, type SystemId } from '@/lib/utils'
import { useViewerStore } from '@/stores/viewer'
import { useThemeStore } from '@/stores/theme'
import { stopSpeech, speak } from '@/lib/speech'
import { cn } from '@/lib/utils'

/** PALETTE-ASK — the routes the natural-language interpreter may pick.
 *  Shared by the prompt builder and the answer validation: a model pick
 *  outside this list (or outside the matched structure ids) is ignored —
 *  the interpreter routes, it never invents navigation. */
const ASK_ROUTES: [string, string][] = [
  ['/quiz', 'nav.quiz'],
  ['/atlas/body', 'nav.atlas'],
  ['/explorer', 'nav.explorer'],
  ['/physiology', 'nav.physiology'],
  ['/clinical', 'nav.clinical'],
  ['/lessons', 'nav.lessons'],
  ['/study', 'nav.study'],
  ['/classroom', 'nav.classroom'],
  ['/progress', 'nav.progress'],
  ['/progress/analytics', 'progress.analyticsTitle'],
  ['/study/conceptmap', 'study.conceptmapTitle'],
  ['/study/ai', 'study.aiTitle'],
  ['/dicom', 'palette.goDicom'],
  ['/quiz/crosssection', 'quiz.crosssectionTitle'],
  ['/quiz/teachback', 'quiz.teachbackTitle'],
]

/** One locally ranked Ask-mode match. */
interface AskMatch {
  row: SearchRow
  score: number
}

/** PALETTE-ASK — the light local ranker over the palette's own search
 *  index: plain-word tokens score name (×5), latin (×4) and summary (×1)
 *  overlap, top six, honest score chips. Pure — no model, no cloud, this
 *  always serves the results while the optional interpretation flies. */
function RankAskMatches(rows: SearchRow[], query: string, k = 6): AskMatch[] {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2)
  if (tokens.length === 0) return []
  const out: AskMatch[] = []
  for (const row of rows) {
    const name = row.name.toLowerCase()
    const latin = row.latin.toLowerCase()
    const summary = row.summary.toLowerCase()
    let score = 0
    for (const token of tokens) {
      if (name.includes(token)) score += 5
      if (latin.includes(token)) score += 4
      if (summary.includes(token)) score += 1
    }
    if (score > 0) out.push({ row, score })
  }
  return out.sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name)).slice(0, Math.max(0, k))
}

/** What the local-AI interpretation came back with: one matched structure
 *  or one known route. */
type AiPick =
  | { kind: 'sid'; sid: string; system: string; name: string }
  | { kind: 'route'; route: string; label: string }

/** Offline fallback when the topic index cannot be fetched — the same
 *  curated list the physiology hub page keeps for the same reason. */
const FALLBACK_TOPICS = [
  'systemic-circulation',
  'cardiac-cycle',
  'hemodynamics-lab',
  'hemostasis',
  'gfr-control',
  'nephron-transport',
  'acid-base-balance',
  'respiratory-mechanics',
  'gas-exchange-transport',
  'action-potential',
  'synaptic-transmission',
  'autonomic-nervous-system',
  'somatic-senses',
  'vision-optics',
  'hearing-cochlea',
  'muscle-contraction',
  'endocrine-feedback',
  'digestion-transit',
  'immune-response',
  'thermoregulation',
  'calcium-homeostasis',
  'ovarian-cycle',
  'chemoreception',
  'blood-oxygen-content',
  'fluid-compartments',
  'electrolyte-balance',
  'glucose-insulin',
  'thyroid-axis',
  'adrenal-stress',
  'iron-erythropoiesis',
  'leukocyte-response',
  'bone-remodeling',
  'lever-biomechanics',
  'micturition-control',
  'gastric-acid',
  'renal-clearance',
  'altitude-acclimatisation',
  'pregnancy-hcg',
  'spermatogenesis-axis',
  'csf-brain-barriers',
  'glucagon-counterregulation',
  'lipid-transport',
  'metabolic-rate',
  'motor-unit-recruitment',
  'pain-gate-control',
  'protein-nitrogen',
  'sleep-circadian',
  'sweat-thermolysis',
  'wound-healing',
  'baroreflex-bp-control',
  'blood-typing',
  'fetal-circulation',
  'exercise-integration',
  'surfactant-compliance',
  'lymph-flow-drainage',
  'inflammation-response',
  'cranial-nerves-exam',
  'vestibular-balance',
  'ans-pharmacology',
  'tonicity-osmosis',
  'bile-liver-transport',
  'pancreatic-enzymes',
  'growth-plate-ossification',
  'growth-hormone-axis',
  'stretch-reflex-arc',
  'pupillary-light-reflex',
  'gustation-taste-buds',
  'olfaction-smell',
  'spirometry-lung-volumes',
  'capillary-starling-edema',
  'membrane-transport',
  'immune-memory-vaccination',
  'muscle-fatigue-metabolism',
  'cutaneous-barrier-function',
  'vitamin-d-synthesis',
  'sarcomere-length-tension',
  'force-velocity-power',
  'fracture-healing-phases',
  'joint-kinematics-lubrication',
  'diving-hyperbaric-physiology',
  'lactation-milk-letdown',
]

/** A searchable lab entry: the topic id plus its shipped title. */
interface LabEntry {
  id: string
  title: string
}

/** One keyboard chip — the shared kbd language of the palette footer and
 *  the input's trailing hint. */
function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-grid h-5 min-w-5 place-items-center rounded-md border border-line bg-surface px-1 font-mono text-[0.5625rem] font-bold text-ink-soft shadow-sm">
      {children}
    </kbd>
  )
}

/** One group heading — the tinted icon chip + uppercase label + count pill,
 *  the same leading-icon language the redesigned palette rows carry. */
function GroupHeading({ icon: Icon, label, count }: { icon: typeof Zap; label: string; count?: number }) {
  return (
    <div className="flex items-center gap-2 px-2 pb-1.5 pt-3 first:pt-1">
      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <span className="text-[0.6875rem] font-black uppercase tracking-[0.08em] text-ink-soft">
        {label}
      </span>
      {count != null && count > 0 && (
        <span className="ml-auto rounded-full bg-surface-2 px-1.5 py-0.5 font-mono text-[0.5625rem] font-bold text-ink-faint">
          {count}
        </span>
      )}
    </div>
  )
}

/** The shared result-row frame: the leading tinted icon square, the body
 *  line, and the trailing tag chip — larger, calmer targets than the old
 *  bare icon rows. */
const itemCls =
  'mx-1 flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 text-sm data-[selected=true]:bg-primary-soft data-[selected=true]:text-primary'

export function SearchPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (b: boolean) => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [index, setIndex] = useState<Awaited<ReturnType<typeof ensureSearchIndex>> | null>(null)
  // the live input value — the Ask mode keys off its leading "?"
  const [query, setQuery] = useState('')
  // the sticky Ask toggle (typing "?" enters the mode from the keyboard too)
  const [askOn, setAskOn] = useState(false)
  const isAsk = askOn || query.startsWith('?')
  const askQuery = (query.startsWith('?') ? query.slice(1) : query).trim()
  // PALETTE-ASK — the non-blocking local-AI interpretation: it lands
  // whenever it lands (5 s cap), the local matches never wait for it
  const [aiPick, setAiPick] = useState<AiPick | null>(null)
  // the lab list starts from the offline fallback and is replaced by the
  // full data-driven index (all shipped labs + their titles) on first open
  const [labs, setLabs] = useState<LabEntry[]>(FALLBACK_TOPICS.map((id) => ({ id, title: pascalLabel(id) })))
  const labsIndexedRef = useRef(false)
  const v = useViewerStore()
  const theme = useThemeStore()

  useEffect(() => {
    if (open && !index) ensureSearchIndex().then(setIndex)
  }, [open, index])

  // the Ask-mode matches: pure local ranking over the same index the
  // palette already builds (top six, score chips)
  const askMatches = isAsk && index != null ? RankAskMatches(index, askQuery) : []

  // PALETTE-ASK — the optional interpretation through the user's OWN
  // configured local AI endpoint (localStorage "al-local-ai"): a 5-second
  // NON-BLOCKING request asking the model to pick one matched structure id
  // or one known route. Picks outside the candidate lists are ignored; no
  // endpoint configured → the local ranking serves alone (zero cloud).
  useEffect(() => {
    setAiPick(null)
    if (!isAsk || askQuery.length === 0 || index == null) return
    const cfg = loadLocalAiConfig()
    if (cfg == null) return
    const matches = RankAskMatches(index, askQuery)
    if (matches.length === 0) return
    let alive = true
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 5000)
    const candidates = matches.map((m) => `${m.row.sid}: ${m.row.name}`).join('\n')
    const routeLines = ASK_ROUTES.map(([route, key]) => `${route}: ${t(key)}`).join('\n')
    const system = `You route anatomy study questions inside AnatoLab. Choose EXACTLY ONE item. Reply with ONLY a JSON object: {"sid": "<structure id>"} when a candidate structure matches, else {"route": "<route>"}.\nCandidates:\n${candidates}\nRoutes:\n${routeLines}`
    fetch(`${cfg.baseUrl.replace(/\/+$/, '')}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model,
        stream: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: askQuery },
        ],
      }),
      signal: ctrl.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { message?: { content?: string } } | null) => {
        if (!alive || body == null) return
        const text = body.message?.content ?? ''
        const start = text.indexOf('{')
        const end = text.lastIndexOf('}')
        if (start < 0 || end <= start) return
        let parsed: unknown
        try {
          parsed = JSON.parse(text.slice(start, end + 1))
        } catch {
          return
        }
        const pick = parsed as { sid?: unknown; route?: unknown }
        // validate against the candidate lists — an invented id or route is
        // ignored, the local ranking keeps serving
        if (typeof pick.sid === 'string') {
          const hit = matches.find((m) => m.row.sid === pick.sid)
          if (hit != null && alive) setAiPick({ kind: 'sid', sid: hit.row.sid, system: hit.row.system, name: hit.row.name })
          return
        }
        if (typeof pick.route === 'string') {
          const hit = ASK_ROUTES.find(([route]) => route === pick.route)
          if (hit != null && alive) setAiPick({ kind: 'route', route: hit[0], label: t(hit[1]) })
        }
      })
      .catch(() => {
        /* non-blocking by contract — a failed interpretation simply never lands */
      })
      .finally(() => {
        clearTimeout(timer)
      })
    return () => {
      alive = false
      ctrl.abort()
      clearTimeout(timer)
    }
  }, [isAsk, askQuery, index, t])

  // index the labs dynamically from the same topic list the hub page reads
  // (public/data/physiology/index.json) so every shipped lab is searchable
  useEffect(() => {
    if (!open || labsIndexedRef.current) return
    labsIndexedRef.current = true
    let alive = true
    void fetch(asset('data/physiology/index.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then(async (m: { topics?: string[] } | null) => {
        const ids = m?.topics?.length ? m.topics : FALLBACK_TOPICS
        // placeholder titles show immediately; the real titles fill in as
        // the topic files arrive (loadPhysio caches them for the hub too)
        if (!alive) return
        setLabs(ids.map((id) => ({ id, title: pascalLabel(id) })))
        const files = await Promise.all(ids.map((tp) => loadPhysio(tp)))
        if (!alive) return
        setLabs(ids.map((id, i) => ({ id, title: files[i]?.title.en ?? pascalLabel(id) })))
      })
      .catch(() => {
        /* offline — the fallback list stays in place */
      })
    return () => {
      alive = false
    }
  }, [open])

  const go = (to: string) => {
    onOpenChange(false)
    navigate(to)
  }

  /** leaving the palette resets the command line (the Ask mode included). */
  useEffect(() => {
    if (!open) {
      setQuery('')
      setAskOn(false)
    }
  }, [open])

  /** palette quick actions — not navigation, real toggles and launches
   *  (Pixel-Arcade pattern) */
  const runAction = (id: string) => {
    onOpenChange(false)
    switch (id) {
      case 'labels': {
        const next = !v.showLabels
        v.setShowLabels(next)
        // announce the new state so the action reads as honest everywhere,
        // not only inside the atlas where the labels actually render
        toast.success(next ? t('palette.labelsOn') : t('palette.labelsOff'))
        break
      }
      case 'theme-flip':
        theme.toggleScheme()
        break
      case 'speak-test':
        speak('palette-test', 'This is how the reading voice sounds in AnatoLab.')
        break
      case 'stop-voice':
        stopSpeech()
        break
      case 'atlas-body':
        navigate('/atlas/body')
        break
      case 'quiz-start':
        navigate('/quiz/id3d/skeletal')
        break
      case 'quiz-cards':
        navigate('/quiz/flashcards/muscular')
        break
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'top-[12%] max-w-[40rem] translate-y-0 gap-0 overflow-hidden rounded-3xl p-0',
          'max-h-[min(34rem,calc(100vh-4rem))]',
        )}
      >
        <DialogTitle className="sr-only">{t('nav.search')}</DialogTitle>
        <Command label={t('nav.search')} className="rounded-3xl" shouldFilter={!isAsk}>
          {/* ——— the command line: icon + input + the Ask toggle + escape hint ——— */}
          <div className="flex items-center gap-3 border-b border-line px-4 py-1.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
              <Search className="size-4" aria-hidden />
            </span>
            <Command.Input
              autoFocus
              value={query}
              onValueChange={setQuery}
              placeholder={isAsk ? t('platform.palette.askPlaceholder') : t('palette.searchHint')}
              className="h-12 w-full bg-transparent text-[0.9375rem] font-semibold outline-none placeholder:font-normal placeholder:text-ink-faint"
            />
            {/* the mode chip: Ask ⇄ Search — typing "?" flips it from the
                keyboard too (the leading "?" is part of the query) */}
            <button
              type="button"
              onClick={() => {
                setAskOn(!isAsk)
                setQuery(isAsk ? '' : '?')
              }}
              aria-pressed={isAsk}
              title={isAsk ? t('platform.palette.searchChip') : t('platform.palette.askChip')}
              className={cn(
                'grid size-9 shrink-0 place-items-center rounded-xl border transition-colors',
                isAsk
                  ? 'border-primary/40 bg-primary-soft text-primary'
                  : 'border-line bg-surface-2/70 text-ink-faint hover:text-ink',
              )}
            >
              {isAsk ? <Search className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
              <span className="sr-only">{isAsk ? t('platform.palette.searchChip') : t('platform.palette.askChip')}</span>
            </button>
            <span className="hidden items-center gap-1 text-[0.625rem] font-semibold text-ink-faint sm:flex">
              <Kbd>esc</Kbd>
            </span>
          </div>

          <Command.List className="al-scroll-soft max-h-[calc(min(34rem,calc(100vh-4rem))-11rem)] overflow-y-auto overflow-x-hidden px-1 pb-1 pt-1.5">
            <Command.Empty className="grid place-items-center gap-2 p-8 text-center">
              <span className="grid size-10 place-items-center rounded-2xl bg-surface-2 text-ink-faint">
                <Search className="size-5" aria-hidden />
              </span>
              <span className="text-sm font-bold text-ink-soft">{isAsk ? t('platform.palette.askEmpty') : t('atlas.noMatch')}</span>
              <span className="text-xs text-ink-faint">{isAsk ? t('platform.palette.askNoAi') : t('palette.searchHint')}</span>
            </Command.Empty>

            {isAsk ? (
              <>
                {/* ——— the AI interpretation: one clearly-labelled pick from
                    the user's OWN configured local endpoint; it renders
                    whenever it lands and Enter follows it (the top result) — */}
                {aiPick != null && (
                  <Command.Group>
                    <GroupHeading icon={Sparkles} label={t('platform.palette.askAi')} />
                    <Command.Item
                      value={`ai ${aiPick.kind === 'sid' ? aiPick.sid : aiPick.route}`}
                      onSelect={() => go(aiPick.kind === 'sid' ? `/atlas/${aiPick.system}/${aiPick.sid}` : aiPick.route)}
                      className={itemCls}
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                        <Sparkles className="size-3.5" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{aiPick.kind === 'sid' ? aiPick.name : aiPick.label}</span>
                        <span className="block truncate text-xs text-ink-faint">{t('platform.palette.askAiNote')}</span>
                      </span>
                      <span className="shrink-0 rounded-md border border-primary/30 bg-primary-soft/50 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-primary">
                        {t('platform.palette.askAi')}
                      </span>
                    </Command.Item>
                  </Command.Group>
                )}

                {/* ——— the local matches: ranked by the palette's own index,
                    honest score chips, always served (zero cloud) — */}
                <Command.Group>
                  <GroupHeading icon={Box} label={t('platform.palette.askLocal')} count={askMatches.length} />
                  {index == null ? (
                    <div className="grid gap-2 p-3" role="status" aria-live="polite" aria-busy="true">
                      <SkeletonBlock className="al-skel-line h-3 w-40 rounded-full" />
                      <SkeletonBlock className="al-skel-line h-3 w-28 rounded-full" delay={60} />
                    </div>
                  ) : (
                    askMatches.map((m) => {
                      const SysIcon = SYSTEM_ICONS[m.row.system as SystemId]
                      return (
                        <Command.Item
                          key={m.row.sid}
                          value={`ask ${m.row.sid} ${m.row.name} ${m.row.latin}`}
                          onSelect={() => go(`/atlas/${m.row.system}/${m.row.sid}`)}
                          className={itemCls}
                        >
                          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-soft">
                            {SysIcon ? (
                              <SysIcon className="size-3.5" aria-hidden />
                            ) : (
                              <Box className="size-3.5" aria-hidden />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold">{m.row.name}</span>
                            <span className="block truncate text-xs italic text-ink-faint">{m.row.latin}</span>
                          </span>
                          <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 font-mono text-[0.5625rem] font-bold text-ink-faint">
                            {t('platform.palette.askScore', { score: m.score })}
                          </span>
                        </Command.Item>
                      )
                    })
                  )}
                </Command.Group>
                {/* the zero-cloud note — matches come from the app's own
                    index unless the user configured their own endpoint */}
                {loadLocalAiConfig() == null && askMatches.length > 0 && (
                  <p className="mb-0 px-3 pb-2 text-[0.5625rem] font-semibold leading-relaxed text-ink-faint">
                    {t('platform.palette.askNoAi')}
                  </p>
                )}
              </>
            ) : (
              <>
            {/* quick actions first — the palette is a command surface, not just search */}
            <Command.Group>
              <GroupHeading icon={Zap} label={t('palette.actions')} />
              {(
                [
                  ['atlas-body', t('palette.atlasBody'), ' atlas body regions'],
                  ['quiz-start', t('palette.quizStart'), ' quiz start test identify 3d'],
                  ['quiz-cards', t('palette.quizCards'), ' flashcards cards review spaced'],
                  ['labels', t('palette.toggleLabels'), ' labels 3d'],
                  ['theme-flip', t('palette.themeFlip'), ' theme dark light'],
                  ['speak-test', t('palette.voiceTest'), ' voice speak tts test'],
                  ['stop-voice', t('palette.voiceStop'), ' voice stop mute'],
                ] as [string, string, string][]
              ).map(([id, label, keywords]) => (
                <Command.Item
                  key={id}
                  value={`action ${id} ${label} ${keywords}`}
                  onSelect={() => runAction(id)}
                  className={itemCls}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Zap className="size-3.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
                  <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    {t('palette.actionTag')}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            {/* the structure index builds on first open — a shimmer group
                holds its place so the palette never looks broken while the
                search index streams in (the SKL-20 loading-language fix) */}
            {!index && (
              <div className="grid gap-2 p-3" role="status" aria-live="polite" aria-busy="true">
                <GroupHeading icon={Box} label={t('palette.structures')} />
                <div className="px-1">
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="flex items-center gap-3 px-2 py-2">
                      <SkeletonBlock className="size-7 rounded-lg" delay={row * 80} />
                      <div className="grid flex-1 gap-1.5">
                        <SkeletonBlock className="al-skel-line h-3 w-40 rounded-full" delay={row * 80 + 40} />
                        <SkeletonBlock className="al-skel-line h-2 w-24 rounded-full" delay={row * 80 + 80} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {index && (
              <Command.Group>
                <GroupHeading icon={Box} label={t('palette.structures')} count={index.length} />
                {index.map((row) => {
                  const SysIcon = SYSTEM_ICONS[row.system as SystemId]
                  return (
                    <Command.Item
                      key={row.sid}
                      value={`${row.name} ${row.latin} ${row.sid} ${row.system}`}
                      onSelect={() => go(`/atlas/${row.system}/${row.sid}`)}
                      className={itemCls}
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-soft">
                        {SysIcon ? (
                          <SysIcon className="size-3.5" aria-hidden />
                        ) : (
                          <Box className="size-3.5" aria-hidden />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold">{row.name}</span>
                        <span className="block truncate text-xs italic text-ink-faint">{row.latin}</span>
                      </span>
                      <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[0.5625rem] font-bold capitalize text-ink-faint">
                        {row.system.replace(/-/g, ' ')}
                      </span>
                    </Command.Item>
                  )
                })}
              </Command.Group>
            )}

            <Command.Group>
              <GroupHeading label={t('palette.systems')} count={SYSTEMS.length} icon={SYSTEM_ICONS.skeletal} />
              {SYSTEMS.map((s) => {
                const SysIcon = SYSTEM_ICONS[s]
                return (
                  <Command.Item
                    key={s}
                    value={`system ${s}`}
                    onSelect={() => go(`/atlas/${s}`)}
                    className={itemCls}
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-soft">
                      <SysIcon className="size-3.5" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold capitalize">
                      {s.replace(/-/g, ' ')}
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-ink-faint/60" aria-hidden />
                  </Command.Item>
                )
              })}
            </Command.Group>

            <Command.Group>
              <GroupHeading icon={FlaskConical} label={t('palette.labs')} count={labs.length} />
              {labs.map((lab) => (
                <Command.Item
                  key={lab.id}
                  value={`lab ${lab.id} ${lab.title}`}
                  onSelect={() => go(`/physiology/${lab.id}`)}
                  className={itemCls}
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-soft">
                    <FlaskConical className="size-3.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{lab.title}</span>
                  <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    {t('palette.labTag')}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            {/* the study-tools group — the special surfaces that are not
                plain navigation: quiz modes, the museum, the analytics desk */}
            <Command.Group>
              <GroupHeading icon={Sparkles} label={t('palette.toolsGroup')} count={9} />
              {(
                [
                  [t('quiz.crosssectionTitle'), '/quiz/crosssection', 'cross-section quiz mri ct slice plane orientation'],
                  [t('quiz.teachbackTitle'), '/quiz/teachback', 'teach back voice record explain speech recognition'],
                  [t('quiz.recall3dTitle'), '/quiz/recall3d/skeletal', 'recall 3d model random angle spaced repetition'],
                  [t('quiz.occlusionTitle'), '/quiz/occlusion/muscular', 'occlusion image hide regions diagrams plates'],
                  [t('atlas.museumTitle'), '/atlas/museum', 'museum historical instruments stethoscope speculum trephine'],
                  [t('atlas.blockfaceTitle'), '/atlas/blockface', 'block face micro ct histology reconstruction stack'],
                  [t('study.conceptmapTitle'), '/study/conceptmap', 'concept map graph history quiz'],
                  [t('study.aiTitle'), '/study/ai', 'ai vignettes local model ollama rag query'],
                  [t('progress.analyticsTitle'), '/progress/analytics', 'analytics risk competency milestones acgme canmeds'],
                ] as [string, string, string][]
              ).map(([label, to, keywords]) => (
                <Command.Item key={to} value={`tool ${to} ${label} ${keywords}`} onSelect={() => go(to)} className={itemCls}>
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Landmark className="size-3.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
                  <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    {t('palette.toolsGroup')}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>

            <Command.Group>
              <GroupHeading icon={ArrowRight} label={t('palette.goTo')} />
              {(
                [
                  [t('nav.overview'), '/overview', ' overview whole body depth layers stats study tools'],
                  [t('nav.atlas'), '/atlas/body', ' atlas 3d body structures'],
                  [t('nav.explorer'), '/explorer', ' explorer immersive fullscreen'],
                  [t('nav.quiz'), '/quiz', ' quiz center mcq flashcards exam'],
                  [t('nav.physiology'), '/physiology', ' physiology labs simulator'],
                  [t('nav.clinical'), '/clinical', ' clinical pearls viva cases bedside'],
                  [t('nav.lessons'), '/lessons', ' lessons lectures theory'],
                  [t('nav.study'), '/study', ' study plan generator schedule'],
                  [t('nav.classroom'), '/classroom', ' classroom live room presenter code'],
                  [t('nav.progress'), '/progress', ' progress mastery streaks exams anki export'],
                  [t('palette.goCurriculum'), '/curriculum', ' curriculum coverage aamc import gaps'],
                  [t('palette.goDicom'), '/dicom', ' dicom ct viewer slices cross-section caliper'],
                  [t('nav.docs'), '/docs', ' docs guide help how to'],
                  [t('nav.about'), '/about', ' about credits license'],
                ] as [string, string, string][]
              ).map(([label, to, keywords]) => (
                <Command.Item key={to} value={`go ${to} ${label} ${keywords}`} onSelect={() => go(to)} className={itemCls}>
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-ink-soft">
                    <ArrowRight className="size-3.5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{label}</span>
                  <span className="shrink-0 rounded-md border border-line bg-surface-2/70 px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                    {to.replace(/^\//, '').split('/')[0]}
                  </span>
                </Command.Item>
              ))}
            </Command.Group>
              </>
            )}
          </Command.List>

          {/* ——— the keyboard footer — every palette affordance on one line ——— */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-bg-soft/50 px-4 py-2.5">
            <span className="flex items-center gap-1.5 text-[0.625rem] font-semibold text-ink-faint">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {t('palette.footerHint')}
            </span>
            <span className="flex items-center gap-1.5 text-[0.625rem] font-semibold text-ink-faint">
              <Kbd>↵</Kbd>
              {t('palette.footerOpen')}
            </span>
            <span className="ml-auto hidden items-center gap-1.5 text-[0.625rem] font-semibold text-ink-faint sm:flex">
              <Kbd>esc</Kbd>
              {t('palette.footerClose')}
            </span>
          </div>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
