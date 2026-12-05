/**
 * circuits.ts — the curated "trace the circuit" study chains.
 *
 * The connection audit that seated the vessel-chain bridges produced a
 * measured adjacency map (tests/debug-conn-measure.spec.ts): every step
 * below walks that same verified anatomy — each stop is a structure the
 * atlas can focus, and each "where next?" question is answered by the
 * vessel the audit welded shut. The chains are the blood-path / lymph-path
 * quiz layer the final revision's measurements fell out for free.
 */

/** One stop on a traced circuit — the structure the flow arrives at. */
export interface CircuitStep {
  sid: string
  /** one-line narration for the stop (why the flow is here) */
  note: string
  /** wrong options offered beside the true next stop (the "where next?" quiz) */
  distractors: string[]
}

export interface Circuit {
  id: string
  title: string
  kind: 'arterial' | 'venous' | 'lymph' | 'portal' | 'pulmonary' | 'renal' | 'fetal' | 'collateral' | 'embolus'
  /** the noun the narration reads — "the blood" / "the lymph" */
  fluid: 'blood' | 'lymph'
  blurb: string
  steps: CircuitStep[]
}

/** The curated circuits. A circuit is offered on a view only when every
 *  one of its stops resolves to a structure the view carries, so the
 *  single-system pages trace the chains they can complete and the
 *  whole-body view carries all six. */
