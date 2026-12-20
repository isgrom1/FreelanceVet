import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Syringe } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Badge, EmptyState, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, Segmented, Select, TextInput } from '@/components/form';
import { Sheet, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { friendlyError } from '@/data/errors';
import type { AnesthesiaRecord } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatCLP } from '@/lib/numbers';
import { ratesOf } from '@/features/clinics/rates';
import { anesthesiaTitle, anesthesiasOf, asaText, createAnesthesia, suggestedAnesthesiaRate } from './anesthesia';

export function AnesthesiaRow({ r, tables, showPatient }: { r: AnesthesiaRecord; tables: Tables; showPatient?: boolean }) {
  const clinic = r.clinicId ? tables.clinics.get(r.clinicId) : undefined;
  return (
    <ListRow
      to={`/anestesias/${r.id}`}
      leading={<Syringe className="size-5 text-brand-700" />}
      title={showPatient ? `${tables.patients.get(r.patientId)?.name ?? 'Paciente'} · ${anesthesiaTitle(r)}` : anesthesiaTitle(r)}
      subtitle={[formatDate(r.date), clinic?.name, asaText(r)].filter(Boolean).join(' · ')}
      trailing={r.status === 'open' ? <Badge tone="warning">En curso</Badge> : <Badge tone="success">Finalizada</Badge>}
    />
  );
}

/** Ficha del paciente › Anestesias (especialidad Anestesia). */
export function AnesthesiaSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const [creating, setCreating] = useState(false);
  const list = anesthesiasOf(tables, patientId);
  return (
    <Section
      title="Anestesias"
      action={
        <Button size="sm" variant="secondary" onClick={() => setCreating(true)}>
          Nueva anestesia
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin anestesias registradas.</p>
      ) : (
        <List>
          {list.slice(0, 6).map((r) => (
            <AnesthesiaRow key={r.id} r={r} tables={tables} />
          ))}
        </List>
      )}
      {creating && <NewAnesthesiaSheet patientId={patientId} onClose={() => setCreating(false)} />}
    </Section>
  );
}

function NewAnesthesiaSheet({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const tables = useTables();
  const navigate = useNavigate();
  const patient = tables.patients.get(patientId);
  const clinics = [...tables.clinics.values()]
    .filter((c) => c.active)
    .sort((a, b) => Number(!!patient?.clinicIds?.includes(b.id)) - Number(!!patient?.clinicIds?.includes(a.id)) || a.name.localeCompare(b.name, 'es'));
  const [date, setDate] = useState(todayISO());
  const [procedure, setProcedure] = useState('');
  const [clinicId, setClinicId] = useState(() => clinics.find((c) => patient?.clinicIds?.includes(c.id))?.id ?? '');
  const clinic = clinicId ? tables.clinics.get(clinicId) : undefined;
  const rates = clinic ? ratesOf(clinic) : [];
  const [rateId, setRateId] = useState<string | undefined>(undefined);
  const effectiveRate = rateId && rates.some((r) => r.id === rateId) ? rateId : suggestedAnesthesiaRate(clinic);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setBusy(true);
    try {
      const r = await createAnesthesia({ patientId, date, procedure, clinicId: clinicId || undefined, clinicRateId: rates.length > 1 ? effectiveRate : undefined });
      onClose();
      navigate(`/anestesias/${r.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Nueva anestesia"
      footer={
        <Button block size="lg" loading={busy} onClick={() => void create()}>
          Crear y abrir la ficha
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Procedimiento (opcional)">
          <TextInput value={procedure} onChange={(e) => setProcedure(e.target.value)} placeholder="Ej.: ovariohisterectomía" />
        </Field>
        <Field label="Fecha">
          <DateInput value={date} onChange={setDate} clearable={false} />
        </Field>
        <Field label="Clínica" hint="Para sumarla al cobro del mes de esa clínica. Déjalo vacío si es particular.">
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
      </div>
    </Sheet>
  );
}

/** Más › Anestesias: todas las fichas, con las que siguen en curso. */
export function AnesthesiaList() {
  const tables = useTables();
  const [filter, setFilter] = useState<'all' | 'open'>('all');
  const all = anesthesiasOf(tables);
  const open = all.filter((r) => r.status === 'open');
  const list = filter === 'open' ? open : all;
  return (
    <>
      <PageHeader title="Anestesias" back="/mas" />
      <Page>
        <Segmented
          name="Filtro de anestesias"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Todas (${all.length})` },
            { value: 'open', label: `En curso (${open.length})` },
          ]}
        />
        {list.length === 0 ? (
          <EmptyState icon={<Syringe className="size-8" />} title={filter === 'open' ? 'No hay fichas en curso' : 'Aún no hay anestesias'}>
            Para crear una, abre la ficha del paciente y toca «Nueva anestesia».
          </EmptyState>
        ) : (
          <Section>
            <List>
              {list.map((r) => (
                <AnesthesiaRow key={r.id} r={r} tables={tables} showPatient />
              ))}
            </List>
          </Section>
        )}
      </Page>
    </>
  );
}
