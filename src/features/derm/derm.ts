import { batch, insert } from '@/data/repo';
import type { Attachment, DermExam } from '@/data/schema';
import { getRecord, getTable, type Tables } from '@/data/store';
import { deleteAttachment } from '@/features/attachments/attachments';
import type { ChartPoint } from '@/features/exams/LabChart';

/**
 * Dermatología: zonas del cuerpo propias de la app (no reproducen ninguna escala publicada), lesiones e intensidad que
 * marca la profesional. La app cuenta, grafica y compara fotos de la misma zona; no calcula puntajes de escalas.
 */

export interface ZoneDef {
  key: string;
  label: string;
}

export const ZONE_GROUPS: Array<{ title: string; zones: ZoneDef[] }> = [
  {
    title: 'Cabeza y cuello',
    zones: [
      { key: 'face', label: 'Cara y hocico' },
      { key: 'periocular', label: 'Alrededor de los ojos' },
      { key: 'lips', label: 'Labios' },
      { key: 'pinna_l', label: 'Oreja izquierda (pabellón)' },
      { key: 'pinna_r', label: 'Oreja derecha (pabellón)' },
      { key: 'ear_l', label: 'Conducto auditivo izquierdo' },
      { key: 'ear_r', label: 'Conducto auditivo derecho' },
      { key: 'neck', label: 'Cuello' },
    ],
  },
  {
    title: 'Tronco',
    zones: [
      { key: 'back', label: 'Dorso' },
      { key: 'lumbosacral', label: 'Zona lumbosacra' },
      { key: 'flank_l', label: 'Flanco izquierdo' },
      { key: 'flank_r', label: 'Flanco derecho' },
      { key: 'axilla_l', label: 'Axila izquierda' },
      { key: 'axilla_r', label: 'Axila derecha' },
      { key: 'chest', label: 'Tórax ventral' },
      { key: 'abdomen', label: 'Abdomen ventral' },
      { key: 'groin_l', label: 'Ingle izquierda' },
      { key: 'groin_r', label: 'Ingle derecha' },
    ],
  },
  {
    title: 'Extremidades',
    zones: [
      { key: 'foreleg_l', label: 'Miembro anterior izquierdo' },
      { key: 'foreleg_r', label: 'Miembro anterior derecho' },
      { key: 'forepaw_l', label: 'Mano izquierda (dedos y almohadillas)' },
      { key: 'forepaw_r', label: 'Mano derecha (dedos y almohadillas)' },
      { key: 'hindleg_l', label: 'Miembro posterior izquierdo' },
      { key: 'hindleg_r', label: 'Miembro posterior derecho' },
      { key: 'hindpaw_l', label: 'Pie izquierdo (dedos y almohadillas)' },
      { key: 'hindpaw_r', label: 'Pie derecho (dedos y almohadillas)' },
    ],
  },
  {
    title: 'Cola y región perineal',
    zones: [
      { key: 'tail', label: 'Cola' },
      { key: 'perineum', label: 'Perineo y zona perianal' },
    ],
  },
];

export const ZONES: ZoneDef[] = ZONE_GROUPS.flatMap((g) => g.zones);
export const zoneLabel = (key: string) => ZONES.find((z) => z.key === key)?.label ?? key;

export const LESIONS = [
  'Eritema',
  'Pápulas',
  'Pústulas',
  'Costras',
  'Collaretes epidérmicos',
  'Descamación',
  'Alopecia',
  'Excoriación',
  'Liquenificación',
  'Hiperpigmentación',
  'Seborrea',
  'Nódulos',
  'Úlceras',
  'Exudado',
] as const;

export const GRADE_LABEL: Record<1 | 2 | 3, string> = { 1: 'Leve', 2: 'Moderada', 3: 'Severa' };

const newestFirst = (a: DermExam, b: DermExam) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function dermExamsOf(t: Tables, patientId: string): DermExam[] {
  return [...t.dermExams.values()].filter((e) => e.patientId === patientId).sort(newestFirst);
}