export const CIRCUITS: Circuit[] = [
  {
    id: 'systemic-head',
    title: 'Heart to head and back',
    kind: 'arterial',
    fluid: 'blood',
    blurb: 'The full head loop: left ventricle up the carotids to the brain, back down the jugulars into the vena cava.',
    steps: [
      { sid: 'left-ventricle', note: 'The left ventricle ejects oxygen-rich blood into the aorta at ~120 mmHg.', distractors: ['superior-vena-cava', 'common-iliac-artery'] },
      { sid: 'aorta', note: "The aorta's elastic recoil smooths the pulse into steady flow.", distractors: ['inferior-vena-cava', 'internal-jugular-vein'] },
      { sid: 'common-carotid-artery', note: 'Each common carotid climbs the neck in the carotid sheath, dividing at the thyroid cartilage.', distractors: ['subclavian-artery', 'internal-jugular-vein'] },
      { sid: 'circle-of-willis', note: "The carotids and vertebrals anastomose into the circle of Willis — the brain's safety net.", distractors: ['dural-venous-sinuses', 'aorta'] },
      { sid: 'dural-venous-sinuses', note: "Cerebral capillaries collect into valveless dural sinuses — the brain's venous lakes.", distractors: ['circle-of-willis', 'brachiocephalic-veins'] },
      { sid: 'internal-jugular-vein', note: 'The internal jugular veins leave the skull and descend the carotid sheath — the JVP column.', distractors: ['common-carotid-artery', 'great-saphenous-vein'] },
      { sid: 'brachiocephalic-veins', note: 'Behind the sternoclavicular joints the jugular and subclavian flows unite; the left vein crosses the midline.', distractors: ['superior-vena-cava', 'internal-jugular-vein'] },
      { sid: 'superior-vena-cava', note: 'The superior vena cava delivers the head-and-arm return into the right atrium.', distractors: ['inferior-vena-cava', 'aorta'] },
      { sid: 'right-atrium', note: 'The right atrium receives it — the venous side of the double pump.', distractors: [] },
    ],
  },
  {
    id: 'systemic-arm',
    title: 'Heart to hand and back',
    kind: 'arterial',
    fluid: 'blood',
    blurb: 'The arm loop: aorta to subclavian, axillary, brachial and radial — then the superficial return into the vena cava.',
    steps: [
      { sid: 'left-ventricle', note: 'The left ventricle drives the arterial tree.', distractors: ['right-atrium', 'brachial-artery'] },
      { sid: 'aorta', note: 'The aortic arch gives the arm its supply from the subclavian branches.', distractors: ['superior-vena-cava', 'radial-artery'] },
      { sid: 'subclavian-artery', note: 'The subclavian runs to the first rib — where it becomes the axillary artery.', distractors: ['common-carotid-artery', 'subclavian-vein'] },
      { sid: 'axillary-artery', note: 'The axillary crosses the armpit in its three parts, wrapped by the brachial plexus.', distractors: ['brachial-artery', 'subclavian-artery'] },
      { sid: 'brachial-artery', note: "The brachial descends the medial arm — the blood-pressure cuff's target.", distractors: ['axillary-artery', 'superficial-arm-veins'] },
      { sid: 'radial-artery', note: 'At the elbow the brachial divides; the radial runs to the wrist pulse.', distractors: ['brachial-artery', 'ulnar-artery'] },
      { sid: 'capillaries', note: "The hand's capillary beds exchange oxygen for carbon dioxide.", distractors: ['radial-artery', 'superficial-arm-veins'] },
      { sid: 'superficial-arm-veins', note: 'Superficial veins — cephalic and basilic — collect the venous blood of the arm.', distractors: ['brachial-artery', 'subclavian-vein'] },
      { sid: 'subclavian-vein', note: 'The axillary vein becomes the subclavian at the first rib — the central-line route.', distractors: ['superior-vena-cava', 'superficial-arm-veins'] },
      { sid: 'brachiocephalic-veins', note: 'The brachiocephalic union: jugular plus subclavian flows into the vena cava.', distractors: ['internal-jugular-vein', 'superior-vena-cava'] },
      { sid: 'superior-vena-cava', note: 'The SVC empties into the right atrium — the loop closes.', distractors: ['inferior-vena-cava', 'brachiocephalic-veins'] },
      { sid: 'right-atrium', note: 'Back at the heart — the systemic loop is complete.', distractors: [] },
    ],
  },
  {
    id: 'systemic-leg',
    title: 'Heart to foot and back',
    kind: 'arterial',
    fluid: 'blood',
    blurb: 'The leg loop: aorta to the iliac chain, femoral, popliteal and tibial — then the saphenous return to the cava.',
    steps: [
      { sid: 'left-ventricle', note: 'The left ventricle pumps into the aorta.', distractors: ['right-atrium', 'femoral-artery'] },
      { sid: 'aorta', note: 'The descending aorta runs to the front of L4 — the bifurcation.', distractors: ['inferior-vena-cava', 'popliteal-artery'] },
      { sid: 'common-iliac-artery', note: 'The paired common iliacs diverge from the bifurcation toward the pelvis.', distractors: ['femoral-artery', 'external-iliac-artery'] },
      { sid: 'external-iliac-artery', note: 'The external iliac runs the pelvic brim and passes under the inguinal ligament.', distractors: ['common-iliac-artery', 'femoral-artery'] },
      { sid: 'femoral-artery', note: "Now the femoral — the groin's palpable pulse and the catheter's entry.", distractors: ['external-iliac-artery', 'great-saphenous-vein'] },
      { sid: 'popliteal-artery', note: 'Through the adductor hiatus the femoral becomes the popliteal behind the knee.', distractors: ['tibial-artery', 'femoral-artery'] },
      { sid: 'tibial-artery', note: 'The popliteal divides — the tibials run to the arch of the foot.', distractors: ['popliteal-artery', 'femoral-vein'] },
      { sid: 'capillaries', note: "The leg's muscles trade their metabolites at the capillary beds.", distractors: ['tibial-artery', 'femoral-vein'] },
      { sid: 'great-saphenous-vein', note: 'The longest vein in the body collects the superficial return up the medial leg.', distractors: ['femoral-vein', 'tibial-artery'] },
      { sid: 'femoral-vein', note: 'The saphenous joins the femoral vein in the groin — the deep return begins.', distractors: ['great-saphenous-vein', 'inferior-vena-cava'] },
      { sid: 'inferior-vena-cava', note: "The iliac veins unite into the IVC — the abdomen's great collector.", distractors: ['superior-vena-cava', 'femoral-vein'] },
      { sid: 'right-atrium', note: "The IVC delivers the leg's return into the right atrium — loop closed.", distractors: [] },
    ],
  },
  {
    id: 'pulmonary',
    title: 'The pulmonary loop',
    kind: 'pulmonary',
    fluid: 'blood',
    blurb: 'The short loop: right heart to the lungs for oxygen, back to the left heart — the only arteries carrying deoxygenated blood.',
    steps: [
      { sid: 'right-atrium', note: 'Venous blood pools in the right atrium.', distractors: ['left-ventricle', 'pulmonary-trunk'] },
      { sid: 'right-ventricle', note: 'The right ventricle pumps the same volume at a fifth of the pressure.', distractors: ['left-ventricle', 'lungs'] },
      { sid: 'pulmonary-trunk', note: 'The pulmonary trunk carries deoxygenated blood toward the lungs.', distractors: ['aorta', 'lungs'] },
      { sid: 'lungs', note: 'The pulmonary capillary bed wraps every alveolus — gas exchange happens here.', distractors: ['pulmonary-trunk', 'left-atrium'] },
      { sid: 'pulmonary-veins', note: 'Four pulmonary veins return the bright-red blood — veins carrying oxygenated blood.', distractors: ['pulmonary-trunk', 'left-atrium'] },
      { sid: 'left-atrium', note: 'The left atrium receives the oxygenated inflow.', distractors: ['right-atrium', 'lungs'] },
      { sid: 'left-ventricle', note: "The left ventricle — the double pump's systemic side — the full circle restarts.", distractors: [] },
    ],
  },
  {
    id: 'portal',
    title: 'The portal detour',
    kind: 'portal',
    fluid: 'blood',
    blurb: "The gut's special route: capillaries to the portal vein, through the liver, then on to the cava.",
    steps: [
      { sid: 'small-intestine', note: "The absorbed nutrients enter the gut's capillary beds.", distractors: ['stomach', 'hepatic-portal-vein'] },
      { sid: 'hepatic-portal-vein', note: "The portal vein collects the gut's drainage — two capillary beds in series.", distractors: ['inferior-vena-cava', 'liver'] },
      { sid: 'liver', note: 'The liver processes every absorbed molecule before the blood continues.', distractors: ['hepatic-portal-vein', 'inferior-vena-cava'] },
      { sid: 'inferior-vena-cava', note: 'The hepatic veins drain into the IVC — the detour rejoins the highway.', distractors: ['superior-vena-cava', 'liver'] },
      { sid: 'right-atrium', note: 'The processed blood reaches the right atrium with everything accounted for.', distractors: [] },
    ],
  },
  {
    id: 'lymph-circuit',
    title: 'The lymphatic drain',
    kind: 'lymph',
    fluid: 'lymph',
    blurb: 'The lymph route: capillaries to nodes, the cisterna chyli, up the thoracic duct — and back into the bloodstream at the venous angle.',
    steps: [
      { sid: 'lymphatic-capillaries', note: 'Interstitial fluid drains into blind-ended lymphatic capillaries.', distractors: ['lymphatic-vessels', 'lymph-nodes'] },
      { sid: 'lymphatic-vessels', note: 'Valved vessels march the lymph onward — no pump but the muscles around them.', distractors: ['lymphatic-capillaries', 'thoracic-duct'] },
      { sid: 'lymph-nodes', note: 'The inguinal, axillary and cervical stations filter everything that passes.', distractors: ['lymphatic-vessels', 'cisterna-chyli'] },
      { sid: 'cisterna-chyli', note: 'The intestinal and lumbar trunks pool in the cisterna chyli at L1-L2.', distractors: ['thoracic-duct', 'lymph-nodes'] },
      { sid: 'thoracic-duct', note: 'The thoracic duct ascends the right of the spine, arching left at the neck.', distractors: ['cisterna-chyli', 'subclavian-vein'] },
      { sid: 'subclavian-vein', note: 'The duct drains into the LEFT venous angle — the jugular-subclavian junction.', distractors: ['thoracic-duct', 'brachiocephalic-veins'] },
      { sid: 'brachiocephalic-veins', note: 'The lymph rejoins the blood — the two circulations meet.', distractors: ['subclavian-vein', 'superior-vena-cava'] },
      { sid: 'superior-vena-cava', note: 'Into the vena cava — lymph returns to blood within minutes of leaving it.', distractors: ['brachiocephalic-veins', 'inferior-vena-cava'] },
      { sid: 'right-atrium', note: "The right atrium closes the lymph's long journey — from tissue space back to blood.", distractors: [] },
    ],
  },
  {
    id: 'coronary',
    title: "The heart's own blood supply",
    kind: 'arterial',
    fluid: 'blood',
    blurb: 'The heart feeds itself first: the coronaries branch off the aortic root, and the cardiac veins return through the coronary sinus.',
    steps: [
      { sid: 'left-ventricle', note: 'The left ventricle fills the aortic root under systolic pressure.', distractors: ['right-atrium', 'coronary-arteries'] },
      { sid: 'aorta', note: 'The aortic valve is open — the coronary ostia sit just above it, filling during DIASTOLE, not systole.', distractors: ['left-ventricle', 'coronary-sinus'] },
      { sid: 'coronary-arteries', note: 'The left and right coronary arteries branch from the aortic root — the heart claims its share before anyone else.', distractors: ['aorta', 'myocardium'] },
      { sid: 'myocardium', note: 'The capillary beds of the working muscle — the demand that doubles with exercise.', distractors: ['coronary-arteries', 'coronary-sinus'] },
      { sid: 'coronary-sinus', note: 'The deoxygenated coronary blood collects in the coronary sinus in the AV groove.', distractors: ['myocardium', 'right-atrium'] },
      { sid: 'right-atrium', note: 'The coronary sinus opens into the right atrium — the heart is paid back in full.', distractors: [] },
    ],
  },
  {
    id: 'renal',
    title: 'The kidney loop',
    kind: 'renal',
    fluid: 'blood',
    blurb: 'The most-visited organ: aorta to the renal artery, through the glomerular filter, and straight back up the renal vein.',
    steps: [
      { sid: 'left-ventricle', note: 'The left ventricle sends a fifth of its output toward the kidneys.', distractors: ['right-atrium', 'renal-artery'] },
      { sid: 'aorta', note: 'The renal arteries branch from the aorta just below the superior mesenteric.', distractors: ['renal-vein', 'inferior-vena-cava'] },
      { sid: 'renal-artery', note: 'The renal artery enters the hilum — wide, straight, high-flow by design.', distractors: ['aorta', 'afferent-arteriole'] },
      { sid: 'afferent-arteriole', note: 'Each afferent arteriole feeds one glomerulus — pressure is the filter.', distractors: ['renal-artery', 'glomerulus'] },
      { sid: 'glomerulus', note: 'The glomerulus filters ~20% of plasma into the nephron — no red cells follow.', distractors: ['afferent-arteriole', 'nephron'] },
      { sid: 'nephron', note: 'The tubule reclaims what the body needs — the filtrate becomes urine.', distractors: ['glomerulus', 'renal-vein'] },
      { sid: 'renal-vein', note: 'The filtered blood leaves by the renal vein, level with its artery.', distractors: ['nephron', 'inferior-vena-cava'] },
      { sid: 'inferior-vena-cava', note: 'The renal veins join the IVC — the shortest return trip in the body.', distractors: ['renal-vein', 'superior-vena-cava'] },
      { sid: 'right-atrium', note: 'Back at the right atrium — the kidney loop closes.', distractors: [] },
    ],
  },
  {
    id: 'fetal-left',
    title: 'The fetal route — the left-heart path',
    kind: 'fetal',
    fluid: 'blood',
    blurb: 'Before the first breath: the placenta to the umbilical vein, through the ductus venosus, and across the foramen ovale to the left heart.',
    steps: [
      { sid: 'placenta', note: 'The placenta is the fetal lungs and gut — oxygen and nutrients arrive here.', distractors: ['umbilical-vein', 'ductus-venosus'] },
      { sid: 'umbilical-vein', note: 'The single umbilical vein carries the oxygenated blood toward the liver.', distractors: ['placenta', 'ductus-venosus'] },
      { sid: 'ductus-venosus', note: 'The ductus venosus lets most of it bypass the liver entirely.', distractors: ['umbilical-vein', 'inferior-vena-cava'] },
      { sid: 'inferior-vena-cava', note: 'The IVC delivers the placental blood to the right atrium.', distractors: ['ductus-venosus', 'right-atrium'] },
      { sid: 'right-atrium', note: 'In the right atrium the streams mix — this blood is the richest in the body.', distractors: ['inferior-vena-cava', 'foramen-ovale'] },
      { sid: 'foramen-ovale', note: 'The foramen ovale — the flap valve that shoots IVC blood straight to the left atrium.', distractors: ['right-atrium', 'left-atrium'] },
      { sid: 'left-atrium', note: 'The left atrium receives it — no pulmonary return to compete with yet.', distractors: ['foramen-ovale', 'left-ventricle'] },
      { sid: 'left-ventricle', note: 'The left ventricle pumps to the brain and heart first — the best blood goes to the best organs.', distractors: ['left-atrium', 'aorta'] },
      { sid: 'aorta', note: 'The ascending aorta feeds the head; the descending flow returns to the placenta.', distractors: ['left-ventricle', 'umbilical-arteries'] },
      { sid: 'umbilical-arteries', note: 'The two umbilical arteries carry the spent blood back to the placenta.', distractors: ['aorta', 'placenta'] },
      { sid: 'placenta', note: 'Back at the placenta — the circle resets with the mother.', distractors: [] },
    ],
  },
  {
    id: 'fetal-shunt',
    title: 'The fetal shunt — bypassing the lungs',
    kind: 'fetal',
    fluid: 'blood',
    blurb: 'The lungs are out of circuit: the right ventricle ejects into the pulmonary trunk, and the ductus arteriosus dumps it straight into the aorta.',
    steps: [
      { sid: 'right-atrium', note: 'The share of blood that stayed right-sided enters the right ventricle.', distractors: ['foramen-ovale', 'right-ventricle'] },
      { sid: 'right-ventricle', note: 'The right ventricle pumps toward the lungs — mostly a detour today.', distractors: ['right-atrium', 'pulmonary-trunk'] },
      { sid: 'pulmonary-trunk', note: 'The pulmonary trunk — high-resistance, collapsed lungs beyond it.', distractors: ['right-ventricle', 'ductus-arteriosus'] },
      { sid: 'ductus-arteriosus', note: 'The ductus arteriosus joins the pulmonary trunk to the descending aorta — the slide past the lungs.', distractors: ['pulmonary-trunk', 'aorta'] },
      { sid: 'aorta', note: 'The descending aorta carries the mixed blood toward the body and the umbilical arteries.', distractors: ['ductus-arteriosus', 'umbilical-arteries'] },
      { sid: 'umbilical-arteries', note: 'Back out through the umbilical arteries — to the placenta for oxygen.', distractors: ['aorta', 'placenta'] },
    ],
  },
  {
    id: 'embolus-dvt',
    title: 'The embolus path — a clot travels',
    kind: 'embolus',
    fluid: 'blood',
    blurb: "The wrong-way trace: a deep-vein thrombosis rides the return current — femoral vein, IVC, right heart, pulmonary trunk — until it lodges in the lungs.",
    steps: [
      { sid: 'femoral-vein', note: 'A thrombus forms in a calf or femoral deep vein — the clot grows on the valves.', distractors: ['great-saphenous-vein', 'inferior-vena-cava'] },
      { sid: 'inferior-vena-cava', note: 'A piece breaks free — the embolus rides the IVC upward with the returning blood.', distractors: ['femoral-vein', 'right-atrium'] },
      { sid: 'right-atrium', note: 'Through the right atrium — valves cannot stop it now.', distractors: ['inferior-vena-cava', 'right-ventricle'] },
      { sid: 'right-ventricle', note: 'The right ventricle ejects it toward the lungs.', distractors: ['right-atrium', 'pulmonary-trunk'] },
      { sid: 'pulmonary-trunk', note: 'The pulmonary trunk splits — the clot follows the wider branch.', distractors: ['right-ventricle', 'pulmonary-arteries'] },
      { sid: 'pulmonary-arteries', note: 'The embolus narrows the pulmonary artery tree — until it wedges.', distractors: ['pulmonary-trunk', 'pulmonary-capillaries'] },
      { sid: 'pulmonary-capillaries', note: 'It lodges in the pulmonary capillary bed — a pulmonary embolism: dead lung space, a falling oxygen saturation.', distractors: [] },
    ],
  },
  {
    id: 'collateral-iliac',
    title: 'The collateral detour — a blocked aorta',
    kind: 'collateral',
    fluid: 'blood',
    blurb: "Leriche's lesson: when the aortoiliac segment blocks, the gut's own mesenteric arc reroutes blood down to the legs.",
    steps: [
      { sid: 'aorta', note: 'The distal aorta narrows to occlusion — the direct route to the legs is gone.', distractors: ['superior-mesenteric-artery', 'common-iliac-artery'] },
      { sid: 'superior-mesenteric-artery', note: 'The collateral hunt begins: the SMA still flows freely to the midgut.', distractors: ['aorta', 'inferior-mesenteric-artery'] },
      { sid: 'inferior-mesenteric-artery', note: 'The IMA — its pressure falls until flow reverses into its own arcades.', distractors: ['superior-mesenteric-artery', 'common-iliac-artery'] },
      { sid: 'common-iliac-artery', note: 'The rectal and marginal arcades carry the detour into the iliac system — retrograde flow into the hypogastric, then out to the legs.', distractors: ['inferior-mesenteric-artery', 'external-iliac-artery'] },
      { sid: 'external-iliac-artery', note: 'The external iliac — fed backwards — delivers to the femoral system again.', distractors: ['common-iliac-artery', 'femoral-artery'] },
      { sid: 'femoral-artery', note: 'The femoral pulse returns, weaker and late: the body found its own bypass.', distractors: [] },
    ],
  },
]

