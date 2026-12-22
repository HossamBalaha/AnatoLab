import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { ArrowLeft, ChevronLeft, ChevronRight, ExternalLink, Landmark, Lock } from "lucide-react"
import { Viewer3D } from "@/components/common/Viewer3D"
import { ageAllowsSensitive, useAgeGateStore } from "@/stores/ageGate"
import { loadAnatomyOnly } from "@/content/loader"
import { INSTRUMENTS, SID_TO_SYSTEM, buildInstrument, instrumentById } from "@/three/builders/instruments"
import type { SystemId } from "@/lib/utils"
import { cn } from "@/lib/utils"

/**
 * MuseumPage — MUSEUM-3D, the historical-instruments 3D archive.
 *
 * A standalone atlas side room (/atlas/museum): the list on the left, the
 * live diorama on the right (stacked on phones), prev/next walking the
 * collection, and the reader card carrying each instrument's year,
 * inventor, use and supersession — with the atlas structures it interacts
 * with linked straight into the atlas (/atlas/<system>/<sid>). The Sims
 * speculum rides the same age gate as the reproductive system it serves.
 */
export function MuseumPage() {
  const { t } = useTranslation()
  const confirmedAge = useAgeGateStore((s) => s.age)
  const adult = ageAllowsSensitive(confirmedAge)
  const [selectedId, setSelectedId] = useState(INSTRUMENTS[0]!.id)
  // the anatomy names for the "see in the atlas" chips — one anatomy-only
  // sweep for the six systems the collection touches (the shared loader
  // cache, so a later visit into the atlas reuses it)
  const [names, setNames] = useState<Record<string, string>>({})

  useEffect(() => {
    let alive = true
    const systems = [...new Set(Object.values(SID_TO_SYSTEM))] as SystemId[]
    Promise.all(systems.map((s) => loadAnatomyOnly(s).catch(() => null))).then((files) => {
      if (!alive) return
      const map: Record<string, string> = {}
      for (const file of files) {
        if (!file) continue
        for (const s of file.structures) map[s.id] = s.name.en
      }
      setNames(map)
    })
    return () => {
      alive = false
    }
  }, [])

  const selected = useMemo(() => instrumentById(selectedId) ?? INSTRUMENTS[0]!, [selectedId])
  // the museum's own scene — a fresh build per selection; the viewer swaps
  // scenes whenever the build reference changes
  const build = useMemo(() => () => buildInstrument(selectedId), [selectedId])

  // the collection walk — prev/next cycle the age-allowed entries
  const allowed = useMemo(() => INSTRUMENTS.filter((i) => adult || i.id !== "vaginal-speculum"), [adult])
  const walk = (dir: 1 | -1) => {
    if (allowed.length === 0) return
    const idx = allowed.findIndex((i) => i.id === selectedId)
    const base = idx >= 0 ? idx : 0
    setSelectedId(allowed[(base + dir + allowed.length) % allowed.length]!.id)
  }

  const nameOf = (sid: string) => sid.replace(/-/g, " ")

  return (
    <section className="mx-auto max-w-6xl px-4 py-8 sm:px-6" data-testid="museum-page">
      {/* ——— the header — back, title, the collection's one-line card ——— */}
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/atlas/body" className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5">
          <ArrowLeft className="size-3.5" aria-hidden />
          {t("atlas.museumBack")}
        </Link>
        <h1 className="flex items-center gap-2.5 text-2xl font-black tracking-tight">
          <span className="grid size-9 place-items-center rounded-xl bg-primary-soft text-primary" aria-hidden>
            <Landmark className="size-5" />
          </span>
          {t("atlas.museumTitle")}
        </h1>
      </div>
      <p className="m-0 max-w-3xl pt-2 text-sm leading-relaxed text-ink-soft">
        {t("atlas.museumDesc")}
      </p>

      {/* ——— the collection — list left, diorama + reader right ——— */}
      <div className="grid items-start gap-3 pt-6 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
        {/* the instrument list — one row per instrument, the locked
            speculum dimmed while the age gate is shut */}
        <div
          role="list"
          aria-label={t("atlas.museumListLabel")}
          className="grid content-start gap-1.5 rounded-2xl border border-line bg-surface p-2 shadow-card"
        >
          {INSTRUMENTS.map((instrument) => {
            const locked = instrument.id === "vaginal-speculum" && !adult
            const active = instrument.id === selectedId && !locked
            return (
              <div key={instrument.id} role="listitem">
                <button
                  type="button"
                  disabled={locked}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setSelectedId(instrument.id)}
                  className={cn(
                    "grid w-full gap-0.5 rounded-xl px-3 py-2 text-start transition-colors",
                    active ? "bg-primary-soft" : locked ? "opacity-60" : "hover:bg-bg-soft",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-sm font-bold text-ink">
                    <span className="font-mono text-[0.6875rem] font-black text-primary">{instrument.year}</span>
                    {t(`atlas.museum.${instrument.id}.name`)}
                    {/* the lock is decorative — the row's own subtitle line
                        already carries the locked hint as text (no duplicate
                        accessible name) */}
                    {locked && <Lock className="ml-auto size-3.5 shrink-0 text-ink-faint" aria-hidden />}
                  </span>
                  <span className="text-[0.6875rem] text-ink-faint">
                    {locked ? t("atlas.museumLocked") : t(`atlas.museum.${instrument.id}.inventor`)}
                  </span>
                </button>
              </div>
            )
          })}
        </div>

        {/* the diorama column — the live 3D stage with the walk controls,
            then the reader card */}
        <div className="grid min-w-0 gap-3">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
            <Viewer3D build={build} nameOf={nameOf} className="h-[420px] w-full sm:h-[520px]" />
            {/* the walk controls — prev / next over the collection */}
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface/92 px-1.5 py-1 shadow-card backdrop-blur-md">
              <button
                type="button"
                onClick={() => walk(-1)}
                aria-label={t("common.back")}
                className="grid size-8 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
              >
                <ChevronLeft className="size-4" aria-hidden />
              </button>
              <span className="min-w-40 text-center text-xs font-bold text-ink">
                {t(`atlas.museum.${selected.id}.name`)}
                <span className="block font-mono text-[0.625rem] font-black text-primary">{selected.year}</span>
              </span>
              <button
                type="button"
                onClick={() => walk(1)}
                aria-label={t("common.next")}
                className="grid size-8 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-primary"
              >
                <ChevronRight className="size-4" aria-hidden />
              </button>
            </div>
          </div>

          {/* the reader card — the instrument's story and its anatomy */}
          <article className="grid gap-3 rounded-2xl border border-line bg-surface p-4 shadow-card">
            <header className="grid gap-1">
              <h2 className="m-0 text-lg font-black text-ink">{t(`atlas.museum.${selected.id}.name`)}</h2>
              <p className="m-0 text-xs font-semibold text-ink-faint">
                {selected.year} · {t(`atlas.museum.${selected.id}.inventor`)}
              </p>
            </header>
            <p className="m-0 text-sm leading-relaxed text-ink-soft">
              {t(`atlas.museum.${selected.id}.use`)}
            </p>
            <p className="m-0 text-xs leading-relaxed text-ink-faint">
              {t("atlas.museum.replacedByLabel")}: {t(`atlas.museum.${selected.id}.replacedBy`)}
            </p>
            {/* the atlas footprint — one chip per structure it touches,
                linked straight into the atlas view */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
                {t("atlas.museum.anatomyLabel")}
              </span>
              {selected.anatomySids.map((sid) => {
                const system = SID_TO_SYSTEM[sid] ?? "skeletal"
                const name = names[sid] ?? nameOf(sid)
                return (
                  <Link
                    key={sid}
                    to={`/atlas/${system}/${sid}`}
                    className="d-inline-flex align-items-center gap-1 rounded-full border border-primary/40 bg-primary-soft px-2.5 py-0.5 text-[0.6875rem] font-bold text-primary transition-transform hover:scale-105"
                  >
                    {name}
                    <ExternalLink className="size-3" aria-hidden />
                  </Link>
                )
              })}
            </div>
          </article>
        </div>
      </div>

      {/* screen readers hear the collection walk */}
      <span className="sr-only" role="status" aria-live="polite">
        {t(`atlas.museum.${selected.id}.name`)} — {selected.year}
      </span>
    </section>
  )
}
