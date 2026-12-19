import { UserError } from '@/data/errors';
import { batch, insert, update } from '@/data/repo';
import type { ImagingModality, ImagingStudy } from '@/data/schema';
import { getRecord, getTable, type Tables } from '@/data/store';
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

export async function createStudy(input: { patientId: string; modality: ImagingModality; date: string; clinicId?: string; clinicRateId?: string }): Promise<ImagingStudy> {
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
    },
    { summary: 'Estudio de imagen creado' },
  );
}

/** Un informe se finaliza con al menos una conclusión: desde ahí solo admite adendas. */
export async function finalizeStudy(id: string): Promise<void> {
  const st = getRecord('imagingStudies', id);
  if (!st) throw new UserError('Estudio no encontrado.');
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
