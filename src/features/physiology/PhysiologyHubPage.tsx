import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, BookMarked, ExternalLink, FileText, FlaskConical, Image as ImageIcon, LayoutGrid, ListChecks, NotebookPen, PencilLine, Play, Plus, RotateCcw, Search, Sigma, SlidersHorizontal, Swords, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { Card, CardContent } from '@/components/ui/card'
import { GenIcon } from '@/components/common/SvgIcon'
import { SYSTEM_ICONS } from '@/features/atlas/components/SystemNav'
import { SkeletonCard } from '@/components/common/skeleton/SkeletonLoader'
import { PagePrintButton } from '@/components/common/PagePrint'
import { SideTimeline, type SideTimelineEntry } from '@/components/common/SideTimeline'
import { loadPhysio, loadSystem } from '@/content/loader'
import { LabSessionScheduler } from '@/features/physiology/LabSessionScheduler'
import { exportSyllabusPdfSafe, type SyllabusLabRow } from '@/lib/reportPdf'
import { openRouteNewTab } from '@/lib/newTab'
import { systemLabel, systemLabelEn } from '@/lib/systemLabel'
import { LAYER_NAMES } from '@/stores/viewer'
import { useProgressStore } from '@/stores/progress'
import { asset, pascalLabel, type SystemId } from '@/lib/utils'
import { labAllowedByAge, useAgeGateStore } from "@/stores/ageGate"
import { cn } from '@/lib/utils'
import type { PhysiologyFile } from '@/types/content'
import { LabEditorPage } from '@/features/physiology/LabEditorPage'
import { WorksheetDialog } from '@/features/physiology/WorksheetDialog'
import { deleteAuthoredLab, listAuthoredLabs, type AuthoredLab } from '@/features/physiology/labAuthoring'
import { swalConfirm } from '@/lib/swal'
import { tPdf } from '@/i18n'
import { pdfLatinSafe } from '@/lib/pdfText'

const TOPICS = [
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
  'multi-system-integration',
] as const

