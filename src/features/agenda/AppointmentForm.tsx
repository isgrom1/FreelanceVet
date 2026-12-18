import { useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TriangleAlert, UserRound } from 'lucide-react';
import { PageHeader, Page, StickyActions } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, Notice, Section } from '@/components/Card';
import { Checkbox, DateInput, Field, IntegerInput, Select, TextArea, TextInput, TimeInput } from '@/components/form';
import { DraftBanner } from '@/components/DraftBanner';
import { TutorPickerSheet } from '@/components/pickers';
import { confirmDialog, toast } from '@/components/overlay';
import { useSettings, useTables } from '@/data/hooks';
import { insert, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { VISIT_TYPE } from '@/data/labels';
import type { Appointment, VisitType } from '@/data/schema';
import { fromLocalDateTime, isISODate, localDateOf, localTimeOf, todayISO } from '@/lib/dates';
import { emptyToUndef } from '@/lib/objects';
import { nowISO } from '@/lib/ids';
import { useFormDraft } from '@/lib/useFormDraft';
import { patientsOfTutor, primaryTutorId } from '@/features/patients/selectors';
import { scheduleIssues } from './selectors';
import { clinicsSorted } from '@/features/clinics/selectors';
import type { Tables } from '@/data/store';

interface FormState {
  tutorId: string;
  patientIds: string[];
  date: string;
  time: string;
  durationMin: string;
  visitType: VisitType;
  reason: string;
  clinicId: string; // '' = sin clínica
  equipment: string;
  precautions: string;
  notes: string;
}

function fromAppt(a: Appointment | undefined, init: Partial<FormState>, defaults: { duration: number }): FormState {
  return {
    tutorId: a?.tutorId ?? init.tutorId ?? '',
    patientIds: a?.patientIds ?? init.patientIds ?? [],
    date: a ? localDateOf(a.start) : (init.date ?? todayISO()),
    time: a ? localTimeOf(a.start) : '',
    durationMin: String(a?.durationMin ?? defaults.duration),
    visitType: a?.visitType ?? 'consultation',
    reason: a?.reason ?? '',
    clinicId: a ? (a.clinicId ?? '') : (init.clinicId ?? ''),
    equipment: a?.equipment ?? '',
    precautions: a?.precautions ?? '',
    notes: a?.notes ?? '',
  };
}

/** Clínica sugerida: la única del paciente o, si no, la única clínica activa. */
function suggestedClinic(t: Tables, patientIds: string[]): string {
  const ids = new Set(patientIds.flatMap((pid) => t.patients.get(pid)?.clinicIds ?? []));
  if (ids.size === 1) return [...ids][0];
  const active = clinicsSorted(t);
  return active.length === 1 ? active[0].id : '';
}

export function AppointmentForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tables = useTables();
  const settings = useSettings();
  const existing = id ? tables.appointments.get(id) : undefined;

  const init = useMemo<Partial<FormState>>(() => {
    const pid = params.get('patientId');
    const p = pid ? tables.patients.get(pid) : undefined;
    const date = params.get('fecha');
    return {
      tutorId: params.get('tutorId') ?? (p ? primaryTutorId(p) : undefined),
      patientIds: p ? [p.id] : [],
      date: date && isISODate(date) ? date : undefined,
      clinicId: params.get('clinica') ?? suggestedClinic(tables, p ? [p.id] : []),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const form = useFormDraft<FormState>(`form:appointment:${id ?? 'new'}`, () => {
    return fromAppt(existing, init, { duration: settings.agenda.defaultDurationMin });
  });
  const f = form.value;
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState(false);

  const tutor = tables.tutors.get(f.tutorId);
  const pets = tutor ? patientsOfTutor(tables, tutor.id).filter((p) => p.status !== 'deceased' || f.patientIds.includes(p.id)) : [];
  const start = f.time ? fromLocalDateTime(f.date, f.time) : null;
  const duration = Number(f.durationMin || 0);
  const clinic = f.clinicId ? tables.clinics.get(f.clinicId) : undefined;
  const clinics = clinicsSorted(tables, true).filter((c) => c.active || c.id === f.clinicId);

  const issues = useMemo(
    () => (start && duration > 0 ? scheduleIssues(tables, settings, { id, start, durationMin: duration, clinicId: f.clinicId || undefined }) : []),
    [tables, settings, id, start, duration, f.clinicId],
  );

  const errors = {
    tutorId: !f.tutorId ? 'Elige el tutor' : null,
    patientIds: f.patientIds.length === 0 ? 'Selecciona al menos un paciente' : null,
    date: !isISODate(f.date) ? 'Fecha inválida' : null,
    time: !f.time ? 'Indica la hora' : null,
    duration: !(duration >= 5 && duration <= 1440) ? 'Duración entre 5 y 1440 minutos' : null,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const chooseTutor = (tid: string) => {
    const tpets = patientsOfTutor(tables, tid).filter((p) => p.status === 'active');
    const patientIds = tpets.length === 1 ? [tpets[0].id] : [];
    form.set((prev) => ({
      ...prev,
      tutorId: tid,
      patientIds,
      clinicId: prev.clinicId || suggestedClinic(tables, patientIds),
    }));
  };

  const togglePatient = (pid: string, on: boolean) => {
    form.set((prev) => {
      const patientIds = on ? [...prev.patientIds, pid] : prev.patientIds.filter((x) => x !== pid);
      return { ...prev, patientIds, clinicId: prev.clinicId || suggestedClinic(tables, patientIds) };
    });
  };

  const save = async () => {
    setTried(true);
    if (hasErrors || !start) {
      toast.error('Revisa los campos marcados.');
      return;
    }
    const blocking = issues.filter((i) => i.level === 'error');
    if (blocking.length || issues.length) {
      const ok = await confirmDialog({
        title: blocking.length ? 'Horario incompatible' : 'Revisa el horario',
        message: (
          <ul className="list-disc space-y-1 pl-5">
            {issues.map((i, k) => (
              <li key={k}>{i.message}</li>
            ))}
          </ul>
        ),
        confirmLabel: 'Guardar de todas formas',
      });
      if (!ok) return;
    }
    const data = {
      tutorId: f.tutorId,
      patientIds: f.patientIds,
      start,
      durationMin: duration,
      travelMin: undefined,
      visitType: f.visitType,
      reason: emptyToUndef(f.reason),
      clinicId: f.clinicId || undefined,
      addressId: undefined,
      address: { street: clinic?.street ?? '', comuna: clinic?.comuna, city: clinic?.city, directions: undefined },
      equipment: emptyToUndef(f.equipment),
      precautions: emptyToUndef(f.precautions),
      notes: emptyToUndef(f.notes),
    };
    setSaving(true);
    try {
      const rec = existing
        ? await update('appointments', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev })
        : await insert('appointments', { ...data, status: 'pending', statusLog: [{ status: 'pending', at: nowISO() }], consultationIds: [] });
      await form.done();
      toast.success(existing ? 'Cita actualizada' : 'Cita agendada');
      navigate(`/agenda/${rec.id}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setSaving(false);
    }
  };

  const alerts = f.patientIds.flatMap((pid) => {
    const p = tables.patients.get(pid);
    if (!p) return [];
    return [...p.alerts.filter((a) => a.level !== 'info').map((a) => `${p.name}: ${a.text}`), ...p.allergies.map((a) => `${p.name}: alergia a ${a.substance}`)];
  });

  return (
    <>
      <PageHeader
        title={existing ? 'Editar cita' : 'Agendar cita'}
        back={existing ? `/agenda/${existing.id}` : '/agenda'}
        actions={
          <Button size="sm" onClick={save} loading={saving}>
            Guardar
          </Button>
        }
      />
      <Page>
        {form.restorable && <DraftBanner at={form.restorable.at} onRestore={form.restore} onDiscard={form.discardDraft} />}
        <Section title="Tutor y pacientes">
          <Card className="space-y-3">
            <button type="button" onClick={() => setPicker(true)} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-sand-300 bg-white px-3 text-left">
              <UserRound className="size-5 text-ink-400" />
              <span className="flex-1 font-semibold">{tutor?.fullName ?? 'Elegir tutor'}</span>
              <span className="text-sm text-brand-700">{tutor ? 'Cambiar' : 'Elegir'}</span>
            </button>
            {tried && errors.tutorId && <p className="text-sm font-medium text-red-700">{errors.tutorId}</p>}
            {tutor && (
              <div>
                {pets.length === 0 ? (
                  <Notice tone="warning">Este tutor no tiene pacientes registrados. Regístralos desde su ficha.</Notice>
                ) : (
                  pets.map((p) => (
                    <Checkbox
                      key={p.id}
                      checked={f.patientIds.includes(p.id)}
                      onChange={(v) => togglePatient(p.id, v)}
                      label={p.name}
                      description={tables.species.get(p.speciesId)?.name}
                    />
                  ))
                )}
                {tried && errors.patientIds && <p className="text-sm font-medium text-red-700">{errors.patientIds}</p>}
              </div>
            )}
          </Card>
        </Section>

        {alerts.length > 0 && (
          <Notice tone="danger" icon={<TriangleAlert className="size-5" />} title="Alertas de los pacientes">
            <ul className="list-disc pl-5">
              {alerts.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </Notice>
        )}

        <Section title="Fecha y hora">
          <Card className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Fecha" required error={tried ? errors.date : null}>
                <DateInput value={f.date} onChange={(v) => form.setField('date', v)} clearable={false} />
              </Field>
              <Field label="Hora" required error={tried ? errors.time : null}>
                <TimeInput value={f.time} onChange={(v) => form.setField('time', v)} />
              </Field>
            </div>
            <Field label="Duración estimada" error={tried ? errors.duration : null}>
              <IntegerInput value={f.durationMin} onChange={(v) => form.setField('durationMin', v)} unit="min" />
            </Field>
            {issues.length > 0 && (
              <div className="space-y-1.5">
                {issues.map((i, k) => (
                  <Notice key={k} tone={i.level === 'error' ? 'danger' : 'warning'}>
                    {i.message}
                  </Notice>
                ))}
              </div>
            )}
          </Card>
        </Section>

        <Section title="Motivo">
          <Card className="space-y-4">
            <Field label="Tipo de atención">
              <Select value={f.visitType} onChange={(e) => form.setField('visitType', e.target.value)} aria-label="Tipo de atención">
                {Object.entries(VISIT_TYPE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Motivo">
              <TextInput value={f.reason} onChange={(e) => form.setField('reason', e.target.value)} placeholder="Vacunación anual, control de otitis…" />
            </Field>
          </Card>
        </Section>

        <Section title="Clínica">
          <Card className="space-y-3">
            {clinics.length === 0 ? (
              <Notice tone="neutral">Aún no registras clínicas. Agrégalas en la pestaña Clínicas para elegir dónde será la cita.</Notice>
            ) : (
              <Field label="Clínica de la cita">
                <Select value={f.clinicId} onChange={(e) => form.setField('clinicId', e.target.value)}>
                  <option value="">Sin clínica</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </Card>
        </Section>

        <Section title="Preparación">
          <Card className="space-y-4">
            <Field label="Equipamiento especial">
              <TextArea value={f.equipment} onChange={(e) => form.setField('equipment', e.target.value)} minRows={2} placeholder="Balanza, bozal, kit de toma de muestras…" />
            </Field>
            <Field label="Dificultades de manejo o precauciones">
              <TextArea value={f.precautions} onChange={(e) => form.setField('precautions', e.target.value)} minRows={2} />
            </Field>
            <Field label="Notas">
              <TextArea value={f.notes} onChange={(e) => form.setField('notes', e.target.value)} minRows={2} />
            </Field>
          </Card>
        </Section>
      </Page>
      <StickyActions>
        <Button
          variant="secondary"
          onClick={async () => {
            await form.discardDraft();
            await form.done();
            navigate(-1);
          }}
        >
          Cancelar
        </Button>
        <Button block onClick={save} loading={saving}>
          {existing ? 'Guardar cambios' : 'Agendar'}
        </Button>
      </StickyActions>
      {picker && (
        <TutorPickerSheet
          newHref="/tutores/nuevo?next=appointment"
          onClose={() => setPicker(false)}
          onPick={(t) => {
            chooseTutor(t.id);
            setPicker(false);
          }}
        />
      )}
    </>
  );
}
