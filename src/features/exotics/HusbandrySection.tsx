import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, Segmented, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { HusbandryLog } from '@/data/schema';
import type { Tables } from '@/data/store';
import { formatDate, todayISO } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { LabChart, type ChartPoint } from '@/features/exams/LabChart';

export const SHEDDING_LABEL: Record<NonNullable<HusbandryLog['shedding']>, string> = { none: 'Sin muda', complete: 'Muda completa', incomplete: 'Muda incompleta' };

export function husbandryOf(t: Tables, patientId: string): HusbandryLog[] {
  return [...t.husbandryLogs.values()].filter((x) => x.patientId === patientId).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** Series de temperatura (mínima y máxima) y humedad, de la más antigua a la más reciente. */
export function husbandrySeries(list: HusbandryLog[]): { min: ChartPoint[]; max: ChartPoint[]; humidity: ChartPoint[] } {
  const asc = [...list].reverse();
  const pts = (k: 'tempMinC' | 'tempMaxC' | 'humidityPct') => asc.flatMap((x) => (x[k] === undefined ? [] : [{ date: x.date, value: x[k]! }]));
  return { min: pts('tempMinC'), max: pts('tempMaxC'), humidity: pts('humidityPct') };
}

const c = (n?: number) => (n === undefined ? undefined : `${formatDecimal(n, 1)} °C`);
export function husbandrySummary(x: HusbandryLog): string {
  const temp = x.tempMinC !== undefined && x.tempMaxC !== undefined ? `${formatDecimal(x.tempMinC, 1)}–${formatDecimal(x.tempMaxC, 1)} °C` : c(x.tempMinC ?? x.tempMaxC);
  return [temp, x.humidityPct !== undefined && `humedad ${formatDecimal(x.humidityPct, 0)} %`, x.shedding && SHEDDING_LABEL[x.shedding], x.lighting, x.diet].filter(Boolean).join(' · ') || 'Solo notas';
}

/** Exóticos en la ficha: registro de manejo (ambiente, alimentación y mudas) y su evolución. */
export function HusbandrySection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const list = husbandryOf(tables, patientId);
  const s = husbandrySeries(list);
  const [editing, setEditing] = useState<HusbandryLog | 'new' | null>(null);
  return (
    <Section
      title="Manejo y ambiente"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Nuevo registro
        </Button>
      }
    >
      {list.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin registros de manejo.</p>
      ) : (
        <>
          {s.max.length >= 2 && (
            <Card className="mb-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Temperatura máxima del terrario</p>
              <LabChart points={s.max} unit="°C" digits={1} label="Temperatura máxima del terrario" />
            </Card>
          )}
          {s.min.length >= 2 && (
            <Card className="mb-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Temperatura mínima del terrario</p>
              <LabChart points={s.min} unit="°C" digits={1} label="Temperatura mínima del terrario" />
            </Card>
          )}
          {s.humidity.length >= 2 && (
            <Card className="mb-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Humedad</p>
              <LabChart points={s.humidity} unit="%" digits={0} label="Humedad" />
            </Card>
          )}
          <List>
            {list.slice(0, 8).map((x) => (
              <ListRow key={x.id} onClick={() => setEditing(x)} title={`Registro del ${formatDate(x.date)}`} subtitle={husbandrySummary(x)} />
            ))}
          </List>
        </>
      )}
      {editing && <HusbandrySheet patientId={patientId} existing={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </Section>
  );
}

const fmt = (n?: number, d = 1) => (n === undefined ? '' : formatDecimal(n, d));

function HusbandrySheet({ patientId, existing, onClose }: { patientId: string; existing?: HusbandryLog; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [tMin, setTMin] = useState(fmt(existing?.tempMinC));
  const [tMax, setTMax] = useState(fmt(existing?.tempMaxC));
  const [hum, setHum] = useState(fmt(existing?.humidityPct, 0));
  const [lighting, setLighting] = useState(existing?.lighting ?? '');
  const [diet, setDiet] = useState(existing?.diet ?? '');
  const [shedding, setShedding] = useState<HusbandryLog['shedding']>(existing?.shedding);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const num = (s: string, lo: number, hi: number) => {
      if (!s.trim()) return undefined;
      const v = parseDecimal(s);
      return v !== null && v >= lo && v <= hi ? v : NaN;
    };
    const tempMinC = num(tMin, -10, 60);
    const tempMaxC = num(tMax, -10, 60);
    const humidityPct = num(hum, 0, 100);
    if ([tempMinC, tempMaxC].some((v) => Number.isNaN(v))) return setError('Revisa las temperaturas (entre −10 y 60 °C).');
    if (Number.isNaN(humidityPct)) return setError('Revisa la humedad (0 a 100 %).');
    if (tempMinC !== undefined && tempMaxC !== undefined && tempMinC > tempMaxC) return setError('La mínima no puede ser mayor que la máxima.');
    const data = { patientId, date, tempMinC, tempMaxC, humidityPct, lighting: lighting.trim() || undefined, diet: diet.trim() || undefined, shedding, notes: notes.trim() || undefined };
    if (Object.entries(data).every(([k, v]) => k === 'patientId' || k === 'date' || v === undefined)) return setError('Anota al menos un dato.');
    setBusy(true);
    try {
      if (existing) await update('husbandryLogs', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('husbandryLogs', data);
      toast.success('Registro guardado');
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
      await remove('husbandryLogs', existing.id);
      toast.success('Registro eliminado');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet open onClose={onClose} title={existing ? 'Corregir registro' : 'Registro de manejo'} footer={<Button block onClick={() => void save()} loading={busy}>Guardar registro</Button>}>
      <div className="space-y-4">
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <p className="text-sm text-ink-600">Anota lo que informa el tutor o lo que mediste. La app no trae rangos por especie.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Temperatura mínima">
            <DecimalInput value={tMin} onChange={setTMin} unit="°C" />
          </Field>
          <Field label="Temperatura máxima">
            <DecimalInput value={tMax} onChange={setTMax} unit="°C" />
          </Field>
        </div>
        <Field label="Humedad">
          <DecimalInput value={hum} onChange={setHum} unit="%" />
        </Field>
        <Field label="Iluminación y UVB (opcional)">
          <TextInput value={lighting} onChange={(e) => setLighting(e.target.value)} placeholder="Tipo de tubo, horas, cambio de ampolleta…" />
        </Field>
        <Field label="Alimentación (opcional)">
          <TextInput value={diet} onChange={(e) => setDiet(e.target.value)} placeholder="Qué come y cada cuánto, suplementos…" />
        </Field>
        <Field label="Muda (opcional)">
          <Segmented name="Muda" size="sm" value={shedding} onChange={(v) => setShedding(v === shedding ? undefined : v)} options={Object.entries(SHEDDING_LABEL).map(([value, label]) => ({ value: value as NonNullable<HusbandryLog['shedding']>, label }))} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} placeholder="Sustrato, agua, conducta, heces…" />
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
