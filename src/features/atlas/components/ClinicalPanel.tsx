import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import {
  Activity,
  ChevronRight,
  Eye,
  EyeOff,
  Filter,
  GraduationCap,
  Play,
  RotateCcw,
  Stethoscope,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { AskAiMenu, SearchOnlineMenu } from "@/components/common/ResearchMenu"
import { SpeakButton } from "@/components/common/SpeakButton"
import { asset } from "@/lib/utils"
import { structureByIdGlobal } from "@/content/loader"
import type { Structure, SystemId } from "@/types/content"
import { cn } from "@/lib/utils"

/** Mini-case pearl: Presentation → Cause → Link-to-structure (sentence split). */
function pearlParts(p: string): { presentation: string; cause: string; link: string } {
  const sentences = p.split(/(?<=[.!?])\s+/).filter((x) => x.trim().length > 0)
  if (sentences.length <= 1) return { presentation: p, cause: "", link: "" }
  const presentation = sentences[0]!
  const link = sentences.length >= 3 ? sentences[sentences.length - 1]! : ""
  const cause = sentences.slice(1, link ? -1 : undefined).join(" ")
  return { presentation, cause, link }
}

/* ---------- physiology-link index (successful fetches cached once per
   session; a failed fetch is never cached, so retries genuinely re-fetch) ---------- */
interface PhysioLink {
  topic: string
  title: string
  stepId: string
  stepLabel: string
}

let physioLinksCache: Record<string, PhysioLink[]> | null = null

async function physioLinksOf(sid: string): Promise<{ links: PhysioLink[]; failed: boolean }> {
  if (!physioLinksCache) {
    try {
      // only a successful fetch is written into the session cache.
      physioLinksCache = await fetch(asset("data/physio-links.json")).then((r) => r.json())
    } catch {
      // a failed fetch falls through to a retryable state instead of
      // poisoning the cache with an empty object for the whole session.
      return { links: [], failed: true }
    }
  }
  return { links: physioLinksCache?.[sid] ?? [], failed: false }
}

/** The applied half of the reading pane — the ADVANCED clinical console:
 *  case vignettes with a viva self-test mode (hide the cause, recall it,
 *  reveal), a case filter, the research cluster (search online / ask AI)
 *  in the panel header, related-structure jumps, physiology deep links and
 *  the quiz entry points for the current system. */
export function ClinicalPanel({
  structure,
  system,
  onJump,
  allowCrossSystem = false,
  className,
}: {
  structure: Structure
  system: SystemId
  onJump: (sid: string) => void
  /** standalone readers (the Clinical page) resolve related chips across
   *  every system — they load their own target on jump, so cross-system
   *  chips stay clickable there */
  allowCrossSystem?: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const [links, setLinks] = useState<PhysioLink[]>([])
  // a hard fetch failure keeps the section "unavailable" but retryable.
  const [linksFailed, setLinksFailed] = useState(false)
  // bumping this counter re-runs the fetch effect (the small retry callback).
  const [linksAttempt, setLinksAttempt] = useState(0)

  // CLINICAL-ADV: the viva self-test mode — each case's cause + link hide
  // behind a per-case reveal so the presentation can be worked through
  // aloud first (the OSCE/viva rehearsal the user asked for).
  const [vivaMode, setVivaMode] = useState(false)
  const [revealedCases, setRevealedCases] = useState<number[]>([])
  // CLINICAL-ADV: the case filter — type to narrow a long case list.
  const [caseFilter, setCaseFilter] = useState("")

  useEffect(() => {
    let alive = true
    // each structure change (or retry) starts from a clean, non-failed state.
    setLinksFailed(false)
    void physioLinksOf(structure.id).then((res) => {
      if (!alive) {
        return
      }
      setLinks(res.links)
      setLinksFailed(res.failed)
    })
    return () => {
      alive = false
    }
  }, [structure.id, linksAttempt])

  // switching structures or leaving viva resets the revealed set + filter
  useEffect(() => {
    setRevealedCases([])
    setCaseFilter("")
  }, [structure.id, vivaMode])

  // the filtered case list (case-insensitive substring over the raw pearl)
  const caseList = useMemo(() => {
    const raw = structure.clinical.en
    const q = caseFilter.trim().toLowerCase()
    if (q === "") return raw.map((pearl, i) => ({ pearl, i }))
    return raw
      .map((pearl, i) => ({ pearl, i }))
      .filter(({ pearl }) => pearl.toLowerCase().includes(q))
  }, [structure.clinical.en, caseFilter])

  const allRevealed = caseList.length > 0 && caseList.every(({ i }) => revealedCases.includes(i))

  const toggleRevealAll = () => {
    setRevealedCases(allRevealed ? [] : caseList.map(({ i }) => i))
  }

  return (
    <Card className={cn("flex min-h-0 min-w-0 flex-col", className)}>
      {/* CLINICAL-ADV: the panel header — the case count, the viva toggle and
          the research cluster (Search online / Ask AI) at the structure's
          name, mirroring the details header the user asked for. */}
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-base">
            <Stethoscope className="self-center size-4 text-accent" aria-hidden />
            <span className="min-w-0 break-words">{structure.name.en}</span>
            <span className="min-w-0 break-words text-xs font-medium italic text-ink-faint">
              {structure.latin.en}
            </span>
            {structure.clinical.en.length > 0 && (
              <Badge variant="outline" className="font-mono">
                {structure.clinical.en.length}
              </Badge>
            )}
          </CardTitle>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <SearchOnlineMenu name={structure.name.en} latin={structure.latin.en} className="h-7 px-2.5 text-[0.625rem]" />
            <AskAiMenu name={structure.name.en} latin={structure.latin.en} className="h-7 px-2.5 text-[0.625rem]" />
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid min-h-0 min-w-0 flex-1 content-start gap-4 break-words pr-1">
        {/* clinical pearls — the case console: viva self-test, filter, and the
            mini-cases behind a reveal, or an explicit empty fallback. */}
        <section
          aria-label={
            structure.clinical.en.length > 0
              ? t("atlas.clinicalCount", { count: structure.clinical.en.length })
              : t("atlas.pane.clinicalEmpty")
          }
        >
          {structure.clinical.en.length > 0 ? (
            <>
              {/* the console strip — the viva toggle, the reveal-all switch
                  (viva only) and the filter input (long case lists). */}
              <div className="flex flex-wrap items-center gap-2 pb-2">
                <button
                  type="button"
                  aria-pressed={vivaMode}
                  onClick={() => setVivaMode((v) => !v)}
                  title={t("clinical.vivaHint")}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors",
                    vivaMode
                      ? "border-primary/50 bg-primary-soft text-primary"
                      : "border-line bg-surface text-ink-soft hover:border-primary hover:text-primary",
                  )}
                  data-testid="clinical-viva-toggle"
                >
                  <GraduationCap className="size-3.5" aria-hidden />
                  {t("clinical.vivaMode")}
                </button>
                {vivaMode && caseList.length > 0 && (
                  <button
                    type="button"
                    onClick={toggleRevealAll}
                    className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink-soft transition-colors hover:border-primary hover:text-primary"
                    data-testid="clinical-reveal-all"
                  >
                    {allRevealed ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
                    {allRevealed ? t("clinical.hideAll") : t("clinical.revealAll")}
                  </button>
                )}
                {structure.clinical.en.length >= 3 && (
                  <label className="relative ml-auto min-w-0 flex-1 basis-40">
                    <Filter className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" aria-hidden />
                    <input
                      type="search"
                      value={caseFilter}
                      onChange={(e) => setCaseFilter(e.target.value)}
                      placeholder={t("clinical.filterPlaceholder")}
                      aria-label={t("clinical.filterPlaceholder")}
                      className="al-in h-8 w-full rounded-xl border border-line bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-faint/80"
                    />
                  </label>
                )}
              </div>

              <details className="group rounded-xl border border-line bg-surface" open>
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-xs font-bold uppercase tracking-wider text-ink-soft transition-colors hover:bg-surface-2/60">
                  <Stethoscope className="size-4 shrink-0 text-accent" />
                  <span className="min-w-0 flex-1 break-words">
                    {t("atlas.clinicalCount", { count: structure.clinical.en.length })}
                  </span>
                  <ChevronRight className="ml-auto size-4 shrink-0 text-ink-faint transition-transform group-open:rotate-90" />
                </summary>
                <div className="grid min-w-0 gap-3 border-t border-line/60 px-3.5 py-3">
                  {caseList.length === 0 ? (
                    /* the filter narrowed everything out — say so, do not blank */
                    <p className="flex min-w-0 items-center gap-2 break-words text-[13px] leading-relaxed text-ink-faint">
                      <Filter className="size-3.5 shrink-0" aria-hidden />
                      {t("clinical.filterEmpty")}
                    </p>
                  ) : (
                    caseList.map(({ pearl, i }) => {
                      const parts = pearlParts(pearl)
                      const revealed = !vivaMode || revealedCases.includes(i)
                      return (
                        <div
                          key={i}
                          className="grid gap-1 rounded-xl border border-line bg-surface-2/40 p-3"
                          data-testid={`clinical-case-${i}`}
                        >
                          <p className="flex items-start gap-2 text-[13px] leading-relaxed">
                            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-accent">
                              {t("atlas.pearlPresentation")}
                            </span>
                            <span className="min-w-0 flex-1 break-words">{parts.presentation}</span>
                            <SpeakButton
                              id={`clin-${structure.id}-${i}`}
                              text={pearl}
                              size="sm"
                              className="-mt-0.5 shrink-0"
                            />
                          </p>
                          {parts.cause && (
                            <p
                              className={cn(
                                "flex items-start gap-2 text-[13px] leading-relaxed text-ink-soft transition-opacity",
                                !revealed && "select-none opacity-0 blur-[3px]",
                              )}
                              aria-hidden={!revealed || undefined}
                            >
                              <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-primary">
                                {t("atlas.pearlCause")}
                              </span>
                              <span className="min-w-0 flex-1 break-words">{parts.cause}</span>
                            </p>
                          )}
                          {parts.link && (
                            <p
                              className={cn(
                                "flex items-start gap-2 text-[13px] leading-relaxed text-ink-soft transition-opacity",
                                !revealed && "select-none opacity-0 blur-[3px]",
                              )}
                              aria-hidden={!revealed || undefined}
                            >
                              <span className="shrink-0 rounded-full bg-surface px-2 py-0.5 text-[0.5625rem] font-black uppercase tracking-wide text-ink-faint">
                                {t("atlas.pearlLink")}
                              </span>
                              <span className="min-w-0 flex-1 break-words">{parts.link}</span>
                            </p>
                          )}
                          {vivaMode && (
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedCases((r) =>
                                  r.includes(i) ? r.filter((x) => x !== i) : [...r, i],
                                )
                              }
                              aria-pressed={revealed}
                              className="mt-0.5 inline-flex h-7 w-fit items-center gap-1.5 rounded-full border border-primary/40 px-3 text-[0.6875rem] font-bold text-primary transition-colors hover:bg-primary-soft"
                              data-testid={`clinical-reveal-${i}`}
                            >
                              {revealed ? <EyeOff className="size-3" aria-hidden /> : <Eye className="size-3" aria-hidden />}
                              {revealed ? t("clinical.hide") : t("clinical.reveal")}
                            </button>
                          )}
                        </div>
                      )
                    })
                  )}
                  <p className="flex min-w-0 items-center gap-2 break-words text-[0.6875rem] text-ink-faint">
                    <Stethoscope className="size-3.5 shrink-0" />
                    {t("atlas.clinicalNote")}
                  </p>
                </div>
              </details>
            </>
          ) : (
            /* No pearls authored for this structure yet — say so instead of an empty tab. */
            <p className="flex min-w-0 items-start gap-2 break-words text-[13px] leading-relaxed text-ink-faint">
              <Stethoscope className="mt-0.5 size-3.5 shrink-0" />
              {t("atlas.pane.clinicalEmpty")}
            </p>
          )}
        </section>

        {/* related structures — jump chips. */}
        {structure.relatedIds.length > 0 && (
          <>
            <Separator />
            <section>
              <h4 className="pb-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
                {t("atlas.related")}
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {structure.relatedIds.map((rid) => {
                  // Resolve the target across every loaded system bundle so the
                  // chip can validate its destination and use the display name.
                  const resolved = structureByIdGlobal(rid)
                  // a chip stays active only when its target resolves to a
                  // structure of the current system; cross-system and unknown
                  // targets render disabled and inert, with a title hint
                  // (unless the host opted into cross-system jumps)
                  const crossSystem = resolved?.system !== system && !allowCrossSystem
                  return (
                    <button
                      key={rid}
                      type="button"
                      onClick={crossSystem ? undefined : () => onJump(rid)}
                      disabled={crossSystem}
                      title={crossSystem ? t("clinical.crossSystemHint") : undefined}
                      aria-disabled={crossSystem || undefined}
                      className={cn(
                        "rounded-full border border-line px-3 py-1 text-xs font-semibold text-ink-soft transition-colors hover:border-primary hover:text-primary",
                        crossSystem &&
                          "cursor-not-allowed border-line/60 text-ink-faint opacity-70 hover:border-line/60 hover:text-ink-faint",
                      )}
                    >
                      {/* the real display name when the target resolves; the slug only as a fallback. */}
                      {resolved?.structure.name.en ?? rid.replace(/-/g, " ")}
                    </button>
                  )
                })}
              </div>
            </section>
          </>
        )}

        {/* see it in action — anatomy ↔ physiology, deep-linked to the step. */}
        {(links.length > 0 || linksFailed) && (
          <section>
            <h4 className="flex items-center gap-1.5 pb-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
              <Activity className="size-3.5 text-primary" />
              {t("atlas.seeInAction")}
            </h4>
            {linksFailed ? (
              /* the link index failed to load — a small retry affordance
                 instead of an empty section for the rest of the session. */
              <button
                type="button"
                onClick={() => setLinksAttempt((n) => n + 1)}
                className="flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink-soft transition-colors hover:border-primary"
              >
                <RotateCcw className="size-3.5 shrink-0" />
                {t("common.error")} — {t("common.retry")}
              </button>
            ) : (
              <div className="grid gap-1.5">
                {links.slice(0, 4).map((l) => (
                  <Link
                    key={`${l.topic}-${l.stepId}`}
                    to={`/physiology/${l.topic}?step=${l.stepId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold transition-colors hover:border-primary"
                  >
                    <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                      <Play className="size-3" />
                    </span>
                    {/* Link titles are short UI labels — a single-line ellipsis is acceptable here. */}
                    <span className="min-w-0 flex-1 truncate">
                      {l.title}
                      <span className="ml-1.5 font-mono text-[0.625rem] font-bold text-ink-faint">— {l.stepLabel}</span>
                    </span>
                    <ChevronRight className="size-3.5 shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {/* quiz entry points for this system. */}
        <div className="flex flex-wrap gap-2 pt-1">
          <Link
            to={`/quiz/id3d/${system}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary-soft px-5 text-sm font-semibold text-primary transition-colors hover:brightness-105"
          >
            <GraduationCap className="size-4" />
            {t("atlas.quizMe")}
          </Link>
          <Link
            to={`/quiz/flashcards/${system}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-2"
          >
            {t("atlas.flashMe")}
            <ChevronRight className="size-4" />
          </Link>
        </div>
      </CardContent>
    </Card>
  )
}
