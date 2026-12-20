import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Wind } from 'lucide-react';
import { Button } from '@/components/Button';
import { Badge, Card, List, ListRow, Section } from '@/components/Card';
import { DateInput, Field, IntegerInput, Segmented, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { AcvimStage, CardioStage, RespRate } from '@/data/schema';
import { formatDate, todayISO } from '@/lib/dates';
import { LabChart } from '@/features/exams/LabChart';
import { ACVIM_STAGES, RESP_SOURCE, cardioStagesOf, currentAcvim, currentTarget, perMinute, respRateSeries, respRatesOf } from './cardio';

export function acvimText(r: CardioStage): string {
  return [r.stage && `ACVIM ${r.stage}`, r.disease].filter(Boolean).join(' · ');
}

export function AcvimBadge({ stage }: { stage: CardioStage | undefined }) {
  if (!stage?.stage) return null;
  const tone = stage.stage === 'C' || stage.stage === 'D' ? 'danger' : stage.stage === 'B2' ? 'warning' : 'info';
  return <Badge tone={tone}>ACVIM {stage.stage}</Badge>;
}

/** Cardiología en la ficha: etapa ACVIM y objetivo de frecuencia respiratoria que fija ella, y las frecuencias contadas. */
export function CardioSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const stages = cardioStagesOf(tables, patientId);
  const acvim = currentAcvim(tables, patientId);
  const target = currentTarget(tables, patientId);
  const rates = respRatesOf(tables, patientId);
  const series = respRateSeries(rates, stages);
  const [editing, setEditing] = useState<CardioStage | 'new' | null>(null);
  const [rate, setRate] = useState<RespRate | 'new' | null>(null);
  const above = target ? rates.filter((r) => r.date >= target.date && r.rate > target.value).length : 0;
  return (
    <Section
      title="Cardiología"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setEditing('new')}>
          Registrar evaluación
        </Button>
      }
    >
      <div role="group" aria-label="Evaluación cardiológica">
        <Card className="space-y-2">
          {acvim ? (
            <>
              <p className="text-lg font-bold text-ink-900">{acvimText(acvim)}</p>
              <p className="text-sm text-ink-600">Registrada el {formatDate(acvim.date)}</p>
            </>
          ) : (
            <p className="text-sm text-ink-500">Sin etapa ACVIM registrada.</p>
          )}
          <div className="border-t border-sand-100 pt-2 text-sm">
            {target ? (
              <p className="text-ink-800">
                Objetivo de frecuencia respiratoria en reposo: <strong>hasta {target.value} por minuto</strong>{' '}
                <span className="text-ink-500">(desde el {formatDate(target.date)})</span>
              </p>
            ) : (
              <p className="text-ink-500">Sin objetivo de frecuencia respiratoria. Lo fijas tú en «Registrar evaluación».</p>
            )}
            {rates[0] && (
              <p className="text-ink-800">
                Última frecuencia: <strong>{rates[0].rate} por minuto</strong> <span className="text-ink-500">({formatDate(rates[0].date)}, {RESP_SOURCE[rates[0].source].toLowerCase()})</span>
              </p>
            )}
            {above > 0 && (
              <p className="font-semibold text-amber-800">
                {above === 1 ? '1 registro sobre el objetivo' : `${above} registros sobre el objetivo`} desde que lo fijaste.
              </p>
            )}
          </div>
        </Card>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" icon={<Wind className="size-4" />} onClick={() => setRate('new')}>
          Registrar frecuencia respiratoria
        </Button>
        {stages[0] && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(stages[0])}>
            Corregir la última evaluación
          </Button>
        )}
      </div>
      {series.length >= 2 && (
        <Card className="mt-3">
          <p className="mb-1 text-sm font-semibold text-ink-800">Frecuencia respiratoria en reposo</p>
          <LabChart
            points={series}
            unit="por min"
            digits={0}
            label="Frecuencia respiratoria en reposo"
            labels={{ band: 'Hasta el objetivo que fijaste', out: 'Sobre el objetivo', high: 'Sobre el objetivo', inside: 'Dentro del objetivo' }}
          />
        </Card>
      )}
      {rates.length > 0 && (
        <List className="mt-3">
          {rates.slice(0, 6).map((r) => (
            <ListRow
              key={r.id}
              onClick={() => setRate(r)}
              title={`${r.rate} por minuto`}
              subtitle={[formatDate(r.date), RESP_SOURCE[r.source], r.notes].filter(Boolean).join(' · ')}
              trailing={target && r.date >= target.date && r.rate > target.value ? <Badge tone="warning">Sobre el objetivo</Badge> : undefined}
            />
          ))}
        </List>
      )}
      {stages.length > 1 && (
        <details className="mt-2 px-1">
          <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-ink-700">Evaluaciones anteriores ({stages.length - 1})</summary>
          <List>
            {stages.slice(1).map((r) => (
              <ListRow
                key={r.id}
                onClick={() => setEditing(r)}
                title={acvimText(r) || 'Evaluación sin etapa'}
                subtitle={[formatDate(r.date), r.respRateTarget !== undefined && `objetivo ${r.respRateTarget} por minuto`].filter(Boolean).join(' · ')}
              />
            ))}
          </List>
        </details>
      )}
      {editing && <CardioStageSheet patientId={patientId} existing={editing === 'new' ? undefined : editing} previous={stages[0]} onClose={() => setEditing(null)} />}
      {rate && <RespRateSheet patientId={patientId} existing={rate === 'new' ? undefined : rate} onClose={() => setRate(null)} />}
    </Section>
  );
}

