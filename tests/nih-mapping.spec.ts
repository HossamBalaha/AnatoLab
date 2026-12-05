import { describe, expect, it } from 'vitest'
import { sidOfNihNode } from '../src/three/loaders/nih'

/**
 * The whole-body node → structure mapping contract, pinned against the REAL
 * node names read from the HRA reference GLBs (VH_M_United / VH_F_United and
 * the runtime attachment sets): the United bodies' own nodes, the vertebrae
 * column, the liver's Couinaud segments, the biliary tree, the eyes, the
 * heart's sampled chamber series and the female-specific word orders.
 */
describe('the HRA whole-body node → structure mapping', () => {
  it('maps the United bodies\' own nodes onto app structures', () => {
    expect(sidOfNihNode('VHM_heart')).toBe('heart')
    expect(sidOfNihNode('VHM_lungs_L')).toBe('lungs')
    expect(sidOfNihNode('VHF_lungs_R_middle_lobe')).toBe('right-middle-lobe')
    expect(sidOfNihNode('VHM_superior_vena_cava')).toBe('superior-vena-cava')
    expect(sidOfNihNode('VHM_kidney_capsule_L')).toBe('renal-capsule')
    expect(sidOfNihNode('VHF_renal_pyramid_R_a')).toBe('renal-pyramids')
    expect(sidOfNihNode('VHM_minor_calyx_L_a')).toBe('minor-calyx')
    expect(sidOfNihNode('VHM_major_calyx_R_b')).toBe('major-calyx')
    expect(sidOfNihNode('Yao_lymph_node')).toBe('lymph-nodes')
    expect(sidOfNihNode('VHM_spleen')).toBe('spleen')
    expect(sidOfNihNode('VHM_thymus_lobe_L')).toBe('thymus')
    expect(sidOfNihNode('VHM_hyoid')).toBe('hyoid')
  })

  it('strips the VH_[MF]_ prefix the attachment GLBs use (the silent-unmap defect)', () => {
    // the per-organ GLBs name their nodes VH_M_* / VH_F_* (with underscores) —
    // nodeKeyOf must normalize BOTH prefixes or every attachment node falls
    // to a raw hra- slug
    expect(sidOfNihNode('VH_M_cervical_vertebra_1')).toBe('atlas')
    expect(sidOfNihNode('VH_M_cervical_vertebra_2')).toBe('axis')
    expect(sidOfNihNode('VH_M_cervical_vertebra_4')).toBe('cervical-vertebrae')
    expect(sidOfNihNode('VH_M_thoracic_vertebra_12')).toBe('thoracic-vertebrae')
    expect(sidOfNihNode('VH_M_lumbar_vertebra_5')).toBe('lumbar-vertebrae')
    expect(sidOfNihNode('VH_M_liver')).toBe('liver')
    expect(sidOfNihNode('VH_M_pancreas')).toBe('pancreas')
    expect(sidOfNihNode('VH_M_duodenum')).toBe('duodenum')
    expect(sidOfNihNode('VH_M_jejunum')).toBe('jejunum')
    expect(sidOfNihNode('VH_M_ileum')).toBe('ileum')
    expect(sidOfNihNode('VH_F_ligaments_of_uterus_and_ovaries')).toBe('uterus')
  })

  it('maps the liver GLB\'s surfaces, ligaments and Couinaud segments', () => {
    expect(sidOfNihNode('VH_M_bare_area_of_liver')).toBe('liver')
    expect(sidOfNihNode('VH_M_left_lobe_of_liver')).toBe('liver')
    expect(sidOfNihNode('VH_M_couinaud_liver_segment')).toBe('liver')
    expect(sidOfNihNode('VH_M_left_anterolateral_segment')).toBe('liver')
    expect(sidOfNihNode('VH_M_right_posterosuperior_segment')).toBe('liver')
    expect(sidOfNihNode('VH_M_porta_hepatis')).toBe('liver')
    expect(sidOfNihNode('VH_M_falciform_ligament')).toBe('liver')
    // the spleen's own diaphragmatic surface stays the spleen's
    expect(sidOfNihNode('VH_M_diaphragmatic_surface_of_spleen')).toBe('spleen')
    expect(sidOfNihNode('VH_M_diaphragmatic_surface')).toBe('liver')
  })

  it('maps the biliary tree and pancreatic duct system', () => {
    expect(sidOfNihNode('VH_M_biliary_tree')).toBe('bile-duct')
    expect(sidOfNihNode('VH_M_common_bile_duct')).toBe('bile-duct')
    expect(sidOfNihNode('VH_M_cystic_duct')).toBe('gallbladder')
    expect(sidOfNihNode('VH_M_ducts_of_pancreas')).toBe('pancreatic-duct')
    expect(sidOfNihNode('VH_M_dorsal_pancreatic_duct')).toBe('pancreatic-duct')
    expect(sidOfNihNode('VH_M_papilla_of_santorini')).toBe('pancreatic-duct')
    expect(sidOfNihNode('VH_M_sphincter_of_hepatopancreatic_ampulla')).toBe('bile-duct')
  })

  it('maps the eye GLBs onto the app\'s own eye structures', () => {
    expect(sidOfNihNode('VH_M_cornea_L')).toBe('cornea')
    expect(sidOfNihNode('VH_M_iris_R')).toBe('iris')
    expect(sidOfNihNode('VH_M_pupil_L')).toBe('iris')
    expect(sidOfNihNode('VH_M_lens_R')).toBe('lens')
    expect(sidOfNihNode('VH_M_ciliary_body_L')).toBe('ciliary-body')
    expect(sidOfNihNode('VH_M_retina_R')).toBe('retina')
    expect(sidOfNihNode('VH_M_sclera_L')).toBe('sclera')
    expect(sidOfNihNode('VH_M_optic_disc_R')).toBe('optic-disc')
    expect(sidOfNihNode('VH_M_optic_choroid_L')).toBe('choroid')
    expect(sidOfNihNode('VH_M_fovea_R')).toBe('fovea')
    expect(sidOfNihNode('VH_M_macula_lutea_L')).toBe('macula')
    expect(sidOfNihNode('VH_M_vitreous_humor_R')).toBe('vitreous-body')
    expect(sidOfNihNode('VH_M_aqueous_humor_L')).toBe('anterior-chamber')
  })

  it('maps the heart\'s sampled chamber series (HCA/HuBMAP/Pei/SPARC)', () => {
    expect(sidOfNihNode('VHM_heart_HCA_left_atrium')).toBe('left-atrium')
    expect(sidOfNihNode('VHM_heart_HuBMAP_RA_SA_node')).toBe('sa-node')
    expect(sidOfNihNode('VHM_heart_HuBMAP_RA_AV_node')).toBe('av-node')
    expect(sidOfNihNode('VHM_heart_Pei_RV_free_wall')).toBe('right-ventricle')
    expect(sidOfNihNode('VHM_heart_SPARC_RVOT')).toBe('right-ventricle')
    expect(sidOfNihNode('VHM_heart_SPARC_basal_septum')).toBe('interventricular-septum')
    expect(sidOfNihNode('VHM_heart_SPARC_mid_septum')).toBe('interventricular-septum')
    expect(sidOfNihNode('VHM_heart_SPARC_mitral_valve')).toBe('mitral-valve')
    expect(sidOfNihNode('VHM_heart_SPARC_papillary_muscle')).toBe('papillary-muscles')
    expect(sidOfNihNode('VHM_heart_HuBMAP_septum_3cm_fr_apex_including_LAD')).toBe('interventricular-septum')
    expect(sidOfNihNode('VHM_heart_HCA_apex')).toBe('left-ventricle')
    expect(sidOfNihNode('VHM_heart_valve')).toBe('heart')
  })

  it('maps the colon\'s HuBMAP segments and the kidney\'s sampled levels', () => {
    expect(sidOfNihNode('VHM_colon_HuBMAP_ascending_colon')).toBe('ascending-colon')
    expect(sidOfNihNode('VHM_colon_HuBMAP_transverse_colon')).toBe('transverse-colon')
    expect(sidOfNihNode('VHM_colon_HuBMAP_sigmoid_colon')).toBe('sigmoid-colon')
    expect(sidOfNihNode('VHM_colon_HuBMAP_descending_colon')).toBe('descending-colon')
    expect(sidOfNihNode('VHM_spleen_HuBMAP_CC1_2_2x3')).toBe('spleen')
    expect(sidOfNihNode('VHM_kidney_bisection_line_L')).toBe('kidney')
    expect(sidOfNihNode('VHM_hilum_lower_L')).toBe('renal-hilum')
    expect(sidOfNihNode('VHM_hilum_of_spleen')).toBe('spleen')
    expect(sidOfNihNode('VHM_calyx_R')).toBe('major-calyx')
    expect(sidOfNihNode('VHVHM_renal_papilla_L_i')).toBe('renal-papilla')
  })

  it('maps the bronchial tree levels and keeps segment volumes readable', () => {
    expect(sidOfNihNode('VHM_left_main_bronchus')).toBe('bronchi')
    expect(sidOfNihNode('VHM_lungs_left_main_bronchus')).toBe('bronchi')
    expect(sidOfNihNode('VHM_left_superior_lobar_bronchus')).toBe('lobar-bronchi')
    expect(sidOfNihNode('VHM_left_lingula_inferior_bronchi')).toBe('lobar-bronchi')
    expect(sidOfNihNode('VHM_left_apical_bronchus')).toBe('segmental-bronchi')
    expect(sidOfNihNode('VHM_tertiary_bronchi_L')).toBe('segmental-bronchi')
    // the lung's segment VOLUMES stay their own readable hra- parts
    expect(sidOfNihNode('VHM_left_apical_bronchopulmonary_segment')).toBeNull()
  })

  it('maps the female-specific word orders and the uterine ligaments', () => {
    expect(sidOfNihNode('VHF_L_lung_lower_lobe')).toBe('left-lower-lobe')
    expect(sidOfNihNode('VHF_R_lung_middle_lobe')).toBe('right-middle-lobe')
    expect(sidOfNihNode('VHF_left_lungs_L')).toBe('lungs')
    expect(sidOfNihNode('VHF_hepatic_flexture_of_colon')).toBe('transverse-colon')
    expect(sidOfNihNode('VHF_epiglotic_cartilage')).toBe('epiglottis')
    expect(sidOfNihNode('VHF_cardiac_arteries')).toBe('coronary-arteries')
    expect(sidOfNihNode('VHF_left_circumflex_artery')).toBe('circumflex-artery')
    expect(sidOfNihNode('VHF_colic_veins')).toBe('hepatic-portal-vein')
    expect(sidOfNihNode('VHF_left_round_ligament_of_uterus')).toBe('round-ligament-of-uterus')
    expect(sidOfNihNode('VHF_broad_ligament')).toBe('broad-ligament')
    expect(sidOfNihNode('VHF_mesosalpinx_R')).toBe('fallopian-tubes')
    expect(sidOfNihNode('VHF_suspensory_ligament_of_ovary_L')).toBe('ovaries')
  })

  it('never lets broad body needles steal Allen brain regions', () => {
    expect(sidOfNihNode('Allen_basal_forebrain_L')).toBe('limbic-system')
    expect(sidOfNihNode('Allen_midbrain_L')).toBe('midbrain')
    expect(sidOfNihNode('Allen_anterior_horn_of_lateral_ventricle_R')).toBe('brain-ventricles')
  })
})
