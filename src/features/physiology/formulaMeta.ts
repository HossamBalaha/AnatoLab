import { resolveInputs, evaluate, calcSubstitution, calcDiscussion, verdictOf, fmtVal, type RangeVerdict } from "./calc"
import type { PhysiologyFile, SimFormula } from "@/types/content"

/**
 * formulaMeta — pure, data-driven enrichment for the Formulas & Calculators
 * cards. Everything the reference cards show beyond the authored note is
 * DERIVED from the lab file's own declared data (the formula's vars, its
 * calc wiring, the topic's params and defaults) — never invented
 * physiology. The functions here are the single source of truth for:
 *
 *   - the equation's display title (the note's own name, else id-derived
 *     with data-detected acronyms),
 *   - the symbol / meaning / unit table rows,
 *   - the elaborated description paragraphs, and
 *   - the worked case study (live-computed for calculator formulas,
 *     authored typical values for reference-only formulas).
 */

/** A symbol row of the "where" table: symbol, meaning, unit. */
export interface FormulaVarRow {
  /** symbol exactly as it appears in the authored equation */
  k: string
  /** plain-language meaning (unit parenthetical moved to the unit column) */
  meaning: string
  /** unit of the symbol, or "" when none is authored */
  unit: string
}

/** The worked example block of an equation card. */
export interface FormulaCaseStudy {
  /** "computed" (live from the default bench) | "authored" (typical values) */
  kind: "computed" | "authored"
  /** the inputs line — what was fed into the relation */
  given: string
  /** true when `given` is a bare value list that needs the "Given:" label */
  givenLabelled: boolean
  /** the typeset working (LaTeX substitution) for computed case studies */
  working: string
  /** the formatted result with its unit, or "" for authored studies */
  result: string
  /** reference-interval reflection sentence */
  verdict: string
  /** the auto discussion of a computed result ("" for authored studies) */
  discussion: string
}

/**
 * The single-letter / letters-only unit vocabulary of the whole content
 * library, distilled from every param unit, calc unit and authored var
 * parenthetical in public/data/physiology (printed by scripts/UnitAudit.mjs).
 * A letters-only token is a unit only when it appears here — this is what
 * keeps prose words ("healthy", "cooperativity", "Cl") out of the unit
 * column.
 */
const UNIT_LEXICON = new Set([
  "s", "m", "g", "L", "N", "Pa", "W", "J", "h", "d", "K",
  "min", "mm", "cm", "mV", "ms", "mL", "mOsm", "mg", "ng", "mol", "mmol",
  "µg", "µV", "µmol", "nmol", "pmol", "mU", "bpm", "Hz", "kcal", "kg",
  "mmHg", "dB", "day", "days", "hour", "hours", "week", "weeks", "year",
  "years", "wk", "count", "fold", "ratio", "units", "titer", "cycles",
  "INR", "IU", "METs", "decibels", "diopters", "metres", "um",
  "µM", "mM", "kJ", "Nm", "ft", "SD", "pH", "spikes", "fibers", "blinks", "gland",
  "vesicles", "vials", "nerves", "quanta",
])

/** A candidate token that marks a compound unit ("/", "%", "°", "²", "·"). */
const COMPOUND_MARK = /[/%°²³·₂₃₄₅₆₇₈₉]/

/** Title-case stopwords of equation ids ( "by", "vs", "of" stay lowercase ). */
const TITLE_STOPWORDS = new Set([
  "a", "an", "and", "at", "by", "for", "from", "in", "into", "of", "on",
  "or", "per", "the", "to", "vs", "with", "without",
])

/** Normalize a unit candidate: H2O → H₂O, " per " → "/". */
function normalizeUnitCandidate(cand: string): string {
  return cand
    .replace(/\s+per\s+/gi, "/")
    .replace(/H2O/g, "H₂O")
    .trim()
}

/** True when a candidate string is a bare unit token of the data's vocabulary. */
function isUnitToken(rawCand: string): boolean {
  const cand = normalizeUnitCandidate(rawCand)
  if (cand === "%") return true
  if (cand === "×") return true
  if (cand.length === 0 || cand.length > 20) return false
  if (/\s/.test(cand)) return false
  if (/^[/°²³·]/.test(cand)) return false
  if (!/^[a-zA-Z0-9µ°%/²³·.₂₃₄₅₆₇₈₉]+$/.test(cand)) return false
  if (!/[a-zA-Z°]/.test(cand)) return false
  if (COMPOUND_MARK.test(cand)) return true
  return UNIT_LEXICON.has(cand)
}

/** Adopt a unit from ANY parenthetical group inside a meaning — inline
 *  groups count exactly like trailing ones: "compliance (L/cmH2O) —
 *  stretchiness" and "urine flow (mL/min) — normal ≈ 0.5–2" both carry
 *  their unit mid-sentence, which the trailing-only pass used to miss. */
