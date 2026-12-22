import { useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { ApMetrics, MammalianAp, SquidAp } from "@/physiology-engine/mammalianNeuron"
import { UPlotChart } from "@/physiology-engine/chart"
import type { GraphSpec } from "@/physiology-engine/graphs"

/**
 * SpeciesCompare — the mammalian vs squid action-potential bench card for
 * the action-potential lab (the species comparison the squid-axon-only
 * model could not draw): the Wang–Buzsáki fast-spiking interneuron at
 * 37 °C against the classic Hodgkin–Huxley squid giant axon at 6.3 °C, one
 * shared stimulus pulse, one uPlot trace pair, and the spike metrics that
 * carry the lesson (peak, width at 0 mV, max rise rate). The stimulus
 * strength rides its own percent slider; the pure ODE models live in
 * physiology-engine/mammalianNeuron.ts.
 */

/** The reference current each species fires on at 100 % (µA/cm², 1 ms
 *  pulse) — both sit comfortably above rheobase so the default card shows
 *  both spikes, and the slider's low end dips below the mammalian
 *  threshold to teach all-or-none. */
const MAMMALIAN_REF = 12
const SQUID_REF = 10

export function SpeciesCompare({ stimPercent = 100 }: { stimPercent?: number }) {
  const { t } = useTranslation()
  const [pct, setPct] = useState(stimPercent)

  const { spec, mammal, squid } = useMemo(() => {
    const mam = MammalianAp((MAMMALIAN_REF * pct) / 100, 10000)
    const sq = SquidAp((SQUID_REF * pct) / 100, 10000)
    // downsample to every 4th sample — 2500 points per trace is plenty for
    // a 100 ms window and keeps the slider drag buttery
    const t0: number[] = []
    const vmM: number[] = []
    const vmS: number[] = []
    for (let i = 0; i < mam.t.length; i += 4) {
      t0.push(mam.t[i]!)
      vmM.push(+(mam.vm[i]!.toFixed(2)))
      vmS.push(+(sq.vm[i]!.toFixed(2)))
    }
    const graphSpec: GraphSpec = {
      title: t("physio.speciesTitle"),
      data: [t0, vmM, vmS],
      opts: {
        height: 300,
        cursor: { drag: { x: true, y: false } },
        scales: { x: { time: false }, y: { range: [-100, 60] } },
        series: [
          { label: t("physio.speciesTimeMs") },
          { label: t("physio.speciesMammalian"), stroke: "#e8604c", width: 2.2 },
          { label: t("physio.speciesSquid"), stroke: "#2563eb", width: 2.2, dash: [6, 3] },
        ],
        axes: [
          {},
          { label: t("physio.speciesVm") },
        ],
      },
    }
    return { spec: graphSpec, mammal: ApMetrics(mam.t, mam.vm), squid: ApMetrics(sq.t, sq.vm) }
  }, [pct, t])

  const fired = mammal.peakMv > 0
  const rows: { label: string; mammal: string; squid: string }[] = [
    { label: t("physio.speciesPeak"), mammal: `${mammal.peakMv.toFixed(1)}`, squid: `${squid.peakMv.toFixed(1)}` },
    {
      label: t("physio.speciesDuration"),
      mammal: fired ? `${mammal.durationMs.toFixed(2)}` : "—",
      squid: squid.peakMv > 0 ? `${squid.durationMs.toFixed(2)}` : "—",
    },
    {
      label: t("physio.speciesRise"),
      mammal: fired ? `${mammal.maxRiseRateMvMs.toFixed(0)}` : "—",
      squid: squid.peakMv > 0 ? `${squid.maxRiseRateMvMs.toFixed(0)}` : "—",
    },
  ]

  return (
    <section className="al-lab-card grid overflow-hidden rounded-2xl" aria-label={t("physio.speciesTitle")}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line/70 bg-bg-soft/40 px-3 py-2">
        <h3 className="text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">{t("physio.speciesTitle")}</h3>
        {!fired && (
          <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[0.625rem] font-black text-amber">
            {t("physio.speciesNoSpike")}
          </span>
        )}
      </header>
      <div className="grid gap-3 p-3">
        <div className="grid gap-1.5">
          <label htmlFor="al-species-stim" className="flex items-baseline justify-between gap-2 text-xs font-bold text-ink-soft">
            {t("physio.speciesStim")}
            <span className="font-mono tabular-nums text-primary">{pct}%</span>
          </label>
          <input
            id="al-species-stim"
            type="range"
            min={40}
            max={180}
            step={5}
            value={pct}
            onChange={(e) => setPct(Number(e.target.value))}
            className="h-2 w-full max-w-sm cursor-pointer accent-[var(--primary)]"
          />
        </div>
        <UPlotChart spec={spec} height={300} />
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <table className="al-lab-card w-full rounded-xl text-left text-[0.8125rem]">
            <thead>
              <tr className="text-[0.625rem] uppercase tracking-wider text-ink-faint">
                <th className="px-2.5 py-1.5 font-black">{t("physio.speciesMetric")}</th>
                <th className="px-2.5 py-1.5 font-black text-[#e8604c]">{t("physio.speciesMammalianShort")}</th>
                <th className="px-2.5 py-1.5 font-black text-[#2563eb]">{t("physio.speciesSquidShort")}</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums text-ink">
              {rows.map((r) => (
                <tr key={r.label} className="border-t border-line/60">
                  <th scope="row" className="px-2.5 py-1.5 text-left font-sans text-xs font-bold text-ink-soft">
                    {r.label}
                  </th>
                  <td className="px-2.5 py-1.5">{r.mammal}</td>
                  <td className="px-2.5 py-1.5">{r.squid}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="al-lab-card rounded-xl p-2.5 text-[0.6875rem] leading-relaxed text-ink-soft">
            {t("physio.speciesWhy")}
          </p>
        </div>
      </div>
    </section>
  )
}
