import type { ImagingModality, ImagingStudy } from '@/data/schema';

/**
 * Plantillas de informe por tipo de estudio: secciones (órganos o regiones) y medidas que se suelen registrar.
 * Basadas en la estructura de los consensos ACVR/ECVDI (informe 2025; ecografía abdominal 2022).
 * Las medidas son solo nombres y unidades: la app nunca trae valores ni rangos normales.
 */
export interface MeasureDef {
  key: string;
  label: string;
  unit: string;
}

export interface ModalityDef {
  label: string;
  short: string;
  sections: Array<{ key: string; title: string }>;
  measures: MeasureDef[];
}

const s = (key: string, title: string) => ({ key, title });
const m = (key: string, label: string, unit: string): MeasureDef => ({ key, label, unit });

export const MODALITIES: Record<ImagingModality, ModalityDef> = {
  abdominal_us: {
    label: 'Ecografía abdominal',
    short: 'Eco abdominal',
    sections: [
      s('liver', 'Hígado'),
      s('gallbladder', 'Vesícula y vías biliares'),
      s('spleen', 'Bazo'),
      s('stomach', 'Estómago'),
      s('small_intestine', 'Intestino delgado'),
      s('colon', 'Colon'),
      s('pancreas', 'Páncreas'),
      s('kidney_l', 'Riñón izquierdo'),
      s('kidney_r', 'Riñón derecho'),
      s('adrenal_l', 'Adrenal izquierda'),
      s('adrenal_r', 'Adrenal derecha'),
      s('bladder', 'Vejiga urinaria'),
      s('reproductive', 'Órganos reproductivos'),
      s('lymph_nodes', 'Linfonodos'),
      s('vessels', 'Vasos abdominales'),
      s('peritoneum', 'Peritoneo y líquido libre'),
    ],
    measures: [
      m('kidney_l_length', 'Riñón izquierdo, longitud', 'cm'),
      m('kidney_r_length', 'Riñón derecho, longitud', 'cm'),
      m('adrenal_l_caudal', 'Adrenal izquierda, polo caudal', 'mm'),
      m('adrenal_r_caudal', 'Adrenal derecha, polo caudal', 'mm'),
      m('bladder_wall', 'Pared vesical', 'mm'),
      m('stomach_wall', 'Pared gástrica', 'mm'),
      m('duodenum_wall', 'Pared duodenal', 'mm'),
      m('jejunum_wall', 'Pared yeyunal', 'mm'),
      m('pancreas_thickness', 'Páncreas, grosor', 'mm'),
    ],
  },
  echo: {
    label: 'Ecocardiografía',
    short: 'Ecocardiografía',
    sections: [
      s('lv', 'Ventrículo izquierdo'),
      s('la', 'Atrio izquierdo'),
      s('mitral', 'Válvula mitral'),
      s('aortic', 'Válvula aórtica y aorta'),
      s('right_heart', 'Corazón derecho'),
      s('tricuspid', 'Válvula tricúspide'),
      s('pulmonic', 'Válvula y arteria pulmonar'),
      s('pericardium', 'Pericardio'),
      s('rhythm', 'Ritmo durante el estudio'),
    ],
    measures: [
      m('la_ao', 'Relación AI/Ao', ''),
      m('lvidd', 'DIVI en diástole (DIVId)', 'mm'),
      m('lvids', 'DIVI en sístole (DIVIs)', 'mm'),
      m('lviddn', 'DIVId normalizado (DIVIdN)', ''),
      m('fs', 'Fracción de acortamiento', '%'),
      m('ivsd', 'Tabique interventricular en diástole', 'mm'),
      m('lvpwd', 'Pared libre del VI en diástole', 'mm'),
      m('ao_vmax', 'Velocidad aórtica máxima', 'm/s'),
      m('pa_vmax', 'Velocidad pulmonar máxima', 'm/s'),
      m('mitral_e', 'Onda E mitral', 'm/s'),
      m('mitral_a', 'Onda A mitral', 'm/s'),
      m('hr', 'Frecuencia cardiaca', 'lpm'),
    ],
  },
  thoracic_rx: {
    label: 'Radiografía de tórax',
    short: 'Rx tórax',
    sections: [
      s('views', 'Proyecciones'),
      s('cardiac', 'Silueta cardiaca'),
      s('pulmonary_vessels', 'Vasos pulmonares'),
      s('lungs', 'Parénquima pulmonar'),
      s('airways', 'Tráquea y bronquios'),
      s('mediastinum', 'Mediastino'),
      s('pleural', 'Espacio pleural'),
      s('skeleton', 'Esqueleto y tejidos blandos'),
    ],
    measures: [m('vhs', 'VHS (escala vertebral cardiaca)', 'v'), m('vlas', 'VLAS', 'v')],
  },
  abdominal_rx: {
    label: 'Radiografía de abdomen',
    short: 'Rx abdomen',
    sections: [
      s('views', 'Proyecciones'),
      s('serosal', 'Detalle seroso'),
      s('liver', 'Hígado'),
      s('spleen', 'Bazo'),
      s('stomach', 'Estómago'),
      s('intestines', 'Intestinos'),
      s('kidneys', 'Riñones'),
      s('bladder', 'Vejiga urinaria'),
      s('reproductive', 'Órganos reproductivos'),
      s('skeleton', 'Esqueleto'),
    ],
    measures: [],
  },
  skeletal_rx: {
    label: 'Radiografía ósea o articular',
    short: 'Rx ósea',
    sections: [s('views', 'Proyecciones y región'), s('bone', 'Hueso'), s('joints', 'Articulaciones'), s('soft_tissue', 'Tejidos blandos')],
    measures: [],
  },
  ocular_us: {
    label: 'Ecografía ocular',
    short: 'Eco ocular',
    sections: [s('od', 'Ojo derecho (OD)'), s('os', 'Ojo izquierdo (OI)')],
    measures: [m('axial_od', 'Longitud axial OD', 'mm'), m('axial_os', 'Longitud axial OI', 'mm')],
  },
  other: {
    label: 'Otro estudio',
    short: 'Estudio',
    sections: [s('findings', 'Hallazgos')],
    measures: [],
  },
};

export const MODALITY_ORDER: ImagingModality[] = ['abdominal_us', 'echo', 'thoracic_rx', 'abdominal_rx', 'skeletal_rx', 'ocular_us', 'other'];

/** Secciones vacías de la plantilla, para un estudio nuevo. */
export function emptySections(modality: ImagingModality): ImagingStudy['sections'] {
  return MODALITIES[modality].sections.map((x) => ({ ...x, findings: '' }));
}

export function studyTitle(st: Pick<ImagingStudy, 'modality' | 'title'>): string {
  return st.title?.trim() || MODALITIES[st.modality].label;
}

/** Medidas para mostrar en el formulario: las de la plantilla y las propias que ya tenga el estudio. */
export function measureSlots(st: Pick<ImagingStudy, 'modality' | 'measurements'>): MeasureDef[] {
  const defs = MODALITIES[st.modality].measures;
  const extra = st.measurements.filter((x) => !defs.some((d) => d.key === x.key)).map(({ key, label, unit }) => ({ key, label, unit }));
  return [...defs, ...extra];
}
