import { useCallback, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { DavenportPointFromParams, IsoPco2Curve } from "@/physiology-engine/bodyOverlays"

/**
 * DavenportNomogram — the interactive acid–base map for the
 * acid-base-balance lab (and any standalone panel that wants it): pH
 * (7.0–7.7) on x against plasma [HCO₃⁻] (5–45 mEq/L) on y, the iso-PCO₂
 * family from the Henderson–Hasselbalch relationship
 * ([HCO₃⁻] = 0.03·PCO₂·10^(pH−6.1)), the normal box, the metabolic band
 * (24 ± 25%) and the respiratory-axis annotation. The operating point is
 * computed by the same classification engine the lab's graphs use, and it
 * is DRAGGABLE: the drag writes the two underlying state parameters back
 * through onPickParams(ph, hco3) — the caller derives PCO₂ from the
 * Henderson–Hasselbalch rearrangement so the panel and the sliders can
 * never disagree.
 */

/** The plot's data window. */
const PH_LO = 7.0
const PH_HI = 7.7
const HCO3_LO = 5
const HCO3_HI = 45

/** The chart's own geometry (SVG user units). */
const W = 560
const H = 430
const M = { left: 58, right: 18, top: 18, bottom: 46 }
const PW = W - M.left - M.right
const PH = H - M.top - M.bottom

const xOf = (ph: number) => M.left + ((ph - PH_LO) / (PH_HI - PH_LO)) * PW
const yOf = (hco3: number) => M.top + ((HCO3_HI - hco3) / (HCO3_HI - HCO3_LO)) * PH

/** The four primary disorders + their compensations, keyed by the labels
 *  curves.ts's acidBaseClassify emits. */
const CLASS_COLOR: Record<string, string> = {
  normal: "#0e8f86",
  "metabolic acidosis": "#d97706",
  "metabolic alkalosis": "#8b5cf6",
  "respiratory acidosis": "#dc2626",
  "respiratory alkalosis": "#2563eb",
  "mixed acidosis": "#991b1b",
  "mixed alkalosis": "#6d28d9",
  "metabolic acidosis with respiratory compensation": "#b45309",
  "metabolic alkalosis with respiratory compensation": "#7c3aed",
}

const CLASS_KEY: Record<string, string> = {
  normal: "physio.abNormal",
  "metabolic acidosis": "physio.abMetAcid",
  "metabolic alkalosis": "physio.abMetAlk",
  "respiratory acidosis": "physio.abRespAcid",
  "respiratory alkalosis": "physio.abRespAlk",
  "mixed acidosis": "physio.abMixedAcid",
  "mixed alkalosis": "physio.abMixedAlk",
  "metabolic acidosis with respiratory compensation": "physio.abMetAcidComp",
  "metabolic alkalosis with respiratory compensation": "physio.abMetAlkComp",
}

export function DavenportNomogram({
  values,
  onPickParams,
}: {
  values: Record<string, number>
  /** the drag write-back: (pH, [HCO₃⁻]) in data units, already quantized
   *  by the caller to its sliders' steps */
  onPickParams?: (ph: number, hco3: number) => void
}) {
  const { t } = useTranslation()
  const svgRef = useRef<SVGSVGElement | null>(null)
  // the live operating point: the drag's own reading while a pointer is
  // down, else the lab's current parameter state
  const [drag, setDrag] = useState<{ ph: number; hco3: number } | null>(null)
  const live = useMemo(() => DavenportPointFromParams(values), [values])
  const point = drag ?? { ph: live.ph, hco3: live.hco3 }
  const clsColor = CLASS_COLOR[live.cls] ?? "#0e8f86"

  // the iso-PCO₂ polylines, clipped to the plot's HCO₃ window
  const isoCurves = useMemo(
    () =>
      [20, 40, 60, 80].map((pco2) => {
        const { ph, hco3 } = IsoPco2Curve(pco2, PH_LO, PH_HI, 56)
        let d = ""
        let pen = false
        for (let i = 0; i < ph.length; i++) {
          const h = hco3[i]!
          if (h < HCO3_LO || h > HCO3_HI) {
            pen = false
            continue
          }
          d += `${pen ? "L" : "M"}${xOf(ph[i]!).toFixed(1)},${yOf(h).toFixed(1)} `
          pen = true
        }
        return { pco2, d }
      }),
    [],
  )

  /** Map a pointer event to data coordinates and report the pick. */
  const pickAt = useCallback(
    (ev: React.PointerEvent<SVGSVGElement>) => {
      const svg = svgRef.current
      if (!svg) return
      const rect = svg.getBoundingClientRect()
      const scale = W / rect.width
      const px = (ev.clientX - rect.left) * scale
      const py = (ev.clientY - rect.top) * scale
      const ph = Math.max(PH_LO, Math.min(PH_HI, PH_LO + ((px - M.left) / PW) * (PH_HI - PH_LO)))
      const hco3 = Math.max(HCO3_LO, Math.min(HCO3_HI, HCO3_HI - ((py - M.top) / PH) * (HCO3_HI - HCO3_LO)))
      setDrag({ ph, hco3 })
      onPickParams?.(ph, hco3)
    },
    [onPickParams],
  )

  const onDown = (ev: React.PointerEvent<SVGSVGElement>) => {
    if (!onPickParams) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    pickAt(ev)
  }

  return (
    <section className="al-lab-card grid overflow-hidden rounded-2xl" aria-label={t("physio.davTitle")}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line/70 bg-bg-soft/40 px-3 py-2">
        <h3 className="text-[0.6875rem] font-black uppercase tracking-wider text-ink-faint">{t("physio.davTitle")}</h3>
        <span className="text-[0.6875rem] text-ink-faint">{t("physio.davHint")}</span>
        <span className="ml-auto flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-bold tabular-nums">
          <span
            className="inline-block size-2.5 rounded-full"
            style={{ background: clsColor }}
            aria-hidden
          />
          <span style={{ color: clsColor }}>{t(CLASS_KEY[live.cls] ?? "physio.abNormal")}</span>
          {live.compensated && (
            <span className="rounded-full bg-primary-soft px-1.5 py-px text-[0.625rem] font-black text-primary">
              {t("physio.davCompensated")}
            </span>
          )}
        </span>
      </header>

      <div className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className={`w-full touch-none select-none ${onPickParams ? "cursor-crosshair" : ""}`}
          role="img"
          aria-label={t("physio.davTitle")}
          onPointerDown={onDown}
          onPointerMove={(ev) => {
            if (ev.buttons === 1 && onPickParams) pickAt(ev)
          }}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
        >
          {/* the metabolic band — [HCO₃⁻] 24 ± 25% (18–30 mEq/L) */}
          <rect
            x={xOf(PH_LO)}
            y={yOf(30)}
            width={PW}
            height={yOf(18) - yOf(30)}
            fill="#8b5cf6"
            opacity={0.06}
          />
          <text x={xOf(PH_HI) - 4} y={yOf(30) - 3} textAnchor="end" fontSize={9} fill="#8b5cf6" fontWeight={700}>
            {t("physio.davMetabolicBand")}
          </text>

          {/* the grid */}
          {Array.from({ length: 15 }, (_, i) => {
            const ph = 7.0 + i * 0.05
            return (
              <g key={`gx${i}`}>
                <line x1={xOf(ph)} y1={M.top} x2={xOf(ph)} y2={M.top + PH} stroke="currentColor" opacity={i % 2 === 0 ? 0.14 : 0.07} strokeWidth={1} />
                {i % 2 === 0 && (
                  <text x={xOf(ph)} y={M.top + PH + 15} textAnchor="middle" fontSize={9} className="fill-current opacity-60" fontWeight={600}>
                    {ph.toFixed(2)}
                  </text>
                )}
              </g>
            )
          })}
          {Array.from({ length: 9 }, (_, i) => {
            const h = HCO3_LO + i * 5
            return (
              <g key={`gy${i}`}>
                <line x1={M.left} y1={yOf(h)} x2={M.left + PW} y2={yOf(h)} stroke="currentColor" opacity={0.1} strokeWidth={1} />
                <text x={M.left - 6} y={yOf(h) + 3} textAnchor="end" fontSize={9} className="fill-current opacity-60" fontWeight={600}>
                  {h}
                </text>
              </g>
            )
          })}
          <text x={M.left + PW / 2} y={H - 12} textAnchor="middle" fontSize={11} className="fill-current font-bold" fontWeight={700}>
            {t("physio.davPh")}
          </text>
          <text
            x={14}
            y={M.top + PH / 2}
            textAnchor="middle"
            fontSize={11}
            className="fill-current font-bold"
            transform={`rotate(-90 14 ${M.top + PH / 2})`}
          >
            {t("physio.davHco3")}
          </text>

          {/* the normal box (pH 7.35–7.45 · HCO₃ 22–26) + the normal point */}
          <rect
            x={xOf(7.35)}
            y={yOf(26)}
            width={xOf(7.45) - xOf(7.35)}
            height={yOf(22) - yOf(26)}
            fill="#0e8f86"
            opacity={0.1}
            stroke="#0e8f86"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
          <circle cx={xOf(7.4)} cy={yOf(24)} r={3.4} fill="#0e8f86" opacity={0.85} />

          {/* the iso-PCO₂ family */}
          {isoCurves.map(({ pco2, d }) => (
            <g key={`iso${pco2}`}>
              <path d={d} fill="none" stroke={pco2 === 40 ? "#e8604c" : "#4a6a8a"} strokeWidth={pco2 === 40 ? 1.8 : 1.2} opacity={pco2 === 40 ? 0.85 : 0.55} />
            </g>
          ))}
          {/* the iso labels ride the top end of each curve */}
          {isoCurves.map(({ pco2 }) => {
            const { ph, hco3 } = IsoPco2Curve(pco2, PH_LO, PH_HI, 56)
            const idx = hco3.findIndex((h) => h >= HCO3_LO && h <= HCO3_HI)
            const i = Math.max(0, idx)
            return (
              <text
                key={`isol${pco2}`}
                x={xOf(ph[i]!) - 4}
                y={yOf(hco3[i]!) - 3}
                textAnchor="end"
                fontSize={9}
                fontWeight={700}
                fill={pco2 === 40 ? "#e8604c" : "#4a6a8a"}
              >
                {pco2}
              </text>
            )
          })}
          {/* the respiratory axis annotation along the PCO₂-40 iso-line */}
          <text
            x={(xOf(7.08) + xOf(7.18)) / 2 + 34}
            y={(yOf(12) + yOf(30)) / 2 - 36}
            fontSize={9}
            fill="#e8604c"
            fontWeight={700}
            transform={`rotate(-27 ${(xOf(7.08) + xOf(7.18)) / 2 + 34} ${(yOf(12) + yOf(30)) / 2 - 36})`}
            opacity={0.85}
          >
            {t("physio.davRespiratoryAxis")}
          </text>

          {/* the operating point: crosshair guides + the draggable disc */}
          <line x1={xOf(point.ph)} y1={M.top} x2={xOf(point.ph)} y2={M.top + PH} stroke={clsColor} strokeWidth={1} opacity={0.5} strokeDasharray="4 3" />
          <line x1={M.left} y1={yOf(point.hco3)} x2={M.left + PW} y2={yOf(point.hco3)} stroke={clsColor} strokeWidth={1} opacity={0.5} strokeDasharray="4 3" />
          <circle cx={xOf(point.ph)} cy={yOf(point.hco3)} r={8} fill={clsColor} opacity={0.22}>
            <animate attributeName="r" values="7;10;7" dur="2.4s" repeatCount="indefinite" />
          </circle>
          <circle cx={xOf(point.ph)} cy={yOf(point.hco3)} r={5.2} fill={clsColor} stroke="#f8faf6" strokeWidth={1.6} />
        </svg>

        {/* the readout strip + the compact disorder legend */}
        <div className="grid content-start gap-2">
          <dl className="al-lab-readout grid gap-1.5 rounded-xl p-2.5 text-center">
            {[
              [t("physio.davPh"), point.ph.toFixed(2)],
              [t("physio.davHco3Short"), `${point.hco3.toFixed(1)} mEq/L`],
              [t("physio.davPco2"), `${live.pco2.toFixed(0)} mmHg`],
            ].map(([k, v]) => (
              <div key={k} className="grid">
                <dt className="text-[0.625rem] font-bold uppercase tracking-wider text-ink-faint">{k}</dt>
                <dd className="font-mono text-lg font-black tabular-nums" style={{ color: clsColor }}>
                  {v}
                </dd>
              </div>
            ))}
          </dl>
          <div className="al-lab-card grid gap-1.5 rounded-xl p-2.5">
            <p className="text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">{t("physio.davLegend")}</p>
            <ul className="grid gap-1 text-[0.6875rem] leading-snug text-ink-soft">
              {(
                [
                  ["#d97706", "physio.abMetAcid"],
                  ["#8b5cf6", "physio.abMetAlk"],
                  ["#dc2626", "physio.abRespAcid"],
                  ["#2563eb", "physio.abRespAlk"],
                ] as [string, string][]
              ).map(([color, key]) => (
                <li key={key} className="flex items-center gap-1.5">
                  <span className="inline-block size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
                  {t(key)}
                </li>
              ))}
            </ul>
            <p className="text-[0.625rem] leading-relaxed text-ink-faint">{t("physio.davCompNote")}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
