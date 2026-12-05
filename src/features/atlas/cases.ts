/**
 * cases.ts — the "walk the patient" clinical case bank.
 *
 * Each case chains the four moves the study mode is built from: the
 * PRESENTATION (a vignette + exam findings), the LOCALIZATION (click the
 * lesion's structure in the live 3D atlas), the TRACE (the circuit the
 * pathology travels — reusing the circuit engine), and the DIAGNOSIS (an
 * MCQ verdict with the mechanism spelled out). Verdicts grade the mastery
 * store, so a missed localization lands in the unified daily-rounds queue.
 */

import type { Circuit } from './circuits'

export interface ClinicalCase {
  id: string
  title: string
  /** the anatomical system the case calls home */
  system: string
  /** the presentation vignette — what the patient reports */
  presentation: string
  /** the physical-exam / vitals findings line */
  findings: string
  /** the structure the lesion localizes to (picked in the 3D view) */
  localizationSid: string
  /** why the lesion lives there (revealed after the pick) */
  localizationWhy: string
  /** the circuit the pathology travels (a circuits.ts id) */
  circuitId: string
  /** how the pathology rides that circuit (the trace's teaching line) */
  traceNote: string
  /** the diagnosis question */
  question: string
  options: string[]
  answer: number
  /** the mechanism, revealed after the verdict */
  explanation: string
  /** one-line bioengineering lens */
  lens: string
}

/** All case circuits must exist in circuits.ts — the panel only offers a
 *  case when its circuit and localization structure both resolve. */
