import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useParams } from "react-router-dom"
import { toast } from "sonner"
import { Eye, EyeOff, Layers2, PackageOpen, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import {
  diagramFileUrl,
  diagramsForSystem,
  loadDiagramManifest,
  type RealDiagram,
} from "@/lib/diagrams"
import {
  OccludedLabels,
  OccludedStructs,
  RegionsFromHotspots,
  DataUrlToBytes,
  type OccluderRect,
  type OcclusionCard,
} from "@/lib/ankiOcclusion"
import { apkgExportSupported, buildOcclusionApkg, downloadBinaryFile } from "@/lib/apkgExport"
import { isSystemId, type SystemId } from "@/lib/utils"
import { systemAllowedByAge, useAgeGateRedirect, useAgeGateStore } from "@/stores/ageGate"
import { useProgressStore, type FlashcardState } from "@/stores/progress"
import { review } from "@/quiz-engine/sm2"
import { todayKey } from "@/lib/utils"
import { QUIZ_CARD_BODY } from "@/features/quiz/QuizHubPage"
import { systemLabel } from "@/lib/systemLabel"

/**
 * OcclusionPage — flashcard image occlusion over the real 2D diagrams.
 *
 * The system's real diagram (the openly-licensed atlas plates with labeled
 * hotspot regions) is studied like an Anki image-occlusion card: the
 * student draws occluder rectangles over the regions, then practices —
 * each occluder hides whichever labeled regions it intersects (the pure
 * OccludedStructs geometry), the card asks "what lies under the occluder?",
 * and the reveal shows the labels for an honest self-grade (Again / Good /
 * Easy → SM-2 occl-<sid> per occluded structure). The whole set exports as
 * a REAL .apkg with the artwork and the occluder overlay as media.
 *
 * Honest limits: only diagrams whose manifest carries structure-mapped
 * hotspots can be occluded — a system without one says so plainly and
 * points at the systems that have plates.
 */

/** One drawn occluder (percent space over the diagram box). */
interface Occluder extends OccluderRect {
  id: number
}

/** One practice round — an occluder plus the structures it hides. */
interface OcclRound {
  occluderId: number
  sids: string[]
  labels: string[]
}

/** Resolve the system's occlusion plate: a real diagram of the system that
 *  carries structure-mapped hotspots (the most-mapped one wins). */
function pickOcclusionDiagram(system: SystemId): RealDiagram | null {
  const candidates = diagramsForSystem(system).filter(
    (d) => (d.hotspots ?? []).some((h) => h.sid != null),
  )
  if (candidates.length === 0) return null
  candidates.sort((a, b) => (b.hotspots?.length ?? 0) - (a.hotspots?.length ?? 0))
  return candidates[0] ?? null
}

export function OcclusionPage() {
  const { t } = useTranslation()
  const { system: raw } = useParams()
  const system = isSystemId(raw ?? "") ? (raw as SystemId) : "skeletal"
  // the age gate: an age-sensitive plate redirects to the hub until an adult age is confirmed
  useAgeGateRedirect(systemAllowedByAge(system, useAgeGateStore.getState().age), "/quiz")
  const addResult = useProgressStore((s) => s.addResult)
  const setFlashcard = useProgressStore((s) => s.setFlashcard)

  const [diagram, setDiagram] = useState<RealDiagram | null | undefined>(undefined)
  const [occluders, setOccluders] = useState<Occluder[]>([])
  const [practicing, setPracticing] = useState(false)
  const [rounds, setRounds] = useState<OcclRound[]>([])
  const [roundIdx, setRoundIdx] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [graded, setGraded] = useState(false)
  const [goodCount, setGoodCount] = useState(0)
  const [sessionDone, setSessionDone] = useState(false)
  const [exporting, setExporting] = useState(false)
  /** the live drag rectangle, percent space (null while not dragging). */
  const [dragRect, setDragRect] = useState<OccluderRect | null>(null)
  const stageRef = useRef<HTMLDivElement | null>(null)
  const nextId = useRef(1)

  // load the diagram manifest, then resolve the system's occlusion plate
  useEffect(() => {
    let alive = true
    setDiagram(undefined)
    loadDiagramManifest()
      .then(() => {
        if (!alive) return
        setDiagram(pickOcclusionDiagram(system))
      })
      .catch(() => {
        if (alive) setDiagram(null)
      })
    return () => {
      alive = false
    }
  }, [system])

  /** The hotspot pins widened into honest region boxes (percent space). */
  const regions = useMemo(
    () => (diagram?.hotspots ? RegionsFromHotspots(diagram.hotspots) : []),
    [diagram],
  )

  /** The percent point under a pointer event, relative to the stage box. */
  const pctPoint = useCallback((e: React.PointerEvent): { x: number; y: number } => {
    const box = stageRef.current?.getBoundingClientRect()
    if (box == null || box.width === 0 || box.height === 0) return { x: 0, y: 0 }
    return {
      x: Math.max(0, Math.min(100, ((e.clientX - box.left) / box.width) * 100)),
      y: Math.max(0, Math.min(100, ((e.clientY - box.top) / box.height) * 100)),
    }
  }, [])

  /** Draw an occluder: press → drag → release commits the rectangle. */
  const onPointerDown = (e: React.PointerEvent) => {
    if (practicing) return
    const start = pctPoint(e)
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    setDragRect({ x: start.x, y: start.y, w: 0, h: 0 })
  }
  const onPointerMove = (e: React.PointerEvent) => {
    if (dragRect == null) return
    const p = pctPoint(e)
    setDragRect({
      x: Math.min(dragRect.x, p.x),
      y: Math.min(dragRect.y, p.y),
      w: Math.abs(p.x - dragRect.x),
      h: Math.abs(p.y - dragRect.y),
    })
  }
  const onPointerUp = () => {
    if (dragRect == null) return
    // a tap or a sliver does not become an occluder
    if (dragRect.w >= 3 && dragRect.h >= 3) {
      setOccluders((prev) => [...prev, { ...dragRect, id: nextId.current++ }])
    }
    setDragRect(null)
  }

  const removeOccluder = (id: number) => {
    setOccluders((prev) => prev.filter((o) => o.id !== id))
  }

  /** Start the practice run: one round per occluder that hides structures. */
  const startPractice = () => {
    const next: OcclRound[] = []
    for (const o of occluders) {
      const sids = OccludedStructs(o, regions)
      if (sids.length === 0) continue
      next.push({ occluderId: o.id, sids, labels: OccludedLabels(o, regions) })
    }
    if (next.length === 0) {
      toast.info(t("quiz.occl.noRegions"))
      return
    }
    setRounds(next)
    setRoundIdx(0)
    setRevealed(false)
    setGraded(false)
    setGoodCount(0)
    setSessionDone(false)
    setPracticing(true)
  }

  const stopPractice = () => {
    setPracticing(false)
    setRevealed(false)
    setGraded(false)
    setSessionDone(false)
  }

  const current = rounds[roundIdx] ?? null

  /** Self-grade one occluder: Again/Good/Easy writes SM-2 per structure. */
  const grade = (g: 1 | 4 | 5) => {
    if (current == null || graded) return
    for (const sid of current.sids) {
      addResult(sid, g !== 1)
      const key = `occl-${sid}`
      const base: FlashcardState =
        useProgressStore.getState().flashcards[key] ??
        { ease: 2.5, interval: 0, due: todayKey(), reps: 0, lapses: 0 }
      setFlashcard(key, review(base, g))
    }
    if (g !== 1) setGoodCount((n) => n + 1)
    setGraded(true)
  }

  const nextRound = () => {
    setRevealed(false)
    setGraded(false)
    if (roundIdx + 1 >= rounds.length) setSessionDone(true)
    else setRoundIdx((i) => i + 1)
  }

  /** Fetch the artwork bytes for the export: the remote file when it
   *  carries SVG content, otherwise a CORS-clean canvas re-encode to PNG
   *  (honest formats — a JPG plate becomes a real PNG, never a misnamed
   *  file). Falls back with an error the caller toasts. */
  const artworkBytes = useCallback(async (): Promise<{ bytes: Uint8Array; ext: "svg" | "png" }> => {
    if (diagram == null) throw new Error("no diagram")
    const src = diagramFileUrl(diagram)
    // (1) a direct fetch — same-origin files and CORS-friendly remotes
    try {
      const res = await fetch(src)
      if (res.ok) {
        const type = res.headers.get("content-type") ?? ""
        if (type.includes("svg")) {
          return { bytes: new Uint8Array(await res.arrayBuffer()), ext: "svg" }
        }
      }
    } catch {
      /* the remote refused CORS — the canvas path below */
    }
    // (2) canvas re-encode through a fresh cross-origin-clean image
    const img = new Image()
    img.crossOrigin = "anonymous"
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error("artwork refused the export"))
      img.src = src
    })
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, img.naturalWidth || diagram.width)
    canvas.height = Math.max(1, img.naturalHeight || diagram.height)
    const ctx = canvas.getContext("2d")
    if (ctx == null) throw new Error("canvas unavailable")
    ctx.drawImage(img, 0, 0)
    return { bytes: DataUrlToBytes(canvas.toDataURL("image/png")), ext: "png" }
  }, [diagram])

  /** Export the occluder set as a REAL Anki .apkg (media + occlusion notes). */
  const exportApkg = async () => {
    if (diagram == null || occluders.length === 0) return
    const usable = occluders.filter((o) => OccludedStructs(o, regions).length > 0)
    if (usable.length === 0) {
      toast.info(t("quiz.occl.noRegions"))
      return
    }
    if (!apkgExportSupported()) {
      toast.error(t("quiz.occl.exportFailed"))
      return
    }
    setExporting(true)
    try {
      const { bytes, ext } = await artworkBytes()
      const cards: OcclusionCard[] = usable.map((o) => ({
        id: `occl-${system}-${o.id}`,
        imageBytes: bytes,
        imageExt: ext,
        occluders: [o],
        answer: OccludedLabels(o, regions).join(", "),
        tags: ["anatolab", "occlusion", system],
      }))
      const pkg = await buildOcclusionApkg(cards)
      downloadBinaryFile(`anatolab-occlusion-${system}.apkg`, pkg)
      toast.success(t("quiz.occl.exportDone", { count: cards.length }))
    } catch {
      toast.error(t("quiz.occl.exportFailed"))
    } finally {
      setExporting(false)
    }
  }

  // ——— the render ————————————————————————————————————————————————————

  if (diagram === undefined) {
    return (
      <section className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <p role="status" className="py-24 text-center text-sm text-ink-faint">
          {t("common.loading")}
        </p>
      </section>
    )
  }

  const occlusionSystems = (["skeletal", "muscular", "cardiovascular", "urinary", "respiratory", "nervous", "digestive", "integumentary"] as const).map((s) => ({ s, label: systemLabel(s) }))

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <h1 className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <EyeOff className="size-6 text-primary" aria-hidden />
          {t("quiz.occlusionTitle")} <span className="capitalize text-primary">{systemLabel(system)}</span>
        </h1>
        <Link to="/quiz" className="text-sm font-semibold text-ink-soft hover:text-primary">
          {t("quiz.hub")}
        </Link>
      </div>
      <p className="max-w-3xl pb-6 text-sm text-ink-soft">{t("quiz.occlusionDesc")}</p>

      {diagram == null ? (
        /* the honest empty state — no occlusion plate for this system */
        <Card>
          <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
            <div className="mx-auto grid size-14 place-items-center rounded-2xl border border-line bg-surface-2">
              <PackageOpen className="size-7 text-primary" aria-hidden />
            </div>
            <h2 className="text-lg font-black tracking-tight">{t("quiz.occl.emptyTitle")}</h2>
            <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-soft">
              {t("quiz.occl.emptyDesc")}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {occlusionSystems.map(({ s, label }) => (
                <Link
                  key={s}
                  to={`/quiz/occlusion/${s}`}
                  className="rounded-full border border-primary/40 bg-surface px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:border-primary hover:bg-primary-soft/40"
                >
                  {label}
                </Link>
              ))}
            </div>
          </CardContent>
        </Card>
      ) : practicing ? (
        /* the practice run */
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div
              ref={stageRef}
              className="relative select-none"
              style={{ aspectRatio: `${diagram.width} / ${diagram.height}` }}
            >
              <img
                src={diagramFileUrl(diagram)}
                alt={diagram.title}
                className="pointer-events-none absolute inset-0 size-full object-contain"
                draggable={false}
              />
              {/* the occluders hide their regions through the whole run */}
              <div
                className="absolute inset-0"
                dangerouslySetInnerHTML={{
                  __html: occluderOverlayMarkup(occluders),
                }}
              />
              {/* the hidden labels — revealed per round for the self-grade */}
              {revealed &&
                current != null &&
                regionsFor(current, regions).map((r) => (
                  <span
                    key={`${r.sid}-${r.label}`}
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/50 bg-surface-2/95 px-2 py-0.5 text-[0.6875rem] font-bold text-primary shadow-sm"
                    style={{ left: `${r.x + r.w / 2}%`, top: `${r.y + r.h / 2}%` }}
                  >
                    {r.label}
                  </span>
                ))}
            </div>
          </div>
          <div className="grid content-start gap-4">
            {sessionDone ? (
              <Card>
                <CardContent className={`grid gap-4 ${QUIZ_CARD_BODY} text-center`}>
                  <p className="text-5xl font-black text-primary">
                    {rounds.length > 0 ? Math.round((goodCount / rounds.length) * 100) : 0}%
                  </p>
                  <p className="text-sm text-ink-soft">
                    {t("quiz.occl.sessionScore", { good: goodCount, total: rounds.length })}
                  </p>
                  <p className="text-xs text-ink-faint">{t("quiz.occl.scheduledNote")}</p>
                  <div className="flex justify-center gap-3">
                    <Button onClick={stopPractice}>
                      <Layers2 className="size-4" />
                      {t("quiz.occl.backToEditor")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              current && (
                <Card>
                  <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-ink-faint">
                      <span>
                        {t("quiz.question")} {roundIdx + 1}/{rounds.length}
                      </span>
                      <span>{t("quiz.occl.practiceTag")}</span>
                    </div>
                    <Progress value={((roundIdx + (graded ? 1 : 0)) / rounds.length) * 100} />
                    <p className="pt-2 text-xl font-black leading-tight">{t("quiz.occl.askUnder")}</p>
                    {!revealed ? (
                      <Button onClick={() => setRevealed(true)}>
                        <Eye className="size-4" />
                        {t("quiz.occl.reveal")}
                      </Button>
                    ) : (
                      <>
                        <div className="rounded-xl bg-bg-soft/60 p-3 text-sm">
                          <p className="pb-1 text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                            {t("quiz.occl.underneath")}
                          </p>
                          <p className="font-semibold">{current.labels.join(" · ")}</p>
                        </div>
                        {!graded ? (
                          <div className="grid grid-cols-3 gap-2">
                            <Button variant="outline" onClick={() => grade(1)}>
                              {t("quiz.flashcards.again")}
                            </Button>
                            <Button variant="outline" onClick={() => grade(4)}>
                              {t("quiz.flashcards.good")}
                            </Button>
                            <Button onClick={() => grade(5)}>
                              {t("quiz.flashcards.easy")}
                            </Button>
                          </div>
                        ) : (
                          <Button onClick={nextRound}>
                            {roundIdx + 1 >= rounds.length ? t("quiz.finish") : t("common.next")}
                          </Button>
                        )}
                      </>
                    )}
                    <Button variant="ghost" className="text-ink-faint" onClick={stopPractice}>
                      {t("quiz.occl.stopPractice")}
                    </Button>
                  </CardContent>
                </Card>
              )
            )}
          </div>
        </div>
      ) : (
        /* the editor: draw occluders over the plate */
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <div
              ref={stageRef}
              className="relative touch-none select-none"
              style={{ aspectRatio: `${diagram.width} / ${diagram.height}` }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerLeave={onPointerUp}
            >
              <img
                src={diagramFileUrl(diagram)}
                alt={diagram.title}
                className="pointer-events-none absolute inset-0 size-full object-contain"
                draggable={false}
              />
              {/* the hotspot pins guide the drawing in edit mode — they hide
                  the moment the practice run starts */}
              {regions
                .filter((r) => r.sid != null)
                .map((r, i) => (
                  <span
                    key={`${r.sid}-${i}`}
                    className="pointer-events-none absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-primary/60 bg-primary/50"
                    style={{ left: `${r.x + r.w / 2}%`, top: `${r.y + r.h / 2}%` }}
                    title={r.label}
                    aria-hidden
                  />
                ))}
              {/* the committed occluders + the live drag preview */}
              <div
                className="pointer-events-none absolute inset-0"
                dangerouslySetInnerHTML={{ __html: occluderOverlayMarkup(occluders) }}
              />
              {dragRect != null && (
                <div
                  className="pointer-events-none absolute border-2 border-primary bg-primary/25"
                  style={{
                    left: `${dragRect.x}%`,
                    top: `${dragRect.y}%`,
                    width: `${dragRect.w}%`,
                    height: `${dragRect.h}%`,
                  }}
                />
              )}
            </div>
          </div>

          <div className="grid content-start gap-4">
            <Card>
              <CardContent className={`grid gap-3 ${QUIZ_CARD_BODY}`}>
                <p className="text-sm leading-relaxed text-ink-soft">{t("quiz.occl.drawHint")}</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={startPractice} disabled={occluders.length === 0}>
                    <EyeOff className="size-4" />
                    {t("quiz.occl.practice")}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void exportApkg()}
                    disabled={exporting || occluders.length === 0}
                  >
                    <PackageOpen className="size-4" />
                    {exporting ? t("common.loading") : t("quiz.occl.exportApkg")}
                  </Button>
                </div>
                {occluders.length > 0 && (
                  <div className="grid gap-2">
                    <p className="text-[0.5625rem] font-bold uppercase tracking-wider text-ink-faint">
                      {t("quiz.occl.occluders")} · {occluders.length}
                    </p>
                    <ul className="grid max-h-64 gap-1.5 overflow-y-auto pr-1">
                      {occluders.map((o, i) => {
                        const labels = OccludedLabels(o, regions)
                        return (
                          <li
                            key={o.id}
                            className="flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm"
                          >
                            <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-bg-soft text-xs font-black text-ink-soft">
                              {i + 1}
                            </span>
                            <span className="min-w-0 flex-1">
                              {labels.length > 0 ? (
                                <span className="block truncate font-semibold">{labels.join(", ")}</span>
                              ) : (
                                <span className="block truncate text-ink-faint">{t("quiz.occl.noLabels")}</span>
                              )}
                            </span>
                            <button
                              type="button"
                              aria-label={t("quiz.occl.delete")}
                              onClick={() => removeOccluder(o.id)}
                              className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-wrong-soft hover:text-wrong"
                            >
                              <Trash2 className="size-3.5" aria-hidden />
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
                <p className="text-xs text-ink-faint">
                  {t("figures.credit")}: {diagram.credit} · {diagram.license}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </section>
  )
}

/** The occluder overlay as inline SVG markup (percent viewBox, spans the box). */
function occluderOverlayMarkup(occluders: Occluder[]): string {
  if (occluders.length === 0) return ""
  const rects = occluders
    .map(
      (o) =>
        `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="currentColor" fill-opacity="0.94" rx="0.5" />`,
    )
    .join("")
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" class="size-full text-[#101418]">` +
    rects +
    `</svg>`
  )
}

/** The regions a practice round's occluder hides (for the reveal chips). */
function regionsFor(round: OcclRound, regions: ReturnType<typeof RegionsFromHotspots>) {
  return regions.filter((r) => r.sid != null && round.sids.includes(r.sid))
}
