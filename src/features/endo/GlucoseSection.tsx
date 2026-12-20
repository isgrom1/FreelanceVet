import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, IntegerInput, Segmented, TextArea, TextInput, TimeInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { GlucoseCurve } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { byTime, toMinutes } from '@/features/anesthesia/anesthesia';

const SETTING: Record<GlucoseCurve['setting'], string> = { home: 'En casa', clinic: 'En la clínica' };

export function curvesOf(t: Tables, patientId: string): GlucoseCurve[] {
  return [...t.glucoseCurves.values()].filter((c) => c.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Valor más bajo (con su hora), más alto y promedio de una curva. Solo cálculos: la interpretación es de ella. */
export function curveStats(c: Pick<GlucoseCurve, 'points'>) {
  const pts = byTime(c.points);
  const low = pts.reduce((m, p) => (p.value < m.value ? p : m), pts[0]);
  const high = pts.reduce((m, p) => (p.value > m.value ? p : m), pts[0]);
  const mean = Math.round(pts.reduce((s, p) => s + p.value, 0) / pts.length);
  return { low, high, mean, n: pts.length, from: pts[0].time, to: pts[pts.length - 1].time };
}

const W = 360;
const H = 220;
const M = { left: 44, right: 12, top: 12, bottom: 28 };

/** Curva actual (línea llena) y la anterior (punteada) en el mismo eje de horas del día. */
export function CurveChart({ curves }: { curves: Array<{ c: GlucoseCurve; label: string; dashed?: boolean }> }) {
  const all = curves.flatMap((x) => x.c.points);
  if (all.length < 2) return null;
  const t0 = Math.min(...all.map((p) => toMinutes(p.time)));
  const t1 = Math.max(...all.map((p) => toMinutes(p.time)), t0 + 60);
  const top = Math.max(100, Math.ceil(Math.max(...all.map((p) => p.value)) / 100) * 100);
  const px = (t: string) => M.left + ((toMinutes(t) - t0) / (t1 - t0)) * (W - M.left - M.right);
  const py = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom);
  const ticks = Array.from({ length: top / 100 + 1 }, (_, i) => i * 100);
  const hh = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const colors = ['#00876c', '#8b9390'];
  return (
    <figure className="m-0 space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full rounded-xl bg-white" role="img" aria-label={`Curva de glucosa: ${curves.map((x) => `${x.label}, ${x.c.points.length} valores`).join('; ')}. El detalle está en la lista.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={py(t)} y2={py(t)} stroke="#e7e5e0" />
            <text x={M.left - 6} y={py(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#6b7370">
              {t}
            </text>
          </g>
        ))}
        <text x={M.left} y={H - 8} fontSize={11} fill="#6b7370">
          {hh(t0)}
        </text>
        <text x={W - M.right} y={H - 8} fontSize={11} fill="#6b7370" textAnchor="end">
          {hh(t1)}
        </text>
        {curves.map((x, i) => {
          const pts = [...x.c.points].sort((a, b) => toMinutes(a.time) - toMinutes(b.time));
          return (
            <g key={x.c.id}>
              <polyline points={pts.map((p) => `${px(p.time)},${py(p.value)}`).join(' ')} fill="none" stroke={colors[i]} strokeWidth={2} strokeDasharray={x.dashed ? '6 4' : undefined} />
              {pts.map((p, k) => (
                <circle key={k} cx={px(p.time)} cy={py(p.value)} r={4} fill={colors[i]} stroke="#fff" strokeWidth={1.5} />
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 px-1 text-xs text-ink-600">
        {curves.map((x, i) => (
          <span key={x.c.id} className="inline-flex items-center gap-1.5">
            <svg width="22" height="8" aria-hidden>
              <line x1="0" x2="22" y1="4" y2="4" stroke={colors[i]} strokeWidth="2" strokeDasharray={x.dashed ? '6 4' : undefined} />
            </svg>
            {x.label}
          </span>
        ))}
        <span>mg/dL</span>
      </figcaption>
    </figure>
  );
}

function statsText(c: GlucoseCurve): string {
  const s = curveStats(c);
  return `Más bajo ${s.low.value} (${s.low.time}) · más alto ${s.high.value} (${s.high.time}) · promedio ${s.mean} mg/dL`;
}

/** Endocrinología en la ficha: curvas de glucosa con la anterior al lado para comparar. */
export function GlucoseSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = curvesOf(tables, patientId);
  const [editing, setEditing] = useState<GlucoseCurve | 'new' | null>(null);
  const [cur, prev] = list;
  return (
    <Section
      title="Curvas de glucosa"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Nueva curva
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin curvas registradas.</p>
      ) : (
        <>
          <Card className="space-y-2">
            <p className="text-sm font-semibold text-ink-800">
              Última curva · {formatDate(cur.date)} · {SETTING[cur.setting].toLowerCase()}
            </p>
            <p className="text-sm text-ink-700">{statsText(cur)}</p>
            {cur.insulin && <p className="text-sm text-ink-600">Insulina: {cur.insulin}</p>}
            <CurveChart curves={[{ c: cur, label: formatDate(cur.date) }, ...(prev ? [{ c: prev, label: `Anterior · ${formatDate(prev.date)}`, dashed: true }] : [])]} />
          </Card>
          <List className="mt-3">
            {list.slice(0, 8).map((c) => (
              <ListRow key={c.id} onClick={() => setEditing(c)} title={`Curva del ${formatDate(c.date)} · ${SETTING[c.setting].toLowerCase()}`} subtitle={statsText(c)} />
            ))}
          </List>
        </>
      )}
      {editing && <CurveSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

function CurveSheet({ patientId, existing, onClose }: { patientId: string; existing?: GlucoseCurve; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [setting, setSetting] = useState<GlucoseCurve['setting'] | undefined>(existing?.setting);
  const [device, setDevice] = useState(existing?.device ?? '');
  const [insulin, setInsulin] = useState(existing?.insulin ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [rows, setRows] = useState<Array<{ time: string; value: string }>>(existing ? byTime(existing.points).map((p) => ({ time: p.time, value: String(p.value) })) : [{ time: '', value: '' }]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const addRow = () =>
    setRows((cur) => {
      // Propone la hora dos horas después de la última (solo la hora: el valor queda vacío).
      const last = [...cur].reverse().find((r) => /^\d{2}:\d{2}$/.test(r.time));
      const next = last ? (toMinutes(last.time) + 120) % 1440 : undefined;
      const time = next === undefined ? '' : `${String(Math.floor(next / 60)).padStart(2, '0')}:${String(next % 60).padStart(2, '0')}`;
      return [...cur, { time, value: '' }];
    });

  const save = async () => {
    if (!setting) return setError('Indica si la curva fue en casa o en la clínica.');
    const filled = rows.filter((r) => r.time || r.value);
    if (!filled.length) return setError('Agrega al menos un valor con su hora.');
    const points = [];
    for (const [i, r] of filled.entries()) {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)) return setError(`Falta la hora del valor ${i + 1}.`);
      const v = Number(r.value);
      if (!r.value || !(v >= 0 && v <= 2000)) return setError(`Revisa el valor de las ${r.time}.`);
      points.push({ time: r.time, value: v });
    }
    const data = { patientId, date, setting, device: device.trim() || undefined, insulin: insulin.trim() || undefined, notes: notes.trim() || undefined, points };
    setBusy(true);
    try {
      if (existing) await update('glucoseCurves', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('glucoseCurves', data);
      toast.success('Curva guardada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({ title: 'Eliminar curva', message: 'Úsalo solo si se registró por error. El cambio queda en el historial.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await remove('glucoseCurves', existing.id);
      toast.success('Curva eliminada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir curva de glucosa' : 'Nueva curva de glucosa'}
      footer={
        <Button block onClick={() => void save()} loading={busy}>
          Guardar curva
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Dónde se hizo" required>
          <Segmented name="Dónde se hizo" value={setting} onChange={setSetting} options={[{ value: 'home', label: 'En casa' }, { value: 'clinic', label: 'En la clínica' }]} />
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold text-ink-800">Valores (mg/dL)</legend>
          {rows.map((r, i) => (
            <div key={i} className="flex items-end gap-2">
              <Field label={`Hora ${i + 1}`} className="w-32">
                <TimeInput value={r.time} onChange={(time) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, time } : x)))} />
              </Field>
              <Field label={`Glucosa ${i + 1}`} className="flex-1">
                <IntegerInput value={r.value} onChange={(value) => setRows((cur) => cur.map((x, j) => (j === i ? { ...x, value } : x)))} unit="mg/dL" />
              </Field>
              <button type="button" aria-label={`Quitar valor ${i + 1}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-500" onClick={() => setRows((cur) => (cur.length > 1 ? cur.filter((_, j) => j !== i) : [{ time: '', value: '' }]))}>
                <X className="size-5" />
              </button>
            </div>
          ))}
          <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={addRow}>
            Agregar valor
          </Button>
        </fieldset>
        <Field label="Insulina y dosis (opcional)" hint="Como la indicaste tú.">
          <TextInput value={insulin} onChange={(e) => setInsulin(e.target.value)} />
        </Field>
        <Field label="Cómo se midió (opcional)">
          <TextInput value={device} onChange={(e) => setDevice(e.target.value)} placeholder="Ej.: sensor continuo, glucómetro" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Comidas, horario de la insulina, signos…" />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar esta curva
          </Button>
        )}
      </div>
    </Sheet>
  );
}
