import { describe, expect, it } from 'vitest';
import { defaultProfile, hasSpecialty, profileOf } from './profile';
import { APP_ID } from '@/lib/identity';
import { DB_NAME } from '@/lib/idb';
import { BACKUP_FORMAT } from '@/features/backup/backup';
import { SYNC_FORMAT } from '@/features/sync/engine';
import { aadFor } from '@/data/repo';

describe('identidad de la instalación', () => {
  it('FreelanceVet conserva sus identificadores (datos y respaldos existentes siguen legibles)', () => {
    expect(APP_ID).toBe('freelancevet');
    expect(DB_NAME).toBe('freelancevet');
    expect(BACKUP_FORMAT).toBe('freelancevet-backup');
    expect(SYNC_FORMAT).toBe('freelancevet-sync');
    expect(aadFor('patients', 'p1')).toBe('freelancevet:patients:p1');
  });
});

describe('perfil de trabajo', () => {
  it('sin perfil guardado, cada instalación usa el suyo', () => {
    expect(profileOf(undefined, 'freelancevet')).toMatchObject({ homeVisits: false, clinics: true, specialties: ['nephrology'] });
    expect(profileOf({ profile: undefined }, 'vetcasa')).toMatchObject({ homeVisits: true, clinics: false, specialties: [] });
    expect(defaultProfile('otra')).toMatchObject({ kind: 'general', homeVisits: true, clinics: false });
  });
  it('el perfil guardado manda', () => {
    const p = profileOf({ profile: { homeVisits: true, clinics: true, specialties: [] } }, 'freelancevet');
    expect(p.homeVisits).toBe(true);
    expect(hasSpecialty(p, 'nephrology')).toBe(false);
  });
});
