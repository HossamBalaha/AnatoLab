import * as THREE from 'three'

/**
 * AnatoLab body space.
 * Units: "phantom units" — the same 200 x 460 frame as the 2D diagrams.
 * +x = patient LEFT (viewer right from the front), +y up (0 = soles, 460 = crown),
 * +z = patient front (face/chest side).
 * 3D landmarks are the 2D landmark table lifted into z; every muscle capsule,
 * vessel tube and organ blob is placed from these so 2D and 3D always agree.
 */
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** 2D->3D lift: y flips, phantom center line stays x=0. */
export const lift2d = (x: number, y2d: number, z = 0) => V(x, 460 - y2d, z)

export const LM3 = {
  // CROWN-ALIGN: the landmark now matches the MEASURED skin shell — the
  // head blob's crown control point tops at y≈452 (hair strands 451.2),
  // so 452 is the honest body top; the old 445 sat 7 units INSIDE the head.
  crown: V(0, 452, 0),
  headC: V(0, 426, 0),
  eye: (s: number) => V(s * 7, 423, 27),
  earMastoid: (s: number) => V(s * 16, 410, 4),
  mouth: V(0, 411, 30),
  jawAngle: (s: number) => V(s * 19, 398, 21),
  chin: V(0, 396, 30),
  neckC: V(0, 390, 8),
  thyroid: V(0, 396, 24),
  sternalNotch: V(0, 396, 24),
  manubrium: V(0, 378, 27),
  xiphoid: V(0, 346, 27),
  nippleLine: V(0, 370, 28),
  sternumMid: V(0, 362, 27),
  acromion: (s: number) => V(s * 46, 388, 2),
  coracoid: (s: number) => V(s * 26, 386, 16),
  glenoid: (s: number) => V(s * 40, 380, -4),
  deltoidTub: (s: number) => V(s * 47, 348, 2),
  elbowLat: (s: number) => V(s * 47, 318, 4),
  elbowMed: (s: number) => V(s * 40, 318, 4),
  wrist: (s: number) => V(s * 44, 258, 6),
  palmC: (s: number) => V(s * 46, 238, 8),
  fingertip: (s: number) => V(s * 46, 210, 10),
  spine: [
    // C1/C7 z pulled FORWARD (NECK-OVAL): the cervical column rode at z
    // -18..-22 behind the shell's new neck oval (back ≈ -18 at those
    // heights) — every cervical vertebra's spinous process and the cord's
    // top hung outside the skin at the back of the neck.
    V(0, 392, -15), // C1
    V(0, 384, -12), // C7
    V(0, 330, -24), // T4
    V(0, 280, -24), // T8
    V(0, 250, -20), // T12
    V(0, 226, -20), // L1
    V(0, 196, -22), // L5
  ],
  sacrumTop: V(0, 188, -20),
  coccyxTip: V(0, 168, -16),
  ribTop: (s: number) => V(s * 20, 384, 14),
  ribMid: (s: number) => V(s * 44, 340, 12),
  ribLow: (s: number) => V(s * 40, 300, 12),
  costalFront: (s: number) => V(s * 12, 356, 30),
  navel: V(0, 258, 30),
  asis: (s: number) => V(s * 20, 246, 22),
  pubis: V(0, 226, 24),
  ischial: (s: number) => V(s * 14, 216, -8),
  greaterTroch: (s: number) => V(s * 26, 232, -2),
  hipJoint: (s: number) => V(s * 19, 236, 0),
  kneeC: (s: number) => V(s * 18, 132, 8),
  patella: (s: number) => V(s * 18, 130, 16),
  tibTub: (s: number) => V(s * 18, 124, 14),
  ankle: (s: number) => V(s * 17, 48, 6),
  heel: (s: number) => V(s * 17, 44, -12),
  toeTip: (s: number) => V(s * 16, 44, 26),
  shoulderGirdle: (s: number) => V(s * 38, 386, 0),
  armpit: (s: number) => V(s * 38, 372, 8),
  iliacCrest: (s: number) => V(s * 34, 258, 14),
  heartC: V(6, 344, 20),
  heartApex: V(14, 330, 18),
  lungHilum: (s: number) => V(s * 12, 352, 6),
  lungApex: (s: number) => V(s * 22, 388, 6),
  lungBase: (s: number) => V(s * 20, 306, 4),
  diaphragmDome: V(0, 316, 16),
  tracheaC: V(0, 376, 20),
  bronchus: (s: number) => V(s * 12, 356, 8),
  liverC: V(-34, 330, 16),
  stomachC: V(18, 330, 22),
  spleenC: V(40, 330, 10),
  pancreasC: V(6, 322, 12),
  gallbladder: V(-24, 322, 20),
  esophT: V(0, 384, 14),
  esophHiatus: V(0, 312, 12),
  duodenum: V(8, 300, 20),
  colonAsc: V(-36, 296, 18),
  colonDesc: V(38, 296, 18),
  colonTrans: V(0, 312, 24),
  sigmoid: V(20, 250, 18),
  rectumC: V(0, 230, 12),
  anus: V(0, 214, 16),
  smallBowelC: V(2, 280, 22),
  appendixC: V(-34, 288, 20),
  kidney: (s: number) => V(s * 14, 282, -14),
  adrenal: (s: number) => V(s * 15, 296, -12),
  ureterTop: (s: number) => V(s * 13, 276, -10),
  ureterIn: (s: number) => V(s * 7, 236, 6),
  bladderC: V(0, 224, 16),
  urethraTop: V(0, 216, 18),
  urethraOut: V(0, 202, 20),
  testis: (s: number) => V(s * 8, 190, 22),
  epididymis: (s: number) => V(s * 11, 192, 24),
  prostateC: V(0, 212, 18),
  ovary: (s: number) => V(s * 22, 236, 16),
  tubeFimbriae: (s: number) => V(s * 26, 240, 18),
  tubeUterine: (s: number) => V(s * 10, 244, 18),
  uterusFundus: V(0, 250, 20),
  uterusCervix: V(0, 226, 18),
  vaginaC: V(0, 210, 20),
  thymusC: V(0, 372, 20),
  tonsil: (s: number) => V(s * 6, 402, 26),
  pituitary: V(0, 418, 6),
  pineal: V(0, 424, -2),
  thyroidC: V(0, 394, 24),
  parathyroid: (s: number) => V(s * 8, 396, 20),
  brainC: V(0, 424, 0),
  cerebellumC: V(0, 404, -22),
  brainstemC: V(0, 400, -6),
  thalamusC: V(0, 424, 8),
  hypothalamusC: V(0, 416, 10),
  cordLumbar: V(0, 226, -20),
  caudaEnd: V(0, 192, -18),
  sciaticHip: (s: number) => V(s * 12, 232, -18),
  sciaticKnee: (s: number) => V(s * 19, 132, -14),
  femoralGroin: (s: number) => V(s * 13, 246, 20),
  femoralKnee: (s: number) => V(s * 17, 136, 16),
  phrenicRoot: (s: number) => V(s * 6, 380, 10),
  vagusNeck: (s: number) => V(s * 10, 396, 16),
  brachialRoot: (s: number) => V(s * 30, 384, 8),
  medianWrist: (s: number) => V(s * 44, 260, 8),
  ulnarElbow: (s: number) => V(s * 41, 320, 6),
  radialSpiral: (s: number) => V(s * 48, 330, -2),
  intercostal: (s: number, y: number) => V(s * 30, y, 18),
  sympChain: (s: number, y: number) => V(s * 8, y, -18),
  innerEar: (s: number) => V(s * 24, 414, 2),
  // vascular anchors — the descending aorta rides the patient's LEFT of the
  // vertebral column (+x) and the IVC the patient's RIGHT (−x).
  aorticRoot: V(4, 348, 18),
  aorticArch: V(0, 372, 4),
  aorticDescT4: V(4, 330, -4),
  aorticBifurcation: V(0, 240, -6),
  carotidNeck: (s: number) => V(s * 10, 398, 18),
  carotidBase: (s: number) => V(s * 12, 378, 14),
  subclavianA: (s: number) => V(s * 30, 382, 10),
  brachialUpper: (s: number) => V(s * 45, 360, 6),
  radialWrist: (s: number) => V(s * 46, 260, 10),
  ulnarWrist: (s: number) => V(s * 42, 260, 8),
  femoralA: (s: number) => V(s * 14, 244, 18),
  femoralKneeA: (s: number) => V(s * 17, 134, 10),
  tibialAnkle: (s: number) => V(s * 16, 52, -4),
  ijvSkull: (s: number) => V(s * 12, 404, 16),
  subclavianV: (s: number) => V(s * 30, 378, 12),
  svcTop: V(-10, 380, 14),
  ivcBottom: V(-8, 244, -6),
  hepaticPortal: V(-16, 310, 18),
  renalA: (s: number) => V(s * 13, 284, -10),
  cephalicShoulder: (s: number) => V(s * 49, 376, 8),
  basilicElbow: (s: number) => V(s * 42, 318, 10),
  saphenousAnkle: (s: number) => V(s * 14, 50, 12),
  saphenousGroin: (s: number) => V(s * 13, 246, 16),
  // lymph anchors
  splenicHilum: V(38, 332, 10),
  thoracicDuctBottom: V(-6, 240, -16),
  thoracicDuctTop: V(-10, 380, -12),
  lymphCervical: (s: number) => V(s * 12, 396, 18),
  lymphAxillary: (s: number) => V(s * 40, 376, 10),
  lymphInguinal: (s: number) => V(s * 16, 248, 18),
} as const

export const S = (fn: (s: number) => THREE.Vector3) => [fn(-1), fn(1)] as const

/** Catmull-Rom spline through points (helper shared by tubes). */
export function curveThrough(pts: THREE.Vector3[]): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.4)
}
