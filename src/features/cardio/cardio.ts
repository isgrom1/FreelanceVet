import type { BloodPressure, CardioStage, RespRate } from '@/data/schema';
import type { Tables } from '@/data/store';
import type { ChartPoint } from '@/features/exams/LabChart';

/**
 * Cardiología: lo que la profesional registra (etapa ACVIM, objetivo de frecuencia respiratoria, presión arterial y
 * frecuencias contadas). La app ordena, promedia y grafica; no clasifica ni sugiere etapas.
 */

const newestFirst = <T extends { date: string; createdAt: string }>(a: T, b: T) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
const oldestFirst = <T extends { date: string; createdAt: string }>(a: T, b: T) => -newestFirst(a, b);

export function cardioStagesOf(t: Tables, patientId: string): CardioStage[] {
  return [...t.cardioStages.values()].filter((r) => r.patientId === patientId).sort(newestFirst);
}

/** Última etapa ACVIM registrada (las evaluaciones sin etapa no cuentan). */
export function currentAcvim(t: Tables, patientId: string): CardioStage | undefined {
  return cardioStagesOf(t, patientId).find((r) => r.stage);
}

/** Etapa ACVIM más reciente de cada paciente. */
export function latestAcvim(t: Tables): Map<string, CardioStage> {
  const m = new Map<string, CardioStage>();
  for (const r of t.cardioStages.values()) {
    if (!r.stage) continue;
    const prev = m.get(r.patientId);
    if (!prev || newestFirst(r, prev) < 0) m.set(r.patientId, r);
  }
  return m;
}

/** Objetivo de frecuencia respiratoria vigente: el de la evaluación más reciente que lo fijó. */
export function currentTarget(t: Tables, patientId: string): { value: number; date: string } | undefined {
  const r = cardioStagesOf(t, patientId).find((x) => x.respRateTarget !== undefined);
  return r ? { value: r.respRateTarget!, date: r.date } : undefined;
}

export function pressuresOf(t: Tables, patientId: string): BloodPressure[] {
  return [...t.bloodPressures.values()].filter((r) => r.patientId === patientId).sort(newestFirst);
}

export function respRatesOf(t: Tables, patientId: string): RespRate[] {
  return [...t.respRates.values()].filter((r) => r.patientId === patientId).sort(newestFirst);
}

/** Lecturas escritas en un solo campo: «150, 160 155» o una por línea. Devuelve null si alguna no es un número válido. */
export function parseReadings(input: string): number[] | null {
  const parts = input
    .split(/[\s;,/]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return [];
  const out: number[] = [];
  for (const p of parts) {
    if (!/^\d{2,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 20 || n > 400) return null;
    out.push(n);
  }
  return out;
}

/** Promedio redondeado de las lecturas usadas. Con «descartar la primera» y al menos 2 lecturas, omite la primera. */
export function averageReadings(readings: number[], discardFirst: boolean): { used: number[]; mean: number } | null {
  const used = discardFirst && readings.length > 1 ? readings.slice(1) : readings;
  if (used.length === 0) return null;
  return { used, mean: Math.round(used.reduce((a, b) => a + b, 0) / used.length) };
}

/** Diferencia entre la lectura más alta y la más baja de las usadas (para ver si fueron parejas). */
export function readingsSpread(used: number[]): number {
  return used.length ? Math.max(...used) - Math.min(...used) : 0;
}

/** Frecuencia por minuto a partir de las respiraciones contadas en `seconds` segundos. */
export function perMinute(count: number, seconds: number): number {
  return Math.round((count * 60) / seconds);
}

export function pressureSeries(list: BloodPressure[]): ChartPoint[] {
  return [...list].sort(oldestFirst).map((r) => ({ date: r.date, value: r.systolic }));
}

/** Serie de frecuencias con el objetivo que regía en cada fecha como límite superior (si ella lo fijó). */
export function respRateSeries(list: RespRate[], stages: CardioStage[]): ChartPoint[] {
  const targets = stages.filter((s) => s.respRateTarget !== undefined).sort(oldestFirst);
  return [...list].sort(oldestFirst).map((r) => {
    let target: number | undefined;
    for (const s of targets) if (s.date <= r.date) target = s.respRateTarget;
    return {
      date: r.date,
      value: r.rate,
      high: target,
      flag: target === undefined ? undefined : r.rate > target ? 'high' : 'normal',
      lab: r.source === 'tutor' ? 'Informada por el tutor' : 'Contada en la clínica',
    };
  });
}

export const ACVIM_STAGES = ['A', 'B1', 'B2', 'C', 'D'] as const;

export const PRESSURE_METHOD: Record<NonNullable<BloodPressure['method']>, string> = {
  doppler: 'Doppler',
  oscillometric: 'Oscilométrico',
  hdo: 'Oscilometría de alta definición (HDO)',
  other: 'Otro',
};

export const RESP_SOURCE: Record<RespRate['source'], string> = {
  tutor: 'Informada por el tutor',
  clinic: 'Contada en la clínica',
};
