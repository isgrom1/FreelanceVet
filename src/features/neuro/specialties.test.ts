import { describe, expect, it } from 'vitest';
import type { OrthoExam, Seizure, TumorMeasure } from '@/data/schema';
import { daysSince, durationText, monthlyCounts } from './SeizureSection';
import { lesionSummaries } from '@/features/onco/OncoSection';
import { jointSummaries, rangeOf } from '@/features/ortho/OrthoSection';

describe('neurología, oncología y traumatología: cálculos', () => {
  it('crisis por mes, con meses sin crisis en cero', () => {
    const s = (date: string, count?: number) => ({ date, count }) as Seizure;
    expect(monthlyCounts([s('2026-10-03'), s('2026-12-01', 3), s('2026-12-15')], '2026-12-20').map((p) => [p.date, p.value])).toEqual([
      ['2026-10-01', 1],
      ['2026-11-01', 0],
      ['2026-12-01', 4],
    ]);
    expect(daysSince('2026-12-15', '2026-12-20')).toBe(5);
    expect(durationText(95)).toBe('1 min 35 s');
    expect(durationText(40)).toBe('40 s');
  });

  it('cambio del diámetro mayor por lesión, sin clasificar la respuesta', () => {
    const m = (date: string, lesion: string, dims: number[]) => ({ id: date + lesion, date, createdAt: date, lesion, dims }) as TumorMeasure;
    const [l] = lesionSummaries([m('2026-12-01', 'Nódulo M2', [24, 15]), m('2026-10-01', 'nódulo m2', [30, 20]), m('2026-11-01', 'Nódulo M2', [20])]);
    expect(l.points.map((p) => p.value)).toEqual([30, 20, 24]);
    expect(l.fromFirst).toBe(-20);
    expect(l.fromMin).toBe(20);
  });

  it('rango de movimiento por articulación y lado', () => {
    expect(rangeOf({ flexion: 40, extension: 160 })).toBe(120);
    expect(rangeOf({ flexion: 40 })).toBeUndefined();
    const e = (date: string, joints: OrthoExam['joints']) => ({ id: date, date, createdAt: date, joints, scales: [] }) as unknown as OrthoExam;
    const [j] = jointSummaries([e('2026-12-01', [{ joint: 'stifle', side: 'L', flexion: 45, extension: 150 }]), e('2026-11-01', [{ joint: 'stifle', side: 'L', flexion: 60, extension: 140 }])]);
    expect(j.points.map((p) => p.value)).toEqual([80, 105]);
    expect(j.last.date).toBe('2026-12-01');
  });
});
