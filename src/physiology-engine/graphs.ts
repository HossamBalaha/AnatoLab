/**
 * Topic graph SPEC builders (pure data — no JSX, no DOM).
 * The React wrapper lives in chart.tsx.
 *
 * Widths are NEVER pinned here — chart.tsx measures its container, so
 * graphs stay inside their cards on every viewport.
 */
import {
  apTrain,
  acidBaseClassify,
  acidBaseMap,
  arterialWave,
  baroreflexSim,
  calciumSim,
  cardiacPhases,
  clearanceHalfMs,
  cardiacState,
  chemoreceptionSim,
  clamp,
  digestionSim,
  dissociationCurves,
  endoSim,
  forceVelocity,
  gfrAt,
  gfrSweep,
  hemostasisSim,
  hemoNumbers,
  hearingSim,
  immuneSim,
  lengthTension,
  nephronLoad,
  ovarianSim,
  pvLoop,
  respWave,
  synapseTrain,
  thermoSim,
  vascularLadder,
  visionSim,
  wiggerSeries,
} from './curves'
import { PkInteractionState, type PkInteractionParams } from './pkInteractions'
import { MultiOrganState, type MultiOrganParams } from './multiOrgan'

export type { PkInteractionParams, MultiOrganParams }

export interface GraphSpec {
  title: string
  data: (string | number | null)[][]
  opts: Record<string, unknown>
  /** vertical shaded spans in x units — e.g. cardiac systole on the Wiggers
   *  curve, or the autoregulation plateau on a GFR–MAP plot */
  phases?: { from: number; to: number; color?: string }[]
  /** horizontal shaded spans in y units (the y-axis reference corridor,
   *  e.g. the normal EPO band on a scenario map) */
  yPhases?: { from: number; to: number; color?: string }[]
  /** per-series point labels drawn next to each non-null datum (a scenario
   *  map names its authored points); text may be null for gaps */
  pointLabels?: { series: number; texts: (string | null)[] }[]
  /** category-axis graph (labels mapped onto numeric x ticks) — baseline
   *  ghosts cannot be overlaid on a category axis, so the merge skips them */
  category?: boolean
}

const BASE: Record<string, unknown> = {
  height: 220,
  cursor: { drag: { x: true, y: false } },
  scales: { x: { time: false } },
}

/* ---------- per-topic graph builders ---------- */

export function cardiacGraphs(p: { hr: number; inotropy: number; preloadMl: number }): GraphSpec[] {
  const st = cardiacState(p)
  const loop = pvLoop(p)
  const loopData: (string | number)[][] = [
    [...loop.map((d) => d[0]), loop[0]![0]],
    [...loop.map((d) => d[1]), loop[0]![1]],
  ]
  const N = 120
  const t: number[] = []
  const lv: number[] = []
  const ao: number[] = []
  const la: number[] = []
  const vol: number[] = []
  const w = cardiacPhases(p.hr)
  for (let i = 0; i <= N; i++) {
    const ph = i / N
    const s = wiggerSeries(ph, p)
    t.push(+(ph * w.cycle).toFixed(3))
    lv.push(Math.round(s.lv))
    ao.push(Math.round(s.aortic))
    la.push(Math.round(s.atrial * 10) / 10)
    vol.push(Math.round(s.volume))
  }
  return [
    {
      title: `PV loop — SV ${Math.round(st.sv)} mL · EF ${Math.round(st.ef * 100)}%`,
      data: loopData,
      opts: {
        ...BASE,
        title: `PV loop · SV ${Math.round(st.sv)} mL · EF ${Math.round(st.ef * 100)}%`,
        // uPlot auto-scales x assuming ASCENDING data (sorted: 1) — a CLOSED
        // loop's x retreats through ejection, so its last value would define
        // the domain and squash the axis into a line (only the filling limb
        // rendered; the verticals vanished). The domain is pinned to the
        // loop's true extent instead: [esv, edv] with a small teaching pad.
        scales: {
          x: { time: false, range: [st.esv - 8, st.edv + 8] },
        },
        series: [
          { label: 'Volume (mL)' },
          { label: 'LV pressure', stroke: '#d9484f', width: 2.4, fill: 'rgba(217,72,79,0.12)' },
        ],
        axes: [{}, { label: 'mmHg', values: (_u: unknown, vals: unknown[]) => vals.map((v) => Math.round(v as number)) }],
      },
    },
    {
      title: 'Wiggers — pressures & volume over one cycle',
      data: [t, lv, ao, la, vol],
      // shade the systolic span (S1 → S2, at this heart rate) so the active
      // phase reads at a glance while playing — the boundaries come from
      // the SAME phase model the runner and the traces use
      phases: [
        { from: w.aWave * w.cycle, to: w.systoleEnd * w.cycle, color: 'rgba(217, 72, 79, 0.09)' },
        { from: w.systoleEnd * w.cycle, to: (w.systoleEnd + clamp(0.05 / w.cycle, 0, 1 - w.systoleEnd)) * w.cycle, color: 'rgba(193, 162, 58, 0.10)' },
      ],
      opts: {
        ...BASE,
        series: [
          { label: 't (s)' },
          { label: 'LV', stroke: '#d9484f', width: 2 },
          { label: 'Aorta', stroke: '#c1a23a', width: 2 },
          { label: 'LA', stroke: '#6f8fd8', width: 1.6 },
          { label: 'LV vol', stroke: '#0e8f86', width: 1.6, dash: [6, 4] },
        ],
      },
    },
  ]
}

