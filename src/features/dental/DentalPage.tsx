import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, EmptyState, Section } from '@/components/Card';
import { DateInput, Field, Segmented, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { remove, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { DentalChart } from '@/data/schema';
import { cn } from '@/lib/cn';
import { formatDate, todayISO } from '@/lib/dates';
import { registerFlush } from '@/lib/flush';
import { DENTITION, FINDINGS, QUADRANT_LABEL, chartSummary, previousChart, toothName } from './dental';

type Tooth = DentalChart['teeth'][number];

interface FormState {
  date: string;
  dentition: DentalChart['dentition'];
  teeth: Tooth[];
  notes: string;
}

const formOf = (c: DentalChart): FormState => ({ date: c.date, dentition: c.dentition, teeth: c.teeth, notes: c.notes ?? '' });
const changesOf = (f: FormState): Partial<DentalChart> => ({ date: f.date, dentition: f.dentition, teeth: f.teeth, notes: f.notes.trim() || undefined });

const toothStyle = (t?: Tooth) => {
  if (!t) return 'border-sand-300 bg-white text-ink-700';
  if (t.findings.includes('Ausente') || t.findings.includes('Extracción realizada')) return 'border-ink-300 bg-sand-100 text-ink-500 line-through';
  if ((t.perio ?? 0) >= 3 || t.findings.includes('Fractura') || t.findings.includes('Resorción')) return 'border-red-500 bg-red-100 text-red-900';
  return 'border-amber-400 bg-amber-50 text-amber-900';
};

const toothDesc = (t: Tooth) => [...t.findings, t.perio !== undefined && `periodontal ${t.perio}`, t.note].filter(Boolean).join(' · ');

/** Odontograma: se guarda solo mientras se marca. */
export function DentalPage() {
  const { id = '' } = useParams();
  const tables = useTables();
  const c = tables.dentalCharts.get(id);
  if (!c) {
    return (
      <>
        <PageHeader title="Odontograma" back="/pacientes" />
        <Page>
          <EmptyState title="Odontograma no encontrado" />
        </Page>
      </>
    );
  }
  return <DentalEditor key={c.id} chart={c} />;
}

function DentalEditor({ chart }: { chart: DentalChart }) {
  const tables = useTables();
  const navigate = useNavigate();
  const patient = tables.patients.get(chart.patientId);
  const prev = previousChart(tables, chart);
  const [f, setF] = useState<FormState>(() => formOf(chart));
  const [saved, setSaved] = useState(true);
  const [open, setOpen] = useState<number | null>(null);
  const dirty = useRef(false);
  const latest = useRef(f);
  latest.current = f;

  const save = async () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await update('dentalCharts', chart.id, changesOf(latest.current), { audit: false });
      setSaved(true);
    } catch (e) {
      dirty.current = true;
      toast.error(friendlyError(e));
    }
  };
  useEffect(() => {
    if (!dirty.current) return;
    const timer = setTimeout(() => void save(), 800);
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
  const toothOf = (n: number) => f.teeth.find((t) => t.tooth === n);
  const setTooth = (n: number, t: Tooth | null) =>
    set((cur) => {
      const rest = cur.teeth.filter((x) => x.tooth !== n);
      return { ...cur, teeth: (t ? [...rest, t] : rest).sort((a, b) => a.tooth - b.tooth) };
    });

  const changeDentition = async (d: DentalChart['dentition']) => {
    if (d === f.dentition) return;
    const valid = new Set(Object.values(DENTITION[d]).flat());
    const lost = f.teeth.filter((t) => !valid.has(t.tooth));
    if (lost.length) {
      const ok = await confirmDialog({
        title: 'Cambiar dentición',
        message: `Se quitan las marcas de ${lost.length === 1 ? '1 pieza que no existe' : `${lost.length} piezas que no existen`} en esta dentición.`,
        confirmLabel: 'Cambiar',
      });
      if (!ok) return;
    }
    set((cur) => ({ ...cur, dentition: d, teeth: cur.teeth.filter((t) => valid.has(t.tooth)) }));
  };

  const del = async () => {
    const ok = await confirmDialog({ title: 'Eliminar odontograma', message: 'Úsalo solo si se creó por error.', confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      dirty.current = false;
      await remove('dentalCharts', chart.id, { summary: 'Odontograma eliminado' });
      toast.success('Odontograma eliminado');
      navigate(`/pacientes/${chart.patientId}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const quads = DENTITION[f.dentition];
  const marked = f.teeth.length;

  return (
    <>
      <PageHeader title="Odontograma" subtitle={[patient?.name, formatDate(f.date)].filter(Boolean).join(' · ')} back={`/pacientes/${chart.patientId}`} />
      <Page>
        <p role="status" className="px-1 text-sm text-ink-500">
          {saved ? 'Guardado automáticamente' : 'Guardando…'}
        </p>

        {prev && (
          <Card className="space-y-1 bg-sand-50">
            <p className="text-sm font-semibold text-ink-800">Odontograma anterior ({formatDate(prev.date)})</p>
            <p className="text-sm text-ink-700">{chartSummary(prev)}</p>
            {prev.teeth.length > 0 && <p className="text-sm text-ink-600">{prev.teeth.map((t) => `${t.tooth}: ${toothDesc(t)}`).join('; ')}</p>}
            <p className="text-xs text-ink-500">Solo como referencia: este odontograma parte vacío.</p>
          </Card>
        )}

        <Section title="Datos">
          <Card className="space-y-4">
            <Field label="Fecha" required>
              <DateInput value={f.date} onChange={(date) => set({ date })} clearable={false} max={todayISO()} />
            </Field>
            <Field label="Dentición" hint="Numeración Triadan modificada.">
              <Segmented name="Dentición" value={f.dentition} onChange={(d) => void changeDentition(d)} options={[{ value: 'dog', label: 'Perro (42)' }, { value: 'cat', label: 'Gato (30)' }]} />
            </Field>
          </Card>
        </Section>

        <Section title="Piezas" description={`Toca una pieza para marcar sus hallazgos. ${marked === 0 ? 'Ninguna marcada.' : marked === 1 ? '1 pieza marcada.' : `${marked} piezas marcadas.`}`}>
          <Card className="space-y-4">
            {([1, 2, 4, 3] as const).map((q) => (
              <div key={q} role="group" aria-label={QUADRANT_LABEL[q]}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{QUADRANT_LABEL[q]}</p>
                <div className="flex flex-wrap gap-1.5">
                  {quads[q].map((n) => {
                    const t = toothOf(n);
                    return (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setOpen(n)}
                        aria-label={t ? `Pieza ${n}: ${toothDesc(t)}` : `Pieza ${n}`}
                        title={toothName(n)}
                        className={cn('min-h-11 min-w-12 rounded-xl border px-2 text-sm font-semibold tabular-nums', toothStyle(t))}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="flex flex-wrap gap-3 text-xs text-ink-600">
              <span className="inline-flex items-center gap-1">
                <span className={cn('inline-block size-3 rounded border', toothStyle({ tooth: 101, findings: ['Cálculo'] }))} aria-hidden />
                Con hallazgos
              </span>
              <span className="inline-flex items-center gap-1">
                <span className={cn('inline-block size-3 rounded border', toothStyle({ tooth: 101, findings: ['Fractura'] }))} aria-hidden />
                Fractura, resorción o periodontal 3–4
              </span>
              <span className="inline-flex items-center gap-1">
                <span className={cn('inline-block size-3 rounded border', toothStyle({ tooth: 101, findings: ['Ausente'] }))} aria-hidden />
                Ausente o extraída
              </span>
            </p>
          </Card>
        </Section>

        {f.teeth.length > 0 && (
          <Section title="Resumen">
            <Card>
              <ul className="space-y-1 text-sm text-ink-800">
                {f.teeth.map((t) => (
                  <li key={t.tooth}>
                    <span className="font-semibold tabular-nums">{t.tooth}</span> ({toothName(t.tooth).toLowerCase()}): {toothDesc(t)}
                  </li>
                ))}
              </ul>
            </Card>
          </Section>
        )}

        <Section title="Notas">
          <Card>
            <Field label="Notas del odontograma">
              <TextArea value={f.notes} onChange={(e) => set({ notes: e.target.value })} minRows={3} placeholder="Radiografías, procedimiento, indicaciones de higiene…" />
            </Field>
          </Card>
        </Section>

        <Button variant="ghost" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={del}>
          Eliminar odontograma
        </Button>
      </Page>
      {open !== null && <ToothSheet tooth={open} current={toothOf(open)} onClose={() => setOpen(null)} onSave={(t) => setTooth(open, t)} />}
    </>
  );
}

function ToothSheet({ tooth, current, onClose, onSave }: { tooth: number; current?: Tooth; onClose: () => void; onSave: (t: Tooth | null) => void }) {
  const [findings, setFindings] = useState<string[]>(current?.findings ?? []);
  const [perio, setPerio] = useState<string | undefined>(current?.perio === undefined ? undefined : String(current.perio));
  const [note, setNote] = useState(current?.note ?? '');
  const toggle = (x: string) => setFindings((cur) => (cur.includes(x) ? cur.filter((y) => y !== x) : [...cur, x]));
  const done = () => {
    const t: Tooth = { tooth, findings: FINDINGS.filter((x) => findings.includes(x)), perio: perio === undefined ? undefined : Number(perio), note: note.trim() || undefined };
    onSave(t.findings.length || t.perio !== undefined || t.note ? t : null);
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Pieza ${tooth} · ${toothName(tooth)}`}
      footer={
        <div className="flex gap-2">
          {current && (
            <Button
              variant="secondary"
              className="text-red-700"
              onClick={() => {
                onSave(null);
                onClose();
              }}
            >
              Quitar marcas
            </Button>
          )}
          <Button block onClick={done}>
            Listo
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Hallazgos">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Hallazgos">
            {FINDINGS.map((x) => {
              const on = findings.includes(x);
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(x)}
                  className={cn('min-h-9 rounded-xl border px-3 text-sm font-semibold', on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700')}
                >
                  {x}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Estadio periodontal (opcional)" hint="Lo eliges tú según tu evaluación (0 a 4).">
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented name="Estadio periodontal" size="sm" value={perio} onChange={setPerio} options={[0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }))} />
            {perio !== undefined && (
              <button type="button" className="min-h-9 px-2 text-sm font-semibold text-ink-600" onClick={() => setPerio(undefined)}>
                Sin registrar
              </button>
            )}
          </div>
        </Field>
        <Field label="Nota de la pieza (opcional)">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