/** icon + tint + accent bar per topic (matches the system icon set) */
const TOPIC_STYLE: Record<string, { icon: string; tint: string; bar: string; wash: string }> = {
  'systemic-circulation': {
    icon: 'sys-cardiovascular',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-accent',
    wash: 'bg-primary-soft/40',
  },
  'cardiac-cycle': {
    icon: 'sys-cardiovascular',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-primary',
    wash: 'bg-primary-soft/30',
  },
  'hemodynamics-lab': {
    icon: 'lab-graph',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-primary to-accent',
    wash: 'bg-primary-soft/30',
  },
  hemostasis: {
    icon: 'sys-cardiovascular',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-primary',
    wash: 'bg-accent-soft/40',
  },
  'capillary-starling-edema': {
    icon: 'sys-cardiovascular',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent via-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'stretch-reflex-arc': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-accent to-primary',
    wash: 'bg-primary-soft/30',
  },
  'pupillary-light-reflex': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-accent to-primary',
    wash: 'bg-primary-soft/30',
  },
  'gustation-taste-buds': {
    icon: 'sys-nervous',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'olfaction-smell': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-accent to-primary',
    wash: 'bg-primary-soft/40',
  },
  'spirometry-lung-volumes': {
    icon: 'sys-respiratory',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-accent',
    wash: 'bg-primary-soft/30',
  },
  'membrane-transport': {
    icon: 'lab-knob',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-primary to-accent',
    wash: 'bg-primary-soft/30',
  },
  'immune-memory-vaccination': {
    icon: 'sys-lymphatic',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-accent to-primary',
    wash: 'bg-primary-soft/30',
  },
  'muscle-fatigue-metabolism': {
    icon: 'sys-muscular',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent via-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'gfr-control': {
    icon: 'sys-urinary',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-primary',
    wash: 'bg-amber-soft/40',
  },
  'nephron-transport': {
    icon: 'sys-urinary',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-amber',
    wash: 'bg-amber-soft/30',
  },
  'respiratory-mechanics': {
    icon: 'sys-respiratory',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-primary',
    wash: 'bg-accent-soft/30',
  },
  'action-potential': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-accent to-primary',
    wash: 'bg-primary-soft/30',
  },
  'somatic-senses': {
    icon: 'sys-nervous',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent via-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'vision-optics': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-accent',
    wash: 'bg-primary-soft/30',
  },
  'hearing-cochlea': {
    icon: 'sys-nervous',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-primary',
    wash: 'bg-amber-soft/30',
  },
  'muscle-contraction': {
    icon: 'sys-muscular',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-amber',
    wash: 'bg-accent-soft/30',
  },
  'endocrine-feedback': {
    icon: 'sys-endocrine',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber via-primary to-amber',
    wash: 'bg-amber-soft/30',
  },
  'digestion-transit': {
    icon: 'sys-digestive',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary to-amber',
    wash: 'bg-primary-soft/30',
  },
  'immune-response': {
    icon: 'sys-lymphatic',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-amber to-primary',
    wash: 'bg-primary-soft/30',
  },
  thermoregulation: {
    icon: 'sys-integumentary',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-primary',
    wash: 'bg-accent-soft/30',
  },
  'calcium-homeostasis': {
    icon: 'sys-skeletal',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-primary',
    wash: 'bg-amber-soft/30',
  },
  'ovarian-cycle': {
    icon: 'sys-reproductive',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-amber',
    wash: 'bg-accent-soft/30',
  },
  chemoreception: {
    icon: 'sys-nervous',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent via-primary to-amber',
    wash: 'bg-accent-soft/30',
  },
  'acid-base-balance': {
    icon: 'sys-urinary',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-primary',
    wash: 'bg-amber-soft/40',
  },
  'autonomic-nervous-system': {
    icon: 'sys-nervous',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-accent to-primary',
    wash: 'bg-primary-soft/30',
  },
  'synaptic-transmission': {
    icon: 'sys-nervous',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent via-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'gas-exchange-transport': {
    icon: 'sys-respiratory',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-accent to-primary',
    wash: 'bg-accent-soft/30',
  },
  'blood-oxygen-content': {
    icon: 'sys-cardiovascular',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-accent via-primary to-primary',
    wash: 'bg-primary-soft/30',
  },
  'fluid-compartments': {
    icon: 'lab-graph',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'electrolyte-balance': {
    icon: 'sys-urinary',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber via-primary to-amber',
    wash: 'bg-amber-soft/30',
  },
  'glucose-insulin': {
    icon: 'sys-endocrine',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-amber to-primary',
    wash: 'bg-primary-soft/30',
  },
  'thyroid-axis': {
    icon: 'sys-endocrine',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-primary to-amber',
    wash: 'bg-amber-soft/30',
  },
  'adrenal-stress': {
    icon: 'sys-endocrine',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-amber via-accent to-amber',
    wash: 'bg-accent-soft/30',
  },
  'iron-erythropoiesis': {
    icon: 'sys-cardiovascular',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-primary via-amber to-primary',
    wash: 'bg-amber-soft/30',
  },
  'leukocyte-response': {
    icon: 'sys-lymphatic',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-primary via-accent to-primary',
    wash: 'bg-accent-soft/30',
  },
  'bone-remodeling': {
    icon: 'sys-skeletal',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-amber to-primary',
    wash: 'bg-primary-soft/30',
  },
  'lever-biomechanics': {
    icon: 'sys-muscular',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-primary via-amber to-primary',
    wash: 'bg-primary-soft/30',
  },
  'micturition-control': {
    icon: 'sys-urinary',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-amber to-accent',
    wash: 'bg-primary-soft/30',
  },
  'gastric-acid': {
    icon: 'sys-digestive',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-primary to-amber',
    wash: 'bg-amber-soft/30',
  },
  'renal-clearance': {
    icon: 'sys-urinary',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber via-accent to-amber',
    wash: 'bg-amber-soft/30',
  },
  'altitude-acclimatisation': {
    icon: 'sys-respiratory',
    tint: 'bg-primary-soft text-primary',
    bar: 'from-accent via-amber to-accent',
    wash: 'bg-primary-soft/30',
  },
  'pregnancy-hcg': {
    icon: 'sys-reproductive',
    tint: 'bg-accent-soft text-accent',
    bar: 'from-primary to-accent',
    wash: 'bg-accent-soft/30',
  },
  'spermatogenesis-axis': {
    icon: 'sys-reproductive',
    tint: 'bg-amber-soft text-amber',
    bar: 'from-amber to-primary',
    wash: 'bg-amber-soft/30',
  },
}

/** chip order for the system filter */
const SYSTEM_ORDER = [
  'cardiovascular',
  'urinary',
  'respiratory',
  'nervous',
  'muscular',
  'endocrine',
  'digestive',
  'lymphatic',
  'integumentary',
  'skeletal',
  'reproductive',
] as const

const MODE_ORDER = ['narrated', 'flow3d', 'lab', 'diagram'] as const
type SortKey = 'default' | 'az' | 'steps' | 'time'
const SORT_KEY = 'al-physio-sort'

/** One icon per lab mode — the same icon language the lab views use, so
 *  the hub's mode chips and the lab's view tabs read as one system. */
function ModeIcon({ mode, className }: { mode: string; className?: string }) {
  switch (mode) {
    case 'narrated':
      return <Play className={className} aria-hidden />
    case 'flow3d':
      return <LayoutGrid className={className} aria-hidden />
    case 'lab':
      return <SlidersHorizontal className={className} aria-hidden />
    default:
      return <ImageIcon className={className} aria-hidden />
  }
}

export function PhysiologyHubPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [files, setFiles] = useState<(PhysiologyFile | null)[]>([])
  // SKL-20: the hub grid holds a real skeleton while the topic index resolves,
  // and a retryable error card when the content is unreachable.
  const [indexStatus, setIndexStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [indexAttempt, setIndexAttempt] = useState(0)
  const [filter, setFilter] = useState<string>('all')
  const [modeFilter, setModeFilter] = useState<string>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(SORT_KEY) : null
    return saved === 'az' || saved === 'steps' || saved === 'time' ? saved : 'default'
  })
  const completedLabs = useProgressStore((s) => s.completedLabs)

  // ——— the instructor's authored labs (Task 8 — the authored-cases pattern):
  // locally-authored labs listed with Edit / Worksheet / Delete; the
  // ?editor= query parameter mounts the LabEditorPage full-page (the hub
  // owns the exit, exactly the way the atlas view owns its CaseEditor).
  const [searchParams, setSearchParams] = useSearchParams()
  const [authoredLabs, setAuthoredLabs] = useState<AuthoredLab[]>(() => listAuthoredLabs())
  // LAB-CLONE: the student's own clones — a chip row under the authored
  // section; the instructor deck above renders only non-student labs
  const myClones = useMemo(() => authoredLabs.filter((l) => l.studentOwned === true), [authoredLabs])
  const instructorLabs = useMemo(() => authoredLabs.filter((l) => l.studentOwned !== true), [authoredLabs])
  // the lab whose worksheet dialog is open (null = closed)
  const [worksheetLab, setWorksheetLab] = useState<AuthoredLab | null>(null)
  const refreshAuthoredLabs = () => setAuthoredLabs(listAuthoredLabs())
  const openEditor = (id: string) => setSearchParams({ editor: id })
  const closeEditor = () => setSearchParams({}, { replace: true })
  const removeAuthored = async (id: string) => {
    const ok = await swalConfirm(
      t('physio.authoredDeleteTitle'),
      t('physio.authoredDeleteText'),
      t('physio.authoredDeleteConfirm'),
    )
    if (!ok) return
    try {
      deleteAuthoredLab(id)
    } catch (err) {
      console.error('[anatolab] authored-lab delete failed:', err)
      toast.error(t('physio.authoredDeleteError'))
      return
    }
    setAuthoredLabs(listAuthoredLabs())
    toast.success(t('physio.authoredDeleted'))
  }

  /** Delete one student clone — only studentOwned clones are deletable
   *  here; the instructor deck's own delete keeps its permissions. */
  const removeMyClone = async (id: string) => {
    const clone = authoredLabs.find((l) => l.id === id)
    if (!clone || clone.studentOwned !== true) {
      toast.error(t('physioLabs.cloneDeleteOnlyOwn'))
      return
    }
    const ok = await swalConfirm(
      t('physio.authoredDeleteTitle'),
      t('physio.authoredDeleteText'),
      t('physio.authoredDeleteConfirm'),
    )
    if (!ok) return
    try {
      deleteAuthoredLab(id)
    } catch (err) {
      console.error('[anatolab] student-clone delete failed:', err)
      toast.error(t('physio.authoredDeleteError'))
      return
    }
    setAuthoredLabs(listAuthoredLabs())
    toast.success(t('physio.authoredDeleted'))
  }

  useEffect(() => {
    try {
      localStorage.setItem(SORT_KEY, sort)
    } catch {
      /* private mode */
    }
  }, [sort])

  useEffect(() => {
    let alive = true
    setIndexStatus('loading')
    // Resolve the loaded list (or null when every topic failed) for a topic list.
    const settle = (list: (PhysiologyFile | null)[]) => {
      if (!alive) return
      // Every topic failing means the content files are unreachable — error state.
      if (list.every((f) => f == null)) {
        setIndexStatus('error')
        return
      }
      setFiles(list)
      setIndexStatus('ready')
    }
    // The lab list is data-driven: public/data/physiology/index.json is the
    // single source of truth (regenerated by the content pipeline), so every
    // shipped lab is reachable here without code changes. The curated
    // TOPICS array above stays as the offline fallback.
    void fetch(asset('data/physiology/index.json'))
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { topics?: string[] } | null) => {
        const raw = m?.topics?.length ? m.topics : (TOPICS as readonly string[])
        // the age-sensitive labs leave the catalog until an adult age is confirmed
        const list = raw.filter((tp) => labAllowedByAge(tp, useAgeGateStore.getState().age))
        return Promise.all(list.map((tp) => loadPhysio(tp)))
      })
      .then((list) => settle(list))
      .catch(() => {
        // the index itself is unreachable: fall back to the curated offline list
        Promise.all(
          (TOPICS as readonly string[])
            .filter((tp) => labAllowedByAge(tp, useAgeGateStore.getState().age))
            .map((tp) => loadPhysio(tp)),
        ).then((list) => settle(list))
      })
    return () => {
      alive = false
    }
  }, [indexAttempt])

  const ready = useMemo(() => files.filter((f): f is PhysiologyFile => !!f), [files])

  /** systems actually present, in chip order */
  const systems = useMemo(
    () =>
      SYSTEM_ORDER.filter((s) => ready.some((f) => f.system === s)).map((s) => ({
        id: s as string,
        count: ready.filter((f) => f.system === s).length,
      })),
    [ready],
  )

  const filtersActive = filter !== 'all' || modeFilter !== 'all' || query.trim() !== ''

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = ready
    if (filter !== 'all') list = list.filter((f) => f.system === filter)
    if (modeFilter !== 'all') list = list.filter((f) => f.modes.includes(modeFilter as never))
    if (q) {
      list = list.filter(
        (f) =>
          f.title.en.toLowerCase().includes(q) ||
          f.summary.en.toLowerCase().includes(q) ||
          f.system.replace(/-/g, ' ').includes(q) ||
          f.steps.some((s) => s.label.en.toLowerCase().includes(q)),
      )
    }
    const seconds = (f: PhysiologyFile) => f.steps.reduce((acc, s) => acc + (s.duration || 0), 0)
    if (sort === 'az') list = [...list].sort((a, b) => a.title.en.localeCompare(b.title.en))
    else if (sort === 'steps') list = [...list].sort((a, b) => a.steps.length - b.steps.length)
    else if (sort === 'time') list = [...list].sort((a, b) => seconds(a) - seconds(b))
    return list
  }, [ready, filter, modeFilter, query, sort])

  const totalLabs = ready.length
  // library-wide stats for the at-a-glance strip (computed from loaded data)
  const totalSteps = useMemo(() => ready.reduce((acc, f) => acc + f.steps.length, 0), [ready])
  const totalFormulas = useMemo(() => ready.reduce((acc, f) => acc + f.formulas.length, 0), [ready])

  // section grouping (default sort): labs bucketed per body system in the
  // rail's order — the hub reads as an organized course catalog instead of
  // one long undifferentiated grid
  const groups = useMemo(() => {
    const buckets: { id: string; label: string; files: PhysiologyFile[] }[] = SYSTEM_ORDER.map((s) => ({
      id: s as string,
      label: systemLabel(s as string),
      files: [],
    }))
    const byId = new Map(buckets.map((b) => [b.id, b]))
    const extras = new Map<string, PhysiologyFile[]>()
    for (const f of shown) {
      const bucket = byId.get(f.system)
      if (bucket) {
        bucket.files.push(f)
      } else {
        // a system outside the rail order still gets its own trailing group
        const rest = extras.get(f.system) ?? []
        rest.push(f)
        extras.set(f.system, rest)
      }
    }
    const tail = [...extras.entries()].map(([id, files]) => ({ id, label: systemLabel(id), files }))
    return [...buckets, ...tail].filter((b) => b.files.length > 0)
  }, [shown])

  // PAGE-TIMELINE (moved off the lab tabs): the hub's own section rail —
  // the body systems (cardiovascular, urinary, respiratory, …) as one
  // navigable timeline pinned to the page edge, so the course catalog is
  // one tap away from anywhere in the long hub scroll. The labels ride the
  // same translated system-name keys every hub surface reads.
  const timelineEntries = useMemo<SideTimelineEntry[]>(
    () => [
      { id: 'physio-hub-top', label: t('physio.title') },
      ...groups.map((g) => ({
        id: `physio-${g.id}`,
        label: t(`atlas.systems.${g.id}`, { defaultValue: g.label }),
      })),
    ],
    [groups, t],
  )

  /** the per-system instructor syllabus export (SYL-01): one branded PDF
   *  per system from the SAME report pipeline the student reports ride —
   *  the system's labs organized into teaching weeks (3 labs per week), the
   *  depth-class coverage table, the assessment plan, all stamped with the
   *  clean vector emblem. The coverage loads the system's own anatomy
   *  bundle on demand; a missing bundle simply skips the coverage table. */
  const [syllabusBusy, setSyllabusBusy] = useState<string | null>(null)
  const exportSyllabus = async (groupId: string, files: PhysiologyFile[]) => {
    if (syllabusBusy != null) return
    setSyllabusBusy(groupId)
    try {
      // the teaching weeks — 3 labs per week, minimum one week
      const perWeek = 3
      const weeks: { label: string; labs: SyllabusLabRow[] }[] = []
      for (let i = 0; i < Math.max(1, files.length); i += perWeek) {
        weeks.push({
          label: `${tPdf('physio.sylWeek')} ${weeks.length + 1}`,
          labs: files.slice(i, i + perWeek).map((f) => ({
            topic: f.topic,
            title: f.title.en,
            objectives: (f.objectives?.en ?? []).slice(0, 4),
            scenarios: f.scenarios?.length ?? 0,
            formulas: f.formulas.length,
            minutes: Math.max(1, Math.round(f.steps.reduce((a, st) => a + (st.duration || 0), 0) / 60)),
          })),
        })
      }
      // the depth-class coverage — the system's structures grouped by the
      // ONE unified layer vocabulary, with example names
      const coverage: { layer: string; count: number; examples: string[] }[] = []
      try {
        const bundle = await loadSystem(groupId as never)
        if (bundle) {
          const byLayer = new Map<number, string[]>()
          for (const st of bundle.anatomy.structures) {
            const arr = byLayer.get(st.layer) ?? []
            arr.push(st.name.en)
            byLayer.set(st.layer, arr)
          }
          for (let l = 0; l < LAYER_NAMES.length; l++) {
            const names = byLayer.get(l) ?? []
            if (names.length === 0) continue
            coverage.push({
              layer: tPdf(`atlas.layerNames.${LAYER_NAMES[l]}`),
              count: names.length,
              examples: names.slice(0, 3),
            })
          }
        }
      } catch {
        /* no anatomy bundle for this group (the overview bucket) — the
         * coverage table simply skips */
      }
      const structuresTotal = coverage.reduce((a, c) => a + c.count, 0)
      const scenarios = files.reduce((a, f) => a + (f.scenarios?.length ?? 0), 0)
      await exportSyllabusPdfSafe(
        {
          systemLabel: `${tPdf('physio.sylTitle')} — ${pdfLatinSafe(systemLabel(groupId)) ? systemLabel(groupId) : systemLabelEn(groupId)}`,
          weeks,
          coverage,
          stats: [
            { label: tPdf('physio.statsLabs'), value: String(files.length) },
            { label: tPdf('physio.sylWeeks'), value: String(weeks.length) },
            { label: tPdf('physio.sylStructures'), value: String(structuresTotal) },
            { label: tPdf('physio.sylCases'), value: String(scenarios) },
          ],
          assessments: [
            { instrument: tPdf('physio.sylAsstScenarios'), where: tPdf('physio.sylWhereScenarios'), cadence: tPdf('physio.sylCadenceLab') },
            { instrument: tPdf('physio.sylAsstLabDeck'), where: tPdf('physio.sylWhereLabDeck'), cadence: tPdf('physio.sylCadenceDaily') },
            { instrument: tPdf('physio.sylAsstCaseBridge'), where: tPdf('physio.sylWhereCaseBridge'), cadence: tPdf('physio.sylCadenceLab') },
            { instrument: tPdf('physio.sylAsstQuiz'), where: tPdf('physio.sylWhereQuiz'), cadence: tPdf('physio.sylCadenceWeekly') },
          ],
          texts: {
            generated: tPdf('report.generated'),
            bannerSubtitle: tPdf('physio.sylSubtitle'),
            coursePlan: tPdf('physio.sylCoursePlan'),
            colWeek: tPdf('physio.sylWeek'),
            colLab: tPdf('physio.sylColLab'),
            colObjectives: tPdf('physio.sylColObjectives'),
            colLoad: tPdf('physio.sylColLoad'),
            coverage: tPdf('physio.sylCoverage'),
            colLayer: tPdf('physio.sylColLayer'),
            colStructures: tPdf('physio.sylColStructures'),
            colExamples: tPdf('physio.sylColExamples'),
            assessment: tPdf('physio.sylAssessment'),
            colInstrument: tPdf('physio.sylColInstrument'),
            colWhere: tPdf('physio.sylColWhere'),
            colCadence: tPdf('physio.sylColCadence'),
            disclaimer: tPdf('physio.sylDisclaimer'),
            pageOf: tPdf('report.pageOf'),
          },
        },
        null,
      )
    } finally {
      setSyllabusBusy(null)
    }
  }

  const resetFilters = () => {
    setFilter('all')
    setModeFilter('all')
    setQuery('')
    setSort('default')
  }

  // one lab card — shared by the grouped (default sort) and flat renders;
  // num is the card's 1-based position in the shown list (the 01 · 02 … badge)
  const renderLabCard = (f: PhysiologyFile, num: number) => {
    const style = TOPIC_STYLE[f.topic] ?? {
      icon: f.system && f.system !== 'overview' ? `sys-${f.system}` : 'lab-play',
      tint: 'bg-primary-soft text-primary',
      bar: 'from-primary to-accent',
      wash: 'bg-primary-soft/30',
    }
    const seconds = f.steps.reduce((acc, s) => acc + (s.duration || 0), 0)
    return (
      <Link
        key={f.topic}
        to={`/physiology/${f.topic}`}
        className="group al-glow-hover al-in relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary"
        style={{ animationDelay: `${Math.min((num - 1) * 40, 360)}ms` }}
      >
        {/* accent bar */}
        <span aria-hidden className={cn('h-1.5 w-full bg-gradient-to-r', style.bar)} />
        {/* header strip: icon, title, number badge + arrow */}
        <div className={cn('flex items-start gap-3 p-4 pb-3', style.wash)}>
          <span
            className={cn('grid size-12 shrink-0 place-items-center rounded-2xl bg-surface shadow-sm', style.tint)}
          >
            <GenIcon id={style.icon} className="size-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="line-clamp-2 text-lg font-bold leading-tight tracking-tight group-hover:text-primary">
              {f.title.en}
            </h2>
            <p className="pt-1 text-xs font-semibold capitalize text-ink-faint">
              {systemLabel(f.system)}
            </p>
          </div>
          <span className="flex shrink-0 items-center gap-2 pt-0.5">
            <span className="rounded-md border border-line bg-surface/85 px-1.5 py-0.5 font-mono text-[0.625rem] font-black tabular-nums text-ink-faint">
              {String(num).padStart(2, '0')}
            </span>
            <ArrowRight className="size-4 text-ink-faint transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
          </span>
        </div>
        {/* summary — the FULL text, never clamped: the old line-clamp-3 cut
            the description mid-thought with a "…" that read as if more text
            followed below (and the step mini-map underneath looked like a
            clipped continuation line). Cards in one grid row equalize to the
            tallest, so the uncut summaries stay tidy. */}
        <p className="px-4 pb-2 text-sm leading-relaxed text-ink-soft">
          {f.summary.en}
        </p>
        {/* step mini-map — one dot per step, PINNED to the card's bottom
            edge (mt-auto): every card in a grid row lands its dots at the
            same height directly above the facts footer, so the cards read
            symmetric no matter how long the summary above ran. pb-3 keeps
            the dots a clear margin off the footer's top border line. */}
        <div className="mt-auto flex items-center gap-2 px-4 pt-3 pb-3" aria-hidden>
          <span className="flex flex-1 items-center gap-1">
            {f.steps.map((s) => (
              <span
                key={s.id}
                title={s.label.en}
                className="h-1.5 flex-1 rounded-full bg-primary/25 transition-colors group-hover:bg-primary/50"
              />
            ))}
          </span>
        </div>
        {/* facts row — honest metadata: steps · est. minutes · equations,
            then the icon-led mode chips + the done check */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line bg-surface-2/60 px-4 py-3 text-[0.6875rem] font-bold text-ink-faint">
          <span title={t('physio.stepsShort')}>
            {f.steps.length} {t('physio.stepsShort')}
          </span>
          <span aria-hidden>·</span>
          <span title={t('physio.durationTip')}>
            {t('physio.estMinutes', { min: Math.max(1, Math.round(seconds / 60)) })}
          </span>
          {f.formulas.length > 0 && (
            <>
              <span aria-hidden>·</span>
              <span title={t('physio.formulas')}>
                {f.formulas.length} {t('physio.eqShort')}
              </span>
            </>
          )}
          <span className="ml-auto flex flex-wrap gap-1">
            {/* honest mode chips — what will you actually get? */}
            {f.modes.includes('narrated') && (
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 px-2 py-0.5 text-[0.625rem] font-bold text-primary">
                <Play className="size-3" aria-hidden />
                {t('physio.badgeWatch')}
              </span>
            )}
            {f.params.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber/50 px-2 py-0.5 text-[0.625rem] font-bold text-amber">
                <SlidersHorizontal className="size-3" aria-hidden />
                {t('physio.badgeExperiment')}
              </span>
            )}
            {completedLabs[f.topic] && (
              <Badge className="bg-primary-soft text-primary">✓</Badge>
            )}
          </span>
        </div>
      </Link>
    )
  }

  // ——— the lab editor (Task 8): the ?editor= query parameter mounts the
  // instructor's LabEditorPage full-page — 'new' starts a fresh draft, any
  // other value loads that authored lab. The component is route-ready (it
  // reads /physiology/editor/:labId from the router params the moment the
  // App.tsx wiring lands); the query parameter is the hub-owned mount the
  // atlas CaseEditor pattern rides.
  const editorParam = searchParams.get('editor')
  if (editorParam != null) {
    return (
      <LabEditorPage
        key={editorParam}
        labId={editorParam === 'new' ? undefined : editorParam}
        onSaved={(id) => {
          refreshAuthoredLabs()
          setSearchParams({ editor: id }, { replace: true })
        }}
        onDeleted={() => {
          refreshAuthoredLabs()
          closeEditor()
        }}
        onExit={closeEditor}
      />
    )
  }

  return (
    <section id="physio-hub-top" className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="al-in">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-3xl font-black tracking-tight">{t('physio.title')}</h1>
            <p className="max-w-3xl pt-2 text-ink-soft">{t('physio.subtitle')}</p>
          </div>
          {/* PAGE-PRINT-01: the lab library prints (→ Save as PDF) — the
              syllabus export below carries the deep PDF; this is the page's
              own print affordance, same as every other page */}
          <PagePrintButton />
        </div>
      </div>

      {/* ——— at-a-glance strip — the size of the library, honestly counted
          from the loaded files (labs · steps · formulas) ——— */}
      {indexStatus === 'ready' && (
        <div className="al-in mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          {[
            { icon: FlaskConical, value: totalLabs, label: t('physio.statsLabs') },
            { icon: ListChecks, value: totalSteps, label: t('physio.statsSteps') },
            { icon: Sigma, value: totalFormulas, label: t('physio.statsFormulas') },
          ].map(({ icon: Icon, value, label }) => (
            <div
              key={label}
              className="flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-card"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-black leading-none tabular-nums text-ink">{value}</span>
                <span className="block truncate pt-1 text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">
                  {label}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* ——— the SR study-session scheduler per lab (LAB-SCHED-01): the
          day's plan over the lab decks — due-now labs heaviest first, the
          7-day workload forecast and a fresh-lab suggestion ——— */}
      {indexStatus === 'ready' && files.length > 0 && (
        <LabSessionScheduler files={files.filter((f): f is PhysiologyFile => f != null)} />
      )}

      {/* ——— the authored labs (Task 8): the instructor's locally-authored
          labs with Edit / Worksheet / Delete actions, plus the author-a-lab
          card — the same card-grid language the shipped lab cards ride. ——— */}
      <div className="al-in mt-6">
        <div className="flex items-center gap-2.5 pb-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
            <NotebookPen className="size-4" aria-hidden />
          </span>
          <h2 className="text-sm font-black capitalize tracking-wider text-ink">{t('physio.authoredSection')}</h2>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.5625rem] font-black tabular-nums text-ink-faint">
            {instructorLabs.length}
          </span>
          <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
        </div>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {/* the author-a-lab action card */}
          <button
            type="button"
            onClick={() => openEditor('new')}
            className="group al-glow-hover al-in relative flex flex-col overflow-hidden rounded-2xl border border-dashed border-primary/50 bg-surface text-left shadow-card transition-all hover:-translate-y-1 hover:border-primary"
          >
            <span aria-hidden className="h-1.5 w-full bg-gradient-to-r from-primary to-accent" />
            <div className="flex items-start gap-3 p-4 pb-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
                <PencilLine className="size-6" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold leading-tight tracking-tight group-hover:text-primary">
                  {t('physio.authorTitle')}
                </h3>
                <p className="pt-1 text-xs font-semibold capitalize text-ink-faint">{t('physio.authorKind')}</p>
              </div>
              <span className="flex shrink-0 items-center gap-2 pt-0.5">
                <Plus className="size-4 text-ink-faint transition-all group-hover:text-primary" aria-hidden />
              </span>
            </div>
            <p className="px-4 pb-2 text-sm leading-relaxed text-ink-soft">{t('physio.authorBlurb')}</p>
            <div className="mt-auto flex items-center gap-2 border-t border-line bg-surface-2/60 px-4 py-3 text-[0.6875rem] font-bold text-ink-faint">
              {t('physio.authorOpen')}
            </div>
          </button>
          {instructorLabs.map((lab) => (
            <article
              key={lab.id}
              className="al-glow-hover al-in group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all hover:-translate-y-1 hover:border-primary"
            >
              <span aria-hidden className="h-1.5 w-full bg-gradient-to-r from-primary to-accent" />
              <div className="flex items-start gap-3 p-4 pb-3 bg-primary-soft/30">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary shadow-sm">
                  <FlaskConical className="size-6" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-2 text-lg font-bold leading-tight tracking-tight group-hover:text-primary">
                    {lab.title}
                  </h3>
                  <p className="truncate pt-1 text-xs font-semibold capitalize text-ink-faint">
                    {systemLabel(lab.system)} · {lab.topic}
                  </p>
                </div>
              </div>
              <p className="px-4 pb-2 text-sm leading-relaxed text-ink-soft">
                {lab.summary || t('physio.authoredNoSummary')}
              </p>
              <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line bg-surface-2/60 px-4 py-3 text-[0.6875rem] font-bold text-ink-faint">
                <span title={t('physio.stepsShort')}>
                  {lab.steps.length} {t('physio.stepsShort')}
                </span>
                <span aria-hidden>·</span>
                <span>
                  {lab.questions.length} {t('physio.authoredQuestions')}
                </span>
                <span className="ml-auto flex flex-wrap gap-1">
                  <Tip label={t('physio.authoredEdit')} hint={t('physio.authoredEditHint')}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => openEditor(lab.id)}
                      aria-label={t('physio.authoredEdit')}
                    >
                      <PencilLine className="size-3.5" aria-hidden />
                    </Button>
                  </Tip>
                  <Tip label={t('physio.authoredWorksheet')} hint={t('physio.authoredWorksheetHint')}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setWorksheetLab(lab)}
                      aria-label={t('physio.authoredWorksheet')}
                    >
                      <FileText className="size-3.5" aria-hidden />
                    </Button>
                  </Tip>
                  <Tip label={t('physio.authoredDelete')} hint={t('physio.authoredDeleteHint')}>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-danger hover:text-danger"
                      onClick={() => void removeAuthored(lab.id)}
                      aria-label={t('physio.authoredDelete')}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </Button>
                  </Tip>
                </span>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* ——— My labs (LAB-CLONE): the student's own clones — a chip row with
          open-in-bench / edit / delete (delete only ever touches a
          studentOwned clone), plus the clone-a-lab entry chip. ——— */}
      <div className="al-in mt-6">
        <div className="flex items-center gap-2.5 pb-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
            <FlaskConical className="size-4" aria-hidden />
          </span>
          <h2 className="text-sm font-black capitalize tracking-wider text-ink">{t('physioLabs.myLabs')}</h2>
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.5625rem] font-black tabular-nums text-ink-faint">
            {myClones.length}
          </span>
          <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
        </div>
        <div className="flex flex-wrap gap-2">
          {/* the clone-a-lab entry chip */}
          <button
            type="button"
            onClick={() => openEditor('new-student')}
            className="group inline-flex items-center gap-2 rounded-full border border-dashed border-accent/60 bg-surface px-3.5 py-2 text-xs font-bold text-ink-soft shadow-card transition-all hover:-translate-y-0.5 hover:border-accent hover:text-accent"
          >
            <Plus className="size-3.5" aria-hidden />
            {t('physioLabs.cloneAction')}
          </button>
          {myClones.map((clone) => (
            <span
              key={clone.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-bold shadow-card"
            >
              <span className="min-w-0 truncate" title={clone.title}>
                {clone.title}
              </span>
              {clone.sourceTopic && (
                <span className="shrink-0 text-ink-faint">{t('physioLabs.clonedFrom', { source: pascalLabel(clone.sourceTopic) })}</span>
              )}
              <Tip label={t('physioLabs.openInLabBench')} hint={t('physioLabs.openInLabBenchHint')}>
                <Link
                  to={`/physiology/clone-${clone.id}`}
                  className="grid size-6 place-items-center rounded-full text-primary transition-colors hover:bg-primary-soft"
                  aria-label={t('physioLabs.openInLabBench')}
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                </Link>
              </Tip>
              <Tip label={t('physio.authoredEdit')} hint={t('physio.authoredEditHint')}>
                <button
                  type="button"
                  onClick={() => openEditor(clone.id)}
                  className="grid size-6 place-items-center rounded-full text-ink-soft transition-colors hover:bg-primary-soft hover:text-primary"
                  aria-label={t('physio.authoredEdit')}
                >
                  <PencilLine className="size-3.5" aria-hidden />
                </button>
              </Tip>
              <Tip label={t('physio.authoredDelete')} hint={t('physio.authoredDeleteHint')}>
                <button
                  type="button"
                  onClick={() => void removeMyClone(clone.id)}
                  className="grid size-6 place-items-center rounded-full text-danger transition-colors hover:bg-danger-soft"
                  aria-label={t('physio.authoredDelete')}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </Tip>
            </span>
          ))}
          {myClones.length === 0 && (
            <span className="self-center text-xs text-ink-faint">{t('physioLabs.myLabsEmpty')}</span>
          )}
        </div>
      </div>

      {/* ——— filter console (redesigned): an icon-led system rail like the
          atlas SystemNav, an icon-led mode segmented control, and a tidy
          search + sort row — one coherent control language across studios
          instead of mixed pill/squircle shapes at odds with the app. ——— */}
      <div className="al-in mt-6 grid gap-3 rounded-2xl border border-line bg-surface/70 p-3 shadow-card backdrop-blur-sm sm:p-4">
        {/* row A — the system rail: one icon chip per system + the leading
            All chip; the rail scrolls sideways on narrow screens instead of
            pushing the page wide. */}
        <div
          className="al-scroll-soft flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1"
          role="group"
          aria-label={t('physio.filterLabel')}
        >
          <button
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
            className={cn(
              'flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-all',
              filter === 'all'
                ? 'border-primary bg-primary text-primary-ink shadow-sm'
                : 'border-line bg-surface text-ink-soft hover:border-primary/50 hover:text-primary',
            )}
          >
            <LayoutGrid className="size-3.5" aria-hidden />
            {t('physio.filterAll')}
            <span
              className={cn(
                'rounded-full px-1.5 py-0.5 text-[0.5625rem] font-black tabular-nums',
                filter === 'all' ? 'bg-primary-ink/15 text-primary-ink' : 'bg-bg-soft text-ink-faint',
              )}
            >
              {totalLabs}
            </span>
          </button>
          {systems.map((s) => {
            const SysIcon = SYSTEM_ICONS[s.id as SystemId]
            return (
              <button
                key={s.id}
                onClick={() => setFilter(s.id)}
                aria-pressed={filter === s.id}
                title={t('physio.filterSystemHint', { system: systemLabel(s.id) })}
                className={cn(
                  'flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold capitalize transition-all',
                  filter === s.id
                    ? 'border-primary bg-primary text-primary-ink shadow-sm'
                    : 'border-line bg-surface text-ink-soft hover:border-primary/50 hover:text-primary',
                )}
              >
                {SysIcon && <SysIcon className="size-3.5" aria-hidden />}
                {systemLabel(s.id)}
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[0.5625rem] font-black tabular-nums',
                    filter === s.id ? 'bg-primary-ink/15 text-primary-ink' : 'bg-bg-soft text-ink-faint',
                  )}
                >
                  {s.count}
                </span>
              </button>
            )
          })}
        </div>

        {/* row B — mode segmented control + search + sort on one line that
            wraps cleanly on phones. */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-line bg-surface-2/70 p-1"
            role="group"
            aria-label={t('physio.modeFilter')}
          >
            <button
              onClick={() => setModeFilter('all')}
              aria-pressed={modeFilter === 'all'}
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all',
                modeFilter === 'all' ? 'bg-surface text-primary shadow-sm' : 'text-ink-faint hover:text-ink',
              )}
            >
              <LayoutGrid className="size-3.5" aria-hidden />
              {t('physio.filterAll')}
            </button>
            {MODE_ORDER.map((m) => (
              <button
                key={m}
                onClick={() => setModeFilter(m)}
                aria-pressed={modeFilter === m}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition-all',
                  modeFilter === m ? 'bg-surface text-primary shadow-sm' : 'text-ink-faint hover:text-ink',
                )}
              >
                <ModeIcon mode={m} className="size-3.5" aria-hidden />
                {t(`physio.modes.${m}`)}
              </button>
            ))}
          </div>

          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('physio.search')}
              aria-label={t('physio.search')}
              className="h-9 w-full rounded-xl border border-line bg-surface pl-9 pr-9 text-xs font-semibold text-ink placeholder:text-ink-faint focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/40"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label={t('physio.clearSearch')}
                className="absolute right-2 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-ink-faint transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            aria-label={t('physio.sortLabel')}
            className="h-9 shrink-0 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft focus:border-primary focus:outline-none"
          >
            <option value="default">{t('physio.sortDefault')}</option>
            <option value="az">{t('physio.sortAz')}</option>
            <option value="steps">{t('physio.sortSteps')}</option>
            <option value="time">{t('physio.sortTime')}</option>
          </select>
        </div>

        {/* row C — the live state: the reset affordance appears ONLY while
            filters are active (the old layout parked an orphan "Type" label
            here that read like a broken control and got swapped out by the
            reset button on the first filter click); the showing count stays
            right-aligned either way. */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {filtersActive && (
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/50 px-3 py-1.5 text-xs font-bold text-accent transition-colors hover:bg-accent-soft"
            >
              <RotateCcw className="size-3.5" />
              {t('physio.resetFilters')}
            </button>
          )}
          <span aria-live="polite" className="text-xs font-bold text-ink-faint">
            {t('physio.showing', { shown: shown.length, total: totalLabs })}
          </span>
        </div>
      </div>

      {/* ——— lab cards ——— */}
      {indexStatus === 'loading' ? (
        <div
          className="grid gap-3 pt-6 md:grid-cols-2 xl:grid-cols-3"
          role="status"
          aria-busy="true"
          aria-live="polite"
        >
          {/* the only readable text — the shimmer cards are decorative */}
          <span className="sr-only">{t('common.loading')}</span>
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonCard key={i} rows={3} />
          ))}
        </div>
      ) : indexStatus === 'error' ? (
        <Card className="al-in mt-6">
          <CardContent className="grid gap-2 p-6 text-center">
            <p className="text-lg font-black">{t('common.error')}</p>
            <p className="text-sm text-ink-soft">{t('physio.hubError')}</p>
            <div className="pt-2">
              <Button onClick={() => setIndexAttempt((a) => a + 1)}>{t('common.retry')}</Button>
            </div>
          </CardContent>
        </Card>
      ) : shown.length === 0 ? (
        <Card className="al-in mt-6">
          <CardContent className="grid gap-2 p-6 text-center">
            <p className="text-lg font-black">{t('physio.noResults')}</p>
            <p className="text-sm text-ink-soft">{t('physio.noResultsHint')}</p>
            <div className="pt-2">
              <Tip label={t('physio.resetFilters')} hint={t('physio.resetFiltersHint')}>
                <Button onClick={resetFilters}>{t('physio.resetFilters')}</Button>
              </Tip>
            </div>
          </CardContent>
        </Card>
      ) : sort === 'default' ? (
        /* the organized course catalog — labs grouped per body system under
           sticky section headers (system icon + name + live count); the
           filters stay live, the sections simply mirror what is shown */
        <div className="pt-5">
          {groups.map((g) => {
            const SysIcon = SYSTEM_ICONS[g.id as SystemId]
            return (
              <section key={g.id} id={`physio-${g.id}`} className="scroll-mt-24 pb-2 pt-4 first:pt-0" aria-label={g.label}>
                <div className="sticky top-16 z-20 bg-bg/90 py-2.5 backdrop-blur-md">
                  <div className="flex items-center gap-2.5">
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                      {SysIcon ? <SysIcon className="size-4" aria-hidden /> : null}
                    </span>
                    <h2 className="text-sm font-black capitalize tracking-wider text-ink">{g.label}</h2>
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[0.5625rem] font-black tabular-nums text-ink-faint">
                      {t('physio.sectionCount', { count: g.files.length })}
                    </span>
                    <button
                      type="button"
                      onClick={() => void exportSyllabus(g.id, g.files)}
                      disabled={syllabusBusy != null}
                      title={t('physio.sylHint')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[0.5625rem] font-black uppercase tracking-wide text-ink-soft transition-all hover:border-primary hover:text-primary disabled:opacity-50"
                    >
                      <BookMarked className="size-3" aria-hidden />
                      {syllabusBusy === g.id ? t('common.loading') : t('physio.sylButton')}
                    </button>
                    <span aria-hidden className="h-px min-w-6 flex-1 bg-line" />
                  </div>
                </div>
                <div className="grid gap-3 pt-2 md:grid-cols-2 xl:grid-cols-3">
                  {g.files.map((f, gi) => renderLabCard(f, gi + 1))}
                </div>
              </section>
            )
          })}
        </div>
      ) : (
        <>
          {/* any other sort flattens the catalog back into one grid — with the
              per-system syllabus chips SYL-A11Y: the export stays reachable
              in EVERY sort (each system chip prints that system's syllabus) */}
          <div className="flex flex-wrap items-center gap-2 pt-6" role="group" aria-label={t('physio.sylChips')}>
            {systems.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => void exportSyllabus(g.id, shown.filter((f) => f.system === g.id))}
                disabled={syllabusBusy != null || g.count === 0}
                title={t('physio.sylHint')}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[0.625rem] font-black uppercase tracking-wide text-ink-soft transition-all hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <BookMarked className="size-3" aria-hidden />
                {systemLabel(g.id)}
              </button>
            ))}
          </div>
          <div className="grid gap-3 pt-2 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((f, i) => renderLabCard(f, i + 1))}
          </div>
        </>
      )}

      <Card className="al-in mt-6">
        <CardContent className="p-4 text-sm leading-relaxed text-ink-soft">
          <strong className="text-ink">{t('physio.coverageTitle')}</strong>{' '}
          {t('physio.coverage')}
        </CardContent>
      </Card>

      {/* the authored lab's worksheet dialog (Task 12) — mounted on the row
          the instructor opened it from */}
      {worksheetLab != null && (
        <WorksheetDialog
          lab={worksheetLab}
          open={worksheetLab != null}
          onOpenChange={(o) => {
            if (!o) setWorksheetLab(null)
          }}
        />
      )}

      <div className="al-in pt-6">
        <button
          onClick={() => {
            if (!openRouteNewTab('/quiz/exam/physiology-final')) navigate('/quiz/exam/physiology-final')
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-primary-ink shadow-sm transition-all hover:brightness-110"
        >
          <Swords className="size-4" />
          {t('physio.challenge')}
          <ArrowRight className="size-4" />
        </button>
      </div>

      {/* PAGE-TIMELINE: the systems timeline — cardiovascular → urinary → …
          on the pinned side rail; the lab's own tabs no longer carry it */}
      {sort === 'default' && <SideTimeline testId="physio-side-timeline" entries={timelineEntries} />}
    </section>
  )
}
