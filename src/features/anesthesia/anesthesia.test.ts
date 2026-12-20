import { describe, expect, it } from 'vitest';
import { byTime, durations, formatDuration, minutesBetween, secondsToNext, suggestedAnesthesiaRate } from './anesthesia';
import type { AnesthesiaRecord, Clinic } from '@/data/schema';

const ev = (time: string, kind: AnesthesiaRecord['events'][number]['kind']) => ({ id: time + kind, time, kind });

describe('anestesia: horas y temporizador', () => {
  it('cuenta minutos y ordena aunque cruce la medianoche', () => {
    expect(minutesBetween('10:00', '11:35')).toBe(95);
    expect(minutesBetween('23:50', '00:20')).toBe(30);
    expect(byTime([{ time: '00:10' }, { time: '23:55' }, { time: '23:50' }]).map((x) => x.time)).toEqual(['23:50', '23:55', '00:10']);
    expect(formatDuration(95)).toBe('1 h 35 min');
    expect(formatDuration(40)).toBe('40 min');
  });

  it('calcula las duraciones solo con los hitos registrados', () => {
    expect(durations({ events: [ev('10:00', 'induction'), ev('10:20', 'surgery_start'), ev('11:05', 'surgery_end'), ev('11:15', 'extubation')] })).toEqual({ anesthesia: 75, procedure: 45 });
    expect(durations({ events: [ev('10:00', 'induction')] })).toEqual({ anesthesia: undefined, procedure: undefined });
  });

  it('el temporizador parte con la inducción o el último registro', () => {
    const at = (h: number, m: number, s = 0) => new Date(2026, 11, 20, h, m, s);
    expect(secondsToNext({ vitals: [], events: [], intervalMin: 5 }, at(10, 0))).toBeUndefined();
    expect(secondsToNext({ vitals: [], events: [ev('10:00', 'induction')], intervalMin: 5 }, at(10, 2, 30))).toBe(150);
    const vitals = [{ id: 'a', time: '10:05' }, { id: 'b', time: '10:10' }];
    expect(secondsToNext({ vitals, events: [], intervalMin: 10 }, at(10, 12))).toBe(480);
    expect(secondsToNext({ vitals, events: [], intervalMin: 5 }, at(10, 16))).toBe(-60);
  });

  it('propone el monto de anestesia de la clínica', () => {
    const clinic = { rates: [{ id: 'c', name: 'Consulta', amountCLP: 20000 }, { id: 'a', name: 'Anestesia general', amountCLP: 60000 }] } as Clinic;
    expect(suggestedAnesthesiaRate(clinic)).toBe('a');
    expect(suggestedAnesthesiaRate({ rates: [{ id: 'c', name: 'Consulta', amountCLP: 1 }] } as Clinic)).toBe('c');
  });
});

describe('anestesia: ficha finalizada y cobro', () => {
  it('solo admite adendas y el monto, y se suma al cobro del mes', async () => {
    const { freshAccount, makePatient, makeTutor } = await import('@/test/helpers');
    const { insert, update } = await import('@/data/repo');
    const { useDataStore, getRecord } = await import('@/data/store');
    const { todayISO } = await import('@/lib/dates');
    const { addAnesthesiaAddendum, createAnesthesia, deleteOpenAnesthesia, finalizeAnesthesia } = await import('./anesthesia');
    const { clinicMonthFees } = await import('@/features/clinics/fees');
    const { pdf } = await import('@/pdf');
    await freshAccount();
    const clinic = await insert('clinics', {
      name: 'Clínica Sur',
      street: 'Av. 3',
      hours: [],
      active: true,
      feePerConsultationCLP: 20000,
      rates: [
        { id: 'c', name: 'Consulta', amountCLP: 20000 },
        { id: 'a', name: 'Anestesia', amountCLP: 60000 },
      ],
    });
    const p = await makePatient((await makeTutor()).id, 'Nala');
    const month = todayISO().slice(0, 7);
    const r = await createAnesthesia({ patientId: p.id, date: todayISO(), clinicId: clinic.id, clinicRateId: 'a', procedure: 'Ovariohisterectomía' });
    await update('anesthesiaRecords', r.id, {
      asa: '2',
      drugs: [{ id: 'd1', time: '10:00', name: 'Propofol', dose: '40 mg', route: 'IV' }],
      vitals: [
        { id: 'v1', time: '10:05', hr: 110, spo2: 98, sys: 120 },
        { id: 'v2', time: '10:10', hr: 100, spo2: 99, sys: 110, temp: 37.2 },
      ],
      events: [{ id: 'e1', time: '10:00', kind: 'induction' }],
    });
    let f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.openAnesthesias).toHaveLength(1);
    expect(f.gross).toBe(0);

    const blob = await pdf.anesthesia(r.id);
    expect(blob.size).toBeGreaterThan(1000);

    await finalizeAnesthesia(r.id);
    f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.anesthesias).toHaveLength(1);
    expect(f.gross).toBe(60000);
    await expect(update('anesthesiaRecords', r.id, { asa: '3' })).rejects.toThrow(/adenda/);
    await expect(deleteOpenAnesthesia(r.id)).rejects.toThrow(/adenda/);
    await update('anesthesiaRecords', r.id, { clinicRateId: 'c' });
    await addAnesthesiaAddendum(r.id, 'Se omitió registrar la extubación a las 10:45.');
    expect(getRecord('anesthesiaRecords', r.id)?.addenda).toHaveLength(1);
    f = clinicMonthFees(useDataStore.getState().tables, getRecord('clinics', clinic.id)!, month);
    expect(f.gross).toBe(20000);
  });
});
