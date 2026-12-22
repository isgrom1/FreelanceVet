import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Columns2, FileText, Plus, Save, Trash2 } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button, LinkButton } from '@/components/Button';
import { Badge, Card, EmptyState, Notice, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, Segmented, TextArea, TextInput } from '@/components/form';
import { PdfButton } from '@/components/PdfButton';
import { Sheet, confirmDialog, promptDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { ImagingStudy } from '@/data/schema';
import { formatDate, formatDateTime } from '@/lib/dates';
import { cn } from '@/lib/cn';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { registerFlush } from '@/lib/flush';
import { newId } from '@/lib/ids';
import { safeFileName } from '@/lib/share';
import { pdf } from '@/pdf';
import { AttachmentGrid, AttachmentPicker } from '@/features/attachments/AttachmentViews';
import { LabChart } from '@/features/exams/LabChart';
import {
  PRIORITY_LABEL,
  PROJECTIONS,
  WORK_STATE_LABEL,
  addAddendum,
  deleteDraftStudy,
  finalizeStudy,
  formatFolio,
  isOverdue,
  isRx,
  measureSeries,
  missingForReport,
  previousStudy,
  reportVersion,
  studyAttachments,
  workState,
} from './imaging';
import { MODALITIES, measureSlots, studyTitle, type MeasureDef } from './templates';

interface FormState {
  date: string;
  title: string;
  referringVet: string;
  reason: string;
  restraint: string;
  sections: ImagingStudy['sections'];
  /** Texto de cada medida tal como se escribe (se guarda solo si es un número). */
  values: Record<string, string>;
  extra: MeasureDef[];
  conclusion: string;
  recommendations: string;
  priority: NonNullable<ImagingStudy['priority']>;
  dueDate: string;
  stage: NonNullable<ImagingStudy['stage']>;
  stageNote: string;
  projections: string[];
  pdfExclude: string[];
}

function formOf(st: ImagingStudy): FormState {
  const defs = MODALITIES[st.modality].measures;
  return {
    date: st.date,
    title: st.title ?? '',
    referringVet: st.referringVet ?? '',
    reason: st.reason ?? '',
    restraint: st.restraint ?? '',
    sections: st.sections,
    values: Object.fromEntries(st.measurements.map((x) => [x.key, formatDecimal(x.value, 3)])),
    extra: st.measurements.filter((x) => !defs.some((d) => d.key === x.key)).map(({ key, label, unit }) => ({ key, label, unit })),
    conclusion: st.conclusion ?? '',
    recommendations: st.recommendations ?? '',
    priority: st.priority ?? 'normal',
    dueDate: st.dueDate ?? '',
    stage: st.stage ?? 'in_progress',
    stageNote: st.stageNote ?? '',
    projections: st.projections ?? [],
    pdfExclude: st.pdfExclude ?? [],
  };
}

function changesOf(st: ImagingStudy, f: FormState): Partial<ImagingStudy> {
  const slots = [...MODALITIES[st.modality].measures, ...f.extra];
  const measurements = slots.flatMap((d) => {
    const v = parseDecimal(f.values[d.key]);
    return v === null ? [] : [{ key: d.key, label: d.label, unit: d.unit, value: v }];
  });
  const t = (s: string) => s.trim() || undefined;
  return {
    date: f.date,
    title: t(f.title),
    referringVet: t(f.referringVet),
    reason: t(f.reason),
    restraint: t(f.restraint),
    sections: f.sections,
    measurements,
    conclusion: t(f.conclusion),
    recommendations: t(f.recommendations),
    priority: f.priority === 'normal' ? undefined : f.priority,
    dueDate: f.dueDate || undefined,
    stage: f.stage === 'in_progress' ? undefined : f.stage,
    stageNote: f.stage === 'rejected' || f.stage === 'cancelled' ? t(f.stageNote) : undefined,
    projections: isRx(st.modality) && f.projections.length ? f.projections : undefined,
    pdfExclude: f.pdfExclude.length ? f.pdfExclude : undefined,
  };
}

/** Estudios › informe de un estudio de imagen. */
export function StudyPage() {
  const { id = '' } = useParams();
  const tables = useTables();
  const st = tables.imagingStudies.get(id);
  if (!st) {
    return (
      <>
        <PageHeader title="Estudio de imagen" back="/estudios" />
        <Page>
          <EmptyState title="Estudio no encontrado" />
        </Page>
      </>
    );
  }
  return st.status === 'draft' ? <StudyEditor key={st.id} st={st} /> : <StudyView st={st} />;
}

function StudyHeader({ st }: { st: ImagingStudy }) {
  const tables = useTables();
  const patient = tables.patients.get(st.patientId);
  return <PageHeader title={studyTitle(st)} subtitle={[formatFolio(st.folio), patient?.name, formatDate(st.date)].filter(Boolean).join(' · ')} back={`/pacientes/${st.patientId}`} />;
}

function StudyActions({ st }: { st: ImagingStudy }) {
  const tables = useTables();
  const patient = tables.patients.get(st.patientId);
  const prev = previousStudy(tables, st);
  return (
    <div className="flex flex-wrap gap-2">
      <PdfButton
        make={() => pdf.imagingStudy(st.id)}
        fileName={`informe-${[formatFolio(st.folio), safeFileName(studyTitle(st)), safeFileName(patient?.name ?? 'paciente'), st.date, reportVersion(st) > 1 ? `v${reportVersion(st)}` : undefined].filter(Boolean).join('-')}.pdf`}
        label={st.status === 'draft' ? 'Vista previa del PDF' : 'Informe en PDF'}
        icon={<FileText className="size-4" />}
      />
      {prev && (
        <LinkButton to={`/estudios/${st.id}/comparar`} variant="secondary" icon={<Columns2 className="size-4" />}>
          Comparar con el anterior ({formatDate(prev.date)})
        </LinkButton>
      )}
    </div>
  );
}

function Photos({ st, editable, exclude, onToggle }: { st: ImagingStudy; editable: boolean; exclude?: string[]; onToggle?: (id: string) => void }) {
  const tables = useTables();
  const out = new Set(exclude ?? st.pdfExclude ?? []);
  return (
    <Section
      title="Imágenes y videos"
      description={editable ? 'Capturas del equipo o fotos de la pantalla. Se guardan cifradas. Toca «En el PDF» para elegir cuáles van en el informe.' : out.size ? 'Las tachadas no van en el PDF.' : undefined}
    >
      <Card className="space-y-3">
        <AttachmentGrid
          items={studyAttachments(tables, st.id)}
          emptyText="Sin imágenes."
          select={editable && onToggle ? { isOn: (a) => !out.has(a.id), toggle: (a) => onToggle(a.id), onLabel: 'En el PDF', offLabel: 'Fuera del PDF' } : undefined}
        />
        {editable && <AttachmentPicker base={{ ownerKind: 'study', patientId: st.patientId, studyId: st.id }} label="Agregar imágenes" />}
      </Card>
    </Section>
  );
}

function Evolution({ st }: { st: ImagingStudy }) {
  const tables = useTables();
  const series = measureSlots(st)
    .map((d) => ({ d, points: measureSeries(tables, st.patientId, st.modality, d.key) }))
    .filter((x) => x.points.length >= 2);
  if (!series.length) return null;
  return (
    <Section title="Evolución de las medidas" description="Entre los estudios del mismo tipo de este paciente.">
      {series.map(({ d, points }) => (
        <Card key={d.key} className="mb-3">
          <p className="mb-1 font-semibold text-ink-900">{d.label}</p>
          <LabChart points={points} unit={d.unit} digits={2} label={d.label} />
        </Card>
      ))}
    </Section>
  );
}

function StudyEditor({ st }: { st: ImagingStudy }) {
  const tables = useTables();
  const navigate = useNavigate();
  const settings = tables.settings.get('settings');
  const phrases = settings?.imagingPhrases ?? {};
  const [f, setF] = useState<FormState>(() => formOf(st));
  const [saved, setSaved] = useState(true);
  const [addingMeasure, setAddingMeasure] = useState(false);
  const [managing, setManaging] = useState<string | null>(null);
  const dirty = useRef(false);
  const latest = useRef(f);
  latest.current = f;
  const clinic = st.clinicId ? tables.clinics.get(st.clinicId) : undefined;
  const slots = useMemo(() => [...MODALITIES[st.modality].measures, ...f.extra], [st.modality, f.extra]);
  const missing = missingForReport(tables.profile.get('profile'));
  const projectionOptions = [...new Set([...PROJECTIONS, ...f.projections])];
  const toggleProjection = (p: string) => set((cur) => ({ ...cur, projections: cur.projections.includes(p) ? cur.projections.filter((x) => x !== p) : [...cur.projections, p] }));
  const addProjection = async () => {
    const p = await promptDialog({ title: 'Agregar proyección', label: 'Abreviatura o nombre', required: true, confirmLabel: 'Agregar' });
    const v = p?.trim().slice(0, 20);
    if (v && !f.projections.includes(v)) set((cur) => ({ ...cur, projections: [...cur.projections, v] }));
  };

  const save = async () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await update('imagingStudies', st.id, changesOf(st, latest.current), { audit: false });
      setSaved(true);
    } catch (e) {
      dirty.current = true;
      toast.error(friendlyError(e));
    }
  };

  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => void save(), 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => registerFlush(save), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => void save(), []);

  const set = (change: Partial<FormState> | ((cur: FormState) => FormState)) => {
    dirty.current = true;
    setSaved(false);
    setF((cur) => (typeof change === 'function' ? change(cur) : { ...cur, ...change }));
  };
  const setFindings = (key: string, findings: string) => set((cur) => ({ ...cur, sections: cur.sections.map((x) => (x.key === key ? { ...x, findings } : x)) }));

  const insertPhrase = (key: string, phrase: string) => {
    const cur = f.sections.find((x) => x.key === key)?.findings ?? '';
    setFindings(key, cur.trim() ? `${cur.trimEnd()}\n${phrase}` : phrase);
  };

  const savePhrase = async (key: string) => {
    const text = f.sections.find((x) => x.key === key)?.findings?.trim();
    if (!text) return toast.info('Escribe primero el texto de la sección.');
    try {
      await update('settings', 'settings', (cur) => {
        const list = cur.imagingPhrases?.[key] ?? [];
        if (list.includes(text)) return cur;
        return { ...cur, imagingPhrases: { ...(cur.imagingPhrases ?? {}), [key]: [...list, text].slice(-60) } };
      });
      toast.success('Frase guardada para esta sección');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const forgetPhrase = async (key: string, phrase: string) => {
    const ok = await confirmDialog({ title: 'Quitar frase', message: `«${phrase.slice(0, 120)}»`, confirmLabel: 'Quitar' });
    if (!ok) return;
    await update('settings', 'settings', (cur) => ({ ...cur, imagingPhrases: { ...(cur.imagingPhrases ?? {}), [key]: (cur.imagingPhrases?.[key] ?? []).filter((p) => p !== phrase) } }));
  };

  const addSection = async () => {
    const title = await promptDialog({ title: 'Agregar sección', label: 'Nombre del órgano o región', required: true, confirmLabel: 'Agregar' });
    if (!title?.trim()) return;
    set((cur) => ({ ...cur, sections: [...cur.sections, { key: `custom_${newId().slice(0, 8)}`, title: title.trim().slice(0, 120), findings: '' }] }));
  };

  const finalize = async () => {
    await save();
    if (f.stage === 'rejected' || f.stage === 'cancelled') return toast.info('Cambia el estado a «En proceso» para finalizar el informe.');
    const ok = await confirmDialog({
      title: 'Finalizar el informe',
      message: `${missing.length ? `Te falta ${listText(missing)} en tu perfil: el PDF saldrá sin eso. ` : ''}Después de finalizar no se puede editar: para corregir o completar algo se agrega una adenda con fecha. Se suma al cobro del mes de la clínica que derivó.`,
      confirmLabel: missing.length ? 'Finalizar igual' : 'Finalizar',
    });
    if (!ok) return;
    try {
      await finalizeStudy(st.id);
      toast.success('Informe finalizado');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const discard = async () => {
    const ok = await confirmDialog({ title: 'Eliminar borrador', message: 'Se eliminan el borrador y sus imágenes.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      dirty.current = false;
      await deleteDraftStudy(st.id);
      toast.success('Borrador eliminado');
      navigate(`/pacientes/${st.patientId}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <>
      <StudyHeader st={st} />
      <Page>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="warning">Borrador</Badge>
          <WorkBadges st={{ ...st, ...changesOf(st, f) }} />
          <span className="text-sm text-ink-500" role="status">
            {saved ? 'Guardado automáticamente' : 'Guardando…'}
          </span>
        </div>
        {missing.length > 0 && (
          <Notice tone="warning">
            Para emitir informes te falta {listText(missing)}.{' '}
            <Link to="/ajustes/perfil" className="font-semibold underline">
              Completar perfil
            </Link>
          </Notice>
        )}
        <StudyActions st={st} />

        <Section title="Solicitud">
          <Card className="space-y-4">
            <Field label="Estado">
              <Segmented
                name="Estado del estudio"
                size="sm"
                value={f.stage}
                onChange={(stage) => set({ stage })}
                options={(['requested', 'in_progress', 'rejected', 'cancelled'] as const).map((v) => ({ value: v, label: WORK_STATE_LABEL[v] }))}
              />
            </Field>
            {(f.stage === 'rejected' || f.stage === 'cancelled') && (
              <Field label={f.stage === 'rejected' ? 'Motivo del rechazo (opcional)' : 'Motivo de la cancelación (opcional)'}>
                <TextInput value={f.stageNote} onChange={(e) => set({ stageNote: e.target.value })} placeholder="Ej.: imágenes sin calidad diagnóstica" />
              </Field>
            )}
            <Field label="Prioridad">
              <Segmented name="Prioridad" size="sm" value={f.priority} onChange={(priority) => set({ priority })} options={(['urgent', 'priority', 'normal'] as const).map((v) => ({ value: v, label: PRIORITY_LABEL[v] }))} />
            </Field>
            <Field label="Plazo de entrega (opcional)" hint="Fecha comprometida con la clínica. La mesa de trabajo avisa si se atrasa.">
              <DateInput value={f.dueDate} onChange={(dueDate) => set({ dueDate: dueDate ?? '' })} min={f.date} />
            </Field>
          </Card>
        </Section>

        <Section title="Datos del estudio">
          <Card className="space-y-3">
            {st.modality === 'other' && (
              <Field label="Nombre del estudio" required>
                <TextInput value={f.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ej.: Ecografía cervical" />
              </Field>
            )}
            <Field label="Fecha del estudio">
              <DateInput value={f.date} onChange={(v) => v && set({ date: v })} clearable={false} />
            </Field>
            {clinic && <p className="text-sm text-ink-600">Clínica que deriva: <b>{clinic.name}</b></p>}
            <Field label="Médico/a que deriva">
              <TextInput value={f.referringVet} onChange={(e) => set({ referringVet: e.target.value })} />
            </Field>
            <Field label="Motivo del estudio e historia">
              <TextArea value={f.reason} onChange={(e) => set({ reason: e.target.value })} minRows={2} />
            </Field>
            <Field label="Contención o sedación">
              <TextInput value={f.restraint} onChange={(e) => set({ restraint: e.target.value })} placeholder="Ej.: sin sedación" />
            </Field>
            {isRx(st.modality) && (
              <Field label="Proyecciones">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Proyecciones">
                  {projectionOptions.map((p) => {
                    const on = f.projections.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleProjection(p)}
                        className={cn('min-h-9 rounded-xl border px-3 text-sm font-semibold', on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700')}
                      >
                        {p}
                      </button>
                    );
                  })}
                  <button type="button" onClick={() => void addProjection()} className="min-h-9 rounded-xl border border-dashed border-sand-400 px-3 text-sm font-semibold text-ink-600">
                    + Otra
                  </button>
                </div>
              </Field>
            )}
          </Card>
        </Section>

        <Section title="Hallazgos" description="Puedes dictar con el micrófono del teclado. Deja en blanco lo que no evaluaste: no aparece en el informe.">
          {f.sections.map((x) => {
            const list = phrases[x.key] ?? [];
            return (
              <Card key={x.key} className="mb-3 space-y-2">
                <Field label={x.title}>
                  <TextArea value={x.findings ?? ''} onChange={(e) => setFindings(x.key, e.target.value)} minRows={2} />
                </Field>
                {list.length > 0 && (
                  <div className="flex flex-wrap gap-1.5" aria-label={`Frases guardadas de ${x.title}`}>
                    {list.map((p) =>
                      managing === x.key ? (
                        <button
                          key={p}
                          type="button"
                          onClick={() => void forgetPhrase(x.key, p)}
                          aria-label={`Quitar la frase ${p.slice(0, 60)}`}
                          className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-left text-sm text-red-800"
                        >
                          <Trash2 className="size-3.5 shrink-0" aria-hidden /> {p}
                        </button>
                      ) : (
                        <button
                          key={p}
                          type="button"
                          onClick={() => insertPhrase(x.key, p)}
                          className="max-w-full truncate rounded-full border border-sand-300 bg-sand-50 px-3 py-1.5 text-left text-sm text-ink-700 active:bg-sand-100"
                        >
                          + {p}
                        </button>
                      ),
                    )}
                  </div>
                )}
                <div className="flex flex-wrap gap-x-4">
                  {(x.findings ?? '').trim() !== '' && !list.includes((x.findings ?? '').trim()) && (
                    <button type="button" onClick={() => void savePhrase(x.key)} className="min-h-9 text-sm font-semibold text-brand-700">
                      Guardar este texto como frase frecuente
                    </button>
                  )}
                  {list.length > 0 && (
                    <button type="button" onClick={() => setManaging(managing === x.key ? null : x.key)} className="min-h-9 text-sm font-semibold text-ink-600">
                      {managing === x.key ? 'Listo' : 'Quitar frases'}
                    </button>
                  )}
                </div>
              </Card>
            );
          })}
          <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => void addSection()}>
            Agregar sección
          </Button>
        </Section>

        <Section title="Medidas" description="Solo se guardan las que escribas. La app no trae valores normales.">
          <Card className="space-y-3">
            {slots.length === 0 && <p className="text-sm text-ink-500">Esta plantilla no trae medidas. Agrega las que uses.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {slots.map((d) => {
                const raw = f.values[d.key] ?? '';
                return (
                  <Field key={d.key} label={d.label} error={raw.trim() && parseDecimal(raw) === null ? 'Número no válido' : undefined}>
                    <DecimalInput value={raw} unit={d.unit || undefined} onChange={(v) => set((cur) => ({ ...cur, values: { ...cur.values, [d.key]: v } }))} />
                  </Field>
                );
              })}
            </div>
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => setAddingMeasure(true)}>
              Agregar medida
            </Button>
          </Card>
        </Section>

        <Section title="Conclusión y recomendaciones">
          <Card className="space-y-3">
            <Field label="Conclusión" required hint="Obligatoria para finalizar el informe.">
              <TextArea value={f.conclusion} onChange={(e) => set({ conclusion: e.target.value })} minRows={3} />
            </Field>
            <Field label="Recomendaciones">
              <TextArea value={f.recommendations} onChange={(e) => set({ recommendations: e.target.value })} minRows={2} />
            </Field>
          </Card>
        </Section>

        <Photos st={st} editable exclude={f.pdfExclude} onToggle={(id) => set((cur) => ({ ...cur, pdfExclude: cur.pdfExclude.includes(id) ? cur.pdfExclude.filter((x) => x !== id) : [...cur.pdfExclude, id] }))} />
        <Evolution st={st} />

        <div className="space-y-2">
          <Button block size="lg" icon={<Save className="size-5" />} onClick={() => void finalize()}>
            Finalizar informe
          </Button>
          <Button block variant="ghost" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void discard()}>
            Eliminar borrador
          </Button>
        </div>
      </Page>
      {addingMeasure && (
        <AddMeasureSheet
          onClose={() => setAddingMeasure(false)}
          onAdd={(d) => set((cur) => ({ ...cur, extra: [...cur.extra, d] }))}
          taken={slots.map((x) => x.label.toLowerCase())}
        />
      )}
    </>
  );
}

function AddMeasureSheet({ onClose, onAdd, taken }: { onClose: () => void; onAdd: (d: MeasureDef) => void; taken: string[] }) {
  const [label, setLabel] = useState('');
  const [unit, setUnit] = useState('');
  const dup = taken.includes(label.trim().toLowerCase());
  return (
    <Sheet
      open
      onClose={onClose}
      title="Agregar medida"
      footer={
        <Button
          block
          size="lg"
          disabled={!label.trim() || dup}
          onClick={() => {
            onAdd({ key: `custom_${newId().slice(0, 8)}`, label: label.trim().slice(0, 120), unit: unit.trim().slice(0, 20) });
            onClose();
          }}
        >
          Agregar
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Nombre de la medida" error={dup ? 'Ya existe una medida con ese nombre' : undefined}>
          <TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ej.: Linfonodo yeyunal, grosor" />
        </Field>
        <Field label="Unidad">
          <TextInput value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Ej.: mm" />
        </Field>
      </div>
    </Sheet>
  );
}

function StudyView({ st }: { st: ImagingStudy }) {
  const tables = useTables();
  const clinic = st.clinicId ? tables.clinics.get(st.clinicId) : undefined;
  const findings = st.sections.filter((x) => x.findings?.trim());
  const slots = measureSlots(st).filter((d) => st.measurements.some((x) => x.key === d.key));

  const addendum = async () => {
    const text = await promptDialog({ title: 'Agregar adenda', label: 'Texto de la adenda', multiline: true, required: true, confirmLabel: 'Agregar' });
    if (!text?.trim()) return;
    try {
      await addAddendum(st.id, text);
      toast.success('Adenda agregada');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <>
      <StudyHeader st={st} />
      <Page>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="success">Entregado</Badge>
          {reportVersion(st) > 1 && <Badge tone="info">Versión {reportVersion(st)}</Badge>}
          {st.finalizedAt && <span className="text-sm text-ink-500">el {formatDateTime(st.finalizedAt)}</span>}
        </div>
        <StudyActions st={st} />
        <Section title="Datos del estudio">
          <Card className="space-y-1 text-[15px] text-ink-800">
            {st.modality !== 'other' && <p>{MODALITIES[st.modality].label}</p>}
            {st.projections?.length ? <p>Proyecciones: {st.projections.join(', ')}</p> : null}
            {clinic && (
              <p>
                Clínica que deriva: <Link to={`/clinicas/${clinic.id}`} className="font-semibold text-brand-700 underline">{clinic.name}</Link>
              </p>
            )}
            {st.referringVet && <p>Médico/a que deriva: {st.referringVet}</p>}
            {st.restraint && <p>Contención o sedación: {st.restraint}</p>}
            {st.reason && <p className="whitespace-pre-line">Motivo: {st.reason}</p>}
          </Card>
        </Section>
        {findings.length > 0 && (
          <Section title="Hallazgos">
            <Card className="space-y-3">
              {findings.map((x) => (
                <div key={x.key}>
                  <p className="font-semibold text-ink-900">{x.title}</p>
                  <p className="whitespace-pre-line text-[15px] text-ink-700">{x.findings}</p>
                </div>
              ))}
            </Card>
          </Section>
        )}
        {slots.length > 0 && (
          <Section title="Medidas">
            <Card>
              <dl className="space-y-1 text-[15px]">
                {slots.map((d) => {
                  const v = st.measurements.find((x) => x.key === d.key)!;
                  return (
                    <div key={d.key} className="flex justify-between gap-3">
                      <dt className="text-ink-600">{d.label}</dt>
                      <dd className="font-semibold tabular">
                        {formatDecimal(v.value, 3)} {d.unit}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Card>
          </Section>
        )}
        <Section title="Conclusión">
          <Card className="space-y-2 text-[15px] text-ink-800">
            <p className="whitespace-pre-line">{st.conclusion}</p>
            {st.recommendations && (
              <>
                <p className="font-semibold text-ink-900">Recomendaciones</p>
                <p className="whitespace-pre-line">{st.recommendations}</p>
              </>
            )}
          </Card>
        </Section>
        <Section title="Adendas">
          <Card className="space-y-3">
            {(st.addenda ?? []).length === 0 && <p className="text-sm text-ink-500">Sin adendas.</p>}
            {(st.addenda ?? []).map((a) => (
              <div key={a.at}>
                <p className="text-sm font-semibold text-ink-600">{formatDateTime(a.at)}</p>
                <p className="whitespace-pre-line text-[15px] text-ink-800">{a.text}</p>
              </div>
            ))}
            <Notice tone="info">El informe finalizado no se edita: las correcciones quedan como adenda con su fecha, y el PDF pasa a la versión siguiente.</Notice>
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => void addendum()}>
              Agregar adenda
            </Button>
          </Card>
        </Section>
        <Photos st={st} editable={false} />
        <Evolution st={st} />
      </Page>
    </>
  );
}

const listText = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}`);

/** Folio, prioridad, estado y plazo de un estudio (en la lista y en el informe). */
export function WorkBadges({ st }: { st: ImagingStudy }) {
  const ws = workState(st);
  return (
    <>
      {st.priority === 'urgent' && <Badge tone="danger">Urgente</Badge>}
      {st.priority === 'priority' && <Badge tone="warning">Prioritario</Badge>}
      {ws !== 'in_progress' && ws !== 'delivered' && <Badge tone={ws === 'requested' ? 'info' : 'neutral'}>{WORK_STATE_LABEL[ws]}</Badge>}
      {st.dueDate && ws !== 'delivered' && ws !== 'rejected' && ws !== 'cancelled' && (
        <Badge tone={isOverdue(st) ? 'danger' : 'neutral'}>{isOverdue(st) ? `Atrasado: plazo ${formatDate(st.dueDate)}` : `Plazo ${formatDate(st.dueDate)}`}</Badge>
      )}
    </>
  );
}
