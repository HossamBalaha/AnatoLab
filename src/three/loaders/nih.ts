import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js"
import { tissueMaterial, type TissueKey } from "../materials"
import { finishScene, part, type BuiltScene } from "../builders/base"
import { canonicalLayerOf } from "../layers"
import type { Part } from "../toolkit"

/**
 * nih.ts — the NIH 3D / Human Reference Atlas model-source library,
 * downloaded ON THE RUN.
 *
 * NIH 3D (3d.nih.gov) serves its files without CORS headers, so the browser
 * cannot fetch them cross-origin. The SAME models are published by the HRA
 * 3D Reference Object Library on its canonical GitHub host
 * (raw.githubusercontent.com, `Access-Control-Allow-Origin: *`), which the
 * NIH 3D HRA collection mirrors entry-for-entry — so the app streams every
 * specimen from there at RUNTIME and stores NOTHING in the repo:
 *
 *  - the whole-body defaults the atlas opens on (3d.nih.gov entries
 *    3DPX-021022 "Body, Male" and 3DPX-020992 "Body, Female" — the HRA
 *    Visible Human reference bodies, CC-BY);
 *  - the per-organ reference specimens for the male and female body
 *    (the https://3d.nih.gov/collections/hra catalog).
 *
 * Downloads go through the Cache API, so a specimen is fetched from the
 * network ONCE per browser and every later visit loads instantly. Every
 * specimen mesh becomes a pickable structure carrying the atlas tissue
 * material, so themes, the colorblind palette, organ opacity, the
 * cross-section plane and the body-layer chips all keep working.
 */

/** The delivery host — CORS-enabled, mirrors the NIH 3D HRA collection. */
const HRA_BASE = "https://raw.githubusercontent.com/hubmapconsortium/ccf-3d-reference-object-library/main"

/** The NIH 3D collection page every specimen cites as its reference source. */
const NIH_HRA_COLLECTION = "https://3d.nih.gov/collections/hra"

export interface NihAttachment {
  /** the structure id the attachment registers under (single-sid attachments) */
  sid: string
  /** the runtime download url */
  url: string
  bytes: number
  tissue: TissueKey
  /** when true the attachment's meshes register through the whole-body node
   *  → structure mapping (NODE_SID_MAP + inheritance), so multi-organ sets
   *  like the vertebrae column land on their own per-bone structures */
  mapNodes?: boolean
}

export interface NihModelMeta {
  /** the catalog id — the NIH entry id for the whole bodies, an hra- slug for organs */
  id: string
  /** the 3d.nih.gov entry id when the model has a dedicated NIH page */
  nihId?: string
  title: string
  license: string
  /** the runtime download url (CORS-enabled HRA library host) */
  url: string
  bytes: number
  /** the dominant tissue for single-organ specimens */
  tissue: TissueKey
  /** the switcher group — "Whole body" or an anatomical system name */
  group: string
  /** which body the specimen belongs to (organs are sex-specific) */
  sex?: "male" | "female"
  /** whole-body scenes get node-level structure mapping; organs are one part */
  role: "body" | "organ"
  note: string
  /** extra organs fetched and merged into a whole-body scene */
  attach?: NihAttachment[]
}

export interface NihManifest {
  source: string
  models: NihModelMeta[]
}