function adoptInlineUnit(text: string): string {
  for (const m of text.matchAll(/[([{]([^()[\]]{1,24})[)\]]/g)) {
    const cand = m[1]!.trim()
    if (isUnitToken(cand)) {
      return normalizeUnitCandidate(cand)
    }
  }
  return ""
}

/** The curated scientific-unit dictionary — the standard physiology
 *  vocabulary of the content library, resolved from the var's own MEANING
 *  (never from the bare symbol, which is ambiguous across domains: R is
 *  the gas constant in Nernst but vascular resistance in hemodynamics).
 *  The first matching row wins; everything the dictionary cannot resolve
 *  with textbook confidence falls through to the dimensionless pass
 *  below, and only genuinely non-quantitative legend rows (nerves, genes,
 *  cell types, drugs, processes) keep their honest dash. */
const UNIT_BY_MEANING: { match: RegExp; unit: string }[] = [
  // ——— the app's own authored parentheticals, adopted verbatim ———
  { match: /µmol\/min\/100 g/i, unit: "µmol/(min·100 g)" },
  { match: /spikes\/s/i, unit: "spikes/s" },
  { match: /arc minutes/i, unit: "arcmin" },
  { match: /degrees? C|°\s?C|setpoint rise above 37/i, unit: "°C" },
  { match: /latent heat of vaporization/i, unit: "kJ/g" },
  { match: /specific heat of tissue/i, unit: "kJ/(kg·°C)" },
  { match: /kcal per litre of O₂/i, unit: "kcal/L" },
  { match: /kcal per kg of adipose/i, unit: "kcal/kg" },
  { match: /mL O2 bound per gram of haemoglobin|grams of Hb per mL of red cells/i, unit: "mL/g" },
  { match: /mL per cmH2O/i, unit: "mL/cmH₂O" },
  { match: /mOsm per litre/i, unit: "mOsm/L" },
  { match: /cm\/year between two visits/i, unit: "cm/year" },
  { match: /millimetres of new bone per day/i, unit: "mm/day" },
  { match: /(×10⁹\/L)|absolute neutrophil count|nucleated RBCs/i, unit: "×10⁹/L" },
  { match: /million per mL/i, unit: "10⁶/mL" },
  { match: /spontaneous blinks per minute/i, unit: "blinks/min" },
  { match: /speed of sound/i, unit: "m/s" },
  { match: /\(Nm\)|torque/i, unit: "N·m" },
  { match: /urea nitrogen mg\/dL divided by 2\.8|measured mg\/dL|mg\/dL above normal|mg\/dL divided by 18/i, unit: "mg/dL" },
  { match: /anti-inflammatory equipotency/i, unit: "mg equivalent" },
  { match: /Axis suppression|follows dose x duration/i, unit: "weeks" },
  { match: /brain tissue \(~80% of volume\)/i, unit: "mL" },
  { match: /clearance half-time/i, unit: "ms" },
  // ——— the third wave — the last quantitative stragglers ———
  { match: /force of the (i-th|largest|smallest)( recruited)? unit|tangential force|sustained axial load/i, unit: "N" },
  { match: /ductal flow|HCO3-rich secretion/i, unit: "mL/min" },
  { match: /bicarbonate surge/i, unit: "mEq/L" },
  { match: /stimulation test agent/i, unit: "µg/kg" },
  { match: /rises with the diaphragm/i, unit: "mmHg" },
  { match: /capillary transit time/i, unit: "s" },
  { match: /ductal flow/i, unit: "mL/min" },
  { match: /combined ventricular output|ventricular output(?!.*percent)/i, unit: "mL/(min·kg)" },
  { match: /adult rule of thumb/i, unit: "mL/kg" },
  { match: /bone bank balance/i, unit: "g Ca" },
  { match: /carbonic acid|glucuronidated bilirubin/i, unit: "mg/dL" },
  { match: /carbonic acid/i, unit: "mmol/L" },
  { match: /S-cell hormone/i, unit: "pg/mL" },
  { match: /trigger amino acid/i, unit: "g" },
  { match: /vagal latency/i, unit: "beats" },
  { match: /days to close/i, unit: "days" },
  { match: /activation threshold\)/i, unit: "pH" },
  { match: /the threshold the grunt defends/i, unit: "mL" },
  { match: /basic reproduction number|surface-law prediction|observed metabolic scaling|irreducible glucose fraction|essential amino acids/i, unit: "dimensionless" },
  { match: /contact rate/i, unit: "/day" },
  { match: /tensile strength|canal afferent response|unilateral weakness/i, unit: "%" },
  // ——— the second wave — the remaining quantitative stragglers ———
  { match: /slider, %/i, unit: "%" },
  { match: /inspired oxygen fraction/i, unit: "%" },
  { match: /inspired O2|arterial CO2|PO2 at|\bP50\b/i, unit: "mmHg" },
  { match: /capillary hydrostatic/i, unit: "mmHg" },
  { match: /interstitial buffer|protein carried away|abdominal pressure/i, unit: "mmHg" },
  { match: /cmH₂O per mmHg/i, unit: "cmH₂O/mmHg" },
  { match: /volume of blood lost|volume change|volume added to the vault|stomach content remaining|capillary volume/i, unit: "mL" },
  { match: /volume of distribution/i, unit: "L" },
  { match: /vessel radius/i, unit: "mm" },
  { match: /vessel length/i, unit: "cm" },
  { match: /viscosity/i, unit: "mPa·s" },
  { match: /blood density/i, unit: "kg/m³" },
  { match: /breaths per minute/i, unit: "breaths/min" },
  { match: /carbon dioxide produced|oxygen consumed/i, unit: "mL/min" },
  { match: /urine urea|urine concentration|concentration gradient/i, unit: "mmol/L" },
  { match: /amount presented per min/i, unit: "mg/min" },
  { match: /reabsorption \(usually|secretion \(e\.g\./i, unit: "mmol/min" },
  { match: /secretion rate/i, unit: "nmol/day" },
  { match: /free hormone concentration/i, unit: "pmol/L" },
  { match: /pancreatic juice|juice bicarbonate/i, unit: "mmol/L" },
  { match: /upper limit of normal/i, unit: "× ULN" },
  { match: /sac must be visible/i, unit: "IU/L" },
  { match: /threshold level held/i, unit: "h" },
  { match: /first day of menses|cycle length|follicular phase|luteal phase/i, unit: "days" },
  { match: /weeks since injury|days sutures stay/i, unit: "weeks" },
  { match: /continuous hours awake|accumulated hours of lost sleep|mitotic doubling/i, unit: "h" },
  { match: /years of age/i, unit: "years" },
  { match: /~24 h oscillation/i, unit: "h" },
  { match: /tenfold slower/i, unit: "ms" },
  { match: /erythropoietic output/i, unit: "cells/day" },
  { match: /120 days — the decay constant/i, unit: "days" },
  { match: /epid[yi]mal maturation/i, unit: "days" },
  { match: /haemoglobin fall/i, unit: "g/dL" },
  { match: /haematocrit vs normal/i, unit: "%" },
  { match: /unit haematocrit fraction/i, unit: "dimensionless" },
  { match: /bilirubin per gram of haemoglobin/i, unit: "mg/g" },
  { match: /~60 g Hb/i, unit: "g" },
  { match: /fetomaternal haemorrhage/i, unit: "mL fetal blood" },
  { match: /mimics leukaemia|immature neutrophil|immature band cells/i, unit: "×10⁹/L" },
  { match: /acute-phase protein/i, unit: "mg/L" },
  { match: /bacterial-specific/i, unit: "µg/L" },
  { match: /maximal enzyme capacity/i, unit: "µmol/min" },
  { match: /maximal transporter capacity/i, unit: "mg/min" },
  { match: /maximal tetanic force|afterload|^force$/i, unit: "N" },
  { match: /muscle mass behind active units/i, unit: "kg" },
  { match: /alveolar count/i, unit: "alveoli" },
  { match: /gas-exchange surface/i, unit: "m²" },
  { match: /max output per gland/i, unit: "nL/min" },
  { match: /vesicles released per impulse/i, unit: "vesicles" },
  { match: /end-plate potential/i, unit: "mV" },
  { match: /analgesic effect|descending drive|perceived pain|peak response/i, unit: "arbitrary units" },
  { match: /z-score/i, unit: "SD" },
  { match: /male-over-female correction/i, unit: "cm" },
  { match: /about 3\.4 kg|term mass/i, unit: "kg" },
  { match: /physiologic upper limit/i, unit: "mm" },
  { match: /~106 ATP|~32 ATP|ATP per proton/i, unit: "ATP" },
  { match: /deviation from 7\.4/i, unit: "pH" },
  // the log-scale margins — "decades of concentration above threshold" and
  // every other decade/order-of-magnitude margin carries its own log unit
  { match: /decades?( of| above| below)|orders? of magnitude|log[- ]?units?/i, unit: "decades" },
  { match: /urine-to-plasma ratios|displacement ratio|basal\/maximal acid output ratio|proton concentration ratio/i, unit: "ratio" },
  { match: /up to ~10-50 times baseline|~1\.4-1\.6 times normal/i, unit: "× normal" },
  { match: /~290 mOsm\/kg|laboratory osmometry result|panel-derived expectation/i, unit: "mOsm/kg" },
  { match: /fractional closure rate/i, unit: "/day" },
  { match: /edge advancement from contraction/i, unit: "mm/day" },
  { match: /per 100 mg\/dL glucose|correction per 100 mg\/dL/i, unit: "mEq/L per 100 mg/dL" },
  { match: /ventricular output, ~\d+ percent|saturation, ~\d+ percent|left-heart saturation|post-ductus saturation|ear (cold and warm )?responses|sum of all four responses|strict criteria/i, unit: "%" },
  { match: /~3\.14159|circle geometry/i, unit: "dimensionless" },
  { match: /where haemolysis begins|\bsaline\b/i, unit: "%" },
  { match: /^time$/i, unit: "h" },
  { match: /morning peak|8 a\.m\.|Midnight|trough — the diagnostic sampling point|clock time of the light pulse|the delayed window/i, unit: "time of day" },
  { match: /plasma ammonia \(µM\)/i, unit: "µmol/L" },
  { match: /international normalized ratio/i, unit: "INR" },
  { match: /prothrombin time/i, unit: "s" },
  { match: /transtubular potassium gradient|intracellular:extracellular K\+ ratio/i, unit: "ratio" },
  { match: /metabolic equivalents of task/i, unit: "METs" },
  { match: /ossicular lever ratio/i, unit: "ratio" },
  // ——— endocrine hormones (the lab data's own clinical units) ———
  { match: /\bACTH\b|adrenocorticotrop/i, unit: "pg/mL" },
  { match: /cortisol|prednisolone equivalent/i, unit: "nmol/L" },
  { match: /\bTSH\b|thyroid-stimulating hormone/i, unit: "mU/L" },
  { match: /free T4|thyroxine/i, unit: "pmol/L" },
  { match: /triiodothyronine|\bT3\b/i, unit: "pmol/L" },
  { match: /aldosterone/i, unit: "ng/dL" },
  { match: /\binsulin\b(?! sensitivity)/i, unit: "mU/L" },
  { match: /glucagon/i, unit: "pg/mL" },
  { match: /estradiol|oestrogen/i, unit: "pg/mL" },
  { match: /testosterone/i, unit: "nmol/L" },
  { match: /growth hormone|\bGH\b|IGF-1/i, unit: "µg/L" },
  { match: /luteinizing hormone|\bLH\b|follicle-stimulating hormone|\bFSH\b/i, unit: "IU/L" },
  { match: /erythropoietin|\bEPO\b/i, unit: "U/L" },
  { match: /vasopressin|\bADH\b/i, unit: "pg/mL" },
  { match: /norepinephrine|noradrenaline|epinephrine|adrenaline/i, unit: "nmol/L" },
  { match: /prostaglandin E2/i, unit: "pg/mL" },
  { match: /hCG|human chorionic gonadotropin/i, unit: "IU/L" },
  { match: /prolactin/i, unit: "µg/L" },
  // ——— ocular & metabolic chemistry ———
  { match: /pupil diameter|diameter/i, unit: "mm" },
  { match: /arteriovenous (oxygen )?difference/i, unit: "mL/dL" },
  { match: /renin release/i, unit: "% of baseline" },
  { match: /(ldl|hdl|vldl|non-hdl|biliary )?(cholesterol|cholesterol level)/i, unit: "mg/dL" },
  { match: /(sa node|intrinsic) rate/i, unit: "bpm" },
  // ——— cardiac & vascular ———
  { match: /systemic vascular resistance|total peripheral resistance/i, unit: "dyn·s/cm⁵" },
  { match: /pulmonary vascular resistance/i, unit: "dyn·s/cm⁵" },
  { match: /airway resistance/i, unit: "cmH₂O/(L/s)" },
  { match: /vascular resistance/i, unit: "dyn·s/cm⁵" },
  { match: /cardiac index/i, unit: "L/min/m²" },
  { match: /cardiac output/i, unit: "L/min" },
  { match: /stroke work/i, unit: "J/beat" },
  { match: /stroke volume/i, unit: "mL" },
  { match: /heart rate/i, unit: "bpm" },
  { match: /ejection fraction|fractional \w* ?excretion|fractional shortening|shunt (fraction|share)|pump-out share/i, unit: "%" },
  { match: /(end-diastolic|end-systolic) volume/i, unit: "mL" },
  { match: /(systolic|diastolic|mean arterial|mean circulatory|pulse|arterial|venous|central venous|left atrial|right atrial|left ventricular|right ventricular|pulmonary artery|wedge|portal|intracranial|intraocular) pressure/i, unit: "mmHg" },
  { match: /(pleural|intrapleural|alveolar|airway|oesophageal|esophageal|csf|cerebrospinal|peep|cpap) pressure/i, unit: "cmH₂O" },
  { match: /(aortic|arterial|vascular) compliance/i, unit: "mL/mmHg" },
  { match: /(lung|respiratory|chest[- ]?wall|total) compliance/i, unit: "L/cmH₂O" },
  { match: /pressure/i, unit: "mmHg" },
  // ——— respiratory & gas exchange ———
  { match: /surface tension|tension in the (small|large) alveolus/i, unit: "mN/m" },
  { match: /(oxygen|carbon dioxide|co2|o2) (tension|partial pressure)|partial (pressure|tension)|arterial carbon dioxide tension/i, unit: "mmHg" },
  { match: /(minute|alveolar|total) ventilation/i, unit: "L/min" },
  { match: /(tidal|vital|residual|inspiratory reserve|expiratory reserve|closing|dead[- ]?space) volume/i, unit: "mL" },
  { match: /respiratory rate|breathing frequency/i, unit: "breaths/min" },
  { match: /basal metabolic rate|resting metabolic rate|metabolic (rate|expenditure)/i, unit: "kcal/day" },
  { match: /(oxygen|carbon dioxide) (consumption|uptake|production)/i, unit: "mL/min" },
  { match: /metabolic heat production/i, unit: "W/m²" },
  { match: /(oxygen|carbon dioxide) content|oxygen capacity/i, unit: "mL/dL" },
  // ——— renal & fluid ———
  { match: /glomerular filtration rate|filtration rate/i, unit: "mL/min" },
  { match: /renal (blood|plasma) flow/i, unit: "mL/min" },
  { match: /filtered load/i, unit: "mg/min" },
  { match: /clearance/i, unit: "mL/min" },
  { match: /urine flow|urine output|plasma flow/i, unit: "mL/min" },
  { match: /anion gap/i, unit: "mEq/L" },
  { match: /(plasma|serum) bicarbonate|base excess/i, unit: "mEq/L" },
  { match: /(plasma|serum|urine) sodium|sodium concentration/i, unit: "mEq/L" },
  { match: /(plasma|serum|urine) potassium|potassium concentration/i, unit: "mEq/L" },
  { match: /(plasma|serum) chloride|chloride concentration/i, unit: "mEq/L" },
  { match: /osmolality/i, unit: "mOsm/kg" },
  { match: /osmolarity|osmolar/i, unit: "mOsm/L" },
  { match: /(blood|plasma|serum) glucose/i, unit: "mg/dL" },
  { match: /hemoglobin (concentration|content)|hemoglobin$/i, unit: "g/dL" },
  { match: /(oxygen|hemoglobin) saturation|hematocrit/i, unit: "%" },
  { match: /(total|extracellular|intracellular|interstitial|plasma|blood|body)[- ]?(fluid)?[- ]?(volume|water)/i, unit: "L" },
  { match: /nitrogen balance/i, unit: "g N/day" },
  { match: /lymph flow/i, unit: "L/day" },
  { match: /(blood )?flow/i, unit: "L/min" },
  // ——— neuro & muscle ———
  { match: /(equilibrium|reversal) potential/i, unit: "mV" },
  { match: /(membrane|resting) potential|action potential|depolari[sz]ation|repolari[sz]ation/i, unit: "mV" },
  { match: /(input|stimulus|threshold|rheobase) current/i, unit: "nA" },
  { match: /gas constant/i, unit: "J/(mol·K)" },
  { match: /faraday constant/i, unit: "C/mol" },
  { match: /(absolute )?temperature/i, unit: "K" },
  { match: /conduction velocity|shortening velocity/i, unit: "m/s" },
  { match: /(isometric|twitch|muscle|maximal|active|passive|single|total) force/i, unit: "N" },
  { match: /firing rate|frequency/i, unit: "Hz" },
  { match: /motor units/i, unit: "units" },
  // ——— general ———
  { match: /age in years/i, unit: "years" },
  { match: /(body )?surface area/i, unit: "m²" },
  { match: /(sweat|saliva|tear) rate/i, unit: "L/h" },
  { match: /resistance/i, unit: "mmHg·min/L" },
  // ——— time & timing (specific first, generic after) ———
  { match: /cupula time constant/i, unit: "s" },
  { match: /half-life|hormonal compensation timescale|hours between doublings|hours of (fasting|glycogen-supported fasting)|hours since the stimulus|plasma half-life|time constant of thyroid disease/i, unit: "h" },
  { match: /hours asleep|recovery-night total sleep time|number of sleep cycles|circadian alertness drive/i, unit: "h" },
  { match: /minutes since injury|minutes of REM sleep|conduction time|time bleeding continues|under a minute|seconds while debris settles/i, unit: "min" },
  { match: /days to epithelialize|duration of (infectiousness|inflammatory phase)|lumen obliterated|mitosis \+ meiosis|epididymal maturation|adolescent building years/i, unit: "days" },
  { match: /first-order emptying constant/i, unit: "h⁻¹" },
  { match: /absorption rate constant/i, unit: "h⁻¹" },
  { match: /adaptation rate constant/i, unit: "s⁻¹" },
  { match: /secretory episodes per 24 h|pump cycles per day|enterohepatic (cycles|laps) per day/i, unit: "/day" },
  { match: /typical CSF secretion rate|daily CSF volume turnovers/i, unit: "mL/day" },
  { match: /total CSF volume in adult/i, unit: "mL" },
  { match: /daily return to the subclavian veins/i, unit: "L/day" },
  // ——— doses, masses & counts ———
  { match: /dose effective in 50%|dose toxic in 50%|ingested dose|the screening dose|screening dose|1 mg overnight|7\.5 mg|75-gram oral glucose|one standard RhIG vial|fetal cells neutralised per vial/i, unit: "mg" },
  { match: /grams of (NaCl|dextrose) per litre/i, unit: "g/L" },
  { match: /grams of nitrogen retained per day|non-urea nitrogen losses/i, unit: "g/day" },
  { match: /grams of fat ingested/i, unit: "g" },
  { match: /rule-of-thumb volume per kilogram/i, unit: "mL/kg" },
  { match: /fibers per motor unit|total muscle fibers/i, unit: "fibers" },
  { match: /glands recruited/i, unit: "glands" },
  { match: /readily releasable vesicle pool|amplitude contributed by one quantum/i, unit: "vesicles" },
  { match: /effector cell count after expansion|starting clone size|number of divisions/i, unit: "cells" },
  { match: /successive twitch amplitudes|initial peak force|sustained force level|force at time t|force of the (i-th|largest|smallest) recruited unit|external work (done|performed)/i, unit: "N" },
  // ——— optics & special senses ———
  { match: /chart distance \(feet\)|distance at which a normal eye reads|farthest distance the unaided eye/i, unit: "ft" },
  { match: /(image|object) distance|combined focal length|lens power|correcting lens power/i, unit: "D" },
  { match: /pupil area/i, unit: "mm²" },
  { match: /tympanic membrane area|oval-window.*(area)|area ≈/i, unit: "mm²" },
  { match: /physiological cross-sectional area|total cross-sectional area|initial wound area/i, unit: "cm²" },
  { match: /acoustic impedances/i, unit: "rayl" },
  { match: /tonic discharge|toward 300-400 spikes\/s/i, unit: "spikes/s" },
  // ——— hematology, bone & nutrition chemistry ———
  { match: /total iron-binding capacity|storage iron|serum ferritin/i, unit: "µg/L" },
  { match: /serum (pancreatic )?lipase activity/i, unit: "U/L" },
  { match: /acetylcholine concentration/i, unit: "µmol/L" },
  { match: /plasma protein concentration|plasma protein\b/i, unit: "g/dL" },
  { match: /normal CSF protein|typical lymph protein/i, unit: "g/L" },
  { match: /BMD vs young-adult|SD score|per-decade decay factor/i, unit: "SD" },
  { match: /net bone deposition|net bone reservoir exchange|net bone balance|apatite deposition rate/i, unit: "%/yr" },
  { match: /normal cell volume|cell volume as percent/i, unit: "%" },
  { match: /fasting glucose production rate/i, unit: "mg/min" },
  { match: /resting brain glucose consumption|early-fasting glucose consumption|hepatic cost per glucose/i, unit: "g/day" },
  { match: /migration speed/i, unit: "mm/day" },
  { match: /sweat evaporated per hour|cooling if all sweat evaporated/i, unit: "L/h" },
  { match: /oxygen delivery/i, unit: "mL/min" },
  { match: /radiation and convection|evaporative (loss|efficiency)|body heat storage/i, unit: "W" },
  { match: /arterial pH/i, unit: "pH" },
  { match: /stimulus intensity \(C-fiber Hz as proxy\)|reference \(threshold\) intensity/i, unit: "× threshold" },
  { match: /perceived (pain|sensation) magnitude/i, unit: "arbitrary units" },
  { match: /(dead space|expiratory reserve|residual volume).*(mL)|150-200 mL|500-600 mL|100-150 mL in seizure/i, unit: "mL" },
  { match: /11 L of it|3 L of it/i, unit: "L" },
  // ——— the generic percent catch-all — every "N percent" / "% of X" prose ———
  { match: /percent|%/i, unit: "%" },
  { match: /radius of the opening|urethral radius|alveolus radii?|paired radii/i, unit: "mm" },
  { match: /ultrafiltration coefficient/i, unit: "mL/(min·mmHg)" },
  { match: /solute flux across the barrier/i, unit: "mmol/min" },
  { match: /concentration giving half-maximal effect|apparent dissociation constant|dissociation constant|substrate at half-maximal flux|ligand concentration|substrate concentration/i, unit: "µmol/L" },
  { match: /maximal transporter capacity/i, unit: "mg/min" },
  { match: /steady-state plasma level|plasma concentration( × time exposure)?|plasma concentration of x/i, unit: "µmol/L" },
  { match: /urinary excretion( of x)?|urinary \+ fecal losses|urine \+ fecal output/i, unit: "mmol/day" },
  { match: /bile salt removed from recycling/i, unit: "g/day" },
  { match: /sloughed cells, menses/i, unit: "mg/day" },
]

/**
 * The dimensionless vocabulary — quantities whose scientific unit IS the
 * pure number: fractions, ratios, gains, multipliers, exponents and
 * coefficients. These resolve to the honest label "dimensionless"
 * instead of the ambiguous dash.
 */
const DIMENSIONLESS_PATTERNS: RegExp[] = [
  /dimensionless/i,
  /ion charge/i,
  /respiratory (exchange )?(ratio|quotient)/i,
  /VCO2 ÷ VO2/i,
  /Kleiber scaling exponent|Hill (coefficient|constant)|scaling exponent|exponent \(/i,
  /mechanical advantage|loop gain|VOR gain|filtration fraction|safety factor/i,
  /bioavailability|transmission probability|reflection coefficient/i,
  /therapeutic index|sensitivity index|thromboplastin sensitivity/i,
  /homeostasis model assessment|reticulocyte production index/i,
  /(fraction|fractional|share|portion) of/i,
  /\(0[–-]1\)|as a fraction\b/i,
  /multiplier|scaling constant|normalising constant|proportionality constant|scale constant/i,
  /(molar )?ratio of/i,
  /per-decade|per contact|per modality/i,
  /gate balance|half-maximal effect|empirical constant|angle-of-pull|visual acuity|pK of|absorbed fraction|rank fraction|permeabilities|approximately four Ca2\+ ions/i,
  /coefficient\b/i,
  /\(× normal\)|\(1 = normal\)|\(1\.0-2\.0\)|\(1–100 cells\)/i,
  /\^0\./i,
]

/** Resolve a var's scientific unit from its meaning's own vocabulary — the
 *  curated textbook dictionary above, checked in order. */
function unitFromMeaning(meaning: string): string {
  for (const row of UNIT_BY_MEANING) {
    if (row.match.test(meaning)) {
      return row.unit
    }
  }
  return ""
}

/** The narrow symbol-keyed hormone map — the ONLY symbols whose clinical
 *  identity is unambiguous across the whole library (an "ACTH" symbol is
 *  always the hormone, whatever its prose meaning says). Everything else
 *  keeps resolving through its meaning; a bare ambiguous symbol (R, P, T)
 *  must never adopt a unit from this map. */
const UNIT_BY_SYMBOL: Record<string, string> = {
  ACTH: "pg/mL",
  Cortisol: "nmol/L",
  TSH: "mU/L",
  LH: "IU/L",
  FSH: "IU/L",
  GH: "µg/L",
  IGF: "µg/L",
  "IGF-1": "µg/L",
  EPO: "U/L",
  ADH: "pg/mL",
  Insulin: "mU/L",
  Glucagon: "pg/mL",
  Aldosterone: "ng/dL",
  Estradiol: "pg/mL",
  Testosterone: "nmol/L",
  Prolactin: "µg/L",
  Renin: "ng/(mL·h)",
  "T3": "pmol/L",
  "T4": "pmol/L",
  "C-peptide": "nmol/L",
  "DHEA-S": "µg/dL",
  "2,3-BPG": "mmol/L",
  PaCO2: "mmHg",
  FiO2: "%",
  P50: "mmHg",
}

/** Split a var meaning into { meaning, unit } when it carries a unit. */
function splitMeaningUnit(text: string): { meaning: string; unit: string } {
  const trailing = /\s*[([{]([^()[\]]{1,24})[)\]]\s*$/.exec(text)
  if (!trailing) {
    // A trailing comma-unit adoption — "clearance half-time of ACh in the
    // cleft, ms" carries its unit after a comma instead of parentheses.
    const commaUnit = /\s*,\s*([a-zA-Zµ°%/²³·₂₃₄₅₆₇₈₉]+)\s*$/.exec(text)
    if (commaUnit && isUnitToken(commaUnit[1]!)) {
      return { meaning: text.slice(0, commaUnit.index).trim(), unit: normalizeUnitCandidate(commaUnit[1]!) }
    }
    return { meaning: text, unit: "" }
  }
  const cand = trailing[1]!.trim()
  // A pure unit parenthetical — "(L/min)", "(s)", "(beats/min)" — moves its
  // content into the unit column and is stripped from the meaning.
  if (isUnitToken(cand)) {
    return { meaning: text.slice(0, trailing.index).trim(), unit: normalizeUnitCandidate(cand) }
  }
  // A typical-value parenthetical — "(≈ −90 mV)", "(~120 mL)", "(30–90 ms)" —
  // donates its trailing unit token while the meaning keeps its typical value.
  const valued = /^[×<>=≈~±≥≤]?\s*[-–\d.,/%]+\s*([a-zA-Zµ°%/²³·₂₃₄₅₆₇₈₉]+)$/.exec(cand)
  if (valued && isUnitToken(valued[1]!)) {
    return { meaning: text, unit: normalizeUnitCandidate(valued[1]!) }
  }
  return { meaning: text, unit: "" }
}

/**
 * The equation's own name when the authored note opens with one — "The Fick
 * equation …", "The Goldman equation …", "Frank–Starling law …". Captured
 * verbatim from the data, never invented.
 */
function formulaNameFromNote(f: SimFormula): string | null {
  const note = f.note?.en
  if (!note) return null
  const m =
    /^(?:The\s+)?((?:[A-Z][\w'’\-–]*|[0-9]+[rstndh]{2}\b|[IVX]+)(?:[\s'’\-–]+(?:of|–|—|and|the|de|von|van|der|den))?([\s'’\-–]+[A-Z0-9][\w'’\-–]*){0,3}\s+(equation|formula|law|relation|rule|principle|index|sign|test|curve))\b/i
      .exec(note)
  return m ? m[1]!.trim() : null
}

/** Title-case one kebab token, uppercasing data-detected acronyms (acth → ACTH). */
function titleToken(token: string, haystacks: string[]): string {
  if (token.length === 0) return token
  if (TITLE_STOPWORDS.has(token)) return token
  const upper = token.toUpperCase()
  // A short token that appears UPPER-cased in the formula's own authored
  // text is an acronym of the data, not a guess.
  const isAcronym = token.length <= 5 && haystacks.some((h) => new RegExp(`\\b${upper}\\b`).test(h))
  if (isAcronym) return upper
  return token.charAt(0).toUpperCase() + token.slice(1)
}

/**
 * The equation's display title. Priority: the note's own famous name
 * ("Fick equation"), then the authored id in Title Case with acronyms
 * preserved ( cardiac-output → "Cardiac Output", acth-pattern → "ACTH
 * Pattern" ).
 */
export function formulaTitle(f: SimFormula): string {
  // an authored name always wins; the derivations fill the gap otherwise
  if (f.name?.en) return f.name.en
  const named = formulaNameFromNote(f)
  if (named) return named
  const haystacks = [
    f.expr.en,
    ...(f.vars ?? []).map((v) => `${v.k} ${v.v.en}`),
    f.note?.en ?? "",
    f.calc?.result ?? "",
  ]
  return f.id
    .split("-")
    .map((tk) => titleToken(tk, haystacks))
    .join(" ")
}

/** The equation's principal symbol — its first var, or the calc result. */
export function formulaSymbol(f: SimFormula): string {
  return f.vars?.[0]?.k ?? f.calc?.result ?? ""
}

/**
 * The symbol / meaning / unit rows of the "where" table. Units resolve in
 * four honest passes: the meaning's own parenthetical (trailing first, then
 * any INLINE group — "compliance (L/cmH2O) — stretchiness" carries its unit
 * mid-sentence), the var's calc-input binding ( "@hr" → the param's unit ),
 * the curated scientific dictionary keyed on the meaning's own vocabulary
 * ("heart rate" → bpm, "stroke volume" → mL, "systemic vascular
 * resistance" → dyn·s/cm⁵, …), then nothing ( rendered as "—" — the honest
 * unit of a genuinely dimensionless quantity ).
 */
export function formulaVarRows(file: PhysiologyFile, f: SimFormula): FormulaVarRow[] {
  const rows: FormulaVarRow[] = []
  for (const v of f.vars ?? []) {
    // an authored unit wins; otherwise derive it from the meaning's own
    // parenthetical ( "cardiac output (L/min)" → unit "L/min" ) — or adopt
    // a meaning that IS a bare unit ("mg/dL") outright
    const split = v.unit
      ? { meaning: v.v.en, unit: v.unit }
      : isUnitToken(v.v.en.trim())
        ? { meaning: v.v.en.trim(), unit: normalizeUnitCandidate(v.v.en.trim()) }
        : splitMeaningUnit(v.v.en)
    // the inline pass adopts a unit written anywhere inside the meaning
    const unit = split.unit || adoptInlineUnit(split.meaning)
    rows.push({ k: v.k, meaning: split.meaning, unit })
  }
  // Second pass: vars that are live-bound through the calculator inherit the
  // bench parameter's unit when their own meaning does not carry one.
  if (f.calc) {
    for (const row of rows) {
      if (row.unit) continue
      const raw = f.calc.inputs[row.k]
      if (typeof raw === "string" && raw.startsWith("@")) {
        const param = file.params.find((p) => p.id === raw.slice(1))
        if (param && param.unit !== "×" && param.unit !== "x") row.unit = param.unit
      }
    }
  }
  // Third pass: the curated scientific dictionary — the standard-unit
  // vocabulary resolved from the meaning's own words, so no standard
  // physiological quantity is ever left with a dash it does not deserve.
  for (const row of rows) {
    if (row.unit) continue
    row.unit = unitFromMeaning(row.meaning)
  }
  // Fourth pass: the dimensionless vocabulary — fractions, ratios, gains,
  // multipliers, exponents and coefficients resolve to the honest label
  // "dimensionless" rather than the ambiguous dash.
  for (const row of rows) {
    if (row.unit) continue
    if (DIMENSIONLESS_PATTERNS.some((pattern) => pattern.test(row.meaning))) {
      row.unit = "dimensionless"
    }
  }
  // Fifth pass: the narrow symbol-keyed hormone map — the unambiguous
  // clinical symbols whose prose meaning is purely descriptive ("the
  // pituitary's signal") still resolve their laboratory unit.
  for (const row of rows) {
    if (row.unit) continue
    row.unit = UNIT_BY_SYMBOL[row.k] ?? ""
  }
  return rows
}

/**
 * The elaborated description of an equation: the authored note plus composed
 * sentences that are derived from the file's own declarations. Returns the
 * authored note and the composed elaboration paragraph.
 */
export function formulaDescription(
  file: PhysiologyFile,
  f: SimFormula,
  t: (key: string, opts?: Record<string, unknown>) => string,
): { authored: string; composed: string } {
  const rows = formulaVarRows(file, f)
  const parts: string[] = []
  // Sentence 1 — what the equation relates, composed from the var meanings.
  if (rows.length >= 2) {
    // sentence-case ( keep acronyms like mL and LVEDV intact )
    const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
    const lead = lower(rows[0]!.meaning.replace(/[.;]\s*$/, ""))
    const rest = rows
      .slice(1, 5)
      .map((r) => lower(r.meaning.replace(/[.;]\s*$/, "")))
    parts.push(t("physio.eqRelates", { lead, rest: rest.join(", ") }))
  }
  // Sentence 2 — the live binding of calculator formulas to the bench.
  if (f.calc) {
    // sentence-case the labels ( keep acronyms like LVEDV intact )
    const bound = calcBoundParams(file, f)
      .map((p) => p.label.en.charAt(0).toLowerCase() + p.label.en.slice(1))
      .join(", ")
    const normal = f.calc.normal
    const range = normal ? `${normal[0]}–${normal[1]} ${f.calc.unit}` : ""
    parts.push(
      t("physio.eqLiveBinding", {
        result: f.calc.result,
        params: bound
          ? t("physio.eqLiveBindingParams", { params: bound })
          : t("physio.eqLiveBindingConsts"),
        range: range ? t("physio.eqLiveBindingRange", { range }) : "",
      }),
    )
  }
  return { authored: f.note?.en ?? "", composed: parts.join(" ") }
}

/** The bench parameters a formula's calculator reads live ("@id" inputs). */
export function calcBoundParams(file: PhysiologyFile, f: SimFormula) {
  if (!f.calc) return []
  const ids = Object.values(f.calc.inputs)
    .filter((raw): raw is string => typeof raw === "string" && raw.startsWith("@"))
    .map((raw) => raw.slice(1))
  return file.params.filter((p) => ids.includes(p.id))
}

/** True when the authored expr embeds worked numbers ( "≈ 120 − 50 = 70" ). */
function exprHasNumbers(f: SimFormula): boolean {
  return /\d/.test(f.expr.en)
}

/** Read one balanced-brace group starting at `start` ( which must be "{" ). */
function readBalanced(s: string, start: number): { text: string; end: number } {
  let depth = 0
  let j = start
  for (; j < s.length; j++) {
    if (s[j] === "{") depth++
    else if (s[j] === "}") {
      depth--
      if (depth === 0) break
    }
  }
  return { text: s.slice(start + 1, j), end: Math.min(j + 1, s.length) }
}

/** Flatten every \frac{num}{den} — balanced-brace aware, so nested groups
 *  ( P_{Na} inside the numerator ) survive as (num) / (den). */
function flattenFrac(src: string): string {
  let out = ""
  let i = 0
  while (i < src.length) {
    if (src.startsWith("\\frac", i)) {
      i += 5
      while (i < src.length && src[i] === " ") i++
      if (src[i] !== "{") continue
      const num = readBalanced(src, i)
      i = num.end
      while (i < src.length && src[i] === " ") i++
      if (src[i] === "{") {
        const den = readBalanced(src, i)
        i = den.end
        out += `(${num.text}) / (${den.text})`
      } else {
        out += num.text
      }
    } else {
      out += src[i]
      i++
    }
  }
  return out
}

/** Flatten a LaTeX-flavoured expr to plain words for the authored case study. */
function exprPlain(f: SimFormula): string {
  return flattenFrac(f.expr.en)
    .replace(/\\[,;:!]/g, " ")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/_\{([^{}]*)\}/g, "_$1")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Collect the authored typical values of the vars ( "≈ −90 mV" patterns ). */
function varTypicalValues(f: SimFormula): { k: string; text: string }[] {
  const out: { k: string; text: string }[] = []
  for (const v of f.vars ?? []) {
    const m = /([≈~±<>=≥≤][^(),;]{1,24})\)/.exec(v.v.en)
    if (m) out.push({ k: v.k, text: m[1]!.trim() })
  }
  return out
}

/**
 * The worked case study of an equation card.
 *
 *  - Calculator formulas: computed LIVE from the lab's default bench — the
 *    given line lists the @-bound parameters at their defaults plus the
 *    fixed constants, the working is the real typeset substitution, and the
 *    verdict reflects the result against the authored reference interval.
 *    Every number is produced by the same engine the live calculators use.
 *  - Reference-only formulas: the authored typical values the vars and expr
 *    themselves carry. When the formula declares no numbers at all the
 *    study is omitted ( null ) rather than fabricated.
 */
export function formulaCaseStudy(
  file: PhysiologyFile,
  f: SimFormula,
  defaults: Record<string, number>,
  t: (key: string, opts?: Record<string, unknown>) => string,
): FormulaCaseStudy | null {
  if (f.calc) {
    const calc = f.calc
    const scope = resolveInputs(calc, defaults)
    if (scope) {
      const result = evaluate(calc.expr, scope)
      if (result != null) {
        const verdict: RangeVerdict = verdictOf(result, calc.normal)
        const digits = calc.digits ?? 2
        // the given line: live params at their defaults + fixed constants
        const givenParts: string[] = calcBoundParams(file, f).map((p) =>
          `${p.label.en} = ${fmtVal(defaults[p.id] ?? p.default, 2)}${p.unit === "×" || p.unit === "x" ? "" : " " + p.unit}`,
        )
        for (const [name, raw] of Object.entries(calc.inputs)) {
          if (typeof raw === "number") givenParts.push(`${name} = ${fmtVal(raw, 2)}`)
        }
        return {
          kind: "computed",
          given: givenParts.join(" · ") || t("physio.eqCaseDefaults"),
          givenLabelled: true,
          working: `${calcSubstitution(calc, scope)} = ${fmtVal(result, digits)}`,
          result: `${fmtVal(result, digits)} ${calc.unit === "ratio" ? "" : calc.unit}`.trim(),
          verdict: verdictSentence(calc, verdict, t),
          discussion: calcDiscussion(calc, result, verdict, t),
        }
      }
    }
    return null
  }
  // Reference-only formula — authored typical values, no computed numbers.
  const typical = varTypicalValues(f)
  if (typical.length === 0 && !exprHasNumbers(f)) return null
  const given =
    typical.length > 0
      ? typical.map(({ k, text }) => `${k} ${text}`).join(" · ")
      : t("physio.eqCaseWorked", { expr: exprPlain(f) })
  return {
    kind: "authored",
    given,
    // the worked-fallback given is a full sentence — no "Given:" label
    givenLabelled: typical.length > 0,
    working: "",
    result: "",
    verdict: t("physio.eqCaseAuthoredNote"),
    discussion: "",
  }
}

/** The reference-interval reflection sentence for a computed case study. */
function verdictSentence(
  calc: SimFormula["calc"],
  verdict: RangeVerdict,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (!calc || !calc.normal || verdict.state === "none") {
    return t("physio.eqCaseNoRange")
  }
  const [lo, hi] = calc.normal
  if (verdict.state === "normal") return t("physio.eqCaseIn", { lo, hi, unit: calc.unit })
  if (verdict.state === "below") return t("physio.eqCaseBelow", { lo, hi, unit: calc.unit })
  return t("physio.eqCaseAbove", { lo, hi, unit: calc.unit })
}

// ---------- lab-bench parameter annotations ----------

/** The derived annotation of one bench parameter: meaning + what it drives. */
export interface ParamAnnotation {
  /** the parameter's meaning, resolved from the formula vars that bind it */
  meaning: string | null
  /** the readout names the parameter drives ( "CO", "EF" ), with units */
  drives: string[]
}

/**
 * The per-parameter annotation of the lab bench: which var meaning the
 * sliders correspond to, and which calculator readouts they drive. Both are
 * resolved from the topic's own calc wirings — nothing is authored here.
 */
export function paramAnnotation(file: PhysiologyFile, paramId: string): ParamAnnotation {
  const live = "@" + paramId
  let meaning: string | null = null
  const drives: string[] = []
  for (const f of file.formulas) {
    if (!f.calc) continue
    const entries = Object.entries(f.calc.inputs)
    const isLive = entries.some(([, raw]) => raw === live)
    if (!isLive) continue
    // The var whose symbol carries THE live-bound input name is the
    // parameter's meaning ( the "@hr" input of name "HR" → the var "HR" →
    // "heart rate" ). A hidden model coupling ( "INO" inside a derived
    // sub-expression ) has no var of its own — the meaning stays null
    // rather than borrowing a neighbouring var's meaning.
    if (meaning == null) {
      for (const [name, raw] of entries) {
        if (raw !== live) continue
        const row = f.vars?.find((v) => v.k === name)
        if (!row) continue
        const stripped = splitMeaningUnit(row.v.en).meaning
        if (stripped) {
          meaning = stripped
          break
        }
      }
    }
    drives.push(
      f.calc.unit && f.calc.unit !== "ratio" ? `${f.calc.result} (${f.calc.unit})` : f.calc.result,
    )
  }
  return { meaning, drives }
}

/** Re-exported for the card's speak-text assembly. */
export { calcDiscussion, verdictOf }
