import * as THREE from 'three'
import type { SystemId } from '@/lib/utils'
import type { BuiltScene } from './builders/base'
import { buildSkeletal } from './builders/skeletal'
import { buildMuscular } from './builders/muscular'
import { buildCardiovascular } from './builders/cardiovascular'
import { buildUrinary } from './builders/urinary'
import { buildRespiratory } from './builders/respiratory'
import { buildNervous } from './builders/nervous'
import { buildDigestive } from './builders/digestive'
import { buildEndocrine } from './builders/endocrine'
import { buildLymphatic } from './builders/lymphatic'
import { buildIntegumentary } from './builders/integumentary'
import { buildReproductive } from './builders/reproductive'

const REGISTRY: Record<SystemId, () => BuiltScene> = {
  skeletal: buildSkeletal,
  muscular: buildMuscular,
  cardiovascular: buildCardiovascular,
  urinary: buildUrinary,
  respiratory: buildRespiratory,
  nervous: buildNervous,
  digestive: buildDigestive,
  endocrine: buildEndocrine,
  lymphatic: buildLymphatic,
  integumentary: buildIntegumentary,
  reproductive: buildReproductive,
}

export function buildSystem(system: SystemId): BuiltScene {
  return REGISTRY[system]()
}

/** Home-hero composite: bones + heart & great vessels + lungs + brain. */
export function buildHero(): BuiltScene {
  const skeleton = buildSkeletal()
  const cardio = buildCardiovascular()
  const resp = buildRespiratory()
  const nerv = buildNervous()
  const keep = new Set<string>([
    'frontal', 'parietal', 'temporal', 'occipital', 'sphenoid', 'ethmoid', 'zygomatic',
    'maxilla', 'mandible', 'nasal', 'lacrimal', 'palatine', 'vomer', 'inferior-nasal-concha', 'hyoid',
    'atlas', 'axis', 'cervical-vertebrae', 'thoracic-vertebrae', 'lumbar-vertebrae', 'sacrum',
    'coccyx', 'intervertebral-discs', 'sternum', 'ribs', 'costal-cartilages', 'clavicle', 'scapula',
    'humerus', 'radius', 'ulna', 'carpal-bones', 'metacarpals', 'phalanges-hand', 'hip-bone',
    'femur', 'patella', 'tibia', 'fibula', 'tarsal-bones', 'metatarsals', 'phalanges-foot',
    'right-atrium', 'right-ventricle', 'left-atrium', 'left-ventricle', 'interventricular-septum',
    'tricuspid-valve', 'mitral-valve', 'aortic-valve', 'pulmonary-valve', 'coronary-arteries',
    'sa-node', 'av-node', 'aorta', 'pulmonary-trunk', 'superior-vena-cava', 'inferior-vena-cava',
    'common-carotid-artery', 'subclavian-artery', 'brachial-artery', 'radial-artery', 'ulnar-artery',
    'femoral-artery', 'tibial-artery', 'internal-jugular-vein', 'subclavian-vein',
    'superficial-arm-veins', 'great-saphenous-vein', 'femoral-vein', 'hepatic-portal-vein',
    'renal-artery', 'renal-vein',
    'trachea', 'bronchi', 'lungs', 'diaphragm',
    'cerebrum', 'cerebellum', 'brainstem',
  ])
  const parts = [...skeleton.parts, ...cardio.parts, ...resp.parts, ...nerv.parts].filter((p) => keep.has(p.sid))
  const group = new THREE.Group()
  for (const p of parts) group.add(p.mesh)
  const bounds = new THREE.Box3()
  group.updateMatrixWorld(true)
  for (const p of parts) bounds.expandByObject(p.mesh)
  return { group, parts, bounds }
}
