import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, Segmented, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { EyeExam } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';

type Side = EyeExam['od'];
type SideKey = 'od' | 'oi';
const SIDE_LABEL: Record<SideKey, string> = { od: 'Ojo derecho (OD)', oi: 'Ojo izquierdo (OI)' };
const FLUOR: Record<NonNullable<Side['fluorescein']>, string> = { negative: 'Negativa', positive: 'Positiva' };

export function eyeExamsOf(t: Tables, patientId: string): EyeExam[] {
  return [...t.eyeExams.values()].filter((e) => e.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Serie de un valor de un ojo, de la más antigua a la más reciente. */
export function eyeSeries(list: EyeExam[], side: SideKey, key: 'stt' | 'iop'): ChartPoint[] {
  return [...list].reverse().flatMap((e) => (e[side][key] === undefined ? [] : [{ date: e.date, value: e[side][key]! }]));
}

export function sideText(s: Side): string {
  return [s.stt !== undefined && `STT ${formatDecimal(s.stt, 1)} mm/min`, s.iop !== undefined && `PIO ${formatDecimal(s.iop, 1)} mmHg`, s.fluorescein && `fluoresceína ${FLUOR[s.fluorescein].toLowerCase()}`]
    .filter(Boolean)
    .join(' · ');
}

/** Oftalmología en la ficha: exámenes por ojo y evolución de Schirmer y presión intraocular. */
export function EyeSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = eyeExamsOf(tables, patientId);
  const [editing, setEditing] = useState<EyeExam | 'new' | null>(null);
  const charts = (
    [
      ['stt', 'Schirmer', 'mm/min'],
      ['iop', 'Presión intraocular', 'mmHg'],
    ] as const
  ).flatMap(([key, label, unit]) =>
    (['od', 'oi'] as const).map((side) => ({ key: `${key}-${side}`, label: `${label} ${side.toUpperCase()}`, unit, points: eyeSeries(list, side, key) })).filter((c) => c.points.length >= 2),
  );
  return (
    <Section
      title="Oftalmología"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Nuevo examen
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin exámenes oftalmológicos.</p>
      ) : (
        <>
          <Card className="overflow-x-auto p-0">
            <table className="w-full text-sm" aria-label="Último examen oftalmológico">
              <caption className="px-4 pt-3 text-left text-sm font-semibold text-ink-800">Último examen · {formatDate(list[0].date)}</caption>
              <thead>
                <tr className="text-left text-xs uppercase text-ink-500">
                  <th className="px-4 py-2 font-semibold"> </th>
                  <th className="px-2 py-2 font-semibold">OD</th>
                  <th className="px-2 py-2 font-semibold">OI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {(
                  [
                    ['Schirmer (mm/min)', (s: Side) => (s.stt !== undefined ? formatDecimal(s.stt, 1) : '—')],
                    ['Presión (mmHg)', (s: Side) => (s.iop !== undefined ? formatDecimal(s.iop, 1) : '—')],
                    ['Fluoresceína', (s: Side) => (s.fluorescein ? FLUOR[s.fluorescein] : '—')],
                  ] as const
                ).map(([label, f]) => (
                  <tr key={label}>
                    <th scope="row" className="px-4 py-2 text-left font-normal text-ink-600">
                      {label}
                    </th>
                    <td className="px-2 py-2 font-semibold tabular-nums">{f(list[0].od)}</td>
                    <td className="px-2 py-2 font-semibold tabular-nums">{f(list[0].oi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          {charts.map((c) => (
            <Card key={c.key} className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">{c.label}</p>
              <LabChart points={c.points} unit={c.unit} digits={1} label={c.label} />
            </Card>
          ))}
          <List className="mt-3">
            {list.slice(0, 6).map((e) => (
              <ListRow key={e.id} onClick={() => setEditing(e)} title={`Examen del ${formatDate(e.date)}`} subtitle={[`OD: ${sideText(e.od) || '—'}`, `OI: ${sideText(e.oi) || '—'}`].join(' / ')} />
            ))}
          </List>
        </>
      )}
      {editing && <EyeExamSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

interface SideForm {
  stt: string;
  iop: string;
  fluorescein?: Side['fluorescein'];
  notes: string;
}
const sideForm = (s?: Side): SideForm => ({
  stt: s?.stt !== undefined ? formatDecimal(s.stt, 1) : '',
  iop: s?.iop !== undefined ? formatDecimal(s.iop, 1) : '',
  fluorescein: s?.fluorescein,
  notes: s?.notes ?? '',
});

function EyeExamSheet({ patientId, existing, onClose }: { patientId: string; existing?: EyeExam; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [sides, setSides] = useState<Record<SideKey, SideForm>>({ od: sideForm(existing?.od), oi: sideForm(existing?.oi) });
  const [tonometer, setTonometer] = useState(existing?.tonometer ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const setSide = (k: SideKey, change: Partial<SideForm>) => setSides((cur) => ({ ...cur, [k]: { ...cur[k], ...change } }));

  const save = async () => {
    const out = {} as Record<SideKey, Side>;
    for (const k of ['od', 'oi'] as const) {
      const f = sides[k];
      const stt = f.stt ? parseDecimal(f.stt) : undefined;
      const iop = f.iop ? parseDecimal(f.iop) : undefined;
      if (stt === null || (stt !== undefined && (stt < 0 || stt > 60))) return setError(`Revisa el Schirmer del ${SIDE_LABEL[k].toLowerCase()}.`);
      if (iop === null || (iop !== undefined && (iop < 0 || iop > 100))) return setError(`Revisa la presión del ${SIDE_LABEL[k].toLowerCase()}.`);
      out[k] = { stt, iop, fluorescein: f.fluorescein, notes: f.notes.trim() || undefined };
    }
    if (!['od', 'oi'].some((k) => sideText(out[k as SideKey]) || out[k as SideKey].notes) && !notes.trim()) return setError('Escribe al menos un valor o una nota.');
    const data = { patientId, date, od: out.od, oi: out.oi, tonometer: tonometer.trim() || undefined, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('eyeExams', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('eyeExams', data);
      toast.success('Examen guardado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({ title: 'Eliminar examen', message: 'Úsalo solo si se registró por error. El cambio queda en el historial.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await remove('eyeExams', existing.id);
      toast.success('Examen eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir examen oftalmológico' : 'Examen oftalmológico'}
      footer={
        <Button block onClick={() => void save()} loading={busy}>
          Guardar examen
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="rounded-xl bg-sand-50 px-3 py-2 text-sm text-ink-700">Recuerda: Schirmer antes de cualquier gota, y presión antes de dilatar.</p>
        {(['od', 'oi'] as const).map((k) => (
          <fieldset key={k} className="space-y-3 rounded-xl border border-sand-200 p-3">
            <legend className="px-1 text-sm font-bold text-ink-900">{SIDE_LABEL[k]}</legend>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Schirmer ${k.toUpperCase()}`}>
                <DecimalInput value={sides[k].stt} onChange={(v) => setSide(k, { stt: v })} unit="mm/min" />
              </Field>
              <Field label={`Presión ${k.toUpperCase()}`}>
                <DecimalInput value={sides[k].iop} onChange={(v) => setSide(k, { iop: v })} unit="mmHg" />
              </Field>
            </div>
            <Field label={`Fluoresceína ${k.toUpperCase()}`}>
              <Segmented
                name={`Fluoresceína ${k.toUpperCase()}`}
                size="sm"
                value={sides[k].fluorescein}
                onChange={(v) => setSide(k, { fluorescein: v === sides[k].fluorescein ? undefined : v })}
                options={[
                  { value: 'negative', label: 'Negativa' },
                  { value: 'positive', label: 'Positiva' },
                ]}
              />
            </Field>
            <Field label={`Nota ${k.toUpperCase()} (opcional)`}>
              <TextInput value={sides[k].notes} onChange={(e) => setSide(k, { notes: e.target.value })} />
            </Field>
          </fieldset>
        ))}
        <Field label="Tonómetro (opcional)">
          <TextInput value={tonometer} onChange={(e) => setTonometer(e.target.value)} placeholder="Ej.: de rebote" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
            Eliminar este examen
          </Button>
        )}
      </div>
    </Sheet>
  );
}
