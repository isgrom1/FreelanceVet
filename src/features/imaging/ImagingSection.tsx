import { useState } from 'react';
import { hasSpecialty, useWorkProfile } from '@/features/profile/profile';
import { useNavigate } from 'react-router-dom';
import { ScanLine } from 'lucide-react';
import { Button } from '@/components/Button';
import { Badge, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, Segmented, Select, Switch } from '@/components/form';
import { Sheet, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { friendlyError } from '@/data/errors';
import type { Clinic, ImagingModality, ImagingStudy } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatCLP } from '@/lib/numbers';
import { cn } from '@/lib/cn';
import { ratesOf } from '@/features/clinics/rates';
import { PRIORITY_LABEL, WORK_STATE_LABEL, createStudy, formatFolio, isOverdue, studiesOf, workState } from './imaging';
import { MODALITIES, MODALITY_ORDER, studyTitle } from './templates';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Monto de la clínica que mejor calza con el tipo de estudio (por su nombre); si no, el habitual. */
export function suggestedRate(clinic: Clinic | undefined, modality: ImagingModality): string | undefined {
  const rates = clinic ? ratesOf(clinic) : [];
  if (rates.length < 2) return rates[0]?.id;
  const words: Record<ImagingModality, string[]> = {
    abdominal_us: ['abdom', 'eco'],
    echo: ['ecocard', 'cardio'],
    thoracic_rx: ['torax', 'rx', 'radiograf'],
    abdominal_rx: ['rx', 'radiograf'],
    skeletal_rx: ['rx', 'radiograf'],
    ocular_us: ['ocular', 'ojo'],
    other: [],
  };
  const ws = words[modality];
  const best = rates.find((r) => ws.length > 1 && ws.slice(0, 2).every((w) => fold(r.name).includes(w))) ?? rates.find((r) => ws[0] && fold(r.name).includes(ws[0]));
  return (best ?? rates[0]).id;
}

const STATE_TONE = { requested: 'info', in_progress: 'warning', delivered: 'success', rejected: 'neutral', cancelled: 'neutral' } as const;

export function StudyRow({ st, tables, showPatient }: { st: ImagingStudy; tables: Tables; showPatient?: boolean }) {
  const clinic = st.clinicId ? tables.clinics.get(st.clinicId) : undefined;
  const ws = workState(st);
  return (
    <ListRow
      to={`/estudios/${st.id}`}
      leading={
        <span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
          <ScanLine className="size-5" aria-hidden />
        </span>
      }
      title={showPatient ? `${tables.patients.get(st.patientId)?.name ?? 'Paciente'} · ${studyTitle(st)}` : studyTitle(st)}
      subtitle={[
        formatFolio(st.folio),
        formatDate(st.date),
        clinic?.name,
        st.projections?.length ? st.projections.join(', ') : undefined,
        st.priority && st.priority !== 'normal' && ws !== 'delivered' ? PRIORITY_LABEL[st.priority] : undefined,
        st.dueDate && (ws === 'requested' || ws === 'in_progress') ? (isOverdue(st) ? `atrasado (plazo ${formatDate(st.dueDate)})` : `plazo ${formatDate(st.dueDate)}`) : undefined,
      ]
        .filter(Boolean)
        .join(' · ')}
      trailing={<Badge tone={STATE_TONE[ws]}>{WORK_STATE_LABEL[ws]}</Badge>}
    />
  );
}

/** Ficha del paciente › Estudios de imagen (especialidad Imagenología). */
export function ImagingSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const [creating, setCreating] = useState(false);
  const studies = studiesOf(tables, patientId);
  return (
    <Section
      title="Estudios de imagen"
      action={
        <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
          Nuevo estudio
        </Button>
      }
    >
      {studies.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin estudios de imagen registrados.</p>
      ) : (
        <List>
          {studies.slice(0, 6).map((st) => (
            <StudyRow key={st.id} st={st} tables={tables} />
          ))}
        </List>
      )}
      {creating && <NewStudySheet patientId={patientId} onClose={() => setCreating(false)} />}
    </Section>
  );
}

export function NewStudySheet({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const tables = useTables();
  const navigate = useNavigate();
  const patient = tables.patients.get(patientId);
  const clinics = [...tables.clinics.values()]
    .filter((c) => c.active)
    .sort((a, b) => Number(!!patient?.clinicIds?.includes(b.id)) - Number(!!patient?.clinicIds?.includes(a.id)) || a.name.localeCompare(b.name, 'es'));
  // Quien hace cardiología sin imagenología parte en ecocardiografía.
  const work = useWorkProfile();
  const [modality, setModality] = useState<ImagingModality>(hasSpecialty(work, 'imaging') ? 'abdominal_us' : 'echo');
  const [date, setDate] = useState(todayISO());
  const [clinicId, setClinicId] = useState(() => clinics.find((c) => patient?.clinicIds?.includes(c.id))?.id ?? '');
  const clinic = clinicId ? tables.clinics.get(clinicId) : undefined;
  const rates = clinic ? ratesOf(clinic) : [];
  const [rateId, setRateId] = useState<string | undefined>(undefined);
  const effectiveRate = rateId && rates.some((r) => r.id === rateId) ? rateId : suggestedRate(clinic, modality);
  const [busy, setBusy] = useState(false);
  const [priority, setPriority] = useState<NonNullable<ImagingStudy['priority']>>('normal');
  const [dueDate, setDueDate] = useState('');
  const [requested, setRequested] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const st = await createStudy({ patientId, modality, date, clinicId: clinicId || undefined, clinicRateId: rates.length > 1 ? effectiveRate : undefined, priority, dueDate, requested });
      onClose();
      navigate(`/estudios/${st.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Nuevo estudio de imagen"
      footer={
        <Button block size="lg" loading={busy} onClick={() => void create()}>
          {requested ? 'Registrar la solicitud' : 'Crear y abrir el informe'}
        </Button>
      }
    >
      <div className="space-y-4">
        <div role="radiogroup" aria-label="Tipo de estudio" className="grid grid-cols-2 gap-2">
          {MODALITY_ORDER.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={modality === m}
              onClick={() => setModality(m)}
              className={cn(
                'min-h-14 rounded-xl border px-3 py-2 text-left text-[15px] font-semibold',
                modality === m ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700 active:bg-sand-100',
              )}
            >
              {MODALITIES[m].label}
            </button>
          ))}
        </div>
        <Field label="Fecha del estudio">
          <DateInput value={date} onChange={setDate} clearable={false} />
        </Field>
        <Field label="Clínica que deriva" hint="Para sumarlo al cobro del mes de esa clínica. Déjalo vacío si es particular.">
          <Select value={clinicId} onChange={(e) => setClinicId(e.target.value)}>
            <option value="">Particular / sin clínica</option>
            {clinics.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        {rates.length > 1 && (
          <Field label="Monto que paga la clínica">
            <Select value={effectiveRate} onChange={(e) => setRateId(e.target.value)}>
              {rates.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {formatCLP(r.amountCLP)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Prioridad">
          <Segmented name="Prioridad" size="sm" value={priority} onChange={setPriority} options={(['urgent', 'priority', 'normal'] as const).map((v) => ({ value: v, label: PRIORITY_LABEL[v] }))} />
        </Field>
        <Field label="Plazo de entrega (opcional)">
          <DateInput value={dueDate} onChange={(v) => setDueDate(v ?? '')} min={date} />
        </Field>
        <Switch checked={requested} onChange={setRequested} label="Es solo la solicitud" description="El estudio aún no se hace: queda en la mesa de trabajo como solicitud." />
      </div>
    </Sheet>
  );
}
