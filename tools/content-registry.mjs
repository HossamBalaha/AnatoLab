/**
 * AnatoLab content registry — the diagram index the content validator checks
 * the shipped SVGs against:
 *   - every diagram listed here must exist as an emitted SVG asset
 *   - its `structs` ids must appear as [data-struct="<id>"] regions inside
 *     that SVG, so the info panel can highlight them
 *
 * `structs`: structure ids that MUST appear as [data-struct="<id>"] regions
 * inside the emitted SVG, so the info panel can highlight them.
 * `sim: true` diagrams belong to physiology sims; their regions are step ids,
 * not anatomy structure ids (excluded from structure validation).
 */
export const DIAGRAMS = [
  // — skeletal regions —
  { key: 'skull', structs: ['frontal', 'parietal', 'temporal', 'occipital', 'sphenoid', 'ethmoid', 'zygomatic', 'maxilla', 'mandible', 'nasal', 'lacrimal', 'palatine', 'vomer', 'inferior-nasal-concha', 'hyoid'] },
  { key: 'vertebral-column', structs: ['atlas', 'axis', 'cervical-vertebrae', 'thoracic-vertebrae', 'lumbar-vertebrae', 'sacrum', 'coccyx', 'intervertebral-discs'] },
  { key: 'thoracic-cage', structs: ['sternum', 'manubrium', 'xiphoid-process', 'ribs', 'costal-cartilages'] },
  { key: 'pectoral-girdle', structs: ['clavicle', 'scapula'] },
  { key: 'upper-limb-bones', structs: ['humerus', 'radius', 'ulna', 'carpal-bones', 'metacarpals', 'phalanges-hand', "capitate", "distal-phalanx-index-finger", "distal-phalanx-little-finger", "distal-phalanx-middle-finger", "distal-phalanx-ring-finger", "distal-phalanx-thumb", "fifth-metacarpal", "first-metacarpal", "fourth-metacarpal", "hamate", "lunate", "middle-phalanx-index-finger", "middle-phalanx-little-finger", "middle-phalanx-middle-finger", "middle-phalanx-ring-finger", "pisiform", "proximal-phalanx-index-finger", "proximal-phalanx-little-finger", "proximal-phalanx-middle-finger", "proximal-phalanx-ring-finger", "proximal-phalanx-thumb", "scaphoid", "second-metacarpal", "third-metacarpal", "trapezium", "trapezoid", "triquetrum"] },
  { key: 'pelvis', structs: ['hip-bone', 'sacrum', 'coccyx'] },
  { key: 'lower-limb-bones', structs: ['femur', 'patella', 'tibia', 'fibula', 'tarsal-bones', 'metatarsals', 'phalanges-foot', "calcaneus", "cuboid", "distal-phalanx-fifth-toe", "distal-phalanx-fourth-toe", "distal-phalanx-great-toe", "distal-phalanx-second-toe", "distal-phalanx-third-toe", "fifth-metatarsal", "first-metatarsal", "fourth-metatarsal", "intermediate-cuneiform", "lateral-cuneiform", "medial-cuneiform", "middle-phalanx-fifth-toe", "middle-phalanx-fourth-toe", "middle-phalanx-second-toe", "middle-phalanx-third-toe", "navicular", "proximal-phalanx-fifth-toe", "proximal-phalanx-fourth-toe", "proximal-phalanx-great-toe", "proximal-phalanx-second-toe", "proximal-phalanx-third-toe", "second-metatarsal", "talus", "third-metatarsal"] },
  // — muscular maps —
  { key: 'muscles-anterior', structs: ['occipitofrontalis', 'orbicularis-oculi', 'orbicularis-oris', 'buccinator', 'masseter', 'temporalis', 'platysma', 'sternocleidomastoid', 'pectoralis-major', 'pectoralis-minor', 'serratus-anterior', 'rectus-abdominis', 'external-oblique', 'internal-oblique', 'transversus-abdominis', 'deltoid', 'biceps-brachii', 'brachialis', 'coracobrachialis', 'brachioradialis', 'flexor-carpi-radialis', 'flexor-carpi-ulnaris', 'palmaris-longus', 'flexor-digitorum-superficialis', 'flexor-digitorum-profundus', 'thenar-group', 'hypothenar-group', 'iliopsoas', 'sartorius', 'quadriceps-femoris', 'adductor-group', 'tibialis-anterior', 'fibularis-longus', 'extensor-digitorum-longus'] },
  { key: 'muscles-posterior', structs: ['trapezius', 'latissimus-dorsi', 'erector-spinae', 'rhomboids', 'occipitofrontalis', 'deltoid', 'supraspinatus', 'infraspinatus', 'subscapularis', 'teres-major', 'triceps-brachii', 'extensor-digitorum', 'extensor-carpi-radialis', 'extensor-carpi-ulnaris', 'gluteus-maximus', 'gluteus-medius', 'gluteus-minimus', 'tensor-fasciae-latae', 'biceps-femoris', 'semitendinosus', 'semimembranosus', 'gastrocnemius', 'soleus', 'levator-ani'] },
  // — cardiovascular —
  { key: 'heart-diagram', structs: ['heart', 'right-atrium', 'right-ventricle', 'left-atrium', 'left-ventricle', 'interventricular-septum', 'tricuspid-valve', 'mitral-valve', 'aortic-valve', 'pulmonary-valve', 'coronary-arteries', 'pericardium', 'sa-node', 'av-node', 'bundle-of-his', 'purkinje-fibers', 'cardiac-conduction-system', 'myocardium', 'endocardium', 'epicardium', 'papillary-muscles', 'chordae-tendineae', 'coronary-sinus', 'capillaries', 'arterioles', 'venules', 'tunica-intima', 'tunica-media', 'tunica-adventitia'] },
  { key: 'vascular-map', structs: ['aorta', 'pulmonary-trunk', 'superior-vena-cava', 'inferior-vena-cava', 'common-carotid-artery', 'subclavian-artery', 'brachial-artery', 'radial-artery', 'ulnar-artery', 'femoral-artery', 'tibial-artery', 'internal-jugular-vein', 'subclavian-vein', 'superficial-arm-veins', 'great-saphenous-vein', 'femoral-vein', 'hepatic-portal-vein', 'renal-artery', 'renal-vein', 'celiac-trunk', 'superior-mesenteric-artery', 'inferior-mesenteric-artery', 'common-iliac-artery', 'external-iliac-artery', 'axillary-artery', 'popliteal-artery', 'brachiocephalic-veins', 'azygos-vein', 'common-iliac-vein', 'superior-thyroid-arteries', 'inferior-thyroid-arteries' ] },
  // — urinary —
  { key: 'kidney-nephron', structs: ['kidney', 'nephron', 'renal-cortex', 'renal-medulla', 'renal-pelvis', 'juxtaglomerular-apparatus', 'renal-pyramids', 'renal-columns', 'minor-calyx', 'major-calyx', 'renal-papilla', 'glomerulus', 'bowman-capsule', 'proximal-tubule', 'loop-of-henle', 'distal-tubule', 'collecting-duct', 'afferent-arteriole', 'efferent-arteriole', 'peritubular-capillaries', 'vasa-recta', 'renal-capsule', 'renal-hilum'] },
  { key: 'urinary-tract', structs: ['kidney', 'ureter', 'urinary-bladder', 'urethra'] },
  // — respiratory —
  { key: 'respiratory-map', structs: ['nasal-cavity', 'pharynx', 'larynx', 'epiglottis', 'thyroid-cartilage', 'cricoid-cartilage', 'trachea', 'bronchi', 'lungs', 'pleura', 'diaphragm', 'alveoli', 'respiratory-membrane', 'right-upper-lobe', 'right-middle-lobe', 'right-lower-lobe', 'left-upper-lobe', 'left-lower-lobe', 'lobar-bronchi', 'bronchioles', 'terminal-bronchioles', 'respiratory-bronchioles', 'alveolar-duct', 'alveolar-sac', 'type-i-pneumocytes', 'type-ii-pneumocytes', 'alveolar-macrophages', 'pulmonary-capillaries', 'visceral-pleura', 'parietal-pleura', 'pleural-cavity'] },
  // — nervous —
  { key: 'brain-sagittal', structs: ['cerebrum', 'cerebellum', 'brainstem', 'midbrain', 'pons', 'medulla-oblongata', 'hippocampus', 'corpus-callosum', 'thalamus', 'hypothalamus', 'frontal-lobe', 'parietal-lobe', 'temporal-lobe', 'occipital-lobe', 'primary-motor-cortex', 'somatosensory-cortex', 'basal-nuclei', 'meninges', 'dura-mater', 'arachnoid-mater', 'pia-mater', 'cerebrospinal-fluid', 'choroid-plexus', 'reticular-formation', 'limbic-system', 'dorsal-root-ganglia'] },
  { key: 'nervous-system-map', structs: ['spinal-cord', 'vagus-nerve', 'phrenic-nerve', 'sciatic-nerve', 'femoral-nerve', 'brachial-plexus', 'intercostal-nerves', 'sympathetic-chain', 'median-nerve', 'ulnar-nerve', 'radial-nerve', 'eye', 'inner-ear', 'cornea', 'lens', 'iris', 'optic-nerve', 'optic-chiasm', 'dorsal-root-ganglia', 'retina', 'choroid', 'sclera', 'ciliary-body', 'vitreous-body', 'anterior-chamber', 'posterior-chamber', 'macula', 'fovea', 'optic-disc'] },
  // — digestive —
  { key: 'digestive-map', structs: ['tongue', 'teeth', 'salivary-glands', 'esophagus', 'stomach', 'duodenum', 'bile-duct', 'small-intestine', 'large-intestine', 'ascending-colon', 'transverse-colon', 'descending-colon', 'appendix', 'rectum', 'liver', 'gallbladder', 'pancreas', 'intestinal-villi', 'oral-cavity', 'hard-palate', 'soft-palate', 'gastric-fundus', 'gastric-body', 'gastric-antrum', 'pylorus', 'rugae', 'parietal-cells', 'chief-cells', 'jejunum', 'ileum', 'ileocecal-valve', 'sigmoid-colon', 'hepatic-lobules', 'portal-triad', 'hepatic-sinusoids', 'kupffer-cells', 'pancreatic-acini'] },
  // — endocrine —
  { key: 'endocrine-map', structs: ['pituitary', 'pineal-gland', 'thyroid', 'parathyroid-glands', 'adrenal-glands', 'pancreatic-islets', 'anterior-pituitary', 'posterior-pituitary', 'thyroid-follicles', 'parafollicular-cells', 'adrenal-cortex', 'adrenal-medulla', 'zona-glomerulosa', 'zona-fasciculata', 'zona-reticularis', 'pancreatic-beta-cells', 'pancreatic-alpha-cells'] },
  // — lymphatic —
  { key: 'lymphatic-map', structs: ['spleen', 'thymus', 'tonsils', 'lymph-nodes', 'thoracic-duct', 'lymphatic-vessels', 'bone-marrow', 'peyer-patches', 'right-lymphatic-duct', 'lymphatic-capillaries', 'cisterna-chyli', 'mucosa-associated-lymphoid-tissue', 't-lymphocytes', 'b-lymphocytes', 'natural-killer-cells', 'dendritic-cells', 'plasma-cells', 'antibodies', 'lymph'] },
  // — integumentary —
  { key: 'skin-layers', structs: ['skin', 'epidermis', 'dermis', 'hair', 'nails', 'sweat-glands', 'sebaceous-glands', 'hypodermis', 'adipose-tissue', 'stratum-basale', 'stratum-spinosum', 'stratum-granulosum', 'stratum-lucidum', 'stratum-corneum', 'dermal-papillae', 'papillary-dermis', 'reticular-dermis', 'melanocytes', 'keratinocytes', 'langerhans-cells', 'eccrine-glands', 'apocrine-glands', 'arrector-pili', 'hair-follicle', 'meissner-corpuscles', 'pacinian-corpuscles'] },
  // — reproductive —
  { key: 'reproductive-male', structs: ['testes', 'epididymis', 'vas-deferens', 'seminal-vesicles', 'prostate', 'penis', 'seminiferous-tubules', 'sertoli-cells', 'leydig-cells', 'bulbourethral-glands'] },
  { key: 'reproductive-female', structs: ['ovaries', 'fallopian-tubes', 'uterus', 'vagina', 'vulva', 'mammary-glands', 'endometrium', 'myometrium', 'cervix-structure', 'ovarian-follicle', 'corpus-luteum', 'fimbriae'] },
  { key: 'blood-composition', structs: ['plasma', 'erythrocytes', 'hemoglobin', 'leukocytes', 'platelets'] },
  { key: 'bone-histology', structs: ['compact-bone', 'spongy-bone', 'osteon', 'central-canal', 'canaliculi', 'lacunae', 'periosteum', 'endosteum', 'osteoblasts', 'osteoclasts', 'osteocytes', 'medullary-cavity', 'long-bone', 'synovial-joint', 'epiphyseal-line', 'growth-plate', 'red-bone-marrow', 'yellow-bone-marrow', 'articular-cartilage', 'synovial-membrane', 'synovial-fluid', 'joint-capsule'] },
  { key: 'muscle-histology', structs: ['skeletal-muscle-tissue', 'sarcolemma', 'sarcoplasmic-reticulum', 'transverse-tubules', 'myofibrils', 'sarcomere', 'actin-myofilaments', 'myosin', 'troponin-complex', 'neuromuscular-junction', 'motor-unit', 'muscle-spindle', 'creatine-phosphate-system'] },
  // — physiology sim diagrams (regions are step ids, not structures) —
  { key: 'wiggers', sim: true, structs: [] },
  { key: 'heart-flow-diagram', sim: true, structs: [] },
  { key: 'nephron-flow', sim: true, structs: [] },
  { key: 'respiratory-mechanics-diagram', sim: true, structs: [] },
  { key: 'action-potential-diagram', sim: true, structs: [] },
  { key: 'sarcomere-diagram', sim: true, structs: [] },
  { key: 'endocrine-axis-diagram', sim: true, structs: [] },
  { key: 'digestion-path-diagram', sim: true, structs: [] },
  { key: 'calcium-loop', sim: true, structs: [] },
  { key: 'clotting-cascade', sim: true, structs: [] },
  { key: 'eye-optics', sim: true, structs: [] },
  { key: 'hearing-path', sim: true, structs: [] },
  { key: 'ovarian-cycle', sim: true, structs: [] },
  { key: 'chemoreception-map', sim: true, structs: [] },
  { key: 'somatic-senses-diagram', sim: true, structs: [] },
  { key: 'cell-tonicity', sim: true, structs: [] },
  { key: 'vestibular-apparatus', sim: true, structs: [] },
  { key: 'baroreflex-arc', sim: true, structs: [] },
  { key: 'fetal-shunts', sim: true, structs: [] },
  { key: 'pain-gate', sim: true, structs: [] },
  { key: 'sleep-hypnogram', sim: true, structs: [] },
]