export function hemoGraphs(p: { hr: number; sv: number; svr: number }): GraphSpec[] {
  const nums = hemoNumbers(p)
  const wave = arterialWave(p, 6)
  return [
    {
      title: `Arterial pressure — CO ${nums.co.toFixed(1)} L/min · MAP ${Math.round(nums.map)} mmHg`,
      data: [wave.map((_, i) => +(i * 0.008).toFixed(3)), wave],
      opts: {
        ...BASE,
        series: [
          { label: 't (s)' },
          { label: 'mmHg', stroke: '#d9484f', width: 2, fill: 'rgba(217,72,79,0.14)' },
        ],
      },
    },
  ]
}

export function gfrGraphs(p: { ra: number; re: number; pa: number; tgf: boolean }): GraphSpec[] {
  const here = gfrAt(p)
  const sweep = gfrSweep(p.re, p.tgf)
  return [
    {
      title: `Autoregulation — GFR ${Math.round(here.gfr)} mL/min at MAP ${p.pa}`,
      data: [sweep.xs, sweep.ys, sweep.xs.map(() => here.gfr)],
      // shade the autoregulatory plateau (the MAP window where GFR holds)
      phases: [{ from: 80, to: 180, color: 'rgba(14, 143, 134, 0.09)' }],
      opts: {
        ...BASE,
        series: [
          { label: 'MAP (mmHg)' },
          { label: 'GFR', stroke: '#0e8f86', width: 2.4 },
          { label: 'operating GFR', stroke: '#e8604c', width: 1.4, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function respGraphs(p: { rate: number; compliance: number; raw: number }): GraphSpec[] {
  const w = respWave(p)
  return [
    {
      title: `Breathing — Vt ${Math.round(w.vt)} mL at ${p.rate}/min`,
      data: [w.t, w.vol.map((v) => Math.round(v)), w.flow.map((f) => +f.toFixed(2)), w.palv, w.ppl],
      opts: {
        ...BASE,
        series: [
          { label: 't (s)' },
          { label: 'Volume (mL)', stroke: '#0e8f86', width: 2.4, fill: 'rgba(14,143,134,0.1)' },
          { label: 'Flow (L/s)', stroke: '#e8604c', width: 1.8 },
          { label: 'P_alv', stroke: '#c1a23a', width: 1.4 },
          { label: 'P_pl', stroke: '#6f8fd8', width: 1.4, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function apGraphs(p: { stim: number; gk: number }): GraphSpec[] {
  const r = apTrain(p)
  const t = r.v.map((_, i) => +(i * 0.5).toFixed(1))
  return [
    {
      title: r.spikes > 0 ? `Firing at ${r.freqHz.toFixed(0)} Hz` : 'Sub-threshold — no spikes',
      data: [t, r.v.map((v) => Math.round(v))],
      opts: {
        ...BASE,
        scales: { x: { time: false }, y: { range: [-95, 45] } },
        series: [
          { label: 't (ms)' },
          { label: 'V (mV)', stroke: '#c1a23a', width: 2.4 },
        ],
      },
    },
  ]
}

export function muscleGraphs(load: number): GraphSpec[] {
  const lt = lengthTension()
  const fv = forceVelocity(load)
  return [
    {
      title: 'Length-tension (sarcomere)',
      data: [lt.xs, lt.ys],
      opts: {
        ...BASE,
        series: [
          { label: 'length (µm)' },
          { label: 'tension', stroke: '#c9564f', width: 2.4 },
        ],
      },
    },
    {
      title: `Force-velocity — v = ${fv.vAt.toFixed(2)} Vmax at load ${load.toFixed(2)}`,
      data: [fv.xs, fv.ys, fv.xs.map(() => fv.vAt)],
      opts: {
        ...BASE,
        series: [
          { label: 'load' },
          { label: 'velocity (Vmax)', stroke: '#0e8f86', width: 2.4 },
          { label: 'operating point', stroke: '#e8604c', width: 1.4, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function endoGraphs(p: { setpoint: number; gain: number; disturbance: number }): GraphSpec[] {
  const r = endoSim(p)
  return [
    {
      title: 'Hormone level — disturbance pulse at t=8h',
      data: [r.t, r.h.map((h) => Math.round(h * 10) / 10)],
      opts: {
        ...BASE,
        series: [
          { label: 't (h)' },
          { label: 'hormone', stroke: '#e8b8c2', width: 2.4, fill: 'rgba(232,184,194,0.2)' },
        ],
      },
    },
  ]
}

export function digestionGraphs(p: { mealGrams: number; fiber: number }): GraphSpec[] {
  const r = digestionSim(p)
  return [
    {
      title: 'Transit — stomach / small bowel / colon',
      data: [
        r.t,
        r.stomach.map((v) => Math.round(v)),
        r.bowel.map((v) => Math.round(v)),
        r.colon.map((v) => Math.round(v)),
        r.out.map((v) => Math.round(v)),
      ],
      opts: {
        ...BASE,
        series: [
          { label: 't (h)' },
          { label: 'stomach', stroke: '#e8604c', width: 2 },
          { label: 'small bowel', stroke: '#c1a23a', width: 2 },
          { label: 'colon', stroke: '#6f8fd8', width: 2 },
          { label: 'excreted', stroke: '#0e8f86', width: 1.6, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function hemostasisGraphs(p: { platelets: number; injuryMm: number }): GraphSpec[] {
  const r = hemostasisSim(p)
  return [
    {
      title: `Plug vs clot — platelets ${p.platelets}k/µL · cut ${p.injuryMm} mm`,
      data: [r.t, r.plug, r.fibrin, r.lysis],
      opts: {
        ...BASE,
        series: [
          { label: 't (min)' },
          { label: 'platelet plug', stroke: '#e8604c', width: 2.2 },
          { label: 'fibrin clot', stroke: '#c1a23a', width: 2.2 },
          { label: 'fibrinolysis', stroke: '#6f8fd8', width: 1.6, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function visionGraphs(p: { objectDistanceCm: number }): GraphSpec[] {
  const r = visionSim(p)
  const atX = r.xs.findIndex((x) => x >= p.objectDistanceCm)
  return [
    {
      title: `Accommodation demand at ${p.objectDistanceCm} cm — ${r.atDemand.toFixed(1)} D`,
      data: [r.xs, r.needed, r.xs.map(() => r.available[0]!), r.xs.map((x) => (Math.abs(x - p.objectDistanceCm) < 6 ? r.needed[Math.max(0, atX)]! : 0))],
      opts: {
        ...BASE,
        series: [
          { label: 'object distance (cm)' },
          { label: 'diopters needed', stroke: '#0e8f86', width: 2.4 },
          { label: 'young-adult amplitude ≈ 4 D', stroke: '#c1a23a', width: 1.6, dash: [5, 4] },
          { label: 'you are here', stroke: '#e8604c', width: 2, points: { show: true } },
        ],
      },
    },
  ]
}

export function hearingGraphs(p: { freqHz: number }): GraphSpec[] {
  const r = hearingSim(p)
  const pos = r.peak < 0.5 ? 'near the base (stiff)' : 'near the apex (floppy)'
  return [
    {
      title: `Basilar membrane envelope at ${p.freqHz} Hz — peak ${pos}`,
      data: [r.xs, r.ys, r.refYs],
      opts: {
        ...BASE,
        series: [
          { label: 'base → apex' },
          { label: `${p.freqHz} Hz`, stroke: '#0e8f86', width: 2.4 },
          { label: p.freqHz > 1000 ? '250 Hz (reference)' : '4000 Hz (reference)', stroke: '#c1a23a', width: 1.6, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function ovarianGraphs(p: { cycleDays: number }): GraphSpec[] {
  const r = ovarianSim(p)
  return [
    {
      title: `One cycle, ${p.cycleDays} days — ovulation ≈ day ${r.ovDay}`,
      data: [r.t, r.fsh, r.lh, r.e2.map((v) => +(v / 8).toFixed(1)), r.p4.map((v) => +(v / 4).toFixed(1))],
      opts: {
        ...BASE,
        series: [
          { label: 'day of cycle' },
          { label: 'FSH', stroke: '#8fae9f', width: 1.6, dash: [4, 3] },
          { label: 'LH', stroke: '#c1a23a', width: 2.4 },
          { label: 'estradiol (÷8)', stroke: '#e8604c', width: 2 },
          { label: 'progesterone (÷4)', stroke: '#6f8fd8', width: 2 },
        ],
      },
    },
  ]
}

export function chemoGraphs(p: { stimulusMin: number }): GraphSpec[] {
  const r = chemoreceptionSim(p)
  const xs = r.t.map((m) => +(m / 60).toFixed(4)) // minutes → seconds axis
  return [
    {
      title: `Adaptation — smell at ${r.atSmell.toFixed(0)}% · taste at ${r.atTaste.toFixed(0)}% after ${p.stimulusMin} min`,
      data: [xs, r.smell, r.taste],
      opts: {
        ...BASE,
        series: [
          { label: 't (s since onset)' },
          { label: 'smell response', stroke: '#c1a23a', width: 2.4 },
          { label: 'taste response', stroke: '#0e8f86', width: 2.4 },
        ],
      },
    },
  ]
}

/* ---------- the five topics that used to be watch-only — full lab parity ---------- */

export function circulationGraphs(p: { svr: number; co: number }): GraphSpec[] {
  const ladder = vascularLadder(p)
  // category axes must be NUMERIC for uPlot (string x data breaks the scale
  // computation and collapses the plot) — the station labels ride the axis
  // values formatter instead, mapped back from the tick index
  const xs = ladder.labels.map((_, i) => i)
  return [
    {
      title: `Pressure ladder — aortic pressure ≈ ${ladder.map} mmHg at SVR ${p.svr.toFixed(1)}×`,
      data: [xs, ladder.mean],
      category: true,
      opts: {
        ...BASE,
        // a ladder reads best as bars: one bar per vascular station, the
        // pressure drop from arteries to capillaries visible as the step down
        series: [
          { label: 'vascular tree', value: (_u: unknown, v: number) => ladder.labels[v] ?? '' },
          {
            label: 'mean pressure (mmHg)',
            stroke: '#d9484f',
            width: 2.6,
            fill: 'rgba(217,72,79,0.30)',
            drawStyle: 'bars',
            barWidth: 0.58,
          },
        ],
        scales: {
          x: { time: false },
          y: { range: (_u: unknown, min: number, max: number) => [Math.min(0, min), Math.max(10, max * 1.22)] },
        },
        axes: [
          { values: (_u: unknown, vals: unknown[]) => vals.map((v) => ladder.labels[v as number] ?? '') },
          { label: 'mean pressure (mmHg)' },
        ],
      },
    },
  ]
}

export function nephronGraphs(p: { gfr: number; aldosterone: number; adh: number }): GraphSpec[] {
  const r = nephronLoad(p)
  // numeric category ticks + label formatter (see circulationGraphs)
  const xs = r.seg.map((_, i) => i)
  return [
    {
      title: `Filtered load remaining — urine flow ≈ ${r.urineMlMin} mL/min`,
      data: [xs, r.na, r.h2o],
      category: true,
      opts: {
        ...BASE,
        series: [
          { label: 'nephron segment', value: (_u: unknown, v: number) => r.seg[v] ?? '' },
          { label: 'Na⁺ remaining (%)', stroke: '#e8604c', width: 2.4, points: { show: true } },
          { label: 'water remaining (%)', stroke: '#6f8fd8', width: 2.4, points: { show: true } },
        ],
        axes: [
          { values: (_u: unknown, vals: unknown[]) => vals.map((v) => r.seg[v as number] ?? '') },
          { label: '% of filtered load' },
        ],
      },
    },
  ]
}

export function immuneGraphs(p: { dose: number; innate: number; latency: number }): GraphSpec[] {
  const r = immuneSim(p)
  return [
    {
      title: `Pathogen vs antibody — peak day ${r.peakDay}, cleared by day ${r.clearedDay}`,
      data: [
        r.t,
        r.pathogen,
        r.antibody.map((a) => +(a * 10).toFixed(0)),
      ],
      opts: {
        ...BASE,
        series: [
          { label: 'day since exposure' },
          { label: 'pathogen load', stroke: '#e8604c', width: 2.4, fill: 'rgba(232,96,76,0.10)' },
          { label: 'antibody titer (×10)', stroke: '#0e8f86', width: 2.2 },
        ],
      },
    },
  ]
}

export function thermoGraphs(p: { metabolic: number; envTemp: number; sweat: number }): GraphSpec[] {
  const r = thermoSim(p)
  return [
    {
      title: `Core temperature — settles at ${r.final.toFixed(1)} °C after 90 min`,
      data: [r.t, r.core, r.prod.map((v) => +(v / 20).toFixed(1)), r.loss.map((v) => +(v / 20).toFixed(1))],
      opts: {
        ...BASE,
        scales: { x: { time: false }, y: { range: (_u: unknown, min: number) => [Math.min(33.5, min), 40.5] } },
        series: [
          { label: 't (min)' },
          { label: 'core temp (°C)', stroke: '#e8604c', width: 2.6 },
          { label: 'heat production (W/20)', stroke: '#c1a23a', width: 1.6, dash: [5, 4] },
          { label: 'heat loss (W/20)', stroke: '#6f8fd8', width: 1.6, dash: [5, 4] },
        ],
      },
    },
  ]
}

export function calciumGraphs(p: { intake: number; pth: number; vitD: number }): GraphSpec[] {
  const r = calciumSim(p)
  return [
    {
      title: `Plasma Ca²⁺ — ${r.inRange ? 'held inside 8.5–10.5 mg/dL' : `excursion to ${r.min}–${r.max} mg/dL`}`,
      data: [r.t, r.ca, r.pth.map((v) => +(v * 2).toFixed(1))],
      opts: {
        ...BASE,
        series: [
          { label: 't (h)' },
          { label: '[Ca²⁺] (mg/dL)', stroke: '#0e8f86', width: 2.6, fill: 'rgba(14,143,134,0.08)' },
          { label: 'PTH (×2, arb.)', stroke: '#c1a23a', width: 1.8, dash: [5, 4] },
        ],
      },
    },
  ]
}

/* ============================================================
 * New lab graphs — acid-base, autonomic, synaptic, gas exchange
 * ============================================================ */

export function acidBaseGraphs(p: { hco3: number; pco2: number }): GraphSpec[] {
  const cls = acidBaseClassify(p)
  const m = acidBaseMap(p)
  const pointX: number[] = [m.point.hco3, m.point.hco3]
  const pointY: (number | null)[] = [null, m.point.ph]
  return [
    {
      title: `Davenport map — pH ${cls.ph.toFixed(2)} · ${cls.label}${cls.compensated ? ' (compensated)' : ''}`,
      data: [m.hco3Axis, m.phAtCurrent, m.phAt20, m.phAt60, pointX, pointY],
      opts: {
        ...BASE,
        scales: { x: { time: false }, y: { range: (_u: unknown, min: number) => [Math.min(6.9, min), 7.9] } },
        series: [
          { label: 'HCO₃⁻ (mEq/L)' },
          { label: `pH @ PCO₂ ${Math.round(p.pco2)}`, stroke: '#0e8f86', width: 2.6 },
          { label: 'pH @ PCO₂ 20', stroke: '#6f8fd8', width: 1.4, dash: [5, 4] },
          { label: 'pH @ PCO₂ 60', stroke: '#c1a23a', width: 1.4, dash: [5, 4] },
          { label: 'operating point', stroke: '#e8604c', width: 0, points: { show: true, size: 9 } },
        ],
      },
    },
  ]
}

export function autonomicGraphs(p: { sympTone: number; paraTone: number; reflexGain: number }): GraphSpec[] {
  const r = baroreflexSim(p)
  return [
    {
      title: `Baroreflex step test — HR settles near ${r.base.hr} bpm, MAP nadir ${Math.round(r.min)} mmHg`,
      data: [r.t, r.map, r.hr],
      opts: {
        ...BASE,
        series: [
          { label: 't (s)' },
          { label: 'MAP (mmHg)', stroke: '#e8604c', width: 2.4 },
          { label: 'HR (bpm)', stroke: '#0e8f86', width: 2.2 },
        ],
      },
      // the orthostatic dip window, shaded
      phases: [{ from: 3, to: 14, color: 'rgba(232,96,76,0.06)' }],
    },
  ]
}

export function synapticGraphs(p: { caInflux: number; vesiclePool: number; receptorDensity: number; achE: number }): GraphSpec[] {
  const r = synapseTrain(p)
  return [
    {
      title: `EPSP train — peak ${r.peak} mV, clearance t½ ${clearanceHalfMs(p).toFixed(0)} ms`,
      data: [r.t, r.epsp],
      opts: {
        ...BASE,
        series: [
          { label: 't (ms)' },
          { label: 'EPSP (mV)', stroke: '#e8604c', width: 2.4, fill: 'rgba(232,96,76,0.10)' },
        ],
      },
      phases: [
        { from: 5, to: 5.6, color: 'rgba(14,143,134,0.10)' },
        { from: 25, to: 25.6, color: 'rgba(14,143,134,0.10)' },
        { from: 45, to: 45.6, color: 'rgba(14,143,134,0.10)' },
      ],
    },
    {
      title: `Release dose–response — EPP ${r.amp} mV at ${Math.round(p.caInflux)}% Ca²⁺ influx`,
      data: [r.caAxis, r.release],
      opts: {
        ...BASE,
        series: [
          { label: 'presynaptic Ca²⁺ influx (%)' },
          { label: 'EPP amplitude (mV)', stroke: '#0e8f86', width: 2.4, points: { show: false } },
        ],
      },
    },
  ]
}

export function gasExchangeGraphs(p: { fio2: number; va: number; hb: number; p50: number }): GraphSpec[] {
  const d = dissociationCurves(p)
  const pointX: number[] = [d.point.po2, d.point.po2]
  const pointY: (number | null)[] = [null, d.point.sat]
  return [
    {
      title: `O₂–Hb curve — SaO₂ ${d.point.sat}% at PAO₂ ${d.point.po2} mmHg · CaO₂ ${d.cao2} mL/dL`,
      data: [d.po2Axis, d.satCurrent, d.satNormal, pointX, pointY],
      opts: {
        ...BASE,
        scales: { x: { time: false }, y: { range: (_u: unknown, min: number) => [Math.min(0, min), 104] } },
        series: [
          { label: 'PO₂ (mmHg)' },
          { label: `saturation @ P50 ${Math.round(p.p50)}`, stroke: '#e8604c', width: 2.6 },
          { label: 'saturation @ P50 27 (normal)', stroke: '#0e8f86', width: 1.6, dash: [5, 4] },
          { label: 'operating point', stroke: '#e8604c', width: 0, points: { show: true, size: 9 } },
        ],
      },
    },
  ]
}

/* ============================================================
 * Drug–drug interaction + multi-organ interaction graphs
 * ============================================================ */

/** The ans-pharmacology interaction figure: plasma concentration over 24 h —
 *  the OFF-interaction baseline against the live bench (competitive
 *  inhibition, induction, or both), with the Cmax / Tmax / AUC readout
 *  chips riding the title. Every number comes from the same RK4 the 3D
 *  overlay runs (pkInteractions.PkInteractionState). */
export function pkInteractionGraphs(p: PkInteractionParams): GraphSpec[] {
  const dt = 0.25
  const hours: number[] = []
  const base: number[] = []
  const now: number[] = []
  const baselineParams: PkInteractionParams = {
    ...p,
    inhibitorKi: 0,
    inhibitorConc: 0,
    inducerFactor: 1,
  }
  for (let t = 0; t <= 24 + 1e-9; t += dt) {
    hours.push(+t.toFixed(2))
    base.push(PkInteractionState(baselineParams, t).concentration)
    now.push(PkInteractionState(p, t).concentration)
  }
  const final = PkInteractionState(p, 24)
  const baseAuc = PkInteractionState(baselineParams, 24).auc
  const ratio = baseAuc > 0 ? final.auc / baseAuc : 1
  return [
    {
      title:
        `Concentration\u2013time 0\u201324 h \u2014 Cmax ${final.cMax.toFixed(2)} mg/L @ ${final.cMaxT.toFixed(1)} h \u00b7 ` +
        `AUC ${final.auc.toFixed(1)} mg\u00b7h/L (baseline \u00d7${ratio.toFixed(2)})`,
      data: [hours, base, now],
      opts: {
        ...BASE,
        series: [
          { label: 't (h)' },
          { label: 'no interaction', stroke: '#0e8f86', width: 1.6, dash: [6, 4] },
          { label: 'this bench', stroke: '#e8604c', width: 2.6, fill: 'rgba(232,96,76,0.08)' },
        ],
        axes: [{}, { label: 'plasma concentration (mg/L)' }],
      },
    },
  ]
}

/** The multi-organ interaction figures: (1) the alveolar gas pair PAO₂/PCO₂
 *  swept across the respiratory-rate range (the bench's own slider span) with
 *  the live operating points marked, and (2) the live MAP readout — the
 *  same arterial waveform the hemodynamics lab draws, driven by the coupled
 *  machine's own HR/SV/SVR. The PCO₂ reference corridor (35–45 mmHg) and
 *  the perfusion corridor (65–110 mmHg) shade as y bands. */
export function multiOrganGraphs(p: MultiOrganParams): GraphSpec[] {
  // (1) the gas pair over the respiratory-rate sweep, other settings live
  const rrAxis: number[] = []
  const po2: number[] = []
  const pco2: number[] = []
  for (let rr = 4; rr <= 30.0001; rr += 0.5) {
    const s = MultiOrganState({ ...p, respRate: rr })
    rrAxis.push(+rr.toFixed(1))
    po2.push(s.po2)
    pco2.push(s.pco2)
  }
  const live = MultiOrganState(p)
  // the operating-point markers as null-padded columns: one visible point at
  // the live respiratory rate, aligned with the sweep's own x grid
  const liveIdx = Math.max(0, Math.min(rrAxis.length - 1, Math.round((clamp(p.respRate, 4, 30) - 4) / 0.5)))
  const po2Mark: (number | null)[] = rrAxis.map(() => null)
  const co2Mark: (number | null)[] = rrAxis.map(() => null)
  po2Mark[liveIdx] = live.po2
  co2Mark[liveIdx] = live.pco2
  const gasGraph: GraphSpec = {
    title:
      `Alveolar gas pair vs respiratory rate \u2014 PAO\u2082 ${live.po2} \u00b7 PCO\u2082 ${live.pco2} mmHg \u00b7 pH ${live.ph.toFixed(2)} (${live.phClass})`,
    data: [rrAxis, po2, pco2, po2Mark, co2Mark],
    yPhases: [{ from: 35, to: 45, color: 'rgba(14,143,134,0.08)' }],
    opts: {
      ...BASE,
      series: [
        { label: 'respiratory rate (breaths/min)' },
        { label: 'PAO\u2082 (mmHg)', stroke: '#e8604c', width: 2.4 },
        { label: 'PCO\u2082 (mmHg)', stroke: '#6f8fd8', width: 2.4 },
        { label: 'PAO\u2082 now', stroke: '#e8604c', width: 0, points: { show: true, size: 8 } },
        { label: 'PCO\u2082 now', stroke: '#6f8fd8', width: 0, points: { show: true, size: 8 } },
      ],
    },
  }
  // (2) the live MAP readout — the arterial wave at the coupled machine's HR
  const wave = arterialWave({ hr: live.hr, sv: live.sv, svr: p.svrFactor }, 6)
  const mapGraph: GraphSpec = {
    title:
      `Perfusion \u2014 MAP ${live.map.toFixed(0)} mmHg (target ${p.mapTarget}) \u00b7 HR ${live.hr.toFixed(0)} bpm \u00b7 ` +
      `CO ${((live.hr * live.sv) / 1000).toFixed(1)} L/min \u00b7 SaO\u2082 ${live.saturation}%`,
    data: [wave.map((_, i) => +(i * 0.008).toFixed(3)), wave],
    yPhases: [{ from: 65, to: 110, color: 'rgba(14,143,134,0.08)' }],
    opts: {
      ...BASE,
      series: [
        { label: 't (s)' },
        { label: 'mmHg', stroke: '#d9484f', width: 2, fill: 'rgba(217,72,79,0.14)' },
      ],
    },
  }
  return [gasGraph, mapGraph]
}
