import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, IntegerInput, Segmented, TextArea, TimeInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { Seizure } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, parseLocalDate, todayISO } from '@/lib/dates';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';

export const SEIZURE_KIND: Record<NonNullable<Seizure['kind']>, string> = {
  generalized: 'Generalizada',
  focal: 'Focal',
  focal_to_generalized: 'Focal que se generaliza',
  unknown: 'No se sabe',
};

export function seizuresOf(t: Tables, patientId: string): Seizure[] {
  return [...t.seizures.values()].filter((s) => s.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt.localeCompare(a.createdAt));
}

/** Crisis por mes (cuenta los grupos con su número de crisis), desde el primer mes con registro hasta `today`. */
export function monthlyCounts(list: Seizure[], today = todayISO()): ChartPoint[] {
  if (!list.length) return [];
  const by = new Map<string, number>();
  for (const s of list) by.set(s.date.slice(0, 7), (by.get(s.date.slice(0, 7)) ?? 0) + (s.count ?? 1));
  const first = [...by.keys()].sort()[0];
  const out: ChartPoint[] = [];
  let [y, m] = first.split('-').map(Number);
  const [ty, tm] = today.slice(0, 7).split('-').map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    const k = `${y}-${String(m).padStart(2, '0')}`;
    out.push({ date: `${k}-01`, value: by.get(k) ?? 0 });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function daysSince(date: string, today = todayISO()): number {
  return Math.round((parseLocalDate(today).getTime() - parseLocalDate(date).getTime()) / 86400000);
}

export function durationText(sec?: number): string | undefined {
  if (!sec) return undefined;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m} min${s ? ` ${s} s` : ''}` : `${s} s`;
}

/** Neurología en la ficha: diario de crisis, crisis por mes y días desde la última. */
export function SeizureSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = seizuresOf(tables, patientId);
  const [editing, setEditing] = useState<Seizure | 'new' | null>(null);
  const months = monthlyCounts(list);
  const last = list[0];
  const recent = list.filter((s) => daysSince(s.date) <= 30).reduce((n, s) => n + (s.count ?? 1), 0);
  return (
    <Section
      title="Diario de crisis"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Registrar crisis
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin crisis registradas.</p>
      ) : (
        <>
          <div className="card p-4 grid grid-cols-2 gap-3" role="group" aria-label="Resumen de crisis">
            <div>
              <p className="text-xs text-ink-500">Desde la última crisis</p>
              <p className="text-lg font-bold text-ink-900">{daysSince(last.date) === 0 ? 'Hoy' : daysSince(last.date) === 1 ? '1 día' : `${daysSince(last.date)} días`}</p>
            </div>
            <div>
              <p className="text-xs text-ink-500">Últimos 30 días</p>
              <p className="text-lg font-bold text-ink-900">{recent === 1 ? '1 crisis' : `${recent} crisis`}</p>
            </div>
          </div>
          {months.length >= 2 && (
            <Card className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Crisis por mes</p>
              <LabChart points={months} unit="crisis" digits={0} label="Crisis por mes" />
            </Card>
          )}
          <List className="mt-3">
            {list.slice(0, 10).map((s) => (
              <ListRow
                key={s.id}
                onClick={() => setEditing(s)}
                title={[formatDate(s.date), s.time, (s.count ?? 1) > 1 && `${s.count} crisis`].filter(Boolean).join(' · ')}
                subtitle={[s.kind && SEIZURE_KIND[s.kind], durationText(s.durationSec), s.source === 'tutor' ? 'la vio el tutor' : 'en la clínica'].filter(Boolean).join(' · ')}
              />
            ))}
          </List>
        </>
      )}
      {editing && <SeizureSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function SeizureSheet({ patientId, existing, onClose }: { patientId: string; existing?: Seizure; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [time, setTime] = useState(existing?.time ?? '');
  const [min, setMin] = useState(existing?.durationSec ? String(Math.floor(existing.durationSec / 60)) : '');
  const [sec, setSec] = useState(existing?.durationSec ? String(existing.durationSec % 60) : '');
  const [kind, setKind] = useState<Seizure['kind']>(existing?.kind);
  const [count, setCount] = useState(existing?.count ? String(existing.count) : '');
  const [source, setSource] = useState<Seizure['source'] | undefined>(existing?.source);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!source) return setError('Indica quién vio la crisis.');
    const total = (Number(min) || 0) * 60 + (Number(sec) || 0);
    const n = count ? Number(count) : undefined;
    if (n !== undefined && !(n >= 1 && n <= 100)) return setError('Revisa el número de crisis.');
    const data = { patientId, date, time: time || undefined, durationSec: total > 0 ? total : undefined, kind, count: n && n > 1 ? n : undefined, source, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('seizures', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('seizures', data);
      toast.success('Crisis registrada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({ title: 'Eliminar registro', message: 'Úsalo solo si se registró por error.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await remove('seizures', existing.id);
      toast.success('Registro eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir crisis' : 'Registrar crisis'}
      footer={
        <Button block onClick={() => void save()} loading={busy}>
          Guardar crisis
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Quién la vio" required>
          <Segmented name="Quién la vio" value={source} onChange={setSource} options={[{ value: 'tutor', label: 'El tutor' }, { value: 'clinic', label: 'En la clínica' }]} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha" required>
            <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
          </Field>
          <Field label="Hora (opcional)">
            <TimeInput value={time} onChange={setTime} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Duración: minutos">
            <IntegerInput value={min} onChange={setMin} unit="min" />
          </Field>
          <Field label="Duración: segundos">
            <IntegerInput value={sec} onChange={setSec} unit="s" />
          </Field>
        </div>
        <Field label="Tipo (opcional)" hint="Lo indicas tú según lo que viste o te contaron.">
          <Segmented name="Tipo de crisis" size="sm" value={kind} onChange={(v) => setKind(v === kind ? undefined : v)} options={Object.entries(SEIZURE_KIND).map(([value, label]) => ({ value: value as NonNullable<Seizure['kind']>, label }))} />
        </Field>
        <Field label="Número de crisis ese día (opcional)" hint="Si fueron varias seguidas.">
          <IntegerInput value={count} onChange={setCount} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Qué pasó antes y después, si el tutor tiene video…" />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar este registro
          </Button>
        )}
      </div>
    </Sheet>
  );
}