/** Control anterior del mismo paciente (por fecha). */
export function previousDermExam(t: Tables, ex: DermExam): DermExam | undefined {
  return dermExamsOf(t, ex.patientId).find((e) => e.id !== ex.id && newestFirst(e, ex) > 0);
}

export function dermAttachments(t: Tables, examId: string): Attachment[] {
  return [...t.attachments.values()].filter((a) => a.dermExamId === examId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Suma de intensidades de las zonas marcadas (dato propio de la app para ver la tendencia, no es una escala publicada). */
export function extentScore(ex: Pick<DermExam, 'zones'>): number {
  return ex.zones.reduce((s, z) => s + z.grade, 0);
}

export function dermSummary(ex: DermExam): string {
  const n = ex.zones.length;
  return [
    n === 0 ? 'Sin zonas marcadas' : n === 1 ? '1 zona' : `${n} zonas`,
    ex.pruritus !== undefined && `picazón ${ex.pruritus}/10`,
    ...ex.scales.map((s) => `${s.name} ${String(s.score).replace('.', ',')}`),
  ]
    .filter(Boolean)
    .join(' · ');
}

const oldestFirst = (list: DermExam[]) => [...list].sort((a, b) => -newestFirst(a, b));

export function pruritusSeries(list: DermExam[]): ChartPoint[] {
  return oldestFirst(list).flatMap((e) => (e.pruritus === undefined ? [] : [{ date: e.date, value: e.pruritus }]));
}

export function zonesSeries(list: DermExam[]): ChartPoint[] {
  return oldestFirst(list).map((e) => ({ date: e.date, value: extentScore(e) }));
}

/** Una serie por cada escala aplicada (por nombre, sin distinguir mayúsculas). */
export function scaleSeries(list: DermExam[]): Array<{ name: string; points: ChartPoint[] }> {
  const m = new Map<string, { name: string; points: ChartPoint[] }>();
  for (const e of oldestFirst(list)) {
    for (const s of e.scales) {
      const k = s.name.trim().toLocaleLowerCase('es');
      if (!m.has(k)) m.set(k, { name: s.name.trim(), points: [] });
      m.get(k)!.points.push({ date: e.date, value: s.score });
    }
  }
  return [...m.values()];
}

/** Para cada zona con fotos en este control: la última foto de esa zona en un control anterior. */
export function zonePhotoPairs(t: Tables, ex: DermExam): Array<{ zone: string; now: Attachment[]; before?: { date: string; photo: Attachment } }> {
  const now = dermAttachments(t, ex.id).filter((a) => a.dermZone);
  const zones = [...new Set(now.map((a) => a.dermZone!))];
  const earlier = dermExamsOf(t, ex.patientId).filter((e) => e.id !== ex.id && newestFirst(e, ex) > 0);
  return zones.map((zone) => {
    let before: { date: string; photo: Attachment } | undefined;
    for (const e of earlier) {
      const ph = dermAttachments(t, e.id).filter((a) => a.dermZone === zone);
      if (ph.length) {
        before = { date: e.date, photo: ph[ph.length - 1] };
        break;
      }
    }
    return { zone, now: now.filter((a) => a.dermZone === zone), before };
  });
}

/** Control nuevo y vacío: nada se copia del anterior. */
export async function createDermExam(patientId: string, date: string): Promise<DermExam> {
  return insert('dermExams', { patientId, date, zones: [], scales: [] }, { summary: 'Control dermatológico creado' });
}

export async function deleteDermExam(id: string): Promise<void> {
  if (!getRecord('dermExams', id)) return;
  for (const a of [...getTable('attachments').values()].filter((x) => x.dermExamId === id)) await deleteAttachment(a.id);
  const b = batch();
  b.remove('dermExams', id, { summary: 'Control dermatológico eliminado' });
  await b.commit();
}