export const CASES: ClinicalCase[] = [
  {
    id: 'dvt-pe',
    title: 'The calf pain that became breathlessness',
    system: 'cardiovascular',
    presentation:
      'A 58-year-old long-haul driver, six hours a day behind the wheel, presents with two days of left-calf swelling and pain after a knee arthroscopy three weeks ago. This morning he became abruptly short of breath with right-sided chest pain worse on deep breaths.',
    findings:
      'HR 112 · RR 26 · SpO₂ 89% room air · left calf 3 cm larger than right, tender along the deep veins · mild right-heart strain on ECG (S1Q3T3).',
    localizationSid: 'femoral-vein',
    localizationWhy:
      'The swollen, tender calf with post-op immobility is a deep-vein thrombosis growing on the valves of the deep veins — the femoral vein is the collector the clot rides out of the leg.',
    circuitId: 'embolus-dvt',
    traceNote:
      'Follow the clot: it breaks free and rides the venous return — femoral vein, IVC, right heart, pulmonary trunk — until it wedges in the pulmonary capillary bed.',
    question: 'What is the diagnosis?',
    options: [
      'Pneumonia with pleuritic pain',
      'Acute pulmonary embolism from a deep-vein thrombosis',
      'Myocardial infarction with pulmonary edema',
    ],
    answer: 1,
    explanation:
      'The DVT embolized: the venous clot traveled the right-heart route into the pulmonary circulation and lodged in the pulmonary capillary bed, killing perfused lung space (dead space) — the falling SpO₂ and right-heart strain are the physiology; the immobility and surgery were the risk factors.',
    lens: 'The perfusion side of the V/Q ratio collapsed while ventilation continued — the classic unmatched V/Q unit.',
  },
  {
    id: 'lad-mi',
    title: 'The ache that arrived with the morning walk',
    system: 'cardiovascular',
    presentation:
      'A 62-year-old man with thirty years of smoking describes twenty minutes of central chest pressure "like a belt tightening" that came on walking uphill and left with rest — until today, when it arrived at rest and stayed forty minutes, with sweat and nausea.',
    findings:
      'HR 96 · BP 148/92 · diaphoretic · ST elevation in V2–V4 · first troponin raised.',
    localizationSid: 'myocardium',
    localizationWhy:
      'The anterior ST elevation in V2–V4 is the left anterior descending artery territory — the myocardium it supplies is the lesion site: the infarct is the muscle at risk.',
    circuitId: 'coronary',
    traceNote:
      'Follow the heart\'s own supply: the coronaries branch off the aortic root and feed the myocardium — the LAD\'s territory is where this infarct sits.',
    question: 'Which vessel is occluded?',
    options: [
      'Right coronary artery',
      'Left anterior descending artery',
      'Posterior descending artery',
    ],
    answer: 1,
    explanation:
      'V2–V4 read the anterior wall — the LAD\'s territory. Diastolic coronary filling (coronary flow happens in diastole) collapsed when the LAD occluded, and the supplied myocardium infarcted.',
    lens: 'The pressure-volume loop lost its contractile corner: stroke volume fell with each lost wall segment.',
  },
  {
    id: 'mca-stroke',
    title: 'The right hand that stopped writing',
    system: 'nervous',
    presentation:
      'A 71-year-old woman with atrial fibrillation, off her anticoagulation, was mid-sentence when her speech slurred and her right hand went clumsy. Her written words are now unreadable, and the right side of both visual fields is gone.',
    findings:
      'Irregularly irregular pulse · right homonymous hemianopia · right arm pronator drift · NIHSS 9 · CT: hypodensity in the left middle-cerebral territory.',
    localizationSid: 'circle-of-willis',
    localizationWhy:
      'Atrial fibrillation threw an embolus from the left atrium into the carotid axis — the circle of Willis is where the middle cerebral artery branches from the internal carotid, and its territory is the infarct.',
    circuitId: 'systemic-head',
    traceNote:
      'Follow the embolus: left atrium → aorta → carotid axis → the circle of Willis — the MCA territory it strangles.',
    question: 'Which artery\'s territory is infarcted?',
    options: [
      'Left middle cerebral artery',
      'Right anterior cerebral artery',
      'Basilar artery',
    ],
    answer: 0,
    explanation:
      'Broca\'s-area speech loss, right-hand clumsiness and right homonymous hemianopia all map to the LEFT middle cerebral artery territory — the embolus from the fibrillating atrium landed at the circle of Willis and cut the MCA.',
    lens: 'The circle\'s anastomoses exist for exactly this — but the MCA is an end-branch for the territory it feeds.',
  },
  {
    id: 'breast-mets',
    title: 'The lump and the arm that ached',
    system: 'lymphatic',
    presentation:
      'A 54-year-old woman found a hard, fixed 2 cm lump in the upper-outer quadrant of her left breast six weeks ago. Her left arm has been aching and mildly swollen since — and the axillary exam finds firm, matted nodes.',
    findings:
      'Left breast: hard fixed 2 cm mass, upper-outer quadrant · left axillary nodes firm and matted · arm circumference left 2 cm greater than right.',
    localizationSid: 'lymph-nodes',
    localizationWhy:
      'The breast drains FIRST to the axillary nodal station — the matted nodes are the metastatic station the malignant cells reached through the afferent lymphatics; the arm swelled because the same station\'s outflow is obstructed.',
    circuitId: 'lymph-circuit',
    traceNote:
      'Follow the lymph: the breast\'s afferent lymphatics drain to the axillary nodes, onward to the efferent trunks, up the thoracic duct — and back into the blood at the venous angle: the metastatic route.',
    question: 'Why did the arm swell?',
    options: [
      'Deep-vein thrombosis of the axillary vein',
      'Obstructed lymphatic drainage through the involved axillary nodes',
      'Right-heart failure with venous congestion',
    ],
    answer: 1,
    explanation:
      'The involved nodes block the lymphatic return of the arm — protein-rich lymph accumulates (lymphedema), which is why it pits poorly and persists: the drainage station itself is occupied by the metastasis.',
    lens: 'Lymph moves by the muscles around it, not a pump — remove the station and the arm\'s low-pressure drainage has no way home.',
  },
  {
    id: 'renal-stenosis',
    title: 'The blood pressure that would not yield',
    system: 'urinary',
    presentation:
      'A 47-year-old man, previously normotensive, has six months of accelerating hypertension — 186/112 today — with a whooshing sound over the upper abdomen on the left, and a creatinine that has crept from 0.9 to 1.6.',
    findings:
      'BP 186/112 · bruit over the left renal artery · creatinine 1.6 · left kidney 2 cm smaller than right on ultrasound.',
    localizationSid: 'renal-artery',
    localizationWhy:
      'The epigastric bruit plus a smaller left kidney and rising creatinine localize the lesion to the left renal artery — a stenosis that starves the kidney\'s baroreceptor-like apparatus and switches on the renin axis.',
    circuitId: 'renal',
    traceNote:
      'Follow the kidney loop: the renal artery feeds the glomerulus where the juxtaglomerular apparatus reads the pressure — the stenosis under-reads it, and the renin response drives the systemic pressure.',
    question: 'Which mechanism drives the hypertension?',
    options: [
      'Renin-angiotensin-aldosterone activation from the under-perfused kidney',
      'Primary aldosterone excess from an adrenal adenoma',
      'Catecholamine excess from a pheochromocytoma',
    ],
    answer: 0,
    explanation:
      'The stenosed renal artery delivers less flow and pressure to the glomerulus; the juxtaglomerular cells read "low volume", release renin, and the angiotensin II vasoconstriction plus aldosterone retention push the systemic pressure up — renovascular hypertension, the pressure the kidney "asks for" to re-perfuse itself.',
    lens: 'One clamped afferent arteriole\'s worth of physics, amplified into whole-body pressure by the RAAS feedback loop.',
  },
  {
    id: 'portal-cirrhosis',
    title: 'The night of the vomiting blood',
    system: 'digestive',
    presentation:
      'A 55-year-old with twenty-five years of alcohol presents after vomiting a cup of dark red blood. For a year his abdomen has been swelling, and spider naevi have been appearing across his chest.',
    findings:
      'BP 96/58 · HR 122 · ascites · spider naevi · caput medusae around the umbilicus · splenomegaly · low platelets.',
    localizationSid: 'hepatic-portal-vein',
    localizationWhy:
      'The cirrhotic liver scars shut around the portal vein — the portal pressure backs up through the porto-systemic anastomoses at the lower esophagus, which rupture and bleed.',
    circuitId: 'portal',
    traceNote:
      'Follow the portal detour: the gut\'s drainage cannot cross the scarred liver, so it detours through the esophageal and periumbilical veins — the varices and the caput medusae.',
    question: 'Why did the esophageal veins bleed?',
    options: [
      'Peptic ulcer erosion into a gastric artery',
      'Portal hypertension rerouting blood into fragile porto-systemic anastomoses',
      'Mallory-Weiss tear from retching',
    ],
    answer: 1,
    explanation:
      'The scarred liver resists the portal inflow; the pressure diverts the portal blood into the porto-systemic anastomoses (esophageal varices, caput medusae) — thin-walled veins forced to carry high pressure, until one tears.',
    lens: 'Two capillary beds in series became one resistor and a detour network — the varices are the hydraulic consequence.',
  },
  {
    id: 'leriche-occlusion',
    title: 'The thighs that cramped into silence',
    system: 'cardiovascular',
    presentation:
      'A 49-year-old heavy smoker, ten years of diabetes, cannot walk a block anymore — both calves clamp after fifty meters. Over the last month his legs have gone pale and cool, and now the feet burn at rest at night.',
    findings:
      'BP right arm 132/84 · femoral pulses absent bilaterally · calf muscles wasted · feet cool and pale, no ulcers yet · absent distal pulses.',
    localizationSid: 'aorta',
    localizationWhy:
      'Absent femoral pulses with arm pressure intact localize the block between the aorta and the groins — an aortoiliac occlusion: the distal aorta and both common iliacs, the classic Leriche territory.',
    circuitId: 'collateral-iliac',
    traceNote:
      'Follow the detour: with the aortoiliac segment blocked, blood reroutes through the mesenteric arcades — SMA to IMA, retrograde into the iliac system, out to the legs.',
    question: 'Why can he still walk fifty meters at all?',
    options: [
      'The femoral arteries carry enough flow despite the occlusion',
      'Collateral vessels — the mesenteric and internal-iliac arcades — carry partial detour flow to the legs',
      'The legs extract more oxygen from a normal blood supply',
    ],
    answer: 1,
    explanation:
      'Chronic occlusion let the body build its own bypass — the visceral arcades (SMA→IMA→internal iliac) deliver retrograde flow into the external iliacs: enough for rest, not for a working muscle, which is why claudication still clamps at fifty meters.',
    lens: 'The collateral network is a parallel hydraulic path — high resistance, low capacity: exactly the mismatch exercise exposes.',
  },
  {
    id: 'tamponade',
    title: 'The pressure that rose and silenced the heart',
    system: 'cardiovascular',
    presentation:
      'A 33-year-old woman, two weeks after a viral illness, arrives with two days of breathlessness and a fullness in her chest. This evening her voice has gone hollow, her neck veins are bulging, and she is cold and sweaty sitting upright.',
    findings:
      'BP 84/62 with a 16 mmHg inspiratory drop · HR 128 · JVP to the jaw, blunted waveforms · heart sounds distant · apex beat impalpable · chest X-ray: water-bottle heart.',
    localizationSid: 'pericardium',
    localizationWhy:
      'Distant heart sounds, rising venous pressure and a falling arterial pressure with an inspiratory drop — Beck\'s triad — localize the problem to the pericardium filling with fluid and squeezing the chambers from outside.',
    circuitId: 'pulmonary',
    traceNote:
      'Follow the pulmonary loop the tamponade strangles: the right heart fills against the pressurized pericardium, the pulmonary flow falls, and the left heart starves for preload.',
    question: 'Which mechanism explains the inspiratory arterial drop?',
    options: [
      'Excess pericardial fluid limits filling; the septum shifts and left-ventricular preload falls with every breath',
      'Pulmonary embolism worsens with inspiration',
      'Aortic regurgitation varies through the cycle',
    ],
    answer: 0,
    explanation:
      'The incompressible pericardial fluid fixes the total cardiac volume (the pericardial constraint); inspiration pulls blood into the right heart, shifting the septum left and cutting left-ventricular filling — the exaggerated pulsus paradoxus of tamponade.',
    lens: 'The fixed intrapericardial volume is the constraint equation — the chambers trade space; none can gain any.',
  },
]

/** The case's circuit, resolved against the live circuit library. */
export function circuitOfCase(c: ClinicalCase, circuits: Circuit[]): Circuit | null {
  return circuits.find((x) => x.id === c.circuitId) ?? null
}
