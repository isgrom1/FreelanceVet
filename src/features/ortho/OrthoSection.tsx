import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, IntegerInput, Segmented, Select, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { OrthoExam } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';

export const JOINTS: Array<{ key: string; label: string; f?: boolean }> = [
  { key: 'shoulder', label: 'Hombro' },
  { key: 'elbow', label: 'Codo' },
  { key: 'carpus', label: 'Carpo' },
  { key: 'hip', label: 'Cadera', f: true },
  { key: 'stifle', label: 'Rodilla', f: true },
  { key: 'tarsus', label: 'Tarso' },
];
export const jointLabel = (key: string, side: 'L' | 'R') => {
  const j = JOINTS.find((x) => x.key === key);
  return `${j?.label ?? key} ${side === 'L' ? (j?.f ? 'izquierda' : 'izquierdo') : j?.f ? 'derecha' : 'derecho'}`;
};

type Joint = OrthoExam['joints'][number];

export function orthoExamsOf(t: Tables, patientId: string): OrthoExam[] {
  return [...t.orthoExams.values()].filter((e) => e.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Rango de movimiento (extensión − flexión), si están las dos. */
export const rangeOf = (j: Pick<Joint, 'flexion' | 'extension'>) => (j.flexion !== undefined && j.extension !== undefined ? j.extension - j.flexion : undefined);

/** Por articulación y lado: últimas medidas y serie del rango de movimiento (de la más antigua a la más reciente). */
export function jointSummaries(list: OrthoExam[]) {
  const by = new Map<string, { joint: string; side: 'L' | 'R'; last: Joint & { date: string }; points: ChartPoint[] }>();
  for (const e of [...list].reverse()) {
    for (const j of e.joints) {
      const k = `${j.joint}-${j.side}`;
      const cur = by.get(k) ?? { joint: j.joint, side: j.side, last: { ...j, date: e.date }, points: [] };
      cur.last = { ...j, date: e.date };
      const r = rangeOf(j);
      if (r !== undefined) cur.points.push({ date: e.date, value: r });
      by.set(k, cur);
    }
  }
  return [...by.values()];
}

export function scaleSeriesOf(list: OrthoExam[]) {
  const m = new Map<string, { name: string; points: ChartPoint[] }>();
  for (const e of [...list].reverse())
    for (const s of e.scales) {
      const k = s.name.trim().toLocaleLowerCase('es');
      if (!m.has(k)) m.set(k, { name: s.name.trim(), points: [] });
      m.get(k)!.points.push({ date: e.date, value: s.score });
    }
  return [...m.values()];
}

const deg = (n?: number) => (n === undefined ? '—' : `${formatDecimal(n, 0)}°`);

/** Traumatología y rehabilitación en la ficha: goniometría por articulación y escalas aplicadas. */
export function OrthoSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = orthoExamsOf(tables, patientId);
  const joints = jointSummaries(list);
  const scales = scaleSeriesOf(list).filter((s) => s.points.length >= 2);
  const [editing, setEditing] = useState<OrthoExam | 'new' | null>(null);
  return (
    <Section
      title="Traumatología y rehabilitación"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Nuevo control
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin controles registrados.</p>
      ) : (
        <>
          {joints.map((j) => (
            <div key={`${j.joint}-${j.side}`} className="card p-4 mb-3 space-y-1" role="group" aria-label={jointLabel(j.joint, j.side)}>
              <p className="font-semibold text-ink-900">{jointLabel(j.joint, j.side)}</p>
              <p className="text-sm text-ink-700">
                Flexión {deg(j.last.flexion)} · extensión {deg(j.last.extension)}
                {rangeOf(j.last) !== undefined && ` · rango ${deg(rangeOf(j.last))}`} <span className="text-ink-500">({formatDate(j.last.date)})</span>
              </p>
              {j.points.length >= 2 && <LabChart points={j.points} unit="°" digits={0} label={`Rango de movimiento de ${jointLabel(j.joint, j.side)}`} />}
            </div>
          ))}
          {scales.map((s) => (
            <Card key={s.name} className="mb-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">{s.name}</p>
              <LabChart points={s.points} unit="puntos" digits={1} label={s.name} />
            </Card>
          ))}
          <List>
            {list.slice(0, 8).map((e) => (
              <ListRow
                key={e.id}
                onClick={() => setEditing(e)}
                title={`Control del ${formatDate(e.date)}`}
                subtitle={[e.joints.length === 1 ? '1 articulación' : `${e.joints.length} articulaciones`, ...e.scales.map((s) => `${s.name} ${formatDecimal(s.score, 1)}`)].join(' · ')}
              />
            ))}
          </List>
        </>
      )}
      {editing && <OrthoSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} scaleNames={[...new Set(list.flatMap((e) => e.scales.map((s) => s.name)))]} onClose={() => setEditing(null)} />}
    </Section>
  );
}

interface JointRow {
  joint: string;
  side?: 'L' | 'R';
  flexion: string;
  extension: string;
}

