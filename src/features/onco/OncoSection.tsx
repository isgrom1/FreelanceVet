import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/Button';
import { Badge, List, ListRow, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, IntegerInput, Segmented, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { OncoCycle, TumorMeasure } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';

const byDateDesc = <T extends { date: string; createdAt: string }>(a: T, b: T) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);

export function measuresOf(t: Tables, patientId: string): TumorMeasure[] {
  return [...t.tumorMeasures.values()].filter((m) => m.patientId === patientId).sort(byDateDesc);
}
export function cyclesOf(t: Tables, patientId: string): OncoCycle[] {
  return [...t.oncoCycles.values()].filter((c) => c.patientId === patientId).sort(byDateDesc);
}

/** Diámetro mayor de una medida. */
export const longest = (m: Pick<TumorMeasure, 'dims'>) => Math.max(...m.dims);

/** Por lesión: serie del diámetro mayor y cambio porcentual desde la primera medida y desde la menor anterior. */
export function lesionSummaries(list: TumorMeasure[]) {
  const by = new Map<string, TumorMeasure[]>();
  for (const m of [...list].sort((a, b) => -byDateDesc(a, b))) {
    const k = m.lesion.trim().toLocaleLowerCase('es');
    if (!by.has(k)) by.set(k, []);
    by.get(k)!.push(m);
  }
  return [...by.values()].map((ms) => {
    const first = longest(ms[0]);
    const last = longest(ms[ms.length - 1]);
    const prevMin = ms.length > 2 ? Math.min(...ms.slice(0, -1).map(longest)) : undefined;
    const pct = (from: number) => (from > 0 ? Math.round(((last - from) / from) * 100) : undefined);
    return {
      lesion: ms[ms.length - 1].lesion,
      points: ms.map((m) => ({ date: m.date, value: longest(m) })) as ChartPoint[],
      last: ms[ms.length - 1],
      fromFirst: ms.length > 1 ? pct(first) : undefined,
      fromMin: prevMin !== undefined ? pct(prevMin) : undefined,
    };
  });
}

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)} %`;
const dimsText = (m: TumorMeasure) => `${m.dims.map((d) => formatDecimal(d, 1)).join(' × ')} mm`;

/** Oncología en la ficha: medidas por lesión con su cambio, y ciclos con efectos adversos. */
export function OncoSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const measures = measuresOf(tables, patientId);
  const cycles = cyclesOf(tables, patientId);
  const lesions = lesionSummaries(measures);
  const [measure, setMeasure] = useState<TumorMeasure | 'new' | null>(null);
  const [cycle, setCycle] = useState<OncoCycle | 'new' | null>(null);
  return (
    <>
      <Section
        title="Oncología: lesiones"
        description="Cambio del diámetro mayor. La respuesta la evalúas tú."
        action={
          <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setMeasure('new')}>
            Medir lesión
          </Button>
        }
      >
        {lesions.length === 0 ? (
          <p className="px-1 text-sm text-ink-500">Sin lesiones medidas.</p>
        ) : (
          lesions.map((l) => (
            <div key={l.lesion} className="card p-4 mb-3 space-y-1" role="group" aria-label={`Lesión ${l.lesion}`}>
              <p className="font-semibold text-ink-900">{l.lesion}</p>
              <p className="text-sm text-ink-700">
                Última: {dimsText(l.last)} ({formatDate(l.last.date)})
              </p>
              {l.fromFirst !== undefined && (
                <p className="text-sm text-ink-700">
                  Desde la primera medida: <strong>{signed(l.fromFirst)}</strong>
                  {l.fromMin !== undefined && (
                    <>
                      {' '}
                      · desde la menor anterior: <strong>{signed(l.fromMin)}</strong>
                    </>
                  )}
                </p>
              )}
              {l.points.length >= 2 && <LabChart points={l.points} unit="mm" digits={1} label={`Diámetro mayor de ${l.lesion}`} />}
            </div>
          ))
        )}
        {measures.length > 0 && (
          <details className="px-1">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-ink-700">Todas las medidas ({measures.length})</summary>
            <List>
              {measures.map((m) => (
                <ListRow key={m.id} onClick={() => setMeasure(m)} title={`${m.lesion} · ${dimsText(m)}`} subtitle={[formatDate(m.date), m.method].filter(Boolean).join(' · ')} />
              ))}
            </List>
          </details>
        )}
      </Section>
      <Section
        title="Oncología: tratamiento"
        action={
          <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setCycle('new')}>
            Registrar ciclo
          </Button>
        }
      >
        {cycles.length === 0 ? (
          <p className="px-1 text-sm text-ink-500">Sin ciclos registrados.</p>
        ) : (
          <List>
            {cycles.map((c) => {
              const worst = c.adverse.reduce((m, a) => Math.max(m, a.grade), 0);
              return (
                <ListRow
                  key={c.id}
                  onClick={() => setCycle(c)}
                  title={`${c.protocol}${c.cycle ? ` · ciclo ${c.cycle}` : ''}`}
                  subtitle={[formatDate(c.date), c.adverse.length ? c.adverse.map((a) => `${a.effect} (grado ${a.grade})`).join(', ') : 'Sin efectos adversos registrados'].join(' · ')}
                  trailing={worst >= 3 ? <Badge tone="danger">Grado {worst}</Badge> : worst > 0 ? <Badge tone="warning">Grado {worst}</Badge> : undefined}
                />
              );
            })}
          </List>
        )}
      </Section>
      {measure && <MeasureSheet patientId={patientId} existing={measure === 'new' ? undefined : measure} lesions={lesions.map((l) => l.lesion)} onClose={() => setMeasure(null)} />}
      {cycle && <CycleSheet patientId={patientId} existing={cycle === 'new' ? undefined : cycle} protocols={[...new Set(cycles.map((c) => c.protocol))]} onClose={() => setCycle(null)} />}
    </>
  );
}

function MeasureSheet({ patientId, existing, lesions, onClose }: { patientId: string; existing?: TumorMeasure; lesions: string[]; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [lesion, setLesion] = useState(existing?.lesion ?? '');
  const [dims, setDims] = useState<string[]>([0, 1, 2].map((i) => (existing?.dims[i] !== undefined ? formatDecimal(existing.dims[i], 1) : '')));
  const [method, setMethod] = useState(existing?.method ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!lesion.trim()) return setError('Escribe el nombre o la ubicación de la lesión.');
    const nums: number[] = [];
    for (const d of dims) {
      if (!d) continue;
      const n = parseDecimal(d);
      if (n === null || n < 0 || n > 2000) return setError('Revisa las medidas (en mm).');
      nums.push(n);
    }
    if (!nums.length) return setError('Escribe al menos una medida.');
    const data = { patientId, date, lesion: lesion.trim(), dims: nums, method: method.trim() || undefined, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('tumorMeasures', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('tumorMeasures', data);
      toast.success('Medida guardada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    if (!(await confirmDialog({ title: 'Eliminar medida', message: 'Úsalo solo si se registró por error.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await remove('tumorMeasures', existing.id);
      toast.success('Medida eliminada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  return (
    <Sheet open onClose={onClose} title={existing ? 'Corregir medida' : 'Medir lesión'} footer={<Button block onClick={() => void save()} loading={busy}>Guardar medida</Button>}>
      <div className="space-y-4">
        <Field label="Lesión" required hint="Usa siempre el mismo nombre para comparar en el tiempo.">
          <TextInput value={lesion} onChange={(e) => setLesion(e.target.value)} list="onco-lesions" autoComplete="off" placeholder="Ej.: nódulo mamario izquierdo M2" />
        </Field>
        <datalist id="onco-lesions">
          {lesions.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
        <div className="grid grid-cols-3 gap-2">
          {dims.map((d, i) => (
            <Field key={i} label={`Medida ${i + 1}`}>
              <DecimalInput value={d} onChange={(v) => setDims((cur) => cur.map((x, j) => (j === i ? v : x)))} unit="mm" />
            </Field>
          ))}
        </div>
        <Field label="Cómo se midió (opcional)">
          <TextInput value={method} onChange={(e) => setMethod(e.target.value)} placeholder="Ej.: calibre, ecografía" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Nota (opcional)">
          <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar esta medida
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function CycleSheet({ patientId, existing, protocols, onClose }: { patientId: string; existing?: OncoCycle; protocols: string[]; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [protocol, setProtocol] = useState(existing?.protocol ?? '');
  const [cycle, setCycle] = useState(existing?.cycle ? String(existing.cycle) : '');
  const [treatment, setTreatment] = useState(existing?.treatment ?? '');
  const [adverse, setAdverse] = useState<Array<{ effect: string; grade?: OncoCycle['adverse'][number]['grade'] }>>(existing?.adverse ?? []);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!protocol.trim()) return setError('Escribe el protocolo o tratamiento.');
    const list = adverse.filter((a) => a.effect.trim() || a.grade);
    if (list.some((a) => !a.effect.trim() || !a.grade)) return setError('Cada efecto adverso necesita su nombre y su grado.');
    const n = cycle ? Number(cycle) : undefined;
    const data = { patientId, date, protocol: protocol.trim(), cycle: n && n >= 1 ? n : undefined, treatment: treatment.trim() || undefined, adverse: list.map((a) => ({ effect: a.effect.trim(), grade: a.grade! })), notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('oncoCycles', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('oncoCycles', data);
      toast.success('Ciclo guardado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    if (!(await confirmDialog({ title: 'Eliminar ciclo', message: 'Úsalo solo si se registró por error.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await remove('oncoCycles', existing.id);
      toast.success('Ciclo eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  return (
    <Sheet open onClose={onClose} title={existing ? 'Corregir ciclo' : 'Registrar ciclo'} footer={<Button block onClick={() => void save()} loading={busy}>Guardar ciclo</Button>}>
      <div className="space-y-4">
        <Field label="Protocolo o tratamiento" required>
          <TextInput value={protocol} onChange={(e) => setProtocol(e.target.value)} list="onco-protocols" autoComplete="off" />
        </Field>
        <datalist id="onco-protocols">
          {protocols.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ciclo n.º (opcional)">
            <IntegerInput value={cycle} onChange={setCycle} />
          </Field>
          <Field label="Fecha" required>
            <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
          </Field>
        </div>
        <Field label="Fármacos y dosis (opcional)" hint="Como los indicas tú: la app no calcula dosis.">
          <TextArea value={treatment} onChange={(e) => setTreatment(e.target.value)} minRows={2} />
        </Field>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink-800">Efectos adversos desde el ciclo anterior</legend>
          <p className="text-xs text-ink-500">El grado (1 a 5) lo eliges tú con la escala que uses (por ejemplo, VCOG-CTCAE).</p>
          {adverse.map((a, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-sand-200 p-3">
              <div className="flex items-end gap-2">
                <Field label={`Efecto ${i + 1}`} className="flex-1">
                  <TextInput value={a.effect} onChange={(e) => setAdverse((cur) => cur.map((x, j) => (j === i ? { ...x, effect: e.target.value } : x)))} placeholder="Ej.: neutropenia, vómitos" />
                </Field>
                <button type="button" aria-label={`Quitar efecto ${i + 1}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-500" onClick={() => setAdverse((cur) => cur.filter((_, j) => j !== i))}>
                  <X className="size-5" />
                </button>
              </div>
              <Segmented
                name={`Grado del efecto ${i + 1}`}
                size="sm"
                value={a.grade ? String(a.grade) : undefined}
                onChange={(v) => setAdverse((cur) => cur.map((x, j) => (j === i ? { ...x, grade: Number(v) as 1 | 2 | 3 | 4 | 5 } : x)))}
                options={['1', '2', '3', '4', '5'].map((g) => ({ value: g, label: `Grado ${g}` }))}
              />
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setAdverse((cur) => [...cur, { effect: '' }])}>
            Agregar efecto adverso
          </Button>
        </fieldset>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} />
        </Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar este ciclo
          </Button>
        )}
      </div>
    </Sheet>
  );
}