/** Circuits whose every stop resolves in the given structure list. */
export function circuitsAvailableIn(structures: { id: string }[]): Circuit[] {
  if (structures.length === 0) return []
  const ids = new Set(structures.map((s) => s.id))
  return CIRCUITS.filter((c) => c.steps.every((st) => ids.has(st.sid)))
}

/** The kind badge a circuit carries (label key + colour class). */
export const CIRCUIT_KIND_META: Record<Circuit['kind'], { labelKey: string; className: string }> = {
  arterial: { labelKey: 'atlas.circuitKindArterial', className: 'bg-primary-soft text-primary' },
  venous: { labelKey: 'atlas.circuitKindVenous', className: 'bg-accent-soft text-accent' },
  lymph: { labelKey: 'atlas.circuitKindLymph', className: 'bg-amber-soft text-amber' },
  portal: { labelKey: 'atlas.circuitKindPortal', className: 'bg-accent-soft text-accent' },
  pulmonary: { labelKey: 'atlas.circuitKindPulmonary', className: 'bg-primary-soft text-primary' },
  renal: { labelKey: 'atlas.circuitKindRenal', className: 'bg-primary-soft text-primary' },
  fetal: { labelKey: 'atlas.circuitKindFetal', className: 'bg-accent-soft text-accent' },
  collateral: { labelKey: 'atlas.circuitKindCollateral', className: 'bg-amber-soft text-amber' },
  embolus: { labelKey: 'atlas.circuitKindEmbolus', className: 'bg-danger-soft text-danger' },
}
