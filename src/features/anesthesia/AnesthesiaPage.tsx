import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Activity, FileText, Pill, Plus, Timer, Trash2 } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Badge, Card, EmptyState, Section } from '@/components/Card';
import { Checkbox, DecimalInput, Field, Segmented, Select, Switch, TextArea, TextInput, TimeInput } from '@/components/form';
import { PdfButton } from '@/components/PdfButton';
import { Sheet, confirmDialog, promptDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { AnesthesiaRecord, AnesthesiaVital } from '@/data/schema';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { registerFlush } from '@/lib/flush';
import { newId } from '@/lib/ids';
import { safeFileName } from '@/lib/share';
import { pdf } from '@/pdf';
import { latestWeight } from '@/features/patients/selectors';
import { AnesthesiaChart } from './AnesthesiaChart';
import {
  CHECKLIST,
  EVENT_LABEL,
  MILESTONES,
  ROUTES,
  VITALS,
  addAnesthesiaAddendum,
  anesthesiaTitle,
  asaText,
  byTime,
  deleteOpenAnesthesia,
  durations,
  finalizeAnesthesia,
  formatDuration,
  milestone,
  nowHHMM,
  secondsToNext,
} from './anesthesia';

type Rec = AnesthesiaRecord;
type Drug = Rec['drugs'][number];
type Ev = Rec['events'][number];

interface FormState {
  procedure: string;
  surgeon: string;
  asa: Rec['asa'];
  emergency: boolean;
  weight: string;
  checklist: string[];
  drugs: Drug[];
  vitals: AnesthesiaVital[];
  events: Ev[];
  intervalMin: 5 | 10;
  recovery: string;
  notes: string;
}

const formOf = (r: Rec): FormState => ({
  procedure: r.procedure ?? '',
  surgeon: r.surgeon ?? '',
  asa: r.asa,
  emergency: !!r.emergency,
  weight: r.weightKg !== undefined ? formatDecimal(r.weightKg, 2) : '',
  checklist: r.checklist,
  drugs: r.drugs,
  vitals: r.vitals,
  events: r.events,
  intervalMin: r.intervalMin ?? 5,
  recovery: r.recovery ?? '',
  notes: r.notes ?? '',
});

const changesOf = (f: FormState): Partial<Rec> => {
  const w = parseDecimal(f.weight);
  return {
    procedure: f.procedure.trim() || undefined,
    surgeon: f.surgeon.trim() || undefined,
    asa: f.asa,
    emergency: f.asa ? f.emergency || undefined : undefined,
    weightKg: w !== null && w > 0 && w <= 200 ? w : undefined,
    checklist: f.checklist,
    drugs: f.drugs,
    vitals: f.vitals,
    events: f.events,
    intervalMin: f.intervalMin,
    recovery: f.recovery.trim() || undefined,
    notes: f.notes.trim() || undefined,
  };
};

export function AnesthesiaPage() {
  const { id = '' } = useParams();
  const tables = useTables();
  const r = tables.anesthesiaRecords.get(id);
  if (!r) {
    return (
      <>
        <PageHeader title="Anestesia" back="/anestesias" />
        <Page>
          <EmptyState title="Ficha no encontrada" />
        </Page>
      </>
    );
  }
  return r.status === 'open' ? <AnesthesiaEditor key={r.id} r={r} /> : <AnesthesiaView r={r} />;
}

function Header({ r, title }: { r: Rec; title: string }) {
  const tables = useTables();
  const patient = tables.patients.get(r.patientId);
  const clinic = r.clinicId ? tables.clinics.get(r.clinicId) : undefined;
  return <PageHeader title={title} subtitle={[patient?.name, formatDate(r.date), clinic?.name].filter(Boolean).join(' · ')} back={`/pacientes/${r.patientId}`} />;
}

function PdfAction({ r }: { r: Rec }) {
  const tables = useTables();
  const patient = tables.patients.get(r.patientId);
  return (
    <PdfButton
      make={() => pdf.anesthesia(r.id)}
      fileName={`anestesia-${safeFileName(patient?.name ?? 'paciente')}-${r.date}.pdf`}
      label={r.status === 'open' ? 'Vista previa del PDF' : 'Ficha en PDF'}
      icon={<FileText className="size-4" />}
    />
  );
}

/** Mantiene la pantalla encendida mientras está activo (si el navegador lo permite). */
function useWakeLock(on: boolean) {
  const [supported] = useState(() => typeof navigator !== 'undefined' && 'wakeLock' in navigator);
  useEffect(() => {
    if (!on || !supported) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        const l = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen');
        if (cancelled) void l.release();
        else lock = l;
      } catch {
        /* El navegador puede negarlo (batería baja, pestaña oculta). */
      }
    };
    void acquire();
    const onVis = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release();
    };
  }, [on, supported]);
  return supported;
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

