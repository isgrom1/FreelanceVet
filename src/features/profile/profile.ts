import { useSettings } from '@/data/hooks';
import type { Settings, WorkProfile } from '@/data/schema';
import { APP_ID } from '@/lib/identity';

export type Specialty = 'nephrology';

/**
 * Perfil por defecto de cada instalación: reproduce exactamente lo que cada app mostraba antes de existir el perfil,
 * para que las cuentas existentes no noten ningún cambio.
 */
const DEFAULT_PROFILES: Record<string, WorkProfile> = {
  vetcasa: { homeVisits: true, clinics: false, specialties: [] },
  freelancevet: { homeVisits: false, clinics: true, specialties: ['nephrology'] },
};
const FALLBACK: WorkProfile = { homeVisits: true, clinics: true, specialties: [] };

export function defaultProfile(appId: string = APP_ID): WorkProfile {
  return DEFAULT_PROFILES[appId] ?? FALLBACK;
}

export function profileOf(settings: Pick<Settings, 'profile'> | undefined, appId: string = APP_ID): WorkProfile {
  return settings?.profile ?? defaultProfile(appId);
}

export function hasSpecialty(p: WorkProfile, s: Specialty): boolean {
  return p.specialties.includes(s);
}

export function useProfile(): WorkProfile {
  return profileOf(useSettings());
}