/** The female reproductive set merged into the female body at runtime. */
const FEMALE_ATTACHMENTS: NihAttachment[] = [
  { sid: "uterus", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Uterus.glb`, bytes: 909772, tissue: "organ" },
  { sid: "ovaries", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Ovary_L.glb`, bytes: 8984, tissue: "gland" },
  { sid: "ovaries", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Ovary_R.glb`, bytes: 8744, tissue: "gland" },
  { sid: "fallopian-tubes", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Fallopian_Tube_L.glb`, bytes: 336676, tissue: "soft" },
  { sid: "fallopian-tubes", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Fallopian_Tube_R.glb`, bytes: 327448, tissue: "soft" },
  { sid: "vagina", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Vagina.glb`, bytes: 231392, tissue: "soft" },
  // ——— the organ-system completion: the United body ships only the colon,
  // kidneys, heart+vasculature, brain, skin, larynx/lungs, spleen, thymus,
  // lymph node and the bony pelvis — these sets complete her digestive,
  // urinary, nervous, visual and axial skeleton systems at runtime (the
  // stomach and esophagus are not yet published in the HRA library) ———
  { sid: "liver", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Liver.glb`, bytes: 1738032, tissue: "liver", mapNodes: true },
  { sid: "gallbladder", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Gallbladder.glb`, bytes: 44596, tissue: "organ", mapNodes: true },
  { sid: "bile-duct", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Biliary_Tree.glb`, bytes: 206340, tissue: "organ", mapNodes: true },
  { sid: "pancreas", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Pancreas.glb`, bytes: 216380, tissue: "gland", mapNodes: true },
  { sid: "small-intestine", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Small_Intestine.glb`, bytes: 856388, tissue: "organ", mapNodes: true },
  { sid: "urinary-bladder", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Urinary_Bladder.glb`, bytes: 765100, tissue: "organ", mapNodes: true },
  { sid: "spinal-cord", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Spinal_Cord.glb`, bytes: 7656588, tissue: "nerve", mapNodes: true },
  { sid: "vertebrae", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Vertebrae.glb`, bytes: 7700856, tissue: "bone", mapNodes: true },
  { sid: "eye", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Eye_L.glb`, bytes: 9610916, tissue: "organ", mapNodes: true },
  { sid: "eye", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Eye_R.glb`, bytes: 9511360, tissue: "organ", mapNodes: true },
  { sid: "uterus", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Ligaments_Uterus_Ovaries.glb`, bytes: 1395596, tissue: "soft", mapNodes: true },
]

/** The male reproductive + organ-system completion merged into the male
 *  body at runtime (same completion set as the female body, plus the
 *  urethra the female library does not publish separately — the HRA library
 *  publishes no testes/epididymis/vas-deferens GLBs, so the prostate is the
 *  whole male reproductive set it carries; the eyes and the biliary tree
 *  complete the visual and digestive systems). */
const MALE_ATTACHMENTS: NihAttachment[] = [
  { sid: "prostate", url: `${HRA_BASE}/VH_Male/v1.1.1/VH_M_Prostate.glb`, bytes: 4085988, tissue: "gland" },
  { sid: "liver", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Liver.glb`, bytes: 1135892, tissue: "liver", mapNodes: true },
  { sid: "gallbladder", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Gallbladder.glb`, bytes: 64152, tissue: "organ", mapNodes: true },
  { sid: "bile-duct", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Biliary_Tree.glb`, bytes: 575152, tissue: "organ", mapNodes: true },
  { sid: "pancreas", url: `${HRA_BASE}/VH_Male/v1.1.1/VH_M_Pancreas.glb`, bytes: 265276, tissue: "gland", mapNodes: true },
  { sid: "small-intestine", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Small_Intestine.glb`, bytes: 618560, tissue: "organ", mapNodes: true },
  { sid: "urinary-bladder", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Urinary_Bladder.glb`, bytes: 198936, tissue: "organ", mapNodes: true },
  { sid: "urethra", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Urethra.glb`, bytes: 176688, tissue: "organ", mapNodes: true },
  { sid: "spinal-cord", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Spinal_Cord.glb`, bytes: 489992, tissue: "nerve", mapNodes: true },
  { sid: "vertebrae", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Vertebrae.glb`, bytes: 12578172, tissue: "bone", mapNodes: true },
  { sid: "eye", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Eye_L.glb`, bytes: 9610816, tissue: "organ", mapNodes: true },
  { sid: "eye", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Eye_R.glb`, bytes: 9511464, tissue: "organ", mapNodes: true },
]

/**
 * The bundled catalog fallback — the switcher lists models even offline; the
 * runtime manifest only refines it (both are emitted by the same pipeline,
 * so they cannot drift).
 */
export const MODEL_SOURCES: NihModelMeta[] = [
  {
    id: "3DPX-021022",
    nihId: "3DPX-021022",
    title: "Body, Male — Human Reference Atlas",
    license: "CC-BY 4.0",
    url: `${HRA_BASE}/VH_Male/v1.0/VH_M_United.glb`,
    bytes: 58731664,
    tissue: "organ",
    group: "Whole body",
    sex: "male",
    role: "body",
    note: "The HRA Visible Human Male reference body (3d.nih.gov entry 3DPX-021022) — heart with valves, coronary tree and every sampled chamber region, brain with the Allen parcellation, lungs and airways down to the segmental bronchi, colon, spleen, thymus, lymph node, kidneys with collecting systems, skin, bony pelvis, plus the runtime-merged prostate, liver, gallbladder, biliary tree, pancreas, small intestine, bladder, urethra, spinal cord, every vertebra and both eyes. The stomach, esophagus, testes and the rest of the male reproductive tract are not yet published in the HRA library. Large download (~56 MB + the completion sets) cached after the first visit.",
    attach: MALE_ATTACHMENTS,
  },
  {
    id: "3DPX-020992",
    nihId: "3DPX-020992",
    title: "Body, Female — Human Reference Atlas",
    license: "CC-BY 4.0",
    url: `${HRA_BASE}/VH_Female/v1.0/VH_F_United.glb`,
    bytes: 53997696,
    tissue: "organ",
    group: "Whole body",
    sex: "female",
    role: "body",
    note: "The HRA Visible Human Female reference body (3d.nih.gov entry 3DPX-020992) — heart with valves, coronary tree and every sampled chamber region, brain with the Allen parcellation, lungs and airways down to the segmental bronchi, colon, spleen, thymus, lymph node, kidneys with collecting systems, skin, bony pelvis, plus the runtime-merged uterus, ovaries, tubes, vagina, uterine ligaments, liver, gallbladder, biliary tree, pancreas, small intestine, bladder, spinal cord, every vertebra and both eyes. The stomach and esophagus are not yet published in the HRA library. Large download (~52 MB + the completion sets) cached after the first visit.",
    attach: FEMALE_ATTACHMENTS,
  },
  { id: "hra-m-heart", title: "Heart, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Heart.glb`, bytes: 4071500, tissue: "organ", group: "Cardiovascular", sex: "male", role: "organ", note: "The male reference heart with chambers and great vessels." },
  { id: "hra-m-vasculature", title: "Blood Vasculature, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Blood_Vasculature.glb`, bytes: 7436204, tissue: "artery", group: "Cardiovascular", sex: "male", role: "organ", note: "The male arterial and venous tree, head to foot." },
  { id: "hra-m-brain", title: "Brain, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/Allen_M_Brain.glb`, bytes: 11977312, tissue: "brain", group: "Nervous", sex: "male", role: "organ", note: "The Allen reference brain — cortex, deep nuclei and brainstem." },
  { id: "hra-m-lung", title: "Lungs, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Lung.glb`, bytes: 6355840, tissue: "lung", group: "Respiratory", sex: "male", role: "organ", note: "Both male reference lungs with lobar detail." },
  { id: "hra-m-larynx", title: "Larynx, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.4/3d-vh-m-larynx.glb`, bytes: 335444, tissue: "cartilage", group: "Respiratory", sex: "male", role: "organ", note: "The male larynx with its cartilaginous framework." },
  { id: "hra-m-trachea", title: "Trachea, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.4/3d-vh-m-trachea.glb`, bytes: 1184804, tissue: "organ", group: "Respiratory", sex: "male", role: "organ", note: "The male trachea down to the carina." },
  { id: "hra-m-kidney-l", title: "Left Kidney, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Kidney_L.glb`, bytes: 1536532, tissue: "kidney", group: "Urinary", sex: "male", role: "organ", note: "The male left kidney with its collecting system." },
  { id: "hra-m-kidney-r", title: "Right Kidney, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Kidney_R.glb`, bytes: 1546868, tissue: "kidney", group: "Urinary", sex: "male", role: "organ", note: "The male right kidney with its collecting system." },
  { id: "hra-m-liver", title: "Liver, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Liver.glb`, bytes: 1135892, tissue: "liver", group: "Digestive", sex: "male", role: "organ", note: "The male reference liver." },
  { id: "hra-m-small-intestine", title: "Small Intestine, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Small_Intestine.glb`, bytes: 618560, tissue: "organ", group: "Digestive", sex: "male", role: "organ", note: "The coiled male small intestine." },
  { id: "hra-m-large-intestine", title: "Large Intestine, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/SBU_M_Intestine_Large.glb`, bytes: 686888, tissue: "organ", group: "Digestive", sex: "male", role: "organ", note: "The male colon from caecum to rectum." },
  { id: "hra-m-spleen", title: "Spleen, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Spleen.glb`, bytes: 540236, tissue: "lymph", group: "Lymphatic", sex: "male", role: "organ", note: "The male reference spleen." },
  { id: "hra-m-thymus", title: "Thymus, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Thymus.glb`, bytes: 74876, tissue: "lymph", group: "Lymphatic", sex: "male", role: "organ", note: "The male reference thymus." },
  { id: "hra-m-pancreas", title: "Pancreas, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.1.1/VH_M_Pancreas.glb`, bytes: 265276, tissue: "gland", group: "Endocrine", sex: "male", role: "organ", note: "The male pancreas with its duct." },
  { id: "hra-m-prostate", title: "Prostate, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.1.1/VH_M_Prostate.glb`, bytes: 4085988, tissue: "gland", group: "Reproductive", sex: "male", role: "organ", note: "The male reference prostate." },
  { id: "hra-m-skin", title: "Skin, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.0/VH_M_Skin_v1.0.glb`, bytes: 6526844, tissue: "skin", group: "Integumentary", sex: "male", role: "organ", note: "The male body surface — the integument shell." },
  { id: "hra-m-pelvis", title: "Pelvis, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.0/VH_M_Pelvis_v1.0.glb`, bytes: 1344456, tissue: "bone", group: "Skeletal", sex: "male", role: "organ", note: "The male bony pelvis." },
  { id: "hra-m-vertebrae", title: "Vertebral Column, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Vertebrae.glb`, bytes: 12578172, tissue: "bone", group: "Skeletal", sex: "male", role: "organ", note: "The male spine — every cervical, thoracic and lumbar vertebra." },
  { id: "hra-m-spinal-cord", title: "Spinal Cord, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Spinal_Cord.glb`, bytes: 489992, tissue: "nerve", group: "Nervous", sex: "male", role: "organ", note: "The male spinal cord, segment by segment." },
  { id: "hra-m-urinary-bladder", title: "Urinary Bladder, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Urinary_Bladder.glb`, bytes: 198936, tissue: "organ", group: "Urinary", sex: "male", role: "organ", note: "The male bladder with its trigone." },
  { id: "hra-m-urethra", title: "Urethra, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Urethra.glb`, bytes: 176688, tissue: "organ", group: "Urinary", sex: "male", role: "organ", note: "The male urethra with its prostatic segment." },
  { id: "hra-m-gallbladder", title: "Gallbladder, Male", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Male/v1.2/VH_M_Gallbladder.glb`, bytes: 64152, tissue: "organ", group: "Digestive", sex: "male", role: "organ", note: "The male gallbladder." },
  { id: "hra-f-heart", title: "Heart, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Heart.glb`, bytes: 1745284, tissue: "organ", group: "Cardiovascular", sex: "female", role: "organ", note: "The female reference heart with chambers and great vessels." },
  { id: "hra-f-vasculature", title: "Blood Vasculature, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Blood_Vasculature.glb`, bytes: 7262232, tissue: "artery", group: "Cardiovascular", sex: "female", role: "organ", note: "The female arterial and venous tree, head to foot." },
  { id: "hra-f-brain", title: "Brain, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/Allen_F_Brain.glb`, bytes: 11977884, tissue: "brain", group: "Nervous", sex: "female", role: "organ", note: "The Allen reference brain — cortex, deep nuclei and brainstem." },
  { id: "hra-f-spinal-cord", title: "Spinal Cord, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Spinal_Cord.glb`, bytes: 7656588, tissue: "nerve", group: "Nervous", sex: "female", role: "organ", note: "The female spinal cord with nerve roots." },
  { id: "hra-f-lung", title: "Lungs, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Lung.glb`, bytes: 11240608, tissue: "lung", group: "Respiratory", sex: "female", role: "organ", note: "Both female reference lungs with lobar detail." },
  { id: "hra-f-larynx", title: "Larynx, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.4/3d-vh-f-larynx.glb`, bytes: 463184, tissue: "cartilage", group: "Respiratory", sex: "female", role: "organ", note: "The female larynx with its cartilaginous framework." },
  { id: "hra-f-trachea", title: "Trachea, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.4/3d-vh-f-trachea.glb`, bytes: 729608, tissue: "organ", group: "Respiratory", sex: "female", role: "organ", note: "The female trachea down to the carina." },
  { id: "hra-f-kidney-l", title: "Left Kidney, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Kidney_L.glb`, bytes: 1330900, tissue: "kidney", group: "Urinary", sex: "female", role: "organ", note: "The female left kidney with its collecting system." },
  { id: "hra-f-kidney-r", title: "Right Kidney, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Kidney_R.glb`, bytes: 1356976, tissue: "kidney", group: "Urinary", sex: "female", role: "organ", note: "The female right kidney with its collecting system." },
  { id: "hra-f-liver", title: "Liver, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Liver.glb`, bytes: 1738032, tissue: "liver", group: "Digestive", sex: "female", role: "organ", note: "The female reference liver." },
  { id: "hra-f-small-intestine", title: "Small Intestine, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Small_Intestine.glb`, bytes: 856388, tissue: "organ", group: "Digestive", sex: "female", role: "organ", note: "The coiled female small intestine." },
  { id: "hra-f-large-intestine", title: "Large Intestine, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/SBU_F_Intestine_Large.glb`, bytes: 387184, tissue: "organ", group: "Digestive", sex: "female", role: "organ", note: "The female colon from caecum to rectum." },
  { id: "hra-f-spleen", title: "Spleen, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Spleen.glb`, bytes: 276712, tissue: "lymph", group: "Lymphatic", sex: "female", role: "organ", note: "The female reference spleen." },
  { id: "hra-f-thymus", title: "Thymus, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Thymus.glb`, bytes: 71928, tissue: "lymph", group: "Lymphatic", sex: "female", role: "organ", note: "The female reference thymus." },
  { id: "hra-f-pancreas", title: "Pancreas, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Pancreas.glb`, bytes: 216380, tissue: "gland", group: "Endocrine", sex: "female", role: "organ", note: "The female pancreas with its duct." },
  { id: "hra-f-uterus", title: "Uterus, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Uterus.glb`, bytes: 909772, tissue: "organ", group: "Reproductive", sex: "female", role: "organ", note: "The female reference uterus with endometrial detail." },
  { id: "hra-f-ovaries", title: "Ovaries, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Ovary_L.glb`, bytes: 8984, tissue: "gland", group: "Reproductive", sex: "female", role: "organ", note: "The female reference ovary (left; mirror for the right)." },
  { id: "hra-f-fallopian-tubes", title: "Fallopian Tubes, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Fallopian_Tube_L.glb`, bytes: 336676, tissue: "soft", group: "Reproductive", sex: "female", role: "organ", note: "The female uterine tube with fimbriae (left; mirror for the right)." },
  { id: "hra-f-vagina", title: "Vagina, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Vagina.glb`, bytes: 231392, tissue: "soft", group: "Reproductive", sex: "female", role: "organ", note: "The female vaginal canal." },
  { id: "hra-f-placenta", title: "Placenta, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Placenta.glb`, bytes: 4917240, tissue: "organ", group: "Reproductive", sex: "female", role: "organ", note: "The reference placenta with umbilical vessels." },
  { id: "hra-f-skin", title: "Skin, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Skin.glb`, bytes: 22959832, tissue: "skin", group: "Integumentary", sex: "female", role: "organ", note: "The female body surface — the integument shell." },
  { id: "hra-f-pelvis", title: "Pelvis, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Pelvis.glb`, bytes: 1593336, tissue: "bone", group: "Skeletal", sex: "female", role: "organ", note: "The female bony pelvis." },
  { id: "hra-f-vertebrae", title: "Vertebral Column, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Vertebrae.glb`, bytes: 7700856, tissue: "bone", group: "Skeletal", sex: "female", role: "organ", note: "The female spine — every cervical, thoracic and lumbar vertebra." },
  { id: "hra-f-urinary-bladder", title: "Urinary Bladder, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Urinary_Bladder.glb`, bytes: 765100, tissue: "organ", group: "Urinary", sex: "female", role: "organ", note: "The female bladder with its trigone." },
  { id: "hra-f-gallbladder", title: "Gallbladder, Female", license: "CC-BY 4.0", url: `${HRA_BASE}/VH_Female/v1.2/VH_F_Gallbladder.glb`, bytes: 44596, tissue: "organ", group: "Digestive", sex: "female", role: "organ", note: "The female gallbladder." },
]

/** Backwards-compatible alias — the catalog's historical export name. */
export const NIH_FALLBACK_MODELS = MODEL_SOURCES

/** Look up one catalog entry by id. */
export function nihModelById(id: string): NihModelMeta | undefined {
  return MODEL_SOURCES.find((m) => m.id === id)
}

/** True when the id is one of the whole-body HRA reference bodies. */
export function isWholeBodySpecimen(id: string | null | undefined): boolean {
  if (id == null) return false
  return nihModelById(id)?.role === "body"
}

/** The reference link a specimen cites — its NIH entry, or the collection. */
export function nihSourceUrlOf(meta: NihModelMeta): string {
  return meta.nihId ? `https://3d.nih.gov/entries/${meta.nihId}` : NIH_HRA_COLLECTION
}

/** Load the provenance manifest — the bundled catalog IS the manifest now
 *  (the models stream from the HRA library at runtime; nothing is fetched
 *  at build time anymore), so this resolves instantly and never fails. */
export function loadNihManifest(): Promise<NihManifest> {
  return Promise.resolve({
    source: "NIH 3D · Human Reference Atlas (3d.nih.gov/collections/hra) — runtime downloads",
    models: MODEL_SOURCES,
  })
}

/* ————————————————— the runtime download layer ————————————————— */

/** The Cache API bucket specimens persist in across visits. */
const HRA_CACHE = "anatolab-nih-3d"

/** Fetch a specimen's bytes — cache-first, streamed progress, network fallback. */
async function fetchModelBytes(url: string, onProgress?: (fraction: number) => void): Promise<ArrayBuffer> {
  // the Cache API only exists in secure contexts — degrade to a plain fetch
  let cache: Cache | null = null
  try {
    if (typeof caches !== "undefined") {
      cache = await caches.open(HRA_CACHE)
      const hit = await cache.match(url)
      if (hit) {
        onProgress?.(1)
        return hit.arrayBuffer()
      }
    }
  } catch {
    /* a blocked cache must never block the model — stream from the network */
  }
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`specimen fetch failed: ${res.status} ${res.statusText}`)
  }
  const total = Number(res.headers.get("content-length")) || 0
  let buffer: ArrayBuffer
  if (res.body != null && total > 0) {
    // stream the body so the progress chip tracks the real bytes
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) {
        chunks.push(value)
        loaded += value.byteLength
        onProgress?.(Math.min(0.999, loaded / total))
      }
    }
    const merged = new Uint8Array(loaded)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.byteLength
    }
    buffer = merged.buffer
  } else {
    buffer = await res.arrayBuffer()
    onProgress?.(1)
  }
  // persist for repeat visits — a quota failure is non-fatal
  try {
    await cache?.put(url, new Response(buffer, { headers: { "content-type": "model/gltf-binary" } }))
  } catch {
    /* private mode or quota exceeded — the bytes still render this session */
  }
  return buffer
}

const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** Parsed-scene cache — the geometry is parsed once per page load and every
 *  viewer reuses it (only one viewport shows a specimen at a time, so the
 *  single group instance is safe to hand to SceneManager). */
const sceneCache = new Map<string, Promise<BuiltScene>>()

export interface NihScene {
  built: BuiltScene
  meta: NihModelMeta
}

/* ————————— the whole-body node → structure mapping ————————— */

/**
 * Exact node names mapped onto the app's structure ids — picking these
 * meshes selects the SAME structure the core atlas carries, so the reading
 * panes, search and deep links all keep working. Children of a mapped node
 * inherit its sid unless they map themselves. The lateral/segment
 * suffices (_L, _R, _a.._k) are normalized away by nodeKeyOf, so one
 * entry serves both sides and every sub-segment.
 */
const NODE_SID_MAP: Record<string, string> = {
  // the merged group roots
  Allen_brain: "cerebrum",
  Yao_lymph_node: "lymph-nodes",
  // the heart
  VH_heart: "heart",
  VH_mitral_valve: "mitral-valve",
  VH_tricuspid_valve: "tricuspid-valve",
  VH_aortic_valve: "aortic-valve",
  VH_pulmonary_valve: "pulmonary-valve",
  VH_papillary_muscle_of_heart: "papillary-muscles",
  VH_left_cardiac_atrium: "left-atrium",
  VH_right_cardiac_atrium: "right-atrium",
  VH_heart_left_ventricle: "left-ventricle",
  VH_heart_right_ventricle: "right-ventricle",
  VH_interventricular_septum: "interventricular-septum",
  // the coronary tree
  VH_coronary_artery: "coronary-arteries",
  VH_cardiac_artery: "coronary-arteries",
  VH_left_coronary_artery: "left-coronary-artery",
  VH_right_coronary_artery: "right-coronary-artery",
  VH_left_anterior_descending_artery: "left-anterior-descending-artery",
  VH_diagonal_branch_of_left_anterior_descending_artery: "left-anterior-descending-artery",
  VH_diagonal_branch_of_anterior_descending_branch_of_left_coronary_artery: "left-anterior-descending-artery",
  VH_left_circumflex_artery: "circumflex-artery",
  VH_left_marginal_branch: "circumflex-artery",
  VH_right_marginal_artery: "right-coronary-artery",
  VH_right_posterior_descending_artery: "right-coronary-artery",
  // the cardiac veins
  VH_coronary_sinus: "coronary-sinus",
  VH_great_cardiac_vein: "great-cardiac-vein",
  VH_middle_cardiac_vein: "middle-cardiac-vein",
  VH_small_cardiac_vein: "coronary-sinus",
  VH_anterior_cardiac_vein: "anterior-cardiac-veins",
  VH_oblique_vein_of_left_atrium: "coronary-sinus",
  VH_posterior_vein_of_left_ventricle: "coronary-sinus",
  // the great vessels
  VH_aorta: "aorta",
  VH_aortic_arch: "aorta",
  VH_ascending_aorta: "aorta",
  VH_descending_aorta: "aorta",
  VH_pulmonary_trunk: "pulmonary-trunk",
  VH_pulmonary_artery: "pulmonary-arteries",
  VH_pulmonary_vein: "pulmonary-veins",
  VH_superior_vena_cava: "superior-vena-cava",
  VH_inferior_vena_cava: "inferior-vena-cava",
  VH_common_carotid_artery: "common-carotid-artery",
  VH_left_common_carotid_artery: "common-carotid-artery",
  VH_right_common_carotid_artery: "common-carotid-artery",
  VH_brachiocephalic_artery: "common-carotid-artery",
  VH_subclavian_artery: "subclavian-artery",
  VH_left_subclavian_artery: "subclavian-artery",
  VH_right_subclavian_artery: "subclavian-artery",
  VH_brachiocephalic_vein: "superior-vena-cava",
  VH_renal_artery: "renal-artery",
  VH_renal_vein: "renal-vein",
  // the splanchnic arteries (celiac + mesenteric territories)
  VH_celiac_artery: "celiac-trunk",
  VH_splenic_artery: "celiac-trunk",
  VH_superior_mesenteric_artery: "superior-mesenteric-artery",
  VH_right_colic_artery: "superior-mesenteric-artery",
  VH_middle_colic_artery: "superior-mesenteric-artery",
  VH_ileocolic_artery: "superior-mesenteric-artery",
  VH_marginal_artery_of_Drummond: "superior-mesenteric-artery",
  VH_inferior_mesenteric_artery: "inferior-mesenteric-artery",
  VH_left_colic_artery: "inferior-mesenteric-artery",
  VH_sigmoid_artery: "inferior-mesenteric-artery",
  VH_superior_rectal_artery: "inferior-mesenteric-artery",
  // the portal and systemic veins
  VH_hepatic_portal_vein: "hepatic-portal-vein",
  VH_splenic_vein: "hepatic-portal-vein",
  VH_superior_mesenteric_vein: "hepatic-portal-vein",
  VH_inferior_mesenteric_vein: "hepatic-portal-vein",
  VH_left_colic_vein: "hepatic-portal-vein",
  VH_right_colic_vein: "hepatic-portal-vein",
  VH_middle_colic_vein: "hepatic-portal-vein",
  VH_ileocolic_vein: "hepatic-portal-vein",
  VH_sigmoid_vein: "hepatic-portal-vein",
  VH_inferior_pancreaticoduodenal_vein: "hepatic-portal-vein",
  VH_common_iliac_vein: "inferior-vena-cava",
  VH_external_iliac_vein: "inferior-vena-cava",
  VH_internal_iliac_vein: "inferior-vena-cava",
  VH_internal_pudendal_vein: "inferior-vena-cava",
  VH_inferior_rectal_vein: "inferior-vena-cava",
  VH_middle_rectal_vein: "inferior-vena-cava",
  VH_median_sacral_vein: "inferior-vena-cava",
  // the kidneys (interiors merge into their named groups)
  VH_kidney: "kidney",
  VH_left_kidney: "kidney",
  VH_right_kidney: "kidney",
  VH_kidney_capsule: "renal-capsule",
  VH_cortex_of_kidney: "renal-cortex",
  VH_outer_cortex_of_kidney: "renal-cortex",
  VH_renal_medulla: "renal-medulla",
  VH_renal_pyramid: "renal-pyramids",
  VH_renal_papilla: "renal-papilla",
  VH_major_calyx: "major-calyx",
  VH_minor_calyx: "minor-calyx",
  VH_renal_pelvis: "renal-pelvis",
  VH_renal_column: "renal-columns",
  VH_hilum_of_kidney: "renal-hilum",
  VH_ureter: "ureter",
  // the respiratory tree
  VH_lungs: "lungs",
  VH_lungs_L_upper_lobe: "left-upper-lobe",
  VH_lungs_L_lower_lobe: "left-lower-lobe",
  VH_lungs_R_upper_lobe: "right-upper-lobe",
  VH_lungs_R_middle_lobe: "right-middle-lobe",
  VH_lungs_R_lower_lobe: "right-lower-lobe",
  VH_trachea: "trachea",
  VH_bronchi: "bronchi",
  VH_main_bronchus: "bronchi",
  VH_lobar_bronchus: "lobar-bronchi",
  VH_segmental_bronchus: "bronchi",
  VH_larynx: "larynx",
  VH_cricoid_cartilage: "cricoid-cartilage",
  VH_thyroid_cartilage: "thyroid-cartilage",
  VH_epiglottic_cartilage: "epiglottis",
  VH_arytenoid_cartilage: "arytenoid-cartilage",
  VH_corniculate_cartilage: "larynx",
  VH_tracheal_cartilage: "trachea",
  VH_bronchial_cartilage: "bronchi",
  VH_thyroepiglottideus: "intrinsic-laryngeal-muscles",
  VH_vocalis: "intrinsic-laryngeal-muscles",
  VH_posterior_cricoarytenoid: "intrinsic-laryngeal-muscles",
  VH_lateral_cricoarytenoid: "intrinsic-laryngeal-muscles",
  VH_cricothyroid: "intrinsic-laryngeal-muscles",
  VH_thyroarytenoid: "intrinsic-laryngeal-muscles",
  VH_arytenoid: "intrinsic-laryngeal-muscles",
  VH_muscles_of_larynx: "intrinsic-laryngeal-muscles",
  // the digestive tract
  VH_colon: "large-intestine",
  VH_ascending_colon: "ascending-colon",
  VH_descending_colon: "descending-colon",
  VH_transverse_colon: "transverse-colon",
  VH_sigmoid_colon: "sigmoid-colon",
  VH_rectum: "rectum",
  VH_vermiform_appendix: "appendix",
  VH_ileocecal_valve: "ileocecal-valve",
  VH_caecum: "large-intestine",
  VH_hepatic_flexure_of_colon: "transverse-colon",
  VH_splenic_flexure_of_colon: "transverse-colon",
  // the merged digestive/urinary completion sets (runtime attachments)
  VH_liver: "liver",
  VH_gallbladder: "gallbladder",
  VH_biliary_tree: "bile-duct",
  VH_common_bile_duct: "bile-duct",
  VH_common_hepatic_duct: "bile-duct",
  VH_hepatopancreatic_ampulla: "bile-duct",
  VH_cystic_duct: "gallbladder",
  VH_ducts_of_gall_bladder: "gallbladder",
  VH_ducts_of_liver: "liver",
  VH_left_hepatic_duct: "liver",
  VH_right_hepatic_duct: "liver",
  VH_ducts_of_pancreas: "pancreatic-duct",
  VH_dorsal_pancreatic_duct: "pancreatic-duct",
  VH_ventral_pancreatic_duct: "pancreatic-duct",
  VH_pancreas: "pancreas",
  VH_small_intestine: "small-intestine",
  VH_duodenum: "duodenum",
  VH_jejunum: "jejunum",
  VH_ileum: "ileum",
  VH_urinary_bladder: "urinary-bladder",
  VH_urethra: "urethra",
  VH_spinal_cord: "spinal-cord",
  // the eye GLBs (runtime attachments) — every globe sub-part onto the
  // app's own eye structures so the reading panes keep working
  VH_eye: "eye",
  VH_cornea: "cornea",
  VH_corneo_scleral_junction: "sclera",
  VH_iris: "iris",
  VH_pupil: "iris",
  VH_lens: "lens",
  VH_suspensory_ligament_of_lens: "ciliary-body",
  VH_ciliary_body: "ciliary-body",
  VH_ciliary_muscle: "ciliary-body",
  VH_ciliary_processes: "ciliary-body",
  VH_retina: "retina",
  VH_ora_serrata_of_retina: "retina",
  VH_sclera: "sclera",
  VH_optic_disc: "optic-disc",
  VH_optic_choroid: "choroid",
  VH_fovea: "fovea",
  VH_macula_lutea: "macula",
  VH_vitreous_humor: "vitreous-body",
  VH_aqueous_humor: "anterior-chamber",
  // the heart's own surfaces and chambers the United bodies carry directly
  VH_cardiac_chamber: "heart",
  VH_cardiac_vein: "coronary-sinus",
  VH_left_ventricle: "left-ventricle",
  // the kidney hilum levels and the plain calyx nodes
  VH_kidney_calyx: "major-calyx",
  VH_renal_calyx: "major-calyx",
  VH_calyx: "major-calyx",
  // the airway generics
  VH_bronchus: "bronchi",
  VH_left_main_bronchus: "bronchi",
  VH_right_main_bronchus: "bronchi",
  VH_lungs_left_main_bronchus: "bronchi",
  VH_left_superior_lobar_bronchus: "lobar-bronchi",
  VH_left_inferior_lobar_bronchus: "lobar-bronchi",
  VH_right_superior_lobar_bronchus: "lobar-bronchi",
  VH_right_lower_lobar_bronchus: "lobar-bronchi",
  VH_right_middle_lobar_bronchus: "lobar-bronchi",
  VH_lobar_bronchi: "lobar-bronchi",
  VH_left_lingular_bronchus: "lobar-bronchi",
  VH_left_lingula_inferior_bronchi: "lobar-bronchi",
  VH_right_intermediate_bronchus: "lobar-bronchi",
  VH_tertiary_bronchi: "segmental-bronchi",
  VH_lungs_cartilage: "bronchi",
  // the laryngeal furniture
  VH_cricoarytenoid: "intrinsic-laryngeal-muscles",
  // the pelvis bone split nodes (compact/spongy per side)
  VH_ilium_compact_bone: "hip-bone",
  VH_ilium_spongy_bone: "hip-bone",
  VH_ischium_compact_bone: "hip-bone",
  VH_ischium_spongy_bone: "hip-bone",
  VH_pubis_compact_bone: "hip-bone",
  VH_pubis_spongy_bone: "hip-bone",
  // the female-specific names the male body does not carry
  VH_posterior_left_ventricular_branch: "circumflex-artery",
  VH_left_marginal_vein: "coronary-sinus",
  VH_cardiac_arteries: "coronary-arteries",
  // the vertebral column set (each vertebra onto its own structure)
  VH_cervical_vertebra_1: "atlas",
  VH_cervical_vertebra_2: "axis",
  VH_cervical_vertebra_3: "cervical-vertebrae",
  VH_cervical_vertebra_4: "cervical-vertebrae",
  VH_cervical_vertebra_5: "cervical-vertebrae",
  VH_cervical_vertebra_6: "cervical-vertebrae",
  VH_cervical_vertebra_7: "cervical-vertebrae",
  VH_thoracic_vertebra_1: "thoracic-vertebrae",
  VH_thoracic_vertebra_2: "thoracic-vertebrae",
  VH_thoracic_vertebra_3: "thoracic-vertebrae",
  VH_thoracic_vertebra_4: "thoracic-vertebrae",
  VH_thoracic_vertebra_5: "thoracic-vertebrae",
  VH_thoracic_vertebra_6: "thoracic-vertebrae",
  VH_thoracic_vertebra_7: "thoracic-vertebrae",
  VH_thoracic_vertebra_8: "thoracic-vertebrae",
  VH_thoracic_vertebra_9: "thoracic-vertebrae",
  VH_thoracic_vertebra_10: "thoracic-vertebrae",
  VH_thoracic_vertebra_11: "thoracic-vertebrae",
  VH_thoracic_vertebra_12: "thoracic-vertebrae",
  VH_lumbar_vertebra_1: "lumbar-vertebrae",
  VH_lumbar_vertebra_2: "lumbar-vertebrae",
  VH_lumbar_vertebra_3: "lumbar-vertebrae",
  VH_lumbar_vertebra_4: "lumbar-vertebrae",
  VH_lumbar_vertebra_5: "lumbar-vertebrae",
  VH_lumbar_vertebra_6: "lumbar-vertebrae",
  // the lymphatic organs
  VH_spleen: "spleen",
  VH_thymus: "thymus",
  VH_thymus_lobe: "thymus",
  // the integument and the skeleton
  VH_skin: "skin",
  VH_pelvis: "hip-bone",
  VH_ilium: "hip-bone",
  VH_ischium: "hip-bone",
  VH_pubis: "hip-bone",
  VH_sacrum: "sacrum",
  VH_coccyx: "coccyx",
  VH_hyoid: "hyoid",
}

/**
 * The Allen reference brain's fine parcellation (~285 sub-nodes) mapped
 * onto the app's nervous structures by ordered keyword rules — the first
 * matching rule wins. Cortical areas fall to their lobe, the deep nuclei to
 * their group, the ventricular system to the ventricles, and anything the
 * rules cannot place stays its own readable `hra-` part.
 */
const ALLEN_RULES: [string, string][] = [
  // ——— deep nuclei and basal forebrain ———
  ["caudate", "caudate-nucleus"],
  ["putamen", "putamen"],
  ["globus_pallidus", "basal-nuclei"],
  ["subthalamic_nucleus", "basal-nuclei"],
  ["nucleus_accumbens", "limbic-system"],
  ["septal_nuclei", "limbic-system"],
  ["bed_nucleus_of_stria", "limbic-system"],
  ["basal_forebrain", "limbic-system"],
  // ——— amygdala and hippocampus ———
  ["amygdalohippocampal", "limbic-system"],
  ["amygdaloid", "limbic-system"],
  ["amygdala", "limbic-system"],
  ["hippocampus", "hippocampus"],
  ["dentate", "hippocampus"],
  ["parahippocampal", "temporal-lobe"],
  // ——— thalamus, hypothalamus and epithalamus ———
  ["thalamus", "thalamus"],
  ["pulvinar", "thalamus"],
  ["geniculate", "thalamus"],
  ["reuniens", "thalamus"],
  ["habenular", "thalamus"],
  ["zona_incerta", "thalamus"],
  ["hypothalamus", "hypothalamus"],
  ["preoptic_region", "hypothalamus"],
  ["supraoptic_region", "hypothalamus"],
  ["tuberal_region", "hypothalamus"],
  ["mammillary_region", "hypothalamus"],
  // ——— white matter tracts and commissures ———
  ["corpus_callosum", "corpus-callosum"],
  ["internal_capsule", "internal-capsule"],
  ["anterior_commissure", "limbic-system"],
  ["fornix", "limbic-system"],
  ["mammillothalamic", "limbic-system"],
  ["optic_tract", "cn-ii-optic"],
  ["olfactory_tract", "cn-i-olfactory"],
  ["olfactory_nucleus", "cn-i-olfactory"],
  ["piriform", "cn-i-olfactory"],
  ["olfactory_bulb", "olfactory-bulb"],
  ["white_matter", "white-matter"],
  // ——— the ventricular system ———
  ["ventricle", "brain-ventricles"],
  ["cerebral_aqueduct", "brain-ventricles"],
  ["central_canal", "brain-ventricles"],
  // ——— cerebellum ———
  ["cerebellar", "cerebellum"],
  ["cerebellum", "cerebellum"],
  // ——— brainstem divisions ———
  ["midbrain", "midbrain"],
  ["colliculus", "midbrain"],
  ["cerebral_peduncle", "midbrain"],
  ["red_nucleus", "midbrain"],
  ["substantia_nigra", "substantia-nigra"],
  ["pons", "pons"],
  ["pontine", "pons"],
  ["medulla", "medulla-oblongata"],
  ["olive", "medulla-oblongata"],
  ["pyramid", "medulla-oblongata"],
  ["brainstem", "brainstem"],
  // ——— functional cortices and gyri of note ———
  ["precentral_gyrus", "precentral-gyrus"],
  ["postcentral_gyrus", "postcentral-gyrus"],
  ["triangular_part", "broca-area"],
  ["opercular_part", "broca-area"],
  ["cingulate", "limbic-system"],
  ["isthmus", "limbic-system"],
  // ——— the lobes, last (broadest) ———
  ["frontal", "frontal-lobe"],
  ["frontomarginal", "frontal-lobe"],
  ["orbital", "frontal-lobe"],
  ["gyrus_rectus", "frontal-lobe"],
  ["parietal", "parietal-lobe"],
  ["postcentral", "parietal-lobe"],
  ["precuneus", "parietal-lobe"],
  ["angular_gyrus", "parietal-lobe"],
  ["supramarginal", "parietal-lobe"],
  ["cuneus", "occipital-lobe"],
  ["occipital", "occipital-lobe"],
  ["temporal", "temporal-lobe"],
  ["fusiform", "temporal-lobe"],
  ["ambiens", "temporal-lobe"],
  ["insula", "cerebrum"],
]

/**
 * Ordered keyword rules for the whole bodies' SERIES nodes — the exact
 * table first, then these catch the sampled sub-part families the reference
 * bodies carry in bulk: the heart's HCA/HuBMAP/Pei/SPARC chamber samples,
 * the spleen's HuBMAP sampling cubes, the colon's HuBMAP segments, the
 * kidney hilum levels, the pelvis compact/spongy splits and the bronchial
 * tree — the first matching rule wins, most-specific needles first.
 */
const BODY_RULES: [string, string][] = [
  // ——— the heart's sampled chamber/region series ———
  ["sa_node", "sa-node"],
  ["av_node", "av-node"],
  ["mitral_valve", "mitral-valve"],
  ["aortic_root", "aortic-valve"],
  ["sinus_venarum", "right-atrium"],
  ["la_appendage", "left-atrium"],
  ["ra_appendage", "right-atrium"],
  ["la_inflow", "left-atrium"],
  ["posterior_la", "left-atrium"],
  ["left_atrium", "left-atrium"],
  ["right_atrium", "right-atrium"],
  ["lv_apex", "left-ventricle"],
  ["lv_free_wall", "left-ventricle"],
  ["left_ventricle", "left-ventricle"],
  ["rvot", "right-ventricle"],
  ["rv_free_wall", "right-ventricle"],
  ["rv_inflow", "right-ventricle"],
  ["right_ventricle", "right-ventricle"],
  ["lad_", "left-anterior-descending-artery"],
  ["anterior_descending", "left-anterior-descending-artery"],
  ["septum", "interventricular-septum"],
  ["papillary", "papillary-muscles"],
  ["apex", "left-ventricle"],
  ["coronary_sinus", "coronary-sinus"],
  ["basal_", "left-ventricle"],
  ["mid_", "left-ventricle"],
  // ——— the spleen: its surfaces, hilum and every sampling cube ———
  ["spleen", "spleen"],
  // ——— the colon's HuBMAP-prefixed segments and flexures ———
  ["ascending_colon", "ascending-colon"],
  ["descending_colon", "descending-colon"],
  ["sigmoid_colon", "sigmoid-colon"],
  ["transverse_colon", "transverse-colon"],
  ["hepatic_flex", "transverse-colon"],
  ["splenic_flexure", "transverse-colon"],
  // ——— the kidney's sampled levels (bisection lines, hilum tiers) ———
  ["bisection_line", "kidney"],
  ["hilum_of_spleen", "spleen"],
  ["renal_papilla", "renal-papilla"],
  ["renal_pyramid", "renal-pyramids"],
  ["renal_pelvis", "renal-pelvis"],
  ["hilum", "renal-hilum"],
  ["calyx", "major-calyx"],
  // ——— the bronchial tree's named levels ———
  ["main_bronchus", "bronchi"],
  ["lobar_bronch", "lobar-bronchi"],
  ["lingular", "lobar-bronchi"],
  ["intermediate_bronchus", "lobar-bronchi"],
  ["tertiary_bronchi", "segmental-bronchi"],
  ["_bronchus", "segmental-bronchi"],
  // the lung's segment volumes stay their own readable parts — never fold
  // them onto the liver/segment rules below
  ["bronchopulmonary", "__keep__"],
  // ——— the bony pelvis split nodes ———
  ["ilium", "hip-bone"],
  ["ischium", "hip-bone"],
  ["pubis", "hip-bone"],
  // ——— the laryngeal muscle group ———
  ["cricoarytenoid", "intrinsic-laryngeal-muscles"],
  ["thyroarytenoid", "intrinsic-laryngeal-muscles"],
  ["epiglot", "epiglottis"],
  // ——— the female lung-lobe word order (L_lung_lower_lobe) ———
  ["l_lung_lower_lobe", "left-lower-lobe"],
  ["l_lung_upper_lobe", "left-upper-lobe"],
  ["r_lung_lower_lobe", "right-lower-lobe"],
  ["r_lung_middle_lobe", "right-middle-lobe"],
  ["r_lung_upper_lobe", "right-upper-lobe"],
  ["left_lungs", "lungs"],
  // ——— the splanchnic vein series (colic/rectal/pudendal) ———
  ["colic_vein", "hepatic-portal-vein"],
  ["rectal_vein", "inferior-vena-cava"],
  ["pudendal_vein", "inferior-vena-cava"],
  ["iliac_vein", "inferior-vena-cava"],
  // ——— the colic artery series ———
  ["left_colic_artery", "inferior-mesenteric-artery"],
  ["sigmoid_artery", "inferior-mesenteric-artery"],
  ["rectal_artery", "inferior-mesenteric-artery"],
  ["colic_artery", "superior-mesenteric-artery"],
  ["ileocolic", "superior-mesenteric-artery"],
  // ——— the Yao lymph-node reference parts ———
  ["afferent_lymphatic", "afferent-lymphatics"],
  ["efferent", "efferent-lymphatics"],
  ["capsule_of_lymph", "lymph-nodes"],
  ["follicles", "lymph-nodes"],
  ["medulla_of_lymph", "lymph-nodes"],
  ["paracortex", "paracortex"],
  // ——— the liver GLB's surfaces, ligaments and Couinaud segments ———
  ["of_liver", "liver"],
  ["liver", "liver"],
  ["couinaud", "liver"],
  ["diaphragmatic_surface", "liver"],
  ["falciform", "liver"],
  ["ligamentum_venosum", "liver"],
  ["coronary_ligament", "liver"],
  ["hepataduodenal", "liver"],
  ["porta_hepatis", "liver"],
  ["anterolateral_segment", "liver"],
  ["inferomedial_segment", "liver"],
  ["posterolateral_segment", "liver"],
  ["superiomedial_segment", "liver"],
  ["anteroinferior_segment", "liver"],
  ["anterosuperior_segment", "liver"],
  ["posteroinferior_segment", "liver"],
  ["posterosuperior_segment", "liver"],
  // ——— the small-intestine GLB's duodenal segments ———
  ["duoden", "duodenum"],
  ["santorini", "pancreatic-duct"],
  ["hepatopancreatic", "bile-duct"],
  ["ileum", "ileum"],
  // ——— the pancreas GLB's head/body/tail/uncinate (LAST: the broad needle
  //  also matches "hepatopancreatic", so the specific rules run first) ———
  ["pancrea", "pancreas"],
  // ——— the uterine/ovarian ligament GLB ———
  ["round_ligament_of_uterus", "round-ligament-of-uterus"],
  ["round_ligament", "round-ligament-of-uterus"],
  ["broad_ligament", "broad-ligament"],
  ["cardinal_ligament", "uterus"],
  ["uterosacral", "uterus"],
  ["ligaments_of_uterus", "uterus"],
  ["ovarian_ligament", "ovaries"],
  ["suspensory_ligament_of_ovary", "ovaries"],
  ["mesosalpinx", "fallopian-tubes"],
  ["mesovarium", "ovaries"],
  // ——— the generic system-root containers never carry geometry of their
  // own; anything left inside the heart series folds onto the heart ———
  ["heart", "heart"],
]

/** Map a whole-body node name onto an app structure id by the ordered body
 *  rule chain — returns "__keep__" for nodes that must stay their own
 *  readable hra- part, or null when no rule applies. */
function bodyRuleSidOf(name: string): string | null {
  const stem = name
    .replace(/^(VH_?[MF]|VHM|VHF|NIH_[MF]|SBU_[MF]|Yao)_/, "")
    .split("_")
    .filter((part, i, all) => !(i >= 2 && i === all.length - 1 && /^(L|R|[a-k])$/.test(part)))
    .join("_")
    .toLowerCase()
  for (const [needle, sid] of BODY_RULES) {
    if (stem.includes(needle)) return sid
  }
  return null
}

/**
 * Map an Allen reference-brain node name onto an app structure id by ordered
 * keyword rules — the first matching rule wins. Cortical areas fall to their
 * lobe, the deep nuclei to their group, the ventricular system to the
 * ventricles, and anything the rules cannot place stays its own readable
 * `hra-` part.
 */
function allenSidOf(name: string): string | null {
  // strip the Allen_ prefix and any lateral suffix, then run the rules in order
  const stem = name.replace(/^Allen_/, "").replace(/_(L|R)$/, "").toLowerCase()
  for (const [needle, sid] of ALLEN_RULES) {
    if (stem.includes(needle)) return sid
  }
  return null
}

/** Tissue roles inferred from the HRA material names (case-insensitive). */
const MATERIAL_TISSUE: [string, TissueKey][] = [
  ["heart", "organ"],
  ["artery", "artery"],
  ["vein", "vein"],
  ["brain", "brain"],
  ["skin", "skin"],
  ["bone", "bone"],
  ["colon", "organ"],
  ["kidneycapsule", "soft"],
  ["cortexmedulla", "kidney"],
  ["pyramids", "kidney"],
  ["ureter", "soft"],
  ["spleen", "lymph"],
  ["lymph", "lymph"],
  ["gland", "gland"],
  ["mucosa", "organ"],
  ["cartilage", "cartilage"],
  ["muscle", "muscle"],
  ["lung", "lung"],
]

/** The tissue for a mesh — its material name first, the organ fallback last. */
function tissueOfMaterial(mat: THREE.Material | THREE.Material[] | undefined): TissueKey {
  const single = Array.isArray(mat) ? mat[0] : mat
  const name = single?.name?.toLowerCase() ?? ""
  for (const [needle, tissue] of MATERIAL_TISSUE) {
    if (name.includes(needle)) return tissue
  }
  return "organ"
}

/** True for the sampling-marker subtrees the reference bodies carry. */
function isExtractionNode(name: string): boolean {
  return name.toLowerCase().includes("extraction")
}

/** Normalize a node name to its sex- and side-agnostic mapping key: the
 *  VH[MF]_ AND VH_[MF]_ sex prefixes (the United bodies use the first, the
 *  per-organ GLBs the second — missing the second silently unMapped every
 *  attachment node: vertebrae, liver, pancreas, small intestine all fell
 *  to raw hra- slugs) drop away, then EVERY trailing lateral/segment marker
 *  (_L, _R or the _a.._k sub-segment suffixes — often stacked, as in
 *  minor_calyx_L_a) pops, so one table entry serves both sides of a pair
 *  and every numbered segment. */
function nodeKeyOf(name: string): string {
  const stripped = name.replace(/^VH_?[MF]_/, "VH_")
  const parts = stripped.split("_")
  while (parts.length > 2 && /^(L|R|[a-k])$/.test(parts[parts.length - 1] ?? "")) {
    parts.pop()
  }
  return parts.join("_")
}

/** Resolve a whole-body node name to its app structure id — the exact table
 *  first, then the Allen reference-brain rules (they must run BEFORE the
 *  body rules or broad body needles like "basal_" would steal brain
 *  regions), then the ordered body rule chain for the sampled series.
 *  "__keep__" deliberately leaves a node as its own readable hra- part.
 *  Exported so the mapping contract has a direct test surface. */
export function sidOfNihNode(name: string): string | null {
  const exact = NODE_SID_MAP[nodeKeyOf(name)]
  if (exact) return exact
  if (name.startsWith("Allen_")) return allenSidOf(name)
  const ruled = bodyRuleSidOf(name)
  if (ruled === "__keep__") return null
  if (ruled != null) return ruled
  return null
}

/** The private alias the scene walker uses (kept short at the call sites). */
const sidOfNode = sidOfNihNode

/** Kebab-case slug for unmapped nodes: VHM_sigmoid_artery_a → sigmoid-artery-a. */
function slugOfNode(name: string): string {
  return name
    .replace(/^(VHM|VHF|VH_M|VH_F|NIH_M|NIH_F|SBU_M|SBU_F|Yao)_/, "")
    .replace(/_/g, "-")
    .toLowerCase()
}

/** The runtime sid → display-title registry (filled as scenes load). */
const titleRegistry = new Map<string, string>()

/** Register a title so `nihTitleOf` can resolve freshly loaded node sids. */
function registerTitle(sid: string, title: string): void {
  if (!titleRegistry.has(sid)) titleRegistry.set(sid, title)
}

/** Title-case a node slug for the fallback title path. */
function titleizeSlug(slug: string): string {
  return slug
    .split("-")
    .map((word) => (word === "of" || word === "the" ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ")
}

/**
 * Walk a whole-body GLTF and register every mesh as a pickable structure:
 * mapped nodes bind to the app's own structure ids (heart, lungs, kidneys…),
 * their children inherit, and everything else becomes its own `hra-` part
 * with a readable title. Extraction-site markers are skipped outright.
 */
function mapBodyScene(root: THREE.Object3D): { parts: Part[]; titles: [string, string][] } {
  const parts: Part[] = []
  const titles: [string, string][] = []
  const walk = (node: THREE.Object3D, inherited: string | null) => {
    const name = node.name ?? ""
    if (isExtractionNode(name)) return
    const mapped = sidOfNode(name)
    const sid = mapped ?? inherited
    const mesh = node as THREE.Mesh
    if (mesh.isMesh) {
      if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals()
      // the atlas tissue palette replaces the transport materials — themes,
      // the colorblind modes, organ opacity and the cross-section plane all
      // key off the shared materials
      mesh.material = tissueMaterial(tissueOfMaterial(mesh.material))
      mesh.userData.nih = true
      mesh.castShadow = true
      mesh.receiveShadow = true
      if (sid == null) {
        // an unmapped top-level mesh becomes its own readable structure
        const slug = slugOfNode(name)
        const ownSid = `hra-${slug}`
        registerTitle(ownSid, titleizeSlug(slug))
        titles.push([ownSid, titleizeSlug(slug)])
        parts.push(part(mesh, ownSid, canonicalLayerOf(ownSid, 4)))
      } else {
        parts.push(part(mesh, sid, canonicalLayerOf(sid, 4)))
      }
    }
    for (const child of node.children) {
      walk(child, mapped ?? inherited)
    }
  }
  walk(root, null)
  return { parts, titles }
}

/** Register one attachment GLB's meshes. Single-sid attachments map every
 *  mesh under the one structure; `mapNodes` attachments run the whole-body
 *  node → structure mapping so multi-organ sets (the vertebrae column, the
 *  small intestine with its duodenum/jejunum/ileum) land on their own
 *  per-structure geometry exactly like the United body's own nodes. */
function mapAttachment(root: THREE.Object3D, sid: string, tissue: TissueKey, mapNodes?: boolean): Part[] {
  const parts: Part[] = []
  if (mapNodes) {
    const { parts: mapped } = mapBodyScene(root)
    if (mapped.length > 0) return mapped
  }
  root.traverse((child) => {
    const mesh = child as THREE.Mesh
    if (!mesh.isMesh) return
    if (isExtractionNode(child.name ?? "")) return
    mesh.material = tissueMaterial(tissue)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.nih = true
    parts.push(part(mesh, sid, canonicalLayerOf(sid, 4)))
  })
  return parts
}

/** Meters → the app's body-scale domain (the core atlas body is ~1750 units). */
const BODY_SCALE = 950

/**
 * Normalize a loaded specimen into the app's world frame: uniform scale into
 * the body-scale domain, whole bodies planted feet-on-the-ground, organ
 * specimens centered on the origin so the orbit controls feel native.
 */
function normalizeSpecimen(group: THREE.Group, role: "body" | "organ"): void {
  const box = new THREE.Box3().setFromObject(group)
  if (box.isEmpty()) return
  group.scale.setScalar(BODY_SCALE)
  group.updateMatrixWorld(true)
  const scaled = new THREE.Box3().setFromObject(group)
  if (role === "body") {
    // plant the feet on the ground plane the lights and shadows expect
    group.position.y -= scaled.min.y
  } else {
    const center = scaled.getCenter(new THREE.Vector3())
    group.position.x -= center.x
    group.position.z -= center.z
    group.position.y -= (scaled.min.y + scaled.max.y) / 2
  }
  group.updateMatrixWorld(true)
}

/** Load one NIH 3D / HRA specimen as a BuiltScene. Progress reports 0..1 as
 *  bytes stream in across the body AND its attachments (cache hits resolve
 *  at 1 immediately). */
export function loadNihScene(id: string, onProgress?: (fraction: number) => void): Promise<NihScene> {
  const meta = nihModelById(id)
  if (!meta) return Promise.reject(new Error(`unknown NIH 3D model: ${id}`))
  let built = sceneCache.get(id)
  if (!built) {
    built = (async () => {
      // aggregate the byte progress across the body and its attachments so
      // the progress chip tracks the true remaining download
      const totalBytes = meta.bytes + (meta.attach?.reduce((sum, a) => sum + a.bytes, 0) ?? 0)
      let attachedBytes = 0
      const trackAttachment = (bytes: number) => (fraction: number) => {
        attachedBytes += bytes * Math.max(0, Math.min(1, fraction))
      }
      // the attachments stream in parallel — one failing organ must never
      // take the whole body down
      const attachBuffers: { meta: NihAttachment; buffer: ArrayBuffer }[] = []
      if (meta.attach && meta.attach.length > 0) {
        const settled = await Promise.allSettled(
          meta.attach.map(async (attachment) => ({
            meta: attachment,
            buffer: await fetchModelBytes(attachment.url, trackAttachment(attachment.bytes)),
          })),
        )
        for (const item of settled) {
          if (item.status === "fulfilled") attachBuffers.push(item.value)
        }
        // the attachments' bytes count toward the aggregate once they land
        attachedBytes = attachBuffers.reduce((sum, item) => sum + item.meta.bytes, 0)
      }
      const buffer = await fetchModelBytes(meta.url, (fraction) => {
        onProgress?.(Math.min(0.999, (attachedBytes + meta.bytes * Math.max(0, Math.min(1, fraction))) / totalBytes))
      })
      const gltf = await gltfLoader.parseAsync(buffer, "")
      const group = new THREE.Group()
      const parts: Part[] = []
      if (meta.role === "body") {
        const { parts: bodyParts } = mapBodyScene(gltf.scene)
        parts.push(...bodyParts)
        group.add(gltf.scene)
        // merge the completion attachments in their authored meters frame
        for (const item of attachBuffers) {
          const attachGltf = await gltfLoader.parseAsync(item.buffer, "")
          parts.push(...mapAttachment(attachGltf.scene, item.meta.sid, item.meta.tissue, item.meta.mapNodes))
          group.add(attachGltf.scene)
        }
      } else {
        // a single-organ specimen is one pickable structure
        gltf.scene.traverse((child) => {
          const mesh = child as THREE.Mesh
          if (!mesh.isMesh) return
          if (isExtractionNode(child.name ?? "")) return
          if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals()
          mesh.material = tissueMaterial(meta.tissue)
          mesh.castShadow = true
          mesh.receiveShadow = true
          mesh.userData.nih = true
        })
        const sid = `nih-${meta.id}`
        registerTitle(sid, meta.title)
        parts.push(part(gltf.scene, sid, canonicalLayerOf(sid, meta.tissue === "bone" ? 3 : 4)))
        group.add(gltf.scene)
      }
      normalizeSpecimen(group, meta.role)
      onProgress?.(1)
      return finishScene(group, parts)
    })()
    built.catch(() => sceneCache.delete(id))
    sceneCache.set(id, built)
  }
  return built.then((b) => ({ built: b, meta }))
}

/** Resolve a specimen sid (`nih-3DPX-021022`, `hra-sigmoid-artery`) to its
 *  human title, or null when the sid is not a specimen structure. */
export function nihTitleOf(sid: string): string | null {
  if (sid.startsWith("nih-")) {
    const meta = nihModelById(sid.slice(4))
    return meta ? meta.title : null
  }
  if (sid.startsWith("hra-")) {
    const registered = titleRegistry.get(sid)
    if (registered) return registered
    return titleizeSlug(sid.slice(4))
  }
  // synthetic mapped sids the whole bodies introduce (the heart shell)
  if (sid === "heart") return "Heart"
  return null
}
