import { UserError } from '@/data/errors';
import { batch, insert, update } from '@/data/repo';
import type { AnesthesiaRecord, Clinic } from '@/data/schema';
import { getRecord, type Tables } from '@/data/store';
import { ratesOf } from '@/features/clinics/rates';

/**
 * Anestesia: la profesional registra; la app ordena por hora, cuenta los minutos, avisa cuándo toca el próximo registro
 * y arma la ficha en PDF. No calcula ni sugiere dosis, ni clasifica el ASA.
 */

/** Lista de chequeo antes de anestesiar (redacción propia, basada en las recomendaciones generales de seguridad). */
export const CHECKLIST: Array<{ key: string; label: string }> = [
  { key: 'identity', label: 'Paciente, procedimiento y lado confirmados con el equipo' },
  { key: 'consent', label: 'Consentimiento del tutor firmado' },
  { key: 'fasting', label: 'Ayuno y última comida confirmados' },
  { key: 'history', label: 'Historia, alergias y medicamentos revisados' },
  { key: 'weight', label: 'Peso del día registrado' },
  { key: 'iv', label: 'Vía venosa permeable' },
  { key: 'machine', label: 'Máquina, circuito y válvula revisados (sin fugas)' },
  { key: 'oxygen', label: 'Oxígeno suficiente para el procedimiento' },
  { key: 'airway', label: 'Tubos, laringoscopio y aspiración listos' },
  { key: 'monitor', label: 'Monitor funcionando y alarmas activas' },
  { key: 'emergency', label: 'Plan y fármacos de emergencia a mano' },
  { key: 'recovery', label: 'Lugar de recuperación y responsable definidos' },
];

export const EVENT_LABEL: Record<AnesthesiaRecord['events'][number]['kind'], string> = {
  induction: 'Inducción',
  intubation: 'Intubación',
  surgery_start: 'Inicio del procedimiento',
  surgery_end: 'Fin del procedimiento',
  extubation: 'Extubación',
  other: 'Evento',
};
export const MILESTONES = ['induction', 'intubation', 'surgery_start', 'surgery_end', 'extubation'] as const;

export const ROUTES = ['IV', 'IM', 'SC', 'Inhalatoria', 'Epidural', 'Bloqueo local', 'Oral', 'Otra'];

/** Parámetros de la tabla de monitoreo, con su etiqueta y unidad. */
export const VITALS: Array<{ key: 'hr' | 'rr' | 'spo2' | 'etco2' | 'sys' | 'map' | 'dia' | 'temp' | 'agentPct'; label: string; short: string; unit: string; decimals: number }> = [
  { key: 'hr', label: 'Frecuencia cardiaca', short: 'FC', unit: 'lpm', decimals: 0 },
  { key: 'rr', label: 'Frecuencia respiratoria', short: 'FR', unit: 'rpm', decimals: 0 },
  { key: 'spo2', label: 'SpO₂', short: 'SpO₂', unit: '%', decimals: 0 },
  { key: 'etco2', label: 'EtCO₂', short: 'EtCO₂', unit: 'mmHg', decimals: 0 },
  { key: 'sys', label: 'Presión sistólica', short: 'PAS', unit: 'mmHg', decimals: 0 },
  { key: 'map', label: 'Presión media', short: 'PAM', unit: 'mmHg', decimals: 0 },
  { key: 'dia', label: 'Presión diastólica', short: 'PAD', unit: 'mmHg', decimals: 0 },
  { key: 'temp', label: 'Temperatura', short: 'T°', unit: '°C', decimals: 1 },
  { key: 'agentPct', label: 'Agente inhalatorio (vaporizador)', short: 'Vap.', unit: '%', decimals: 1 },
];

