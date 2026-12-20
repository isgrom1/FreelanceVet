import { describe, expect, it } from 'vitest';
import type { BehaviorIncident, DentalChart, HusbandryLog } from '@/data/schema';
import { DENTITION, chartSummary, toothName } from './dental';
import { monthlyIncidents, topTriggers } from '@/features/behavior/BehaviorSection';
import { husbandrySeries, husbandrySummary } from '@/features/exotics/HusbandrySection';

describe('odontología, comportamiento y exóticos: cálculos', () => {
  it('piezas Triadan: 42 en perro y 30 en gato', () => {
    expect(Object.values(DENTITION.dog).flat()).toHaveLength(42);
    expect(Object.values(DENTITION.cat).flat()).toHaveLength(30);
    expect(toothName(104)).toBe('Canino');
    expect(toothName(108)).toBe('Premolar 4');
    expect(toothName(309)).toBe('Molar 1');
    const c = { teeth: [{ tooth: 108, findings: ['Fractura'] }, { tooth: 409, findings: ['Ausente'] }, { tooth: 204, findings: [], perio: 2 }] } as unknown as DentalChart;
    expect(chartSummary(c)).toBe('3 piezas con hallazgos · ausente: 1 · fractura: 1');
  });

  it('incidentes por mes y desencadenantes más frecuentes', () => {
    const i = (date: string, triggers: string[]) => ({ date, triggers }) as BehaviorIncident;
    const list = [i('2026-10-05', ['Visitas']), i('2026-12-01', ['visitas', 'Ruidos']), i('2026-12-10', ['Ruidos', 'Visitas'])];
    expect(monthlyIncidents(list, '2026-12-20').map((p) => p.value)).toEqual([1, 0, 2]);
    expect(topTriggers(list)).toEqual([
      { name: 'Visitas', count: 3 },
      { name: 'Ruidos', count: 2 },
    ]);
  });

  it('series de manejo sin valores inventados', () => {
    const h = (date: string, x: Partial<HusbandryLog>) => ({ date, ...x }) as HusbandryLog;
    const s = husbandrySeries([h('2026-12-10', { tempMaxC: 32, humidityPct: 60 }), h('2026-12-01', { tempMinC: 22, tempMaxC: 30 })]);
    expect(s.max.map((p) => p.value)).toEqual([30, 32]);
    expect(s.min.map((p) => p.value)).toEqual([22]);
    expect(s.humidity).toHaveLength(1);
    expect(husbandrySummary(h('2026-12-01', { tempMinC: 22, tempMaxC: 30, shedding: 'incomplete' }))).toBe('22–30 °C · Muda incompleta');
  });
});
