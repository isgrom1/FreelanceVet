import { describe, expect, it } from 'vitest';
import { insert, remove } from '@/data/repo';
import { useDataStore } from '@/data/store';
import { freshAccount, makePatient, makeTutor } from '@/test/helpers';
import { irisText, latestRenalStages, renalStagesOf } from './RenalStage';
import { analyteDef, PANELS } from '@/features/exams/analytes';

const tables = () => useDataStore.getState().tables;

describe('etapa IRIS registrada por la profesional', () => {
  it('guarda el historial y muestra la más reciente, sin calcular nada', async () => {
    await freshAccount();
    const t = await makeTutor();
    const p = await makePatient(t.id);
    await insert('renalStages', { patientId: p.id, date: '2026-10-01', stage: 2 });
    const last = await insert('renalStages', { patientId: p.id, date: '2026-12-01', stage: 3, proteinuria: 'p', pressure: 'ht' });
    expect(renalStagesOf(tables(), p.id).map((r) => r.stage)).toEqual([3, 2]);
    expect(latestRenalStages(tables()).get(p.id)?.id).toBe(last.id);
    expect(irisText(last)).toBe('IRIS 3 · Proteinúrico · Hipertenso');
    await remove('renalStages', last.id);
    expect(latestRenalStages(tables()).get(p.id)?.stage).toBe(2);
  });

  it('rechaza etapas fuera de 1 a 4 y pacientes inexistentes', async () => {
    await freshAccount();
    await expect(insert('renalStages', { patientId: 'no-existe', date: '2026-10-01', stage: 2 })).rejects.toThrow();
    const t = await makeTutor();
    const p = await makePatient(t.id);
    // @ts-expect-error etapa inválida a propósito
    await expect(insert('renalStages', { patientId: p.id, date: '2026-10-01', stage: 5 })).rejects.toThrow();
  });

  it('la presión arterial se registra como valor de examen, sin rangos', () => {
    expect(PANELS).toContain('pressure');
    expect(analyteDef('pas')?.unit).toBe('mmHg');
    expect(analyteDef('pad')?.unit).toBe('mmHg');
  });
});
