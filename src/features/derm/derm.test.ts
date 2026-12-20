import { describe, expect, it } from 'vitest';
import type { DermExam } from '@/data/schema';
import { dermSummary, extentScore, pruritusSeries, scaleSeries, ZONES, zonesSeries } from './derm';

const ex = (date: string, over: Partial<DermExam> = {}) => ({ id: date, date, createdAt: date, patientId: 'p', zones: [], scales: [], ...over }) as DermExam;

describe('dermatología', () => {
  it('las zonas tienen claves únicas', () => {
    expect(new Set(ZONES.map((z) => z.key)).size).toBe(ZONES.length);
  });

  it('resume, suma intensidades y arma las series en orden', () => {
    const a = ex('2026-11-01', { zones: [{ zone: 'axilla_l', grade: 3, lesions: ['Eritema'] }, { zone: 'forepaw_r', grade: 2, lesions: [] }], pruritus: 8, scales: [{ name: 'CADESI-04', score: 40 }] });
    const b = ex('2026-12-01', { zones: [{ zone: 'axilla_l', grade: 1, lesions: [] }], pruritus: 3, scales: [{ name: 'cadesi-04', score: 12.5 }] });
    expect(extentScore(a)).toBe(5);
    expect(dermSummary(a)).toBe('2 zonas · picazón 8/10 · CADESI-04 40');
    expect(dermSummary(ex('2026-12-02'))).toBe('Sin zonas marcadas');
    expect(pruritusSeries([b, a]).map((p) => p.value)).toEqual([8, 3]);
    expect(zonesSeries([b, a]).map((p) => p.value)).toEqual([5, 1]);
    expect(scaleSeries([b, a])).toEqual([{ name: 'CADESI-04', points: [{ date: '2026-11-01', value: 40 }, { date: '2026-12-01', value: 12.5 }] }]);
  });

  it('un control nuevo parte vacío y se elimina con sus fotos', async () => {
    const { freshAccount, makePatient, makeTutor } = await import('@/test/helpers');
    const { update } = await import('@/data/repo');
    const { useDataStore } = await import('@/data/store');
    const { createDermExam, deleteDermExam, previousDermExam } = await import('./derm');
    await freshAccount();
    const p = await makePatient((await makeTutor()).id, 'Lola');
    const first = await createDermExam(p.id, '2026-11-01');
    await update('dermExams', first.id, { zones: [{ zone: 'face', grade: 2, lesions: ['Alopecia'] }], pruritus: 6 });
    const second = await createDermExam(p.id, '2026-12-01');
    expect(second.zones).toEqual([]);
    expect(second.pruritus).toBeUndefined();
    expect(previousDermExam(useDataStore.getState().tables, second)?.id).toBe(first.id);
    await deleteDermExam(second.id);
    expect(useDataStore.getState().tables.dermExams.has(second.id)).toBe(false);
  });
});
