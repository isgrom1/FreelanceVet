import { describe, expect, it } from 'vitest';
import { curveStats } from './GlucoseSection';
import { eyeSeries, sideText } from '@/features/eye/EyeSection';
import type { EyeExam } from '@/data/schema';

describe('endocrinología y oftalmología: cálculos', () => {
  it('valor más bajo, más alto y promedio de la curva', () => {
    const s = curveStats({ points: [{ time: '10:00', value: 250 }, { time: '08:00', value: 380 }, { time: '14:00', value: 120 }, { time: '12:00', value: 160 }] });
    expect(s).toEqual({ low: { time: '14:00', value: 120 }, high: { time: '08:00', value: 380 }, mean: 228, n: 4, from: '08:00', to: '14:00' });
  });

  it('series por ojo y resumen sin valores inventados', () => {
    const e = (date: string, od: EyeExam['od'], oi: EyeExam['oi']) => ({ id: date, date, createdAt: date, od, oi }) as EyeExam;
    const list = [e('2026-12-01', { stt: 12, iop: 18 }, { iop: 30 }), e('2026-11-01', { stt: 8 }, {})];
    expect(eyeSeries(list, 'od', 'stt').map((p) => p.value)).toEqual([8, 12]);
    expect(eyeSeries(list, 'oi', 'stt')).toEqual([]);
    expect(sideText({ stt: 12, iop: 18, fluorescein: 'positive' })).toBe('STT 12 mm/min · PIO 18 mmHg · fluoresceína positiva');
    expect(sideText({})).toBe('');
  });
});
