import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Download, PencilLine, Plus, Trash2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SYSTEMS, type SystemId } from '@/lib/utils'
import {
  deleteAuthoredCase,
  exportAuthoredCasesJson,
  importAuthoredCases,
  isValidCaseShape,
  loadAuthoredCases,
  saveAuthoredCase,
} from '@/features/atlas/authoredCases'
import type { ClinicalCase } from '@/features/atlas/cases'
import { cn } from '@/lib/utils'

/**
 * CaseEditor — AUTH-CASE-01: the instructor's local authoring desk. A small
 * form writing patient bundles on the case-engine schema (the same
 * presentation → localize → trace → diagnose machine the atlas cases run),
 * stored locally (localStorage — nothing leaves the browser), mergeable
 * into the running deck and shareable as JSON. The validation line is
 * honest: a bundle that misses a field is refused with the field named.
 */
export function CaseEditor({
  circuits,
  structureIds,
  onSaved,
  onExit,
  className,
}: {
  /** the view's available circuits — the author picks one to trace */
  circuits: { id: string; title: string }[]
  /** the view's structure ids — the localization pick validates against it */
  structureIds: string[]
  onSaved?: (id: string) => void
  onExit: () => void
  className?: string
}) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState<Partial<ClinicalCase>>({
    id: '',
    title: '',
    system: 'cardiovascular',
    presentation: '',
    findings: '',
    localizationSid: '',
    localizationWhy: '',
    circuitId: '',
    traceNote: '',
    question: '',
    options: ['', '', ''],
    answer: 0,
    explanation: '',
    lens: '',
  })
  const [deck, setDeck] = useState<ClinicalCase[]>(() => loadAuthoredCases())
  const [savedFlash, setSavedFlash] = useState<string | null>(null)

  const set = <K extends keyof ClinicalCase>(k: K, v: ClinicalCase[K]) =>
    setDraft((d) => ({ ...d, [k]: v }))

  /** The honest validation report — every required field, by name. */
  /** Does the localization sid resolve in THIS view? An honest hint — the
   *  bundle saves regardless (it may target another view's structures). */
  const sidInThisView = draft.localizationSid != null && draft.localizationSid.length > 0
    ? structureIds.includes(draft.localizationSid)
    : null

  const problems = useMemo(() => {
    const list: string[] = []
    if (!draft.title?.trim()) list.push(t('atlas.caseEditor.fTitle'))
    if (!draft.presentation?.trim()) list.push(t('atlas.caseEditor.fPresentation'))
    if (!draft.findings?.trim()) list.push(t('atlas.caseEditor.fFindings'))
    if (!draft.localizationSid?.trim()) list.push(t('atlas.caseEditor.fLocalization'))
    if (!draft.localizationWhy?.trim()) list.push(t('atlas.caseEditor.fWhy'))
    if (!draft.circuitId?.trim()) list.push(t('atlas.caseEditor.fCircuit'))
    if (!draft.traceNote?.trim()) list.push(t('atlas.caseEditor.fTrace'))
    if (!draft.question?.trim()) list.push(t('atlas.caseEditor.fQuestion'))
    if ((draft.options ?? []).filter((o) => o?.trim()).length < 2)
      list.push(t('atlas.caseEditor.fOptions'))
    if (!draft.explanation?.trim()) list.push(t('atlas.caseEditor.fExplanation'))
    return list
  }, [draft, t])

  const save = () => {
    const options = (draft.options ?? []).map((o) => o?.trim() ?? '').filter(Boolean)
    const candidate = {
      ...draft,
      id: draft.id?.trim() || `custom-${Date.now().toString(36)}`,
      options,
      answer: Math.min(draft.answer ?? 0, options.length - 1),
    } as ClinicalCase
    if (!isValidCaseShape(candidate) || problems.length > 0) return
    saveAuthoredCase(candidate)
    setDeck(loadAuthoredCases())
    setSavedFlash(candidate.id)
    // reset for the next bundle, keeping the system
    setDraft({
      id: '',
      title: '',
      system: draft.system,
      presentation: '',
      findings: '',
      localizationSid: '',
      localizationWhy: '',
      circuitId: '',
      traceNote: '',
      question: '',
      options: ['', '', ''],
      answer: 0,
      explanation: '',
      lens: '',
    })
    onSaved?.(candidate.id)
    window.setTimeout(() => setSavedFlash(null), 2500)
  }

  const importJson = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'application/json,.json'
    input.onchange = () => {
      const file = input.files?.[0]
      if (!file) return
      void file.text().then((text) => {
        const res = importAuthoredCases(text)
        setDeck(loadAuthoredCases())
        setSavedFlash(t('atlas.caseEditor.imported', { ok: res.ok, rejected: res.rejected }))
        window.setTimeout(() => setSavedFlash(null), 3500)
      })
    }
    input.click()
  }

  const exportJson = () => {
    const blob = new Blob([exportAuthoredCasesJson()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'anatolab-authored-cases.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const field = (
    key: keyof ClinicalCase,
    label: string,
    placeholder = '',
    as: 'input' | 'area' = 'input',
  ) => (
    <label className="grid gap-1">
      <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">{label}</span>
      {as === 'input' ? (
        <input
          className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
          value={(draft[key] as string) ?? ''}
          placeholder={placeholder}
          onChange={(e) => set(key, e.target.value as ClinicalCase[typeof key])}
        />
      ) : (
        <textarea
          className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
          rows={as === 'area' ? 3 : 1}
          value={(draft[key] as string) ?? ''}
          placeholder={placeholder}
          onChange={(e) => set(key, e.target.value as ClinicalCase[typeof key])}
        />
      )}
    </label>
  )

  return (
    <div className={cn('al-card grid content-start gap-3 p-4', className)} data-testid="case-editor">
      {/* header */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary">
          <PencilLine className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black tracking-tight text-ink">{t('atlas.caseEditorTitle')}</p>
          <p className="text-[0.6875rem] leading-snug text-ink-faint">{t('atlas.caseEditorSubtitle')}</p>
        </div>
        <Button variant="ghost" size="icon" aria-label={t('common.close')} onClick={onExit}>
          <X className="size-4" aria-hidden />
        </Button>
      </div>

      {savedFlash && (
        <p className="rounded-lg border border-primary/30 bg-primary-soft/40 px-2.5 py-1.5 text-xs font-bold text-primary" role="status">
          <Check className="mr-1 inline size-3.5" aria-hidden />
          {savedFlash}
        </p>
      )}

      {/* the form — one grid, the schema's own order */}
      <div className="grid gap-2.5">
        {field('title', t('atlas.caseEditor.lTitle'), t('atlas.caseEditor.pTitle'))}
        <div className="grid gap-1">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.caseEditor.lSystem')}
          </span>
          <select
            className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
            value={draft.system}
            onChange={(e) => set('system', e.target.value as SystemId)}
          >
            {SYSTEMS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        {field('presentation', t('atlas.caseEditor.lPresentation'), t('atlas.caseEditor.pPresentation'), 'area')}
        {field('findings', t('atlas.caseEditor.lFindings'), 'HR 96 · BP 148/92 · …', 'area')}
        {field('localizationSid', t('atlas.caseEditor.lLocalization'), t('atlas.caseEditor.pLocalization'))}
        {field('localizationWhy', t('atlas.caseEditor.lWhy'), t('atlas.caseEditor.pWhy'), 'area')}
        {sidInThisView === false && (
          <p className="m-0 text-[0.6875rem] leading-snug text-amber">{t('atlas.caseEditor.sidNotInView')}</p>
        )}
        <div className="grid gap-1">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.caseEditor.lCircuit')}
          </span>
          <select
            className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
            value={draft.circuitId}
            onChange={(e) => set('circuitId', e.target.value)}
          >
            <option value="">{t('atlas.caseEditor.circuitPick')}</option>
            {circuits.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
        {field('traceNote', t('atlas.caseEditor.lTrace'), t('atlas.caseEditor.pTrace'), 'area')}
        {field('question', t('atlas.caseEditor.lQuestion'), t('atlas.caseEditor.pQuestion'))}
        <div className="grid gap-1.5">
          <span className="text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('atlas.caseEditor.lOptions')}
          </span>
          {(draft.options ?? []).map((o, i) => (
            <span key={i} className="flex items-center gap-1.5">
              <input
                type="radio"
                name="case-answer"
                checked={(draft.answer ?? 0) === i}
                onChange={() => set('answer', i)}
                aria-label={t('atlas.caseEditor.answerIs', { n: i + 1 })}
              />
              <input
                className="al-in min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
                value={o ?? ''}
                placeholder={`${t('atlas.caseEditor.optionN')} ${i + 1}`}
                onChange={(e) => {
                  const next = [...(draft.options ?? [])]
                  next[i] = e.target.value
                  set('options', next)
                }}
              />
              {i >= 2 && (
                <button
                  type="button"
                  aria-label={t('common.remove')}
                  className="btn btn-soft btn-sm px-2"
                  onClick={() => set('options', (draft.options ?? []).filter((_, j) => j !== i))}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              )}
            </span>
          ))}
          <button
            type="button"
            className="btn btn-soft btn-sm w-fit"
            onClick={() => set('options', [...(draft.options ?? []), ''])}
          >
            <Plus className="size-3.5" aria-hidden />
            {t('atlas.caseEditor.addOption')}
          </button>
        </div>
        {field('explanation', t('atlas.caseEditor.lExplanation'), t('atlas.caseEditor.pExplanation'), 'area')}
        {field('lens', t('atlas.caseEditor.lLens'), t('atlas.caseEditor.pLens'))}
      </div>

      {/* the verdict line — the honest gate */}
      {problems.length > 0 && (
        <p className="m-0 rounded-lg border border-amber/30 bg-amber-soft/40 px-2.5 py-1.5 text-xs leading-relaxed text-amber">
          {t('atlas.caseEditor.missing')}: {problems.join(' · ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={problems.length > 0} size="sm">
          <Check className="size-3.5" aria-hidden />
          {t('atlas.caseEditor.save')}
        </Button>
        <span className="text-[0.6875rem] text-ink-faint">{t('atlas.caseEditor.note')}</span>
      </div>

      {/* the authored deck — the saved bundles, removable + shareable */}
      {deck.length > 0 && (
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="m-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
              {t('atlas.caseEditor.deck', { count: deck.length })}
            </p>
            <span className="ml-auto flex items-center gap-1">
              <button type="button" className="btn btn-soft btn-sm" onClick={exportJson}>
                <Download className="size-3.5" aria-hidden />
                {t('atlas.caseEditor.export')}
              </button>
              <button type="button" className="btn btn-soft btn-sm" onClick={importJson}>
                <Upload className="size-3.5" aria-hidden />
                {t('atlas.caseEditor.import')}
              </button>
            </span>
          </div>
          <ul className="m-0 grid list-none gap-1 p-0">
            {deck.map((c) => (
              <li key={c.id} className="flex items-center gap-2 rounded-lg border border-line/70 px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-xs font-bold text-ink">{c.title}</span>
                <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                  {c.system}
                </span>
                <button
                  type="button"
                  aria-label={t('common.remove')}
                  className="btn btn-soft btn-sm px-2"
                  onClick={() => {
                    deleteAuthoredCase(c.id)
                    setDeck(loadAuthoredCases())
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {deck.length === 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-soft btn-sm" onClick={importJson}>
            <Upload className="size-3.5" aria-hidden />
            {t('atlas.caseEditor.import')}
          </button>
          <span className="text-[0.6875rem] text-ink-faint">{t('atlas.caseEditor.empty')}</span>
        </div>
      )}
    </div>
  )
}
