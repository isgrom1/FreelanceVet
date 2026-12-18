import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PageHeader, Page, StickyActions } from '@/components/layout';
import { Button, LinkButton } from '@/components/Button';
import { Card, Notice, Section } from '@/components/Card';
import { DateInput, Field, IntegerInput, Segmented, Select, TextInput, TimeInput } from '@/components/form';
import { confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { ClinicVisit } from '@/data/schema';
import { parseLocalDate, todayISO } from '@/lib/dates';
import { emptyToUndef } from '@/lib/objects';
import { clinicsSorted, hoursText, VISIT_STATUS } from '@/features/clinics/selectors';
import { hmToMin } from './optimize';

export function VisitForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tables = useTables();
  const existing = id ? tables.clinicVisits.get(id) : undefined;
  const clinics = clinicsSorted(tables, true).filter((c) => c.active || c.id === existing?.clinicId);
  const [clinicId, setClinicId] = useState(existing?.clinicId ?? params.get('clinica') ?? clinics[0]?.id ?? '');
  const [date, setDate] = useState(existing?.date ?? params.get('fecha') ?? todayISO());
  const [start, setStart] = useState(existing?.start ?? '');
  const [duration, setDuration] = useState(String(existing?.durationMin ?? 240));
  const [status, setStatus] = useState<ClinicVisit['status']>(existing?.status ?? 'planned');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const clinic = tables.clinics.get(clinicId);

  // Aviso si la visita queda fuera del horario de la clínica.
  let hoursWarning: string | null = null;
  if (clinic && clinic.hours.length && date) {
    const day = parseLocalDate(date).getDay();
    const rows = clinic.hours.filter((h) => h.day === day);
    const s = hmToMin(start);
    const d = Number(duration) || 0;
    if (!rows.length) hoursWarning = `${clinic.name} no abre ese día según su horario.`;
    else if (s !== undefined && !rows.some((h) => s >= hmToMin(h.open)! && s + d <= hmToMin(h.close)!))
      hoursWarning = `La visita queda fuera del horario de ${clinic.name} (${hoursText(clinic, day)}).`;
  }

  const save = async () => {
    const d = Number(duration);
    if (!clinicId) {
      toast.error('Elige la clínica.');
      return;
    }
    if (!Number.isInteger(d) || d < 5) {
      toast.error('Indica la duración en minutos (5 o más).');
      return;
    }
    setBusy(true);
    const data = { clinicId, date, start: emptyToUndef(start), durationMin: d, status, notes: emptyToUndef(notes), order: existing?.date === date ? existing.order : undefined };
    try {
      if (existing) await update('clinicVisits', existing.id, (cur) => ({ ...cur, ...data }));
      else await insert('clinicVisits', data);
      toast.success('Visita guardada');
      navigate(`/ruta?fecha=${date}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!existing) return;
    if (!(await confirmDialog({ title: '¿Eliminar esta visita?', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await remove('clinicVisits', existing.id);
      navigate(`/ruta?fecha=${existing.date}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  if (!clinics.length) {
    return (
      <>
        <PageHeader title="Nueva visita" back="/ruta" />
        <Page>
          <Notice tone="info" title="Primero agrega una clínica">
            Las visitas se hacen a las clínicas donde atiendes.
          </Notice>
          <LinkButton to="/clinicas/nueva">Agregar clínica</LinkButton>
        </Page>
      </>
    );
  }

  return (
    <>
      <PageHeader title={existing ? 'Editar visita' : 'Nueva visita'} back={`/ruta?fecha=${date}`} />
      <Page>
        <Section title="Visita a clínica">
          <Card className="space-y-4">
            <Field label="Clínica" required>
              <Select value={clinicId} onChange={(e) => setClinicId(e.target.value)}>
                {clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Fecha" required>
              <DateInput value={date} onChange={setDate} clearable={false} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Hora comprometida" hint="Déjala vacía si da lo mismo la hora: la ruta la propone.">
                <TimeInput value={start} onChange={setStart} />
              </Field>
              <Field label="Duración (minutos)" required>
                <IntegerInput value={duration} onChange={setDuration} unit="min" />
              </Field>
            </div>
            {hoursWarning && <Notice tone="warning">{hoursWarning}</Notice>}
            {existing && (
              <Field label="Estado">
                <Segmented name="Estado" value={status} onChange={setStatus} options={(Object.keys(VISIT_STATUS) as ClinicVisit['status'][]).map((k) => ({ value: k, label: VISIT_STATUS[k] }))} />
              </Field>
            )}
            <Field label="Notas" hint="Por ejemplo: turno de mañana, cirugías programadas.">
              <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
          </Card>
        </Section>
        {existing && (
          <Button variant="ghost" className="text-red-700" onClick={del}>
            Eliminar visita
          </Button>
        )}
      </Page>
      <StickyActions>
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Cancelar
        </Button>
        <Button block onClick={save} loading={busy}>
          Guardar
        </Button>
      </StickyActions>
    </>
  );
}
