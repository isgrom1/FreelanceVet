import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, Segmented, TextArea, TextInput, TimeInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { BehaviorIncident } from '@/data/schema';
import type { Tables } from '@/data/store';
import { cn } from '@/lib/cn';
import { formatDate, todayISO } from '@/lib/dates';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';
import { daysSince } from '@/features/neuro/SeizureSection';

export const BEHAVIOR_KINDS = ['Agresión', 'Miedo o ansiedad', 'Destrucción', 'Eliminación inadecuada', 'Vocalización excesiva', 'Conducta compulsiva'];
export const TRIGGERS = ['Visitas', 'Otros perros', 'Otros gatos', 'Manipulación', 'Comida o juguetes', 'Quedarse solo', 'Ruidos', 'Paseo', 'Veterinaria', 'Niños'];
export const INTENSITY_LABEL: Record<1 | 2 | 3, string> = { 1: 'Leve', 2: 'Moderada', 3: 'Intensa' };

export function incidentsOf(t: Tables, patientId: string): BehaviorIncident[] {
  return [...t.behaviorIncidents.values()]
    .filter((x) => x.patientId === patientId)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '') || b.createdAt.localeCompare(a.createdAt));
}

/** Incidentes por mes desde el primer mes con registro hasta `today` (los meses sin incidentes cuentan 0). */
export function monthlyIncidents(list: BehaviorIncident[], today = todayISO()): ChartPoint[] {
  if (!list.length) return [];
  const by = new Map<string, number>();
  for (const x of list) by.set(x.date.slice(0, 7), (by.get(x.date.slice(0, 7)) ?? 0) + 1);
  const out: ChartPoint[] = [];
  let [y, m] = [...by.keys()].sort()[0].split('-').map(Number);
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

/** Desencadenantes más frecuentes (sin distinguir mayúsculas), de mayor a menor. */
export function topTriggers(list: BehaviorIncident[], n = 5): Array<{ name: string; count: number }> {
  const m = new Map<string, { name: string; count: number }>();
  for (const x of list)
    for (const t of x.triggers) {
      const k = t.trim().toLocaleLowerCase('es');
      const cur = m.get(k) ?? { name: t.trim(), count: 0 };
      cur.count += 1;
      m.set(k, cur);
    }
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')).slice(0, n);
}

/** Comportamiento en la ficha: diario de incidentes, incidentes por mes y desencadenantes más frecuentes. */
export function BehaviorSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = incidentsOf(tables, patientId);
  const [editing, setEditing] = useState<BehaviorIncident | 'new' | null>(null);
  const months = monthlyIncidents(list);
  const top = topTriggers(list);
  const recent = list.filter((x) => daysSince(x.date) <= 30).length;
  return (
    <Section
      title="Comportamiento"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Registrar incidente
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin incidentes registrados.</p>
      ) : (
        <>
          <div className="card p-4 space-y-2" role="group" aria-label="Resumen de comportamiento">
            <p className="text-sm text-ink-800">
              Últimos 30 días: <span className="font-bold">{recent === 1 ? '1 incidente' : `${recent} incidentes`}</span>
            </p>
            {top.length > 0 && (
              <p className="text-sm text-ink-700">
                Desencadenantes más frecuentes: {top.map((t) => `${t.name} (${t.count})`).join(', ')}
              </p>
            )}
          </div>
          {months.length >= 2 && (
            <Card className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Incidentes por mes</p>
              <LabChart points={months} unit="incidentes" digits={0} label="Incidentes por mes" />
            </Card>
          )}
          <List className="mt-3">
            {list.slice(0, 10).map((x) => (
              <ListRow
                key={x.id}
                onClick={() => setEditing(x)}
                title={[formatDate(x.date), x.time, x.kind].filter(Boolean).join(' · ')}
                subtitle={[x.intensity && INTENSITY_LABEL[x.intensity], x.triggers.join(', '), x.source === 'tutor' ? 'lo contó el tutor' : 'en la clínica'].filter(Boolean).join(' · ')}
              />
            ))}
          </List>
        </>
      )}
      {editing && <IncidentSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} known={[...new Set(list.flatMap((x) => x.triggers))]} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function Chips({ label, options, selected, onToggle }: { label: string; options: string[]; selected: string[]; onToggle: (x: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
      {options.map((x) => {
        const on = selected.includes(x);
        return (
          <button key={x} type="button" aria-pressed={on} onClick={() => onToggle(x)} className={cn('min-h-9 rounded-xl border px-3 text-sm font-semibold', on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700')}>
            {x}
          </button>
        );
      })}
    </div>
  );
}

function IncidentSheet({ patientId, existing, known, onClose }: { patientId: string; existing?: BehaviorIncident; known: string[]; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [time, setTime] = useState(existing?.time ?? '');
  const [kind, setKind] = useState(existing?.kind ?? '');
  const [intensity, setIntensity] = useState<string | undefined>(existing?.intensity ? String(existing.intensity) : undefined);
  const [triggers, setTriggers] = useState<string[]>(existing?.triggers ?? []);
  const [other, setOther] = useState('');
  const [source, setSource] = useState<BehaviorIncident['source'] | undefined>(existing?.source);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const toggle = (x: string) => setTriggers((cur) => (cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x]));
  const triggerOptions = [...new Set([...TRIGGERS, ...known, ...triggers])];

  const save = async () => {
    if (!kind.trim()) return setError('Indica qué pasó.');
    if (!source) return setError('Indica quién lo vio.');
    const all = [...triggers, ...other.split(',').map((s) => s.trim()).filter(Boolean)];
    const data = {
      patientId,
      date,
      time: time || undefined,
      kind: kind.trim(),
      intensity: intensity ? (Number(intensity) as 1 | 2 | 3) : undefined,
      triggers: [...new Set(all)],
      source,
      notes: notes.trim() || undefined,
    };
    setBusy(true);
    try {
      if (existing) await update('behaviorIncidents', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('behaviorIncidents', data);
      toast.success('Incidente registrado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    if (!(await confirmDialog({ title: 'Eliminar registro', message: 'Úsalo solo si se registró por error.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await remove('behaviorIncidents', existing.id);
      toast.success('Registro eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet open onClose={onClose} title={existing ? 'Corregir incidente' : 'Registrar incidente'} footer={<Button block onClick={() => void save()} loading={busy}>Guardar incidente</Button>}>
      <div className="space-y-4">
        <Field label="Quién lo vio" required>
          <Segmented name="Quién lo vio" value={source} onChange={setSource} options={[{ value: 'tutor', label: 'El tutor' }, { value: 'clinic', label: 'En la clínica' }]} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha" required>
            <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
          </Field>
          <Field label="Hora (opcional)">
            <TimeInput value={time} onChange={setTime} />
          </Field>
        </div>
        <Field label="Qué pasó" required hint="Toca una opción o escribe otra.">
          <div className="space-y-2">
            <Chips label="Tipo de incidente" options={BEHAVIOR_KINDS} selected={[kind]} onToggle={(x) => setKind(x === kind ? '' : x)} />
            <TextInput aria-label="Qué pasó" value={kind} onChange={(e) => setKind(e.target.value)} maxLength={60} />
          </div>
        </Field>
        <Field label="Intensidad (opcional)">
          <Segmented name="Intensidad" value={intensity} onChange={(v) => setIntensity(v === intensity ? undefined : v)} options={([1, 2, 3] as const).map((n) => ({ value: String(n), label: INTENSITY_LABEL[n] }))} />
        </Field>
        <Field label="Desencadenantes (opcional)">
          <div className="space-y-2">
            <Chips label="Desencadenantes" options={triggerOptions} selected={triggers} onToggle={toggle} />
            <TextInput aria-label="Otros desencadenantes" placeholder="Otros, separados por coma" value={other} onChange={(e) => setOther(e.target.value)} />
          </div>
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Qué hizo antes, cómo reaccionó el tutor, a quién se dirigió…" />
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