// ——— cranial nerves (hand-drawn diagram; regions are the nerves) ———
DIAGRAMS.push({
  key: 'cranial-nerves',
  structs: [
    'cn-i-olfactory', 'cn-ii-optic', 'cn-iii-oculomotor', 'cn-iv-trochlear',
    'cn-v-trigeminal', 'cn-vi-abducens', 'cn-vii-facial', 'cn-viii-vestibulocochlear',
    'cn-ix-glossopharyngeal', 'cn-x-vagus', 'cn-xi-accessory', 'cn-xii-hypoglossal',
    'circle-of-willis',
  ],
})

// ——— the fine-structure layer ———
// the chip ids each diagram must carry as [data-struct] regions (the
// microstructure strips below the base artwork); ids only — the labels
// and tooltips live in the emitted SVGs themselves.
const MICRO = {
  'upper-limb-bones': ["scaphoid", "lunate", "triquetrum", "pisiform", "trapezium", "trapezoid", "capitate", "hamate", "first-metacarpal", "second-metacarpal", "third-metacarpal", "fourth-metacarpal", "fifth-metacarpal", "proximal-phalanx-thumb", "distal-phalanx-thumb", "proximal-phalanx-index-finger", "middle-phalanx-index-finger", "distal-phalanx-index-finger", "proximal-phalanx-middle-finger", "middle-phalanx-middle-finger", "distal-phalanx-middle-finger", "proximal-phalanx-ring-finger", "middle-phalanx-ring-finger", "distal-phalanx-ring-finger", "proximal-phalanx-little-finger", "middle-phalanx-little-finger", "distal-phalanx-little-finger"],
  'lower-limb-bones': ["calcaneus", "talus", "navicular", "cuboid", "medial-cuneiform", "intermediate-cuneiform", "lateral-cuneiform", "first-metatarsal", "second-metatarsal", "third-metatarsal", "fourth-metatarsal", "fifth-metatarsal", "proximal-phalanx-great-toe", "distal-phalanx-great-toe", "proximal-phalanx-second-toe", "middle-phalanx-second-toe", "distal-phalanx-second-toe", "proximal-phalanx-third-toe", "middle-phalanx-third-toe", "distal-phalanx-third-toe", "proximal-phalanx-fourth-toe", "middle-phalanx-fourth-toe", "distal-phalanx-fourth-toe", "proximal-phalanx-fifth-toe", "middle-phalanx-fifth-toe", "distal-phalanx-fifth-toe"],
  'bone-histology': ["long-bone", "synovial-joint", "articular-cartilage", "synovial-membrane", "synovial-fluid", "joint-capsule", "growth-plate", "red-bone-marrow", "yellow-bone-marrow", "epiphyseal-line"],
  'heart-diagram': ["heart", "pericardial-cavity", "fibrous-pericardium", "serous-pericardium", "left-bundle-branch", "right-bundle-branch", "foramen-ovale", "ductus-arteriosus", "ductus-venosus", "umbilical-vein", "umbilical-arteries", "bundle-of-his", "purkinje-fibers", "cardiac-conduction-system", "myocardium", "endocardium", "epicardium", "papillary-muscles", "chordae-tendineae", "coronary-sinus", "capillaries", "arterioles", "venules", "tunica-intima", "tunica-media", "tunica-adventitia", "fossa-ovalis", "moderator-band", "left-coronary-artery", "right-coronary-artery", "circumflex-artery", "left-anterior-descending-artery", "middle-cardiac-vein", "great-cardiac-vein", "anterior-cardiac-veins"],
  'muscle-histology': ["skeletal-muscle-tissue", "type-i-fibers", "type-ii-fibers", "titin", "dystrophin", "tropomyosin", "motor-end-plate", "acetylcholine-receptor", "synaptic-vesicles", "endomysium", "perimysium", "epimysium", "golgi-tendon-organ", "aponeurosis", "deep-fascia"],
  'vascular-map': ["endothelium", "vasa-vasorum", "metarteriole", "precapillary-sphincter", "anastomosis", "basilar-artery", "dural-venous-sinuses", "venous-valves"],
  'brain-sagittal': ["gray-matter", "white-matter", "dorsal-root", "ventral-root", "spinal-nerve", "cauda-equina", "corticospinal-tract", "spinothalamic-tract", "dorsal-column-tract", "brain-ventricles", "frontal-lobe", "parietal-lobe", "temporal-lobe", "occipital-lobe", "primary-motor-cortex", "somatosensory-cortex", "basal-nuclei", "meninges", "dura-mater", "arachnoid-mater", "pia-mater", "cerebrospinal-fluid", "choroid-plexus", "reticular-formation", "limbic-system", "dorsal-root-ganglia", "falx-cerebri", "tentorium-cerebelli", "arachnoid-granulations", "epidural-space", "subarachnoid-space", "precentral-gyrus", "postcentral-gyrus", "broca-area", "wernicke-area", "internal-capsule", "substantia-nigra", "caudate-nucleus", "putamen"],
  'respiratory-map': ["nasal-septum", "nasal-conchae", "paranasal-sinuses", "vocal-folds", "glottis", "arytenoid-cartilage", "pulmonary-arteries", "pulmonary-veins", "surfactant", "alveolar-pore", "respiratory-membrane", "right-upper-lobe", "right-middle-lobe", "right-lower-lobe", "left-upper-lobe", "left-lower-lobe", "lobar-bronchi", "bronchioles", "terminal-bronchioles", "respiratory-bronchioles", "alveolar-duct", "alveolar-sac", "type-i-pneumocytes", "type-ii-pneumocytes", "alveolar-macrophages", "pulmonary-capillaries", "visceral-pleura", "parietal-pleura", "pleural-cavity", "olfactory-epithelium", "nasal-vestibule", "pharyngeal-tonsil", "carina", "segmental-bronchi", "pulmonary-hilum", "cardiac-notch", "costodiaphragmatic-recess", "intrinsic-laryngeal-muscles", "cricothyroid-membrane", "olfactory-bulb"],
  'digestive-map': ["oral-cavity", "oral-vestibule", "hard-palate", "soft-palate", "fauces", "gingiva", "tooth-enamel", "tooth-dentin", "tooth-pulp", "periodontal-ligament", "lower-esophageal-sphincter", "gastric-fundus", "gastric-body", "gastric-antrum", "pylorus", "rugae", "gastric-pits", "parietal-cells", "chief-cells", "g-cells", "jejunum", "ileum", "ileocecal-valve", "intestinal-villi", "enterocytes", "goblet-cells", "intestinal-crypts", "sigmoid-colon", "hepatic-lobules", "portal-triad", "hepatic-sinusoids", "kupffer-cells", "mesentery", "greater-omentum", "internal-anal-sphincter", "external-anal-sphincter", "pancreatic-acini", "pancreatic-duct", "taste-buds", "lingual-papillae", "parotid-duct", "brunner-glands", "plicae-circulares", "anal-columns", "sublingual-glands", "submandibular-duct", "anal-transition-zone", "mesoappendix", "taeniae-coli", "haustra"],
  'endocrine-map': ["hypothalamic-nuclei", "supraoptic-nucleus", "paraventricular-nucleus", "hypophyseal-portal-system", "thyroid-isthmus", "parathyroid-chief-cells", "oxyphil-cells", "chromaffin-cells", "anterior-pituitary", "posterior-pituitary", "thyroid-follicles", "parafollicular-cells", "adrenal-cortex", "adrenal-medulla", "zona-glomerulosa", "zona-fasciculata", "zona-reticularis", "pancreatic-beta-cells", "pancreatic-alpha-cells", "somatotropes", "thyrotropes", "corticotropes", "gonadotropes", "lactotropes", "pituicytes", "chromophobes", "hypothalamo-hypophyseal-tract", "infundibulum", "thyroid-colloid"],
  'kidney-nephron': ["interlobar-arteries", "interlobular-arteries", "macula-densa", "mesangial-cells", "podocytes", "glomerular-basement-membrane", "fenestrated-endothelium", "arcuate-arteries", "renal-pyramids", "renal-columns", "minor-calyx", "major-calyx", "renal-papilla", "glomerulus", "bowman-capsule", "proximal-tubule", "loop-of-henle", "distal-tubule", "collecting-duct", "afferent-arteriole", "efferent-arteriole", "peritubular-capillaries", "vasa-recta", "renal-capsule", "renal-hilum", "renal-fascia", "perirenal-fat", "filtration-slit-diaphragm", "medullary-ray", "juxtaglomerular-cells", "arcuate-veins", "interlobular-veins", "stellate-veins", "renal-sinus", "juxtamedullary-nephrons", "papillary-ducts"],
  'urinary-tract': ["internal-urethral-sphincter", "external-urethral-sphincter"],
  'lymphatic-map': ["red-pulp", "white-pulp", "thymic-cortex", "thymic-medulla", "germinal-center", "high-endothelial-venules", "complement-proteins", "memory-lymphocytes", "lymphatic-capillaries", "cisterna-chyli", "mucosa-associated-lymphoid-tissue", "t-lymphocytes", "b-lymphocytes", "natural-killer-cells", "dendritic-cells", "plasma-cells", "antibodies", "lymph", "splenic-cords", "paracortex", "afferent-lymphatics", "efferent-lymphatics", "splenic-trabeculae", "marginal-zone", "medullary-cords", "subcapsular-sinus"],
  'skin-layers': ["nail-matrix", "nail-bed", "nail-root", "hair-shaft", "hair-bulb", "merkel-cells", "free-nerve-endings", "hair-root-plexus", "stratum-basale", "stratum-spinosum", "stratum-granulosum", "stratum-lucidum", "stratum-corneum", "dermal-papillae", "papillary-dermis", "reticular-dermis", "melanocytes", "keratinocytes", "langerhans-cells", "eccrine-glands", "apocrine-glands", "arrector-pili", "hair-follicle", "meissner-corpuscles", "pacinian-corpuscles", "eponychium", "hyponychium", "dermal-root-sheath", "sweat-pore"],
  'reproductive-male': ["seminiferous-tubules", "sertoli-cells", "leydig-cells", "spermatogonia", "spermatozoon", "blood-testis-barrier", "bulbourethral-glands", "scrotum", "spermatic-cord", "ejaculatory-duct", "prostatic-urethra"],
  'reproductive-female': ["ovarian-follicle", "granulosa-cells", "theca-cells", "zona-pellucida", "corpus-luteum", "corpus-albicans", "fimbriae", "endometrium", "myometrium", "perimetrium", "cervix-structure", "cervical-mucus", "spiral-arteries", "placenta", "umbilical-cord", "mammary-glands", "broad-ligament", "rectouterine-pouch", "bartholin-glands", "cervical-os", "round-ligament-of-uterus", "vulva"],
  'nervous-system-map': ["dorsal-root-ganglia", "retina", "choroid", "sclera", "ciliary-body", "vitreous-body", "anterior-chamber", "posterior-chamber", "macula", "fovea", "optic-disc"],
  'pelvis': ["pubic-symphysis"],
  'skull': ["fontanelles", "coronal-suture"],
  'vertebral-column': ["annulus-fibrosus", "nucleus-pulposus", "intervertebral-foramen"],
}

// ——— fine-structure layer ———
// every chip id joins its diagram's required region list, keeping the
// registry and the emitted SVGs in lock-step.
for (const d of DIAGRAMS) {
  const items = MICRO[d.key]
  if (items) d.structs.push(...items)
}

export const diagramKeys = DIAGRAMS.map((d) => d.key)

/** UI icon ids emitted by agent/generators/icons.mjs */
export const ICONS = [
  'sys-skeletal', 'sys-muscular', 'sys-cardiovascular', 'sys-urinary', 'sys-respiratory',
  'sys-nervous', 'sys-digestive', 'sys-endocrine', 'sys-lymphatic', 'sys-integumentary',
  'sys-reproductive',
  'mode-id3d', 'mode-mcq', 'mode-flashcards', 'mode-exam',
  'ctl-layers', 'ctl-isolate', 'ctl-clip', 'ctl-screenshot', 'ctl-search', 'ctl-reset',
  'lab-play', 'lab-pause', 'lab-step', 'lab-knob', 'lab-graph',
]
