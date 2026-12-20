import { useSettings } from '@/data/hooks';
import type { Settings, WorkProfile } from '@/data/schema';
import { APP_ID } from '@/lib/identity';

export type Specialty = 'nephrology' | 'imaging' | 'anesthesia' | 'dermatology' | 'cardiology' | 'ophthalmology' | 'endocrinology' | 'neurology' | 'oncology' | 'orthopedics' | 'dentistry' | 'behavior' | 'exotics';

/** Especialidades que se pueden elegir. Las que tienen `tools` traen herramientas propias. */
export const SPECIALTIES: Array<{ id: Specialty; label: string; tools?: string }> = [
  { id: 'nephrology', label: 'Nefrología', tools: 'Agrega el registro de la etapa IRIS y de la presión arterial.' },
  { id: 'imaging', label: 'Imagenología', tools: 'Agrega estudios de imagen con informe por plantilla, medidas, imágenes, comparación y PDF.' },
  { id: 'anesthesia', label: 'Anestesia', tools: 'Agrega la ficha de anestesia: lista de chequeo, ASA, hitos con la hora, temporizador de registros, monitoreo con gráfico, fármacos, PDF y cobro por clínica.' },
  { id: 'dermatology', label: 'Dermatología', tools: 'Agrega controles con mapa de zonas y lesiones, picazón según el tutor, escalas que apliques y fotos de cada zona comparadas con el control anterior.' },
  { id: 'cardiology', label: 'Cardiología', tools: 'Agrega la etapa ACVIM, el objetivo y el registro de frecuencia respiratoria en reposo (con contador), la presión arterial y las ecocardiografías.' },
  { id: 'ophthalmology', label: 'Oftalmología', tools: 'Agrega exámenes por ojo (derecho e izquierdo) con Schirmer, presión intraocular y fluoresceína, y su evolución.' },
  { id: 'endocrinology', label: 'Endocrinología', tools: 'Agrega curvas de glucosa (en casa o en la clínica) con gráfico, valor más bajo y más alto, y comparación entre curvas.' },
  { id: 'neurology', label: 'Neurología', tools: 'Agrega el diario de crisis (fecha, hora, duración, tipo y quién la vio), crisis por mes y días desde la última.' },
  { id: 'oncology', label: 'Oncología', tools: 'Agrega medidas de cada lesión con su cambio en el tiempo y los ciclos de tratamiento con los efectos adversos y el grado que eliges.' },
  { id: 'orthopedics', label: 'Traumatología y rehabilitación', tools: 'Agrega goniometría por articulación y lado, y el puntaje de las escalas que apliques, con su evolución.' },
  { id: 'dentistry', label: 'Odontología', tools: 'Agrega odontogramas de perro y gato (numeración Triadan) con hallazgos y estadio periodontal por pieza, comparados con el anterior.' },
  { id: 'behavior', label: 'Comportamiento', tools: 'Agrega el diario de incidentes con desencadenantes e intensidad, incidentes por mes y los desencadenantes más frecuentes.' },
  { id: 'exotics', label: 'Exóticos y medicina felina', tools: 'Agrega el registro de manejo: temperatura y humedad del ambiente, luz, alimentación y mudas.' },
];

/**
 * Perfil por defecto de cada instalación: reproduce exactamente lo que cada app mostraba antes de existir el perfil,
 * para que las cuentas existentes no noten ningún cambio.
 */
const DEFAULT_PROFILES: Record<string, WorkProfile> = {
  vetcasa: { kind: 'general', homeVisits: true, clinics: false, specialties: [] },
  freelancevet: { kind: 'specialist', homeVisits: false, clinics: true, specialties: ['nephrology'] },
};
const FALLBACK: WorkProfile = { kind: 'general', homeVisits: true, clinics: false, specialties: [] };

export function defaultProfile(appId: string = APP_ID): WorkProfile {
  return DEFAULT_PROFILES[appId] ?? FALLBACK;
}

export function profileOf(settings: Pick<Settings, 'profile'> | undefined, appId: string = APP_ID): WorkProfile {
  return settings?.profile ?? defaultProfile(appId);
}

export function hasSpecialty(p: WorkProfile, s: Specialty): boolean {
  return p.specialties.includes(s);
}

export function useWorkProfile(): WorkProfile {
  return profileOf(useSettings());
}

/** Palabras para las citas: "visita" si solo atiende a domicilio (como en DaniVet), "cita" en los demás casos. */
export function apptWords(p: WorkProfile) {
  const visit = p.homeVisits && !p.clinics;
  return visit
    ? { one: 'visita', One: 'Visita', many: 'visitas', Many: 'Visitas' }
    : { one: 'cita', One: 'Cita', many: 'citas', Many: 'Citas' };
}