function vitalText(v: AnesthesiaVital): string {
  return VITALS.filter((d) => v[d.key] !== undefined)
    .map((d) => `${d.short} ${formatDecimal(v[d.key] as number, d.decimals)}`)
    .join(' · ');
}

function AnesthesiaEditor({ r }: { r: Rec }) {
  const tables = useTables();
  const navigate = useNavigate();
  const [f, setF] = useState<FormState>(() => formOf(r));
  const [saved, setSaved] = useState(true);
  const [awake, setAwake] = useState(true);
  const [vital, setVital] = useState<AnesthesiaVital | 'new' | null>(null);
  const [drug, setDrug] = useState<Drug | 'new' | null>(null);
  const dirty = useRef(false);
  const latest = useRef(f);
  latest.current = f;
  const wakeSupported = useWakeLock(awake);
  const now = useNow();
  const weight = latestWeight(tables, r.patientId);

  const save = async () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await update('anesthesiaRecords', r.id, changesOf(latest.current), { audit: false });
      setSaved(true);
    } catch (e) {
      dirty.current = true;
      toast.error(friendlyError(e));
    }
  };
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => void save(), 600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => registerFlush(save), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => void save(), []);

  const set = (change: Partial<FormState> | ((cur: FormState) => FormState)) => {
    dirty.current = true;
    setSaved(false);
    setF((cur) => (typeof change === 'function' ? change(cur) : { ...cur, ...change }));
  };

  // Temporizador: cuándo toca el próximo registro de signos.
  const left = secondsToNext({ vitals: f.vitals, events: f.events, intervalMin: f.intervalMin }, now);
  const overdue = left !== undefined && left <= 0;
  const wasOverdue = useRef(false);
  useEffect(() => {
    if (overdue && !wasOverdue.current) navigator.vibrate?.(300);
    wasOverdue.current = overdue;
  }, [overdue]);

  const markMilestone = async (kind: (typeof MILESTONES)[number]) => {
    const existing = milestone(f, kind);
    if (existing) {
      const time = await promptDialog({ title: EVENT_LABEL[kind], label: 'Hora (HH:MM)', initial: existing.time, required: true, confirmLabel: 'Guardar' });
      if (!time) return;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time.trim())) return toast.error('Escribe la hora como 14:05.');
      set((cur) => ({ ...cur, events: cur.events.map((e) => (e.id === existing.id ? { ...e, time: time.trim() } : e)) }));
      return;
    }
    set((cur) => ({ ...cur, events: [...cur.events, { id: newId(), time: nowHHMM(), kind }] }));
  };
  const addEvent = async () => {
    const text = await promptDialog({ title: 'Agregar evento', label: 'Qué pasó', placeholder: 'Ej.: hipotensión, se baja el vaporizador', required: true, confirmLabel: 'Agregar' });
    if (!text?.trim()) return;
    set((cur) => ({ ...cur, events: [...cur.events, { id: newId(), time: nowHHMM(), kind: 'other', text: text.trim().slice(0, 500) }] }));
  };

  const finalize = async () => {
    await save();
    const ok = await confirmDialog({
      title: 'Finalizar la ficha',
      message: 'Después solo podrás agregar adendas. Se suma al cobro del mes de la clínica.',
      confirmLabel: 'Finalizar',
    });
    if (!ok) return;
    try {
      await finalizeAnesthesia(r.id);
      toast.success('Ficha finalizada');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  const del = async () => {
    const ok = await confirmDialog({ title: 'Eliminar ficha', message: 'Úsalo solo si se creó por error.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      dirty.current = false;
      await deleteOpenAnesthesia(r.id);
      toast.success('Ficha eliminada');
      navigate(`/pacientes/${r.patientId}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const d = durations(f);
  const induced = !!milestone(f, 'induction');
  // Antes de la inducción, la lista de chequeo y los datos van arriba; después, abajo para dejar el monitoreo a mano.
  const before = (
    <>
        <Section title="Paciente y procedimiento">
          <Card className="space-y-4">
            <Field label="Procedimiento">
              <TextInput value={f.procedure} onChange={(e) => set({ procedure: e.target.value })} placeholder="Ej.: ovariohisterectomía" />
            </Field>
            <Field label="Cirujano/a o médico/a tratante (opcional)">
              <TextInput value={f.surgeon} onChange={(e) => set({ surgeon: e.target.value })} />
            </Field>
            <Field label="Peso del día" hint={weight ? `Último peso registrado: ${formatDecimal(weight.weightKg, 2)} kg (${formatDate(weight.date)}).` : undefined}>
              <DecimalInput value={f.weight} onChange={(v) => set({ weight: v })} unit="kg" />
            </Field>
            <Field label="Clasificación ASA" hint="La eliges tú.">
              <Segmented name="Clasificación ASA" value={f.asa} onChange={(v) => set({ asa: v === f.asa ? undefined : v })} options={(['1', '2', '3', '4', '5'] as const).map((v) => ({ value: v, label: v }))} />
            </Field>
            {f.asa && <Checkbox checked={f.emergency} onChange={(v) => set({ emergency: v })} label="Urgencia (E)" />}
          </Card>
        </Section>

        <Section title="Lista de chequeo" description={`${f.checklist.length} de ${CHECKLIST.length} revisados.`}>
          <Card className="space-y-0.5">
            {CHECKLIST.map((c) => (
              <Checkbox
                key={c.key}
                checked={f.checklist.includes(c.key)}
                onChange={(on) => set((cur) => ({ ...cur, checklist: on ? [...cur.checklist, c.key] : cur.checklist.filter((k) => k !== c.key) }))}
                label={c.label}
              />
            ))}
          </Card>
        </Section>

    </>
  );
  const otherEvents = byTime(f.events.filter((e) => e.kind === 'other'));
  const drugNames = [...new Set([...tables.anesthesiaRecords.values()].flatMap((x) => x.drugs.map((y) => y.name)))];

  return (
    <>
      <Header r={r} title="Anestesia" />
      <Page>
        <div className="flex flex-wrap items-center gap-2 px-1">
          <Badge tone="warning">En curso</Badge>
          <span role="status" className="text-sm text-ink-500">
            {saved ? 'Guardado automáticamente' : 'Guardando…'}
          </span>
        </div>
        {!induced && before}
        {wakeSupported && (
          <Card>
            <Switch checked={awake} onChange={setAwake} label="Mantener la pantalla encendida" description="Mientras esta ficha esté abierta." />
          </Card>
        )}

        <div role="timer" aria-label="Próximo registro de signos" className={cn('card flex items-center gap-3 p-4', overdue ? 'border-amber-400 bg-amber-50' : '')}>
          <Timer className={cn('size-7 shrink-0', overdue ? 'text-amber-700' : 'text-brand-700')} aria-hidden />
          <div className="min-w-0 flex-1">
            {left === undefined ? (
              <p className="text-sm text-ink-700">El temporizador parte con la inducción o el primer registro de signos.</p>
            ) : overdue ? (
              <p className="font-bold text-amber-900">Toca registrar los signos</p>
            ) : (
              <p className="font-semibold text-ink-900">
                Próximo registro en {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
              </p>
            )}
            <Segmented
              name="Registrar cada"
              size="sm"
              className="mt-1"
              value={String(f.intervalMin) as '5' | '10'}
              onChange={(v) => set({ intervalMin: Number(v) as 5 | 10 })}
              options={[
                { value: '5', label: 'Cada 5 min' },
                { value: '10', label: 'Cada 10 min' },
              ]}
            />
          </div>
        </div>
        <Button block icon={<Activity className="size-5" />} onClick={() => setVital('new')}>
          Registrar signos
        </Button>

        <Section title="Hitos" description="Toca al momento: se guarda la hora actual. Tócalo de nuevo para corregir la hora.">
          <Card className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {MILESTONES.map((k) => {
                const e = milestone(f, k);
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => void markMilestone(k)}
                    className={cn('min-h-14 rounded-xl border px-3 text-left text-sm font-semibold', e ? 'border-brand-600 bg-brand-50 text-brand-900' : 'border-sand-300 bg-white text-ink-700')}
                  >
                    {EVENT_LABEL[k]}
                    <span className="block text-base tabular-nums">{e ? e.time : '—'}</span>
                  </button>
                );
              })}
            </div>
            {(d.anesthesia !== undefined || d.procedure !== undefined) && (
              <p className="text-sm text-ink-700">
                {[d.anesthesia !== undefined && `Anestesia: ${formatDuration(d.anesthesia)}`, d.procedure !== undefined && `Procedimiento: ${formatDuration(d.procedure)}`].filter(Boolean).join(' · ')}
              </p>
            )}
            {otherEvents.length > 0 && (
              <ul className="space-y-1 text-sm">
                {otherEvents.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-2">
                    <span>
                      <strong className="tabular-nums">{e.time}</strong> {e.text}
                    </span>
                    <button type="button" className="min-h-9 px-2 text-xs font-semibold text-red-700" onClick={() => set((cur) => ({ ...cur, events: cur.events.filter((x) => x.id !== e.id) }))}>
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => void addEvent()}>
              Agregar evento
            </Button>
          </Card>
        </Section>

        <Section title="Monitoreo" description={f.vitals.length ? `${f.vitals.length} registros. Toca uno para corregirlo.` : 'Sin registros todavía.'}>
          {f.vitals.length >= 2 && (
            <Card className="mb-3">
              <AnesthesiaChart vitals={f.vitals} />
            </Card>
          )}
          {f.vitals.length > 0 && (
            <Card className="divide-y divide-sand-100 p-0">
              {byTime(f.vitals).map((v) => (
                <button key={v.id} type="button" onClick={() => setVital(v)} className="block min-h-11 w-full px-4 py-2 text-left text-sm">
                  <strong className="tabular-nums">{v.time}</strong> <span className="text-ink-700">{vitalText(v) || 'Sin valores'}</span>
                  {v.note && <span className="block text-ink-500">{v.note}</span>}
                </button>
              ))}
            </Card>
          )}
        </Section>

        <Section
          title="Fármacos"
          description="Las dosis las escribes tú: la app no las calcula."
          action={
            <Button size="sm" variant="ghost" icon={<Pill className="size-4" />} onClick={() => setDrug('new')}>
              Agregar fármaco
            </Button>
          }
        >
          {f.drugs.length === 0 ? (
            <p className="px-1 text-sm text-ink-500">Sin fármacos registrados.</p>
          ) : (
            <Card className="divide-y divide-sand-100 p-0">
              {byTime(f.drugs).map((x) => (
                <button key={x.id} type="button" onClick={() => setDrug(x)} className="block min-h-11 w-full px-4 py-2 text-left text-sm">
                  <strong className="tabular-nums">{x.time}</strong> <span className="font-semibold text-ink-900">{x.name}</span>
                  <span className="text-ink-700">{[x.dose, x.route].filter(Boolean).map((s) => ` · ${s}`).join('')}</span>
                </button>
              ))}
            </Card>
          )}
        </Section>

        {induced && before}
        <Section title="Recuperación y notas">
          <Card className="space-y-4">
            <Field label="Recuperación">
              <TextArea value={f.recovery} onChange={(e) => set({ recovery: e.target.value })} minRows={3} placeholder="Calidad de la recuperación, temperatura, analgesia, a quién se entregó…" />
            </Field>
            <Field label="Notas">
              <TextArea value={f.notes} onChange={(e) => set({ notes: e.target.value })} minRows={2} />
            </Field>
          </Card>
        </Section>

        <PdfAction r={r} />
        <Button block onClick={() => void finalize()}>
          Finalizar ficha
        </Button>
        <Button variant="ghost" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={() => void del()}>
          Eliminar ficha
        </Button>
      </Page>
      {vital && (
        <VitalSheet
          existing={vital === 'new' ? undefined : vital}
          onClose={() => setVital(null)}
          onSave={(v) => set((cur) => ({ ...cur, vitals: [...cur.vitals.filter((x) => x.id !== v.id), v] }))}
          onDelete={(id) => set((cur) => ({ ...cur, vitals: cur.vitals.filter((x) => x.id !== id) }))}
        />
      )}
      {drug && (
        <DrugSheet
          existing={drug === 'new' ? undefined : drug}
          names={drugNames}
          onClose={() => setDrug(null)}
          onSave={(x) => set((cur) => ({ ...cur, drugs: [...cur.drugs.filter((y) => y.id !== x.id), x] }))}
          onDelete={(id) => set((cur) => ({ ...cur, drugs: cur.drugs.filter((y) => y.id !== id) }))}
        />
      )}
    </>
  );
}

function VitalSheet({ existing, onClose, onSave, onDelete }: { existing?: AnesthesiaVital; onClose: () => void; onSave: (v: AnesthesiaVital) => void; onDelete: (id: string) => void }) {
  const [time, setTime] = useState(existing?.time ?? nowHHMM());
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(VITALS.map((d) => [d.key, existing?.[d.key] !== undefined ? formatDecimal(existing[d.key] as number, d.decimals) : ''])));
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const done = () => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return setError('Indica la hora.');
    const out: AnesthesiaVital = { id: existing?.id ?? newId(), time, note: note.trim() || undefined };
    for (const d of VITALS) {
      const raw = vals[d.key];
      if (!raw) continue;
      const n = parseDecimal(raw);
      if (n === null || n < 0) return setError(`Revisa ${d.label}.`);
      out[d.key] = n;
    }
    const lim: Record<string, number> = { hr: 400, rr: 200, spo2: 100, etco2: 200, sys: 400, map: 400, dia: 400, temp: 45, agentPct: 10 };
    for (const d of VITALS) if (out[d.key] !== undefined && ((out[d.key] as number) > lim[d.key] || (d.key === 'temp' && (out[d.key] as number) < 20))) return setError(`Revisa ${d.label}.`);
    if (!VITALS.some((d) => out[d.key] !== undefined) && !out.note) return setError('Escribe al menos un valor o una observación.');
    onSave(out);
    toast.success('Signos registrados');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir registro' : 'Registrar signos'}
      footer={
        <Button block onClick={done}>
          Guardar registro
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Hora" required>
          <TimeInput value={time} onChange={setTime} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {VITALS.map((d) => (
            <Field key={d.key} label={d.label}>
              <DecimalInput value={vals[d.key]} onChange={(v) => setVals((cur) => ({ ...cur, [d.key]: v }))} unit={d.unit} />
            </Field>
          ))}
        </div>
        <Field label="Observación (opcional)">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} placeholder="Fluidos, ventilación, profundidad…" />
        </Field>
        {error && (
          <p role="alert" className="text-sm font-semibold text-red-700">
            {error}
          </p>
        )}
        {existing && (
          <Button
            variant="secondary"
            className="text-red-700"
            icon={<Trash2 className="size-4" />}
            onClick={() => {
              onDelete(existing.id);
              onClose();
            }}
          >
            Eliminar este registro
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function DrugSheet({ existing, names, onClose, onSave, onDelete }: { existing?: Drug; names: string[]; onClose: () => void; onSave: (d: Drug) => void; onDelete: (id: string) => void }) {
  const [time, setTime] = useState(existing?.time ?? nowHHMM());
  const [name, setName] = useState(existing?.name ?? '');
  const [dose, setDose] = useState(existing?.dose ?? '');
  const [route, setRoute] = useState(existing?.route ?? '');
  const [tried, setTried] = useState(false);
  const done = () => {
    setTried(true);
    if (!name.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
    onSave({ id: existing?.id ?? newId(), time, name: name.trim(), dose: dose.trim() || undefined, route: route || undefined });
    toast.success('Fármaco registrado');
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={existing ? 'Corregir fármaco' : 'Agregar fármaco'}
      footer={
        <Button block onClick={done}>
          Guardar fármaco
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Hora" required>
          <TimeInput value={time} onChange={setTime} />
        </Field>
        <Field label="Fármaco" required error={tried && !name.trim() ? 'Escribe el nombre' : null}>
          <TextInput value={name} onChange={(e) => setName(e.target.value)} list="anesthesia-drugs" autoComplete="off" />
        </Field>
        <datalist id="anesthesia-drugs">
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <Field label="Dosis administrada" hint="Como la indicas tú, con su unidad.">
          <TextInput value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Ej.: 2 mg" />
        </Field>
        <Field label="Vía">
          <Select value={route} onChange={(e) => setRoute(e.target.value)}>
            <option value="">Sin registrar</option>
            {ROUTES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </Select>
        </Field>
        {existing && (
          <Button
            variant="secondary"
            className="text-red-700"
            icon={<Trash2 className="size-4" />}
            onClick={() => {
              onDelete(existing.id);
              onClose();
            }}
          >
            Eliminar este fármaco
          </Button>
        )}
      </div>
    </Sheet>
  );
}

function AnesthesiaView({ r }: { r: Rec }) {
  const d = durations(r);
  const add = async () => {
    const text = await promptDialog({ title: 'Agregar adenda', label: 'Texto de la adenda', multiline: true, required: true, confirmLabel: 'Agregar' });
    if (!text?.trim()) return;
    try {
      await addAnesthesiaAddendum(r.id, text);
      toast.success('Adenda agregada');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  const rows: Array<[string, string | undefined]> = [
    ['Procedimiento', anesthesiaTitle(r)],
    ['Cirujano/a', r.surgeon],
    ['Peso del día', r.weightKg !== undefined ? `${formatDecimal(r.weightKg, 2)} kg` : undefined],
    ['ASA', asaText(r)],
    ['Duración de la anestesia', d.anesthesia !== undefined ? formatDuration(d.anesthesia) : undefined],
    ['Duración del procedimiento', d.procedure !== undefined ? formatDuration(d.procedure) : undefined],
    ['Lista de chequeo', `${r.checklist.length} de ${CHECKLIST.length} revisados`],
  ];
  return (
    <>
      <Header r={r} title={anesthesiaTitle(r)} />
      <Page>
        <div className="flex flex-wrap items-center gap-2 px-1">
          <Badge tone="success">Finalizada</Badge>
          {r.finalizedAt && <span className="text-sm text-ink-500">el {formatDateTime(r.finalizedAt)}</span>}
        </div>
        <PdfAction r={r} />
        <Section title="Resumen">
          <Card>
            <dl className="space-y-1 text-sm">
              {rows
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="text-ink-600">{k}</dt>
                    <dd className="text-right font-semibold text-ink-900">{v}</dd>
                  </div>
                ))}
            </dl>
          </Card>
        </Section>
        {r.vitals.length >= 2 && (
          <Section title="Monitoreo">
            <Card>
              <AnesthesiaChart vitals={r.vitals} />
            </Card>
          </Section>
        )}
        <Section title="Hitos y eventos">
          <Card>
            <ul className="space-y-1 text-sm">
              {byTime(r.events).map((e) => (
                <li key={e.id}>
                  <strong className="tabular-nums">{e.time}</strong> {e.kind === 'other' ? e.text : EVENT_LABEL[e.kind]}
                </li>
              ))}
              {r.events.length === 0 && <li className="text-ink-500">Sin hitos registrados.</li>}
            </ul>
          </Card>
        </Section>
        {r.recovery && (
          <Section title="Recuperación">
            <Card>
              <p className="whitespace-pre-wrap text-sm">{r.recovery}</p>
            </Card>
          </Section>
        )}
        <Section
          title="Adendas"
          action={
            <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => void add()}>
              Agregar adenda
            </Button>
          }
        >
          {(r.addenda ?? []).length === 0 ? (
            <p className="px-1 text-sm text-ink-500">La ficha está finalizada. Para corregirla, agrega una adenda.</p>
          ) : (
            (r.addenda ?? []).map((a) => (
              <Card key={a.at} className="mb-2">
                <p className="text-xs font-semibold uppercase text-ink-500">Adenda del {formatDateTime(a.at)}</p>
                <p className="whitespace-pre-wrap text-sm">{a.text}</p>
              </Card>
            ))
          )}
        </Section>
      </Page>
    </>
  );
}
