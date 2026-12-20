import { insert } from '@/data/repo';
import type { DentalChart } from '@/data/schema';
import type { Tables } from '@/data/store';

/**
 * Odontología: piezas por cuadrante según la numeración Triadan modificada (perro 42, gato 30; regla del 4 y del 9).
 * La app no diagnostica: muestra el odontograma y lo que ella marca.
 */
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

export const DENTITION: Record<DentalChart['dentition'], Record<1 | 2 | 3 | 4, number[]>> = {
  dog: { 1: range(101, 110), 2: range(201, 210), 3: range(301, 311), 4: range(401, 411) },
  cat: {
    1: [101, 102, 103, 104, 106, 107, 108, 109],
    2: [201, 202, 203, 204, 206, 207, 208, 209],
    3: [301, 302, 303, 304, 307, 308, 309],
    4: [401, 402, 403, 404, 407, 408, 409],
  },
};

export const QUADRANT_LABEL: Record<1 | 2 | 3 | 4, string> = {
  1: 'Maxilar derecho (100)',
  2: 'Maxilar izquierdo (200)',
  3: 'Mandíbula izquierda (300)',
  4: 'Mandíbula derecha (400)',
};

export function toothName(tooth: number): string {
  const n = tooth % 100;
  if (n <= 3) return `Incisivo ${n}`;
  if (n === 4) return 'Canino';
  if (n <= 8) return `Premolar ${n - 4}`;
  return `Molar ${n - 8}`;
}

export const FINDINGS = [
  'Ausente',
  'Extracción realizada',
  'Fractura',
  'Resorción',
  'Movilidad',
  'Cálculo',
  'Gingivitis',
  'Retracción gingival',
  'Furca expuesta',
  'Desgaste',
  'Decoloración',
  'Diente deciduo persistente',
] as const;

const newestFirst = (a: DentalChart, b: DentalChart) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function dentalChartsOf(t: Tables, patientId: string): DentalChart[] {
  return [...t.dentalCharts.values()].filter((c) => c.patientId === patientId).sort(newestFirst);
}

export function previousChart(t: Tables, c: DentalChart): DentalChart | undefined {
  return dentalChartsOf(t, c.patientId).find((x) => x.id !== c.id && newestFirst(x, c) > 0);
}

export function chartSummary(c: DentalChart): string {
  const marked = c.teeth.filter((x) => x.findings.length || x.perio !== undefined);
  const count = (f: string) => c.teeth.filter((x) => x.findings.includes(f)).length;
  const parts = [marked.length === 0 ? 'Sin piezas marcadas' : marked.length === 1 ? '1 pieza con hallazgos' : `${marked.length} piezas con hallazgos`];
  for (const f of ['Ausente', 'Extracción realizada', 'Fractura', 'Resorción']) {
    const n = count(f);
    if (n) parts.push(`${f.toLowerCase()}: ${n}`);
  }
  return parts.join(' · ');
}

/** Dentición sugerida por la especie del paciente (gato si el nombre de la especie lo dice; si no, perro). */
export function dentitionFor(t: Tables, patientId: string): DentalChart['dentition'] {
  const p = t.patients.get(patientId);
  const sp = p ? t.species.get(p.speciesId) : undefined;
  return sp && /gat|felin|cat/i.test(sp.name) ? 'cat' : 'dog';
}

/** Odontograma nuevo y vacío: nada se copia del anterior. */
export async function createDentalChart(t: Tables, patientId: string, date: string): Promise<DentalChart> {
  return insert('dentalCharts', { patientId, date, dentition: dentitionFor(t, patientId), teeth: [] }, { summary: 'Odontograma creado' });
}
