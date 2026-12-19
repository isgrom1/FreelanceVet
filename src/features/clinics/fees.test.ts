import { describe, expect, it } from 'vitest';
import { honorariosRetentionRate } from './fees';

describe('retención de boletas de honorarios', () => {
  it('sigue el calendario de la Ley 21.133', () => {
    expect(honorariosRetentionRate(2026)).toBe(0.1525);
    expect(honorariosRetentionRate(2027)).toBe(0.16);
    expect(honorariosRetentionRate(2030)).toBe(0.17);
  });
});

describe('varios montos en una misma clínica', () => {
  it('suma cada atención con su monto y permite cambiarlo en una consulta finalizada sin enmienda', async () => {
    const { freshAccount, makePatient, makeTutor } = await import('@/test/helpers');
    const { insert, update } = await import('@/data/repo');
    const { useDataStore, getRecord } = await import('@/data/store');
    const { startConsultation } = await import('@/features/consultations/actions');
    const { clinicMonthFees } = await import('./fees');
    await freshAccount();
    const clinic = await insert('clinics', {
      name: 'Clínica Sur',
      street: 'Av. 1',
      hours: [],
      active: true,
      feePerConsultationCLP: 20000,
      rates: [
        { id: 'r1', name: 'Consulta', amountCLP: 20000 },
        { id: 'r2', name: 'Anestesia', amountCLP: 60000 },
      ],
    });
    const p = await makePatient((await makeTutor()).id, 'Toby');
    const ids = [
      await startConsultation({ patientId: p.id, clinicId: clinic.id }),
      await startConsultation({ patientId: p.id, clinicId: clinic.id, clinicRateId: 'r2' }),
    ];
    for (const id of ids) await update('consultations', id, { status: 'final', finalizedAt: new Date().toISOString() });
    const month = new Date().toISOString().slice(0, 7);
    let f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.byRate.map((r) => [r.name, r.count])).toEqual([
      ['Consulta', 1],
      ['Anestesia', 1],
    ]);
    expect(f.gross).toBe(80000);

    await update('consultations', ids[0], { clinicRateId: 'r2' });
    f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.gross).toBe(120000);
    // Lo clínico sigue protegido.
    await expect(update('consultations', ids[0], { professionalName: 'Otra' })).rejects.toThrow();
  });
});
