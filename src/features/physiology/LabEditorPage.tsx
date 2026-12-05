/**
 * LabEditorPage.tsx — the instructor's lab-authoring editor (Tasks 8 + 12):
 * a form over every AuthoredLab field — title / topic / system / summary,
 * objectives (add, remove, reorder), background, steps with their optional
 * numeric parameter, and questions with answers + points — plus the honest
 * controls: save (inline validation, success toast), duplicate (a detached
 * copy under a fresh id), delete (a themed confirm), and the worksheet
 * preview (the WorksheetDialog on the live draft).
 *
 * The component is route-ready: mounted at /physiology/editor it starts a
 * new lab, at /physiology/editor/:labId it loads that lab (both read the
 * React Router params). When App.tsx wiring is not in place, the physiology
 * hub renders it full-page through the ?editor= query parameter and owns
 * the exit — the exact pattern the atlas CaseEditor rides.
 */
import { useEffect, useMemo, useState } from "react"
import type { ReactElement } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"
import { ArrowDown, ArrowLeft, ArrowUp, Copy, Eye, Plus, Save, Trash2 } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { swalConfirm } from "@/lib/swal"
import { pascalLabel, SYSTEMS, cn } from "@/lib/utils"
import { WorksheetDialog } from "./WorksheetDialog"
import {
  deleteAuthoredLab,
  duplicateAuthoredLab,
  loadAuthoredLab,
  newAuthoredLabDraft,
  saveAuthoredLab,
  slugify,
  type AuthoredLab,
  type AuthoredLabParameter,
  type AuthoredLabQuestion,
  type AuthoredLabStep,
} from "./labAuthoring"

/** The shared textarea idiom (the Input look, but tall). */
const AREA =
  "min-h-24 w-full rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

/** EdTip — the editor's tooltip wrapper (Tooltip/TooltipTrigger/
 *  TooltipContent): every control teaches itself, like the rest of the app. */
function EdTip({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactElement
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{label}</p>
        {hint ? <p className="text-[0.6875rem] leading-snug opacity-80">{hint}</p> : null}
      </TooltipContent>
    </Tooltip>
  )
}

/** NumberField — a numeric Input that never feeds NaN into the draft. */
function NumberField({
  id,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  id?: string
  value: number
  onChange: (n: number) => void
  ariaLabel: string
  className?: string
}) {
  return (
    <Input
      id={id}
      type="number"
      inputMode="decimal"
      aria-label={ariaLabel}
      className={className}
      value={Number.isFinite(value) ? String(value) : "0"}
      onChange={(e) => {
        const n = Number(e.target.value)
        onChange(Number.isFinite(n) ? n : 0)
      }}
    />
  )
}

/** The row of move-up / move-down / remove icon buttons every list row ends
 *  with (objectives, steps, questions — one control language). */
function RowControls({
  onUp,
  onDown,
  onRemove,
  upLabel,
  upHint,
  downLabel,
  downHint,
  removeLabel,
  removeHint,
  first,
  last,
  danger,
}: {
  onUp: () => void
  onDown: () => void
  onRemove: () => void
  upLabel: string
  upHint?: string
  downLabel: string
  downHint?: string
  removeLabel: string
  removeHint?: string
  first?: boolean
  last?: boolean
  danger?: boolean
}) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1">
      <EdTip label={upLabel} hint={upHint}>
        <Button variant="ghost" size="icon-sm" disabled={first} onClick={onUp} aria-label={upLabel}>
          <ArrowUp className="size-3.5" aria-hidden />
        </Button>
      </EdTip>
      <EdTip label={downLabel} hint={downHint}>
        <Button variant="ghost" size="icon-sm" disabled={last} onClick={onDown} aria-label={downLabel}>
          <ArrowDown className="size-3.5" aria-hidden />
        </Button>
      </EdTip>
      <EdTip label={removeLabel} hint={removeHint}>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onRemove}
          aria-label={removeLabel}
          className={danger ? "text-danger hover:text-danger" : undefined}
        >
          <Trash2 className="size-3.5" aria-hidden />
        </Button>
      </EdTip>
    </span>
  )
}

