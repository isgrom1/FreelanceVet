import { describe, expect, it } from 'vitest';
import { averageReadings, parseReadings, perMinute, readingsSpread, respRateSeries } from './cardio';
import type { CardioStage, RespRate } from '@/data/schema';

describe('cardiología: cálculos', () => {
  it('lee las lecturas escritas de varias formas y rechaza lo que no es un número válido', () => {
    expect(parseReadings('150, 160 155')).toEqual([150, 160, 155]);
    expect(parseReadings('150\n160;170/180')).toEqual([150, 160, 170, 180]);
    expect(parseReadings('')).toEqual([]);
    expect(parseReadings('150, abc')).toBeNull();
    expect(parseReadings('150,5')).toBeNull(); // «150,5» se lee como 150 y 5: el 5 no es válido.
    expect(parseReadings('1500')).toBeNull();
  });

  it('promedia, con o sin la primera lectura', () => {
    expect(averageReadings([180, 150, 160, 155], false)).toEqual({ used: [180, 150, 160, 155], mean: 161 });
    expect(averageReadings([180, 150, 160, 155], true)).toEqual({ used: [150, 160, 155], mean: 155 });
    expect(averageReadings([170], true)).toEqual({ used: [170], mean: 170 });
    expect(averageReadings([], false)).toBeNull();
    expect(readingsSpread([150, 160, 155])).toBe(10);
  });

  it('convierte las respiraciones contadas a por minuto', () => {
    expect(perMinute(7, 15)).toBe(28);
    expect(perMinute(12, 30)).toBe(24);
    expect(perMinute(25, 60)).toBe(25);
  });

  it('compara cada frecuencia con el objetivo que regía en esa fecha', () => {
    const st = (date: string, respRateTarget?: number) => ({ date, createdAt: date, respRateTarget }) as CardioStage;
    const rr = (date: string, rate: number) => ({ date, createdAt: date, rate, source: 'tutor' }) as RespRate;
    const s = respRateSeries([rr('2026-12-10', 40), rr('2026-12-01', 28), rr('2026-11-01', 35)], [st('2026-11-15', 30), st('2026-12-05', 35)]);
    expect(s.map((p) => [p.date, p.value, p.high, p.flag])).toEqual([
      ['2026-11-01', 35, undefined, undefined],
      ['2026-12-01', 28, 30, 'normal'],
      ['2026-12-10', 40, 35, 'high'],
    ]);
  });
});

describe('cardiología: registros', () => {
  it('guarda etapa, objetivo, presión y frecuencias, y la etapa vigente es la última con etapa', async () => {
    const { freshAccount, makePatient, makeTutor } = await import('@/test/helpers');
    const { insert } = await import('@/data/repo');
    const { useDataStore } = await import('@/data/store');
    const { currentAcvim, currentTarget, latestAcvim, pressuresOf, respRatesOf } = await import('./cardio');
    await freshAccount();
    const p = await makePatient((await makeTutor()).id, 'Toby');
    await insert('cardioStages', { patientId: p.id, date: '2026-11-01', stage: 'B2', disease: 'Degeneración mixomatosa mitral', respRateTarget: 30 });
    await insert('cardioStages', { patientId: p.id, date: '2026-12-01', respRateTarget: 35 });
    await insert('bloodPressures', { patientId: p.id, date: '2026-12-01', readings: [180, 150, 160], discardFirst: true, systolic: 155 });
    await insert('respRates', { patientId: p.id, date: '2026-12-02', rate: 26, source: 'clinic' });
    const t = useDataStore.getState().tables;
    expect(currentAcvim(t, p.id)?.stage).toBe('B2');
    expect(latestAcvim(t).get(p.id)?.date).toBe('2026-11-01');
    expect(currentTarget(t, p.id)).toEqual({ value: 35, date: '2026-12-01' });
    expect(pressuresOf(t, p.id)[0].systolic).toBe(155);
    expect(respRatesOf(t, p.id)[0].rate).toBe(26);
    // Validación del esquema: sin lecturas no se guarda.
    await expect(insert('bloodPressures', { patientId: p.id, date: '2026-12-01', readings: [], systolic: 150 })).rejects.toThrow();
  });
});