function CardioStageSheet({ patientId, existing, previous, onClose }: { patientId: string; existing?: CardioStage; previous?: CardioStage; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [stage, setStage] = useState<AcvimStage | undefined>(existing?.stage);
  // Nada se copia de la evaluación anterior: solo se muestra como referencia.
  const [disease, setDisease] = useState(existing?.disease ?? '');
  const [target, setTarget] = useState(String(existing?.respRateTarget ?? ''));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const targetNum = target ? Number(target) : undefined;
  const targetBad = targetNum !== undefined && (targetNum < 5 || targetNum > 120);
  const empty = !stage && targetNum === undefined;

  const save = async () => {
    setTried(true);
    if (!date || targetBad || empty) return;
    const data = { patientId, date, stage, disease: disease.trim() || undefined, respRateTarget: targetNum, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('cardioStages', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('cardioStages', data);
      toast.success('Evaluación guardada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!existing) return;
    const ok = await confirmDialog({ title: 'Eliminar evaluación', message: 'Úsalo solo si se registró por error. El cambio queda en el historial.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await remove('cardioStages', existing.id);
      toast.success('Evaluación eliminada');
      onClose();
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir evaluación cardiológica' : 'Registrar evaluación cardiológica'}
      footer={
        <Button block onClick={save} loading={busy}>
          Guardar evaluación
        </Button>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-600">La etapa y el objetivo los defines tú: la app no los calcula ni los sugiere.</p>
        {!existing && previous && (
          <p className="rounded-xl bg-sand-50 px-3 py-2 text-sm text-ink-700">
            Anterior ({formatDate(previous.date)}): {[acvimText(previous) || 'sin etapa', previous.respRateTarget !== undefined && `objetivo ${previous.respRateTarget} por minuto`].filter(Boolean).join(' · ')}
          </p>
        )}
        <Field label="Etapa ACVIM" error={tried && empty ? 'Elige una etapa o escribe un objetivo de frecuencia respiratoria' : null}>
          <Segmented name="Etapa ACVIM" value={stage} onChange={(v) => setStage(v === stage ? undefined : v)} options={ACVIM_STAGES.map((s) => ({ value: s, label: s }))} />
        </Field>
        <Field label="Enfermedad (opcional)" hint="Por ejemplo: degeneración mixomatosa mitral, cardiomiopatía hipertrófica.">
          <TextInput value={disease} onChange={(e) => setDisease(e.target.value)} />
        </Field>
        <Field
          label="Objetivo de frecuencia respiratoria en reposo (opcional)"
          hint="El máximo que indicas para este paciente, durmiendo o en reposo."
          error={tried && targetBad ? 'Escribe un número entre 5 y 120' : null}
        >
          <IntegerInput value={target} onChange={setTarget} unit="por min" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Notas (opcional)">
          <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={2} />
        </Field>
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={del}>
            Eliminar esta evaluación
          </Button>
        )}
      </div>
    </Sheet>
  );
}

/** Contador de respiraciones: toca por cada respiración durante el tiempo elegido y la app calcula por minuto. */
export function BreathCounter({ onResult }: { onResult: (perMin: number) => void }) {
  const [seconds, setSeconds] = useState<'15' | '30' | '60'>('30');
  const [running, setRunning] = useState(false);
  const [count, setCount] = useState(0);
  const [left, setLeft] = useState(0);
  const endAt = useRef(0);
  const countRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      const ms = endAt.current - Date.now();
      if (ms <= 0) {
        window.clearInterval(id);
        setRunning(false);
        setLeft(0);
        onResult(perMinute(countRef.current, Number(seconds)));
      } else setLeft(Math.ceil(ms / 1000));
    }, 200);
    return () => window.clearInterval(id);
  }, [running, seconds, onResult]);

  const start = () => {
    countRef.current = 0;
    setCount(0);
    endAt.current = Date.now() + Number(seconds) * 1000;
    setLeft(Number(seconds));
    setRunning(true);
  };
  const tap = () => {
    countRef.current += 1;
    setCount(countRef.current);
  };

  return (
    <div className="space-y-2 rounded-xl border border-sand-200 bg-sand-50 p-3" role="group" aria-label="Contador de respiraciones">
      <p className="text-sm text-ink-700">Cuenta mientras duerme o está en reposo. Toca una vez por cada respiración (cada vez que el pecho sube).</p>
      {!running ? (
        <div className="flex flex-wrap items-center gap-2">
          <Segmented name="Tiempo para contar" size="sm" value={seconds} onChange={setSeconds} options={[{ value: '15', label: '15 s' }, { value: '30', label: '30 s' }, { value: '60', label: '60 s' }]} />
          <Button size="sm" onClick={start}>
            Empezar a contar
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink-800" aria-live="polite">
            Quedan {left} s · {count} {count === 1 ? 'respiración' : 'respiraciones'}
          </p>
          <button type="button" onClick={tap} className="min-h-24 w-full rounded-2xl bg-brand-700 text-xl font-bold text-white active:bg-brand-800">
            Respiración
          </button>
        </div>
      )}
    </div>
  );
}

function RespRateSheet({ patientId, existing, onClose }: { patientId: string; existing?: RespRate; onClose: () => void }) {
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [rate, setRate] = useState(existing ? String(existing.rate) : '');
  const [source, setSource] = useState<RespRate['source'] | undefined>(existing?.source);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const n = rate ? Number(rate) : NaN;
  const bad = !(n >= 1 && n <= 200);

  const save = async () => {
    setTried(true);
    if (bad || !source || !date) return;
    const data = { patientId, date, rate: n, source, notes: notes.trim() || undefined };
    setBusy(true);
    try {
      if (existing) await update('respRates', existing.id, (cur) => ({ ...cur, ...data }), { baseRev: existing.rev });
      else await insert('respRates', data);
      toast.success('Frecuencia guardada');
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
      await remove('respRates', existing.id);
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
      title={existing ? 'Corregir frecuencia respiratoria' : 'Frecuencia respiratoria en reposo'}
      footer={
        <Button block onClick={save} loading={busy}>
          Guardar frecuencia
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Quién la contó" required error={tried && !source ? 'Elige una opción' : null}>
          <Segmented name="Quién la contó" value={source} onChange={setSource} options={[{ value: 'clinic', label: 'Yo, en la clínica' }, { value: 'tutor', label: 'El tutor, en casa' }]} />
        </Field>
        {source === 'clinic' && <BreathCounter onResult={(v) => setRate(String(v))} />}
        <Field label="Respiraciones por minuto" required error={tried && bad ? 'Escribe un número entre 1 y 200' : null}>
          <IntegerInput value={rate} onChange={setRate} unit="por min" />
        </Field>
        <Field label="Fecha" required>
          <DateInput value={date} onChange={setDate} clearable={false} max={todayISO()} />
        </Field>
        <Field label="Nota (opcional)">
          <TextInput value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Durmiendo, después de jugar…" />
        </Field>
        {existing && (
          <Button variant="secondary" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={del}>
            Eliminar este registro
          </Button>
        )}
      </div>
    </Sheet>
  );
}