export const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Minutos de `a` a `b` (si `b` es menor, se asume que pasó la medianoche). */
export function minutesBetween(a: string, b: string): number {
  const d = toMinutes(b) - toMinutes(a);
  return d < 0 ? d + 1440 : d;
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export const nowHHMM = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * Ordena por hora. Si el procedimiento cruza la medianoche (23:50 → 00:20), el inicio es la hora que sigue al mayor
 * intervalo sin registros, así 00:20 queda después de 23:50.
 */
export function byTime<T extends { time: string }>(list: T[]): T[] {
  const sorted = [...list].sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
  if (sorted.length < 2) return sorted;
  let startIdx = 0;
  let maxGap = toMinutes(sorted[0].time) + 1440 - toMinutes(sorted[sorted.length - 1].time);
  for (let i = 1; i < sorted.length; i++) {
    const gap = toMinutes(sorted[i].time) - toMinutes(sorted[i - 1].time);
    if (gap > maxGap) {
      maxGap = gap;
      startIdx = i;
    }
  }
  return [...sorted.slice(startIdx), ...sorted.slice(0, startIdx)];
}

export function milestone(r: Pick<AnesthesiaRecord, 'events'>, kind: AnesthesiaRecord['events'][number]['kind']) {
  return r.events.find((e) => e.kind === kind);
}

/** Duración de la anestesia (inducción a extubación) y del procedimiento (inicio a fin), si están registradas. */
export function durations(r: Pick<AnesthesiaRecord, 'events'>): { anesthesia?: number; procedure?: number } {
  const ind = milestone(r, 'induction');
  const ext = milestone(r, 'extubation');
  const s = milestone(r, 'surgery_start');
  const e = milestone(r, 'surgery_end');
  return {
    anesthesia: ind && ext ? minutesBetween(ind.time, ext.time) : undefined,
    procedure: s && e ? minutesBetween(s.time, e.time) : undefined,
  };
}

/** Segundos que faltan para el próximo registro (negativo si ya tocaba). Sin registros, cuenta desde la inducción. */
export function secondsToNext(r: Pick<AnesthesiaRecord, 'vitals' | 'events' | 'intervalMin'>, now: Date): number | undefined {
  const last = byTime(r.vitals).at(-1)?.time ?? milestone(r, 'induction')?.time;
  if (!last) return undefined;
  const interval = (r.intervalMin ?? 5) * 60;
  const nowSec = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  let elapsed = nowSec - toMinutes(last) * 60;
  if (elapsed < -60) elapsed += 86400;
  return interval - elapsed;
}

export function asaText(r: Pick<AnesthesiaRecord, 'asa' | 'emergency'>): string | undefined {
  return r.asa ? `ASA ${r.asa}${r.emergency ? 'E' : ''}` : undefined;
}

export function anesthesiaTitle(r: Pick<AnesthesiaRecord, 'procedure'>): string {
  return r.procedure?.trim() || 'Anestesia';
}

export function anesthesiasOf(t: Tables, patientId?: string): AnesthesiaRecord[] {
  return [...t.anesthesiaRecords.values()]
    .filter((r) => !patientId || r.patientId === patientId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Monto que se propone: el de la clínica cuyo nombre dice «anestesia»; si no hay, el habitual. */
export function suggestedAnesthesiaRate(clinic: Clinic | undefined): string | undefined {
  if (!clinic) return undefined;
  const rates = ratesOf(clinic);
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return (rates.find((r) => fold(r.name).includes('anest')) ?? rates[0])?.id;
}

export async function createAnesthesia(input: { patientId: string; date: string; clinicId?: string; clinicRateId?: string; procedure?: string }): Promise<AnesthesiaRecord> {
  return insert(
    'anesthesiaRecords',
    {
      patientId: input.patientId,
      date: input.date,
      clinicId: input.clinicId,
      clinicRateId: input.clinicId ? input.clinicRateId : undefined,
      procedure: input.procedure?.trim() || undefined,
      checklist: [],
      drugs: [],
      vitals: [],
      events: [],
      status: 'open',
    },
    { summary: 'Ficha de anestesia creada' },
  );
}

export async function finalizeAnesthesia(id: string): Promise<void> {
  const r = getRecord('anesthesiaRecords', id);
  if (!r) throw new UserError('Ficha no encontrada.');
  if (r.status === 'final') return;
  await update('anesthesiaRecords', id, { status: 'final', finalizedAt: new Date().toISOString() }, { summary: 'Ficha de anestesia finalizada' });
}

export async function addAnesthesiaAddendum(id: string, text: string): Promise<void> {
  const r = getRecord('anesthesiaRecords', id);
  if (!r) throw new UserError('Ficha no encontrada.');
  const t = text.trim();
  if (!t) throw new UserError('Escribe el texto de la adenda.');
  await update('anesthesiaRecords', id, { addenda: [...(r.addenda ?? []), { at: new Date().toISOString(), text: t }] }, { summary: 'Adenda a la ficha de anestesia' });
}

export async function deleteOpenAnesthesia(id: string): Promise<void> {
  const r = getRecord('anesthesiaRecords', id);
  if (!r) return;
  if (r.status !== 'open') throw new UserError('Una ficha finalizada no se elimina: agrega una adenda si necesitas corregirla.');
  const b = batch();
  b.remove('anesthesiaRecords', id, { summary: 'Ficha de anestesia eliminada' });
  await b.commit();
}
