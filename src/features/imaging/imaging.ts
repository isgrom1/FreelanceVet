import { UserError } from '@/data/errors';
import { batch, insert, update } from '@/data/repo';
import type { ImagingModality, ImagingStudy } from '@/data/schema';
import { getRecord, getTable, type Tables } from '@/data/store';
import type { Profile } from '@/data/schema';
import { todayISO, localDateOf } from '@/lib/dates';
import { primaryTutor } from '@/features/patients/selectors';
import { deleteAttachment } from '@/features/attachments/attachments';
import type { ChartPoint } from '@/features/exams/LabChart';
import { emptySections } from './templates';

const byDateDesc = (a: ImagingStudy, b: ImagingStudy) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function studiesOf(t: Tables, patientId: string): ImagingStudy[] {
  return [...t.imagingStudies.values()].filter((s) => s.patientId === patientId).sort(byDateDesc);
}

export function allStudies(t: Tables): ImagingStudy[] {
  return [...t.imagingStudies.values()].sort(byDateDesc);
}

/** Estudio anterior del mismo tipo y paciente, para comparar. */
export function previousStudy(t: Tables, st: ImagingStudy): ImagingStudy | undefined {
  return studiesOf(t, st.patientId).find((x) => x.id !== st.id && x.modality === st.modality && byDateDesc(st, x) < 0);
}

/** Evolución de una medida entre los estudios del mismo tipo de un paciente (de la más antigua a la más reciente). */
export function measureSeries(t: Tables, patientId: string, modality: ImagingModality, key: string): ChartPoint[] {
  return studiesOf(t, patientId)
    .filter((s) => s.modality === modality)
    .flatMap((s) => {
      const v = s.measurements.find((x) => x.key === key);
      return v ? [{ date: s.date, value: v.value }] : [];
    })
    .reverse();
}

