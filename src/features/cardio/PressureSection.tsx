import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { Checkbox, DateInput, Field, IntegerInput, Select, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { BloodPressure } from '@/data/schema';
import { formatDate, todayISO } from '@/lib/dates';
import { LabChart } from '@/features/exams/LabChart';
import { PRESSURE_METHOD, averageReadings, parseReadings, pressureSeries, pressuresOf, readingsSpread } from './cardio';

export function pressureText(r: BloodPressure): string {
  return `${r.systolic}${r.diastolic !== undefined ? `/${r.diastolic}` : ''} mmHg`;
}

function pressureDetail(r: BloodPressure): string {
  const n = r.discardFirst && r.readings.length > 1 ? r.readings.length - 1 : r.readings.length;
  return [
    formatDate(r.date),
    r.readings.length > 1 ? `promedio de ${n} lecturas${r.discardFirst ? ' (sin la primera)' : ''}` : '1 lectura',
    r.method && PRESSURE_METHOD[r.method],
    r.site,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Presión arterial sistólica: lecturas, promedio y evolución. La app no clasifica: los valores los interpreta ella. */
export function PressureSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = pressuresOf(tables, patientId);
  const series = pressureSeries(list);
  const [editing, setEditing] = useState<BloodPressure | 'new' | null>(null);
  return (
    <Section
      title="Presión arterial"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Registrar presión
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin mediciones registradas.</p>
      ) : (
        <>
          {series.length >= 2 && (
            <Card className="mb-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Sistólica (mmHg)</p>
              <LabChart points={series} unit="mmHg" digits={0} label="Presión arterial sistólica" />
            </Card>
          )}
          <List>
            {list.slice(0, 6).map((r) => (
              <ListRow key={r.id} onClick={() => setEditing(r)} title={pressureText(r)} subtitle={pressureDetail(r)} />
            ))}
          </List>
        </>
      )}
      {editing && <PressureSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function PressureSheet({ patientId, existing, onClose }: { patientId: string; existing?: BloodPressure; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [readingsText, setReadingsText] = useState(existing ? existing.readings.join(', ') : '');
  const [discardFirst, setDiscardFirst] = useState(existing?.discardFirst ?? false);
  const [diastolic, setDiastolic] = useState(existing?.diastolic !== undefined ? String(existing.diastolic) : '');
  const [method, setMethod] = useState<string>(existing?.method ?? '');
  const [site, setSite] = useState(existing?.site ?? '');
  const [cuff, setCuff] = useState(existing?.cuff ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);

  const readings = parseReadings(readingsText);
  const avg = readings && readings.length ? averageReadings(readings, discardFirst) : null;
  const dia = diastolic ? Number(diastolic) : undefined;
  const diaBad = dia !== undefined && (dia < 10 || dia > 300);
  const readingsError = readings === null ? 'Escribe solo números entre 20 y 400, separados por coma o espacio' : readings.length === 0 ? 'Escribe al menos una lectura' : readings.length > 15 ? 'Máximo 15 lecturas' : null;

  const save = async () => {
    setTried(true);
    if (readingsError || !avg || !readings || diaBad || !date) return;
    const data = {
      patientId,
      date,
      readings,
      discardFirst: readings.length > 1 ? discardFirst : undefined,
      systolic: avg.mean,
      diastolic: dia,
      method: (method || undefined) as BloodPressure['method'],
      site: site.trim() || undefined,
      cuff: cuff.trim() || undefined,
      notes: notes.trim() || undefined,
    };
    setBusy(true);
    try {
      if (existing) await update('bloodPressures', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('bloodPressures', data);
      toast.success('Presión guardada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({ title: 'Eliminar medición', message: 'Úsalo solo si se registró por error. El cambio queda en el historial.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await remove('bloodPressures', existing.id);
      toast.success('Medición eliminada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir presión arterial' : 'Registrar presión arterial'}
      footer={
        <Button block onClick={save} loading={busy}>
          Guardar presión
        </Button>
      }
    >
      <div className="space-y-4">
        <Field
          label="Lecturas de presión sistólica (mmHg)"
          required
          hint="Todas las que tomaste, en orden, separadas por coma o espacio. La app calcula el promedio."
          error={tried ? readingsError : null}
        >
          <TextInput value={readingsText} onChange={(e) => setReadingsText(e.target.value)} inputMode="numeric" autoComplete="off" placeholder="Ej.: 150, 160, 155" />
        </Field>
        {readings && readings.length > 1 && (
          <Checkbox checked={discardFirst} onChange={setDiscardFirst} label="No usar la primera lectura en el promedio" description="Muchas guías recomiendan descartarla y promediar 5 a 7 lecturas parejas." />
        )}
        {avg && (
          <div className="rounded-xl bg-brand-50 px-3 py-2 text-brand-900" aria-live="polite">
            <p className="text-lg font-bold">Promedio: {avg.mean} mmHg</p>
            <p className="text-sm">
              {avg.used.length} {avg.used.length === 1 ? 'lectura' : 'lecturas'}
              {avg.used.length > 1 && ` · diferencia entre la más alta y la más baja: ${readingsSpread(avg.used)} mmHg`}
            </p>
          </div>
        )}
        <Field label="Diastólica (opcional)" error={tried && diaBad ? 'Escribe un número entre 10 y 300' : null}>
          <IntegerInput value={diastolic} onChange={setDiastolic} unit="mmHg" />
        </Field>
        <Field label="Método">
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="">Sin registrar</option>
            {Object.entries(PRESSURE_METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Extremidad y posición (opcional)">
          <TextInput value={site} onChange={(e) => setSite(e.target.value)} placeholder="Ej.: anterior izquierda, decúbito lateral" />
        </Field>
        <Field label="Manguito (opcional)">
          <TextInput value={cuff} onChange={(e) => setCuff(e.target.value)} placeholder="Ej.: n.º 3" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Tranquilo, con el tutor presente…" />
        </Field>
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={del}>
            Eliminar esta medición
          </Button>
        )}
      </div>
    </Sheet>
  );
}