/** LabEditorPage — the instructor editor for one authored lab. */
export function LabEditorPage({
  labId,
  onSaved,
  onDeleted,
  onExit,
}: {
  /** the lab to edit (undefined or "new" starts a fresh draft). */
  labId?: string
  /** notified with the stored id after a successful save / duplicate. */
  onSaved?: (id: string) => void
  /** notified with the removed id after a delete. */
  onDeleted?: (id: string) => void
  /** leaves the editor (falls back to navigating /physiology). */
  onExit?: () => void
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const routeParams = useParams()
  const routeLabId = typeof routeParams.labId === "string" ? routeParams.labId : undefined
  const resolvedId = labId ?? routeLabId
  const isNew = !resolvedId || resolvedId === "new"

  const [draft, setDraft] = useState<AuthoredLab>(() =>
    isNew ? newAuthoredLabDraft() : (loadAuthoredLab(resolvedId) ?? newAuthoredLabDraft()),
  )
  const [previewOpen, setPreviewOpen] = useState(false)

  // Route-mount live reload: when the router moves this page between labs
  // (browser back/forward across /physiology/editor and /physiology/editor/:labId)
  // the draft follows the URL. The hub-owned mount (a labId prop) is exempt —
  // its ?editor= key already remounts the component per lab.
  useEffect(() => {
    if (labId != null) return
    setDraft(isNew ? newAuthoredLabDraft() : (loadAuthoredLab(resolvedId) ?? newAuthoredLabDraft()))
  }, [labId, isNew, resolvedId])

  /** one top-level field of the draft. */
  const set = <K extends keyof AuthoredLab>(k: K, v: AuthoredLab[K]) =>
    setDraft((d) => ({ ...d, [k]: v }))

  // ——— objectives: add / remove / reorder ———
  const setObjective = (i: number, v: string) =>
    setDraft((d) => ({ ...d, objectives: d.objectives.map((o, j) => (j === i ? v : o)) }))
  const addObjective = () =>
    setDraft((d) => (d.objectives.length >= 12 ? d : { ...d, objectives: [...d.objectives, ""] }))
  const removeObjective = (i: number) =>
    setDraft((d) => ({ ...d, objectives: d.objectives.filter((_, j) => j !== i) }))
  const moveObjective = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir
      if (j < 0 || j >= d.objectives.length) return d
      const objectives = [...d.objectives]
      const [row] = objectives.splice(i, 1)
      objectives.splice(j, 0, row)
      return { ...d, objectives }
    })

  // ——— steps: add / remove / reorder / parameterize ———
  const updateStep = (i: number, patch: Partial<AuthoredLabStep>) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) }))
  const updateStepParameter = (i: number, patch: Partial<AuthoredLabParameter>) =>
    setDraft((d) => ({
      ...d,
      steps: d.steps.map((s, j) => (j === i && s.parameter ? { ...s, parameter: { ...s.parameter, ...patch } } : s)),
    }))
  const setStepParameter = (i: number, param: AuthoredLabParameter | undefined) =>
    setDraft((d) => ({ ...d, steps: d.steps.map((s, j) => (j === i ? { ...s, parameter: param } : s)) }))
  const addStep = () =>
    setDraft((d) => (d.steps.length >= 24 ? d : { ...d, steps: [...d.steps, { title: "", body: "" }] }))
  const removeStep = (i: number) => setDraft((d) => ({ ...d, steps: d.steps.filter((_, j) => j !== i) }))
  const moveStep = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir
      if (j < 0 || j >= d.steps.length) return d
      const steps = [...d.steps]
      const [row] = steps.splice(i, 1)
      steps.splice(j, 0, row)
      return { ...d, steps }
    })

  // ——— questions: add / remove / reorder ———
  const updateQuestion = (i: number, patch: Partial<AuthoredLabQuestion>) =>
    setDraft((d) => ({ ...d, questions: d.questions.map((q, j) => (j === i ? { ...q, ...patch } : q)) }))
  const addQuestion = () =>
    setDraft((d) =>
      d.questions.length >= 30 ? d : { ...d, questions: [...d.questions, { stem: "", answer: "", points: 1 }] },
    )
  const removeQuestion = (i: number) => setDraft((d) => ({ ...d, questions: d.questions.filter((_, j) => j !== i) }))
  const moveQuestion = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir
      if (j < 0 || j >= d.questions.length) return d
      const questions = [...d.questions]
      const [row] = questions.splice(i, 1)
      questions.splice(j, 0, row)
      return { ...d, questions }
    })

  /** The honest validation report — every missing requirement, by name. */
  const problems = useMemo(() => {
    const list: string[] = []
    if (!draft.title.trim()) list.push(t("physio.edFTitle"))
    if (!draft.topic.trim()) list.push(t("physio.edFTopic"))
    if (draft.steps.length === 0 || !draft.steps.some((s) => s.title.trim() && s.body.trim())) {
      list.push(t("physio.edFSteps"))
    }
    if (draft.questions.length === 0 || !draft.questions.some((q) => q.stem.trim())) {
      list.push(t("physio.edFQuestions"))
    }
    draft.steps.forEach((s, i) => {
      if (s.parameter && s.parameter.min > s.parameter.max) list.push(t("physio.edFParam", { n: i + 1 }))
    })
    return list
  }, [draft, t])

  const exit = () => {
    if (onExit) onExit()
    else navigate("/physiology")
  }

  const save = () => {
    if (problems.length > 0) return
    try {
      const stored = saveAuthoredLab(draft)
      setDraft(stored)
      onSaved?.(stored.id)
      toast.success(t("physio.edSaved"))
    } catch (err) {
      console.error("[anatolab] authored-lab save failed:", err)
      toast.error(t("physio.edSaveError"))
    }
  }

  /** Duplicate this lab — a detached copy under a fresh id, saved at once. */
  const duplicate = () => {
    try {
      const stored = saveAuthoredLab(duplicateAuthoredLab(draft))
      setDraft(stored)
      onSaved?.(stored.id)
      toast.success(t("physio.edDuplicated"))
    } catch (err) {
      console.error("[anatolab] authored-lab duplicate failed:", err)
      toast.error(t("physio.edDuplicateError"))
    }
  }

  /** Delete the stored lab (a themed confirm; an unsaved draft just exits). */
  const remove = async () => {
    if (!draft.id) {
      exit()
      return
    }
    const ok = await swalConfirm(t("physio.edDeleteTitle"), t("physio.edDeleteText"), t("physio.edDeleteConfirm"))
    if (!ok) return
    try {
      deleteAuthoredLab(draft.id)
    } catch (err) {
      console.error("[anatolab] authored-lab delete failed:", err)
      toast.error(t("physio.edDeleteError"))
      return
    }
    toast.success(t("physio.edDeleted"))
    onDeleted?.(draft.id)
  }

  return (
    <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:max-w-5xl xl:max-w-6xl">
      {/* ——— the header: back, the lab's title, the primary actions ——— */}
      <div className="al-in sticky top-16 z-20 -mx-1 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface/95 px-3 py-2.5 backdrop-blur-md">
        <EdTip label={t("physio.edBack")} hint={t("physio.edBackHint")}>
          <Button variant="outline" size="icon" onClick={exit} aria-label={t("physio.edBack")}>
            <ArrowLeft className="size-4" aria-hidden />
          </Button>
        </EdTip>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="truncate text-2xl font-black tracking-tight">
              {isNew || !draft.title.trim() ? t("physio.edNewTitle") : draft.title}
            </h1>
            <Badge className="shrink-0" variant="amber">
              {pascalLabel(draft.system)}
            </Badge>
          </div>
          <p className="pt-1 text-sm text-ink-soft">{t("physio.edSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <EdTip label={t("physio.edSave")} hint={t("physio.edSaveHint")}>
            <Button onClick={save} disabled={problems.length > 0}>
              <Save className="size-4" aria-hidden />
              {t("physio.edSave")}
            </Button>
          </EdTip>
          <EdTip label={t("physio.edDuplicate")} hint={t("physio.edDuplicateHint")}>
            <Button variant="outline" onClick={duplicate}>
              <Copy className="size-4" aria-hidden />
              {t("physio.edDuplicate")}
            </Button>
          </EdTip>
          <EdTip label={t("physio.edPreview")} hint={t("physio.edPreviewHint")}>
            <Button variant="soft" onClick={() => setPreviewOpen(true)}>
              <Eye className="size-4" aria-hidden />
              {t("physio.edPreview")}
            </Button>
          </EdTip>
          <EdTip label={t("physio.edDelete")} hint={t("physio.edDeleteHint")}>
            <Button
              variant="outline"
              onClick={() => void remove()}
              className="text-danger hover:text-danger"
              aria-label={t("physio.edDelete")}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </EdTip>
        </div>
      </div>

      {/* ——— the honest validation line (refuses to save while nonempty) ——— */}
      {problems.length > 0 && (
        <div role="alert" className="al-in mt-4 rounded-2xl border border-amber/50 bg-amber-soft/60 p-4">
          <p className="m-0 text-sm font-bold text-amber">{t("physio.edProblems")}</p>
          <ul className="m-0 grid list-disc gap-0.5 pl-5 pt-1 text-sm text-ink-soft">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {/* WS-FIT: the editor body — sectioned cards with comfortable
          vertical rhythm (gap-5) that grows with content; nothing carries a
          fixed height, every text area has its own minimum that the content
          fills dynamically. */}
      <div className="grid gap-5 pt-5">
        {/* ——— basics ——— */}
        <Card className="al-in">
          <CardHeader>
            <CardTitle>{t("physio.edBasics")}</CardTitle>
            <CardDescription>{t("physio.edBasicsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="grid gap-1.5">
              <label htmlFor="ed-title" className="text-xs font-bold text-ink-soft">
                {t("physio.edLTitle")}
              </label>
              <Input
                id="ed-title"
                value={draft.title}
                placeholder={t("physio.edPTitle")}
                onChange={(e) => set("title", e.target.value)}
                onBlur={() => {
                  if (!draft.topic.trim()) set("topic", slugify(draft.title))
                }}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label htmlFor="ed-topic" className="text-xs font-bold text-ink-soft">
                  {t("physio.edLTopic")}
                </label>
                <Input
                  id="ed-topic"
                  value={draft.topic}
                  placeholder={t("physio.edPTopic")}
                  onChange={(e) => set("topic", slugify(e.target.value))}
                />
                <p className="m-0 text-[0.6875rem] text-ink-faint">{t("physio.edTopicHint")}</p>
              </div>
              <div className="grid gap-1.5">
                <label htmlFor="ed-system" className="text-xs font-bold text-ink-soft">
                  {t("physio.edLSystem")}
                </label>
                <select
                  id="ed-system"
                  value={draft.system}
                  onChange={(e) => set("system", e.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-surface px-4 text-sm font-semibold capitalize text-ink focus:border-primary focus:outline-none"
                >
                  {SYSTEMS.map((s) => (
                    <option key={s} value={s}>
                      {s.replace(/-/g, " ")}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="ed-summary" className="text-xs font-bold text-ink-soft">
                {t("physio.edLSummary")}
              </label>
              <textarea
                id="ed-summary"
                value={draft.summary}
                placeholder={t("physio.edPSummary")}
                onChange={(e) => set("summary", e.target.value)}
                className={cn(AREA, "min-h-16")}
              />
            </div>
          </CardContent>
        </Card>

        {/* ——— objectives ——— */}
        <Card className="al-in">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {t("physio.edObjectives")}
              <Badge variant="outline" className="font-black tabular-nums">
                {draft.objectives.length}
              </Badge>
            </CardTitle>
            <CardDescription>{t("physio.edObjectivesHint")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {draft.objectives.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-right text-xs font-black tabular-nums text-ink-faint">
                  {i + 1}.
                </span>
                <Input
                  value={o}
                  placeholder={t("physio.edPObjective")}
                  aria-label={t("physio.edLObjective", { n: i + 1 })}
                  className="h-9"
                  onChange={(e) => setObjective(i, e.target.value)}
                />
                <RowControls
                  first={i === 0}
                  last={i === draft.objectives.length - 1}
                  onUp={() => moveObjective(i, -1)}
                  onDown={() => moveObjective(i, 1)}
                  onRemove={() => removeObjective(i)}
                  upLabel={t("physio.edMoveUp")}
                  downLabel={t("physio.edMoveDown")}
                  removeLabel={t("physio.edRemove")}
                />
              </div>
            ))}
            <div>
              <EdTip label={t("physio.edAddObjective")} hint={t("physio.edAddObjectiveHint")}>
                <Button variant="soft" size="sm" onClick={addObjective}>
                  <Plus className="size-3.5" aria-hidden />
                  {t("physio.edAddObjective")}
                </Button>
              </EdTip>
            </div>
          </CardContent>
        </Card>

        {/* ——— background ——— */}
        <Card className="al-in">
          <CardHeader>
            <CardTitle>{t("physio.edBackground")}</CardTitle>
            <CardDescription>{t("physio.edBackgroundHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <textarea
              value={draft.background}
              placeholder={t("physio.edPBackground")}
              aria-label={t("physio.edBackground")}
              onChange={(e) => set("background", e.target.value)}
              className={cn(AREA, "min-h-32")}
            />
          </CardContent>
        </Card>

        {/* ——— the procedure steps ——— */}
        <Card className="al-in">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {t("physio.edSteps")}
              <Badge variant="outline" className="font-black tabular-nums">
                {draft.steps.length}
              </Badge>
            </CardTitle>
            <CardDescription>{t("physio.edStepsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {draft.steps.map((s, i) => (
              <div key={i} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-xs font-black text-primary">
                    {i + 1}
                  </span>
                  <Input
                    value={s.title}
                    placeholder={t("physio.edPStepTitle")}
                    aria-label={t("physio.edLStepTitle", { n: i + 1 })}
                    className="h-9 min-w-40 flex-1"
                    onChange={(e) => updateStep(i, { title: e.target.value })}
                  />
                  <RowControls
                    first={i === 0}
                    last={i === draft.steps.length - 1}
                    onUp={() => moveStep(i, -1)}
                    onDown={() => moveStep(i, 1)}
                    onRemove={() => removeStep(i)}
                    upLabel={t("physio.edMoveUp")}
                    downLabel={t("physio.edMoveDown")}
                    removeLabel={t("physio.edRemove")}
                  />
                </div>
                <textarea
                  value={s.body}
                  placeholder={t("physio.edPStepBody")}
                  aria-label={t("physio.edLStepBody", { n: i + 1 })}
                  onChange={(e) => updateStep(i, { body: e.target.value })}
                  className={cn(AREA, "mt-2")}
                />
                {/* the optional numeric parameter — what the worksheet blanks */}
                <div className="mt-2 flex items-center gap-2">
                  <Switch
                    id={`ed-param-${i}`}
                    checked={s.parameter != null}
                    onCheckedChange={(on) =>
                      setStepParameter(
                        i,
                        on
                          ? {
                              name: s.title.trim() || t("physio.edParamFallbackName"),
                              unit: "",
                              defaultValue: 1,
                              min: 0,
                              max: 10,
                            }
                          : undefined,
                      )
                    }
                  />
                  <label htmlFor={`ed-param-${i}`} className="text-xs font-bold text-ink-soft">
                    {t("physio.edLParam")}
                  </label>
                </div>
                {s.parameter && (
                  <div className="mt-2 grid gap-2 rounded-xl border border-line bg-surface-2/50 p-3 sm:grid-cols-[1fr_88px_repeat(3,minmax(0,84px))]">
                    <div className="grid gap-1">
                      <label htmlFor={`ed-param-name-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                        {t("physio.edParamName")}
                      </label>
                      <Input
                        id={`ed-param-name-${i}`}
                        value={s.parameter.name}
                        className="h-9"
                        onChange={(e) => updateStepParameter(i, { name: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1">
                      <label htmlFor={`ed-param-unit-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                        {t("physio.edParamUnit")}
                      </label>
                      <Input
                        id={`ed-param-unit-${i}`}
                        value={s.parameter.unit}
                        className="h-9"
                        placeholder="x"
                        onChange={(e) => updateStepParameter(i, { unit: e.target.value })}
                      />
                    </div>
                    <div className="grid gap-1">
                      <label htmlFor={`ed-param-default-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                        {t("physio.edParamDefault")}
                      </label>
                      <NumberField
                        id={`ed-param-default-${i}`}
                        value={s.parameter.defaultValue}
                        ariaLabel={t("physio.edParamDefault")}
                        className="h-9"
                        onChange={(n) => updateStepParameter(i, { defaultValue: n })}
                      />
                    </div>
                    <div className="grid gap-1">
                      <label htmlFor={`ed-param-min-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                        {t("physio.edParamMin")}
                      </label>
                      <NumberField
                        id={`ed-param-min-${i}`}
                        value={s.parameter.min}
                        ariaLabel={t("physio.edParamMin")}
                        className="h-9"
                        onChange={(n) => updateStepParameter(i, { min: n })}
                      />
                    </div>
                    <div className="grid gap-1">
                      <label htmlFor={`ed-param-max-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                        {t("physio.edParamMax")}
                      </label>
                      <NumberField
                        id={`ed-param-max-${i}`}
                        value={s.parameter.max}
                        ariaLabel={t("physio.edParamMax")}
                        className="h-9"
                        onChange={(n) => updateStepParameter(i, { max: n })}
                      />
                    </div>
                    <p className="m-0 text-[0.6875rem] text-ink-faint sm:col-span-5">
                      {t("physio.edParamNote")}
                    </p>
                  </div>
                )}
              </div>
            ))}
            <div>
              <EdTip label={t("physio.edAddStep")} hint={t("physio.edAddStepHint")}>
                <Button variant="soft" size="sm" onClick={addStep}>
                  <Plus className="size-3.5" aria-hidden />
                  {t("physio.edAddStep")}
                </Button>
              </EdTip>
            </div>
          </CardContent>
        </Card>

        {/* ——— the questions ——— */}
        <Card className="al-in">
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              {t("physio.edQuestions")}
              <Badge variant="outline" className="font-black tabular-nums">
                {draft.questions.length}
              </Badge>
            </CardTitle>
            <CardDescription>{t("physio.edQuestionsHint")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {draft.questions.map((q, i) => (
              <div key={i} className="rounded-2xl border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-accent-soft text-xs font-black text-accent">
                    Q{i + 1}
                  </span>
                  <div className="grid min-w-40 flex-1 gap-1">
                    <label htmlFor={`ed-q-stem-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                      {t("physio.edLStem")}
                    </label>
                    <textarea
                      id={`ed-q-stem-${i}`}
                      value={q.stem}
                      placeholder={t("physio.edPStem")}
                      onChange={(e) => updateQuestion(i, { stem: e.target.value })}
                      className={cn(AREA, "min-h-16")}
                    />
                  </div>
                  <div className="grid w-24 shrink-0 gap-1">
                    <label htmlFor={`ed-q-points-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                      {t("physio.edLPoints")}
                    </label>
                    <NumberField
                      id={`ed-q-points-${i}`}
                      value={q.points}
                      ariaLabel={t("physio.edLPoints")}
                      className="h-9"
                      onChange={(n) => updateQuestion(i, { points: n })}
                    />
                  </div>
                  <RowControls
                    first={i === 0}
                    last={i === draft.questions.length - 1}
                    onUp={() => moveQuestion(i, -1)}
                    onDown={() => moveQuestion(i, 1)}
                    onRemove={() => removeQuestion(i)}
                    upLabel={t("physio.edMoveUp")}
                    downLabel={t("physio.edMoveDown")}
                    removeLabel={t("physio.edRemove")}
                  />
                </div>
                <div className="grid gap-1 pt-2">
                  <label htmlFor={`ed-q-answer-${i}`} className="text-[0.6875rem] font-bold text-ink-faint">
                    {t("physio.edLAnswer")}
                  </label>
                  <textarea
                    id={`ed-q-answer-${i}`}
                    value={q.answer}
                    placeholder={t("physio.edPAnswer")}
                    onChange={(e) => updateQuestion(i, { answer: e.target.value })}
                    className={cn(AREA, "min-h-16")}
                  />
                  <p className="m-0 text-[0.6875rem] text-ink-faint">{t("physio.edAnswerNote")}</p>
                </div>
              </div>
            ))}
            <div>
              <EdTip label={t("physio.edAddQuestion")} hint={t("physio.edAddQuestionHint")}>
                <Button variant="soft" size="sm" onClick={addQuestion}>
                  <Plus className="size-3.5" aria-hidden />
                  {t("physio.edAddQuestion")}
                </Button>
              </EdTip>
            </div>
          </CardContent>
        </Card>
      </div>

      <p className="pt-4 text-xs text-ink-faint">{t("physio.edNote")}</p>

      {/* ——— the worksheet preview (the WorksheetDialog on the live draft) ——— */}
      <WorksheetDialog lab={draft} open={previewOpen} onOpenChange={setPreviewOpen} />
    </section>
  )
}