export function studyAttachments(t: Tables, studyId: string) {
  return [...t.attachments.values()].filter((a) => a.studyId === studyId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function createStudy(input: {
  patientId: string;
  modality: ImagingModality;
  date: string;
  clinicId?: string;
  clinicRateId?: string;
  priority?: ImagingStudy['priority'];
  dueDate?: string;
  requested?: boolean;
}): Promise<ImagingStudy> {
  return insert(
    'imagingStudies',
    {
      patientId: input.patientId,
      date: input.date,
      modality: input.modality,
      clinicId: input.clinicId,
      clinicRateId: input.clinicId ? input.clinicRateId : undefined,
      sections: emptySections(input.modality),
      measurements: [],
      status: 'draft',
      folio: nextFolio(getTable('imagingStudies').values()),
      priority: input.priority && input.priority !== 'normal' ? input.priority : undefined,
      dueDate: input.dueDate || undefined,
      stage: input.requested ? 'requested' : undefined,
    },
    { summary: 'Estudio de imagen creado' },
  );
}

/** Un informe se finaliza con al menos una conclusión: desde ahí solo admite adendas. */
export async function finalizeStudy(id: string): Promise<void> {
  const st = getRecord('imagingStudies', id);
  if (!st) throw new UserError('Estudio no encontrado.');
  if (st.stage === 'rejected' || st.stage === 'cancelled') throw new UserError('Cambia el estado a «En proceso» para finalizar el informe.');
  if (!st.conclusion?.trim()) throw new UserError('Escribe la conclusión antes de finalizar el informe.');
  if (st.modality === 'other' && !st.title?.trim()) throw new UserError('Indica el nombre del estudio.');
  await update('imagingStudies', id, { status: 'final', finalizedAt: new Date().toISOString() }, { summary: 'Informe de imagen finalizado' });
}

export async function addAddendum(id: string, text: string): Promise<void> {
  const body = text.trim();
  if (!body) throw new UserError('Escribe el texto de la adenda.');
  await update('imagingStudies', id, (cur) => ({ ...cur, addenda: [...(cur.addenda ?? []), { at: new Date().toISOString(), text: body }] }), {
    summary: 'Adenda agregada al informe de imagen',
  });
}

/** Solo se eliminan borradores (con sus imágenes); un informe finalizado queda en la ficha. */
export async function deleteDraftStudy(id: string): Promise<void> {
  const st = getRecord('imagingStudies', id);
  if (!st) return;
  if (st.status !== 'draft') throw new UserError('Un informe finalizado no se elimina: agrega una adenda si necesitas corregirlo.');
  for (const a of [...getTable('attachments').values()].filter((x) => x.studyId === id)) await deleteAttachment(a.id);
  const b = batch();
  b.remove('imagingStudies', id, { summary: 'Borrador de estudio de imagen eliminado' });
  await b.commit();
}

// ---------------------------------------------------------------------------
// Mesa de trabajo: folio, prioridad, plazo, estado, búsqueda, proyecciones, versión del PDF
// ---------------------------------------------------------------------------

export function nextFolio(studies: Iterable<ImagingStudy>): number {
  let max = 0;
  for (const s of studies) if (s.folio && s.folio > max) max = s.folio;
  return max + 1;
}

export const formatFolio = (n?: number) => (n ? `IM-${String(n).padStart(4, '0')}` : undefined);

export type WorkState = 'requested' | 'in_progress' | 'delivered' | 'rejected' | 'cancelled';
export const WORK_STATE_LABEL: Record<WorkState, string> = {
  requested: 'Solicitud',
  in_progress: 'En proceso',
  delivered: 'Entregado',
  rejected: 'Rechazado',
  cancelled: 'Cancelado',
};
export const PRIORITY_LABEL: Record<NonNullable<ImagingStudy['priority']>, string> = { urgent: 'Urgente', priority: 'Prioritario', normal: 'Normal' };

export function workState(st: ImagingStudy): WorkState {
  return st.status === 'final' ? 'delivered' : (st.stage ?? 'in_progress');
}

/** Pendiente = solicitud o en proceso. */
export const isPending = (st: ImagingStudy) => ['requested', 'in_progress'].includes(workState(st));
export const isOverdue = (st: ImagingStudy, today = todayISO()) => isPending(st) && !!st.dueDate && st.dueDate < today;

const PRIO_RANK = { urgent: 0, priority: 1, normal: 2 } as const;

/** Orden de la mesa de trabajo: pendientes primero (urgentes, luego por plazo más cercano), después el resto por fecha. */
export function workbenchOrder(a: ImagingStudy, b: ImagingStudy): number {
  const pa = isPending(a);
  const pb = isPending(b);
  if (pa !== pb) return pa ? -1 : 1;
  if (pa) {
    const r = PRIO_RANK[a.priority ?? 'normal'] - PRIO_RANK[b.priority ?? 'normal'];
    if (r) return r;
    const da = a.dueDate ?? '9999';
    const db = b.dueDate ?? '9999';
    if (da !== db) return da.localeCompare(db);
  }
  return byDateDesc(a, b);
}

export function workbenchCounts(list: ImagingStudy[], today = todayISO()) {
  const pending = list.filter(isPending);
  return {
    pending: pending.length,
    prioritized: pending.filter((s) => s.priority === 'urgent' || s.priority === 'priority').length,
    overdue: pending.filter((s) => isOverdue(s, today)).length,
    deliveredToday: list.filter((s) => s.status === 'final' && s.finalizedAt && localDateOf(s.finalizedAt) === today).length,
  };
}

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Búsqueda por paciente, tutor, clínica, quien derivó o folio. */
export function matchesSearch(t: Tables, st: ImagingStudy, q: string): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const patient = t.patients.get(st.patientId);
  const tutor = patient ? primaryTutor(t, patient) : undefined;
  const hay = fold(
    [patient?.name, tutor?.fullName, st.clinicId ? t.clinics.get(st.clinicId)?.name : undefined, st.referringVet, formatFolio(st.folio), st.folio ? String(st.folio) : undefined, st.title]
      .filter(Boolean)
      .join(' '),
  );
  return words.every((w) => hay.includes(w));
}

export const RX_MODALITIES: ImagingModality[] = ['thoracic_rx', 'abdominal_rx', 'skeletal_rx'];
export const isRx = (m: ImagingModality) => RX_MODALITIES.includes(m);
/** Abreviaturas habituales de proyecciones; ella puede agregar otras. */
export const PROJECTIONS = ['LLD', 'LLI', 'VD', 'DV', 'ML', 'CrCd', 'CdCr', 'DPa', 'DPl', 'Oblicua'];

/** Imágenes que van en el PDF: todas menos las que ella quitó. */
export function pdfAttachments(t: Tables, st: ImagingStudy) {
  const out = new Set(st.pdfExclude ?? []);
  return studyAttachments(t, st.id).filter((a) => !out.has(a.id));
}

/** Versión del informe: 1 al finalizar, y una más por cada adenda. */
export function reportVersion(st: ImagingStudy): number {
  return st.status === 'final' ? 1 + (st.addenda?.length ?? 0) : 0;
}

/** Lo que falta en el perfil para firmar un informe. */
export function missingForReport(profile: Profile | undefined): string[] {
  const miss: string[] = [];
  if (!profile?.fullName?.trim()) miss.push('tu nombre');
  if (!profile?.signatureAttachmentId) miss.push('tu firma');
  if (!profile?.licenseNumber?.trim() && !profile?.rut?.trim()) miss.push('tu RUT o registro profesional');
  return miss;
}