function OrthoSheet({ patientId, existing, scaleNames, onClose }: { patientId: string; existing?: OrthoExam; scaleNames: string[]; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [rows, setRows] = useState<JointRow[]>(existing ? existing.joints.map((j) => ({ joint: j.joint, side: j.side, flexion: j.flexion !== undefined ? String(j.flexion) : '', extension: j.extension !== undefined ? String(j.extension) : '' })) : []);
  const [scales, setScales] = useState<Array<{ name: string; score: string }>>(existing ? existing.scales.map((s) => ({ name: s.name, score: formatDecimal(s.score, 1) })) : []);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setRow = (i: number, c: Partial<JointRow>) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...c } : r)));

  const save = async () => {
    const joints: Joint[] = [];
    for (const [i, r] of rows.entries()) {
      if (!r.joint || !r.side) return setError(`Elige la articulación y el lado de la fila ${i + 1}.`);
      const f = r.flexion ? Number(r.flexion) : undefined;
      const x = r.extension ? Number(r.extension) : undefined;
      if ((f !== undefined && !(f >= 0 && f <= 360)) || (x !== undefined && !(x >= 0 && x <= 360))) return setError(`Revisa los grados de la fila ${i + 1}.`);
      if (f === undefined && x === undefined) return setError(`Escribe flexión o extensión en la fila ${i + 1}.`);
      joints.push({ joint: r.joint, side: r.side, flexion: f, extension: x });
    }
    const sc = [];
    for (const s of scales) {
      if (!s.name.trim() && !s.score) continue;
      const v = parseDecimal(s.score);
      if (!s.name.trim() || v === null || v < 0) return setError('Cada escala necesita su nombre y su puntaje.');
      sc.push({ name: s.name.trim(), score: v });
    }
    if (!joints.length && !sc.length && !notes.trim()) return setError('Agrega una articulación, una escala o una nota.');
    const data = { patientId, date, joints, scales: sc, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('orthoExams', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('orthoExams', data);
      toast.success('Control guardado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    if (!(await confirmDialog({ title: 'Eliminar control', message: 'Úsalo solo si se registró por error.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await remove('orthoExams', existing.id);
      toast.success('Control eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet open onClose={onClose} title={existing ? 'Corregir control' : 'Control de traumatología'} footer={<Button block onClick={() => void save()} loading={busy}>Guardar control</Button>}>
      <div className="space-y-4">
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink-800">Goniometría (grados)</legend>
          {rows.map((r, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-sand-200 p-3">
              <div className="flex items-end gap-2">
                <Field label={`Articulación ${i + 1}`} className="flex-1">
                  <Select value={r.joint} onChange={(e) => setRow(i, { joint: e.target.value })}>
                    <option value="">Elige</option>
                    {JOINTS.map((j) => (
                      <option key={j.key} value={j.key}>
                        {j.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <button type="button" aria-label={`Quitar articulación ${i + 1}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-500" onClick={() => setRows((cur) => cur.filter((_, j) => j !== i))}>
                  <X className="size-5" />
                </button>
              </div>
              <Segmented name={`Lado de la articulación ${i + 1}`} size="sm" value={r.side} onChange={(side) => setRow(i, { side })} options={[{ value: 'L', label: 'Izquierdo' }, { value: 'R', label: 'Derecho' }]} />
              <div className="grid grid-cols-2 gap-2">
                <Field label={`Flexión ${i + 1}`}>
                  <IntegerInput value={r.flexion} onChange={(v) => setRow(i, { flexion: v })} unit="°" />
                </Field>
                <Field label={`Extensión ${i + 1}`}>
                  <IntegerInput value={r.extension} onChange={(v) => setRow(i, { extension: v })} unit="°" />
                </Field>
              </div>
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setRows((cur) => [...cur, { joint: '', flexion: '', extension: '' }])}>
            Agregar articulación
          </Button>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink-800">Escalas aplicadas</legend>
          <p className="text-xs text-ink-500">Por ejemplo, un cuestionario del tutor. Anota el nombre y el puntaje; la app no incluye ni calcula escalas.</p>
          {scales.map((s, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field label={`Escala ${i + 1}`} className="flex-1">
                <TextInput value={s.name} list="ortho-scales" onChange={(e) => setScales((cur) => cur.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              </Field>
              <Field label={`Puntaje ${i + 1}`} className="w-28">
                <DecimalInput value={s.score} onChange={(score) => setScales((cur) => cur.map((x, j) => (j === i ? { ...x, score } : x)))} />
              </Field>
              <button type="button" aria-label={`Quitar escala ${i + 1}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-500" onClick={() => setScales((cur) => cur.filter((_, j) => j !== i))}>
                <X className="size-5" />
              </button>
            </div>
          ))}
          <datalist id="ortho-scales">
            {scaleNames.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => setScales((cur) => [...cur, { name: '', score: '' }])}>
            Agregar escala
          </Button>
        </fieldset>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Claudicación, plan de ejercicios, evolución…" />
        </Field>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar este control
          </Button>
        )}
      </div>
    </Sheet>
  );
}
