import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash2, X } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, EmptyState, Section } from '@/components/Card';
import { DateInput, DecimalInput, Field, Segmented, Select, TextArea, TextInput } from '@/components/form';
import { Sheet, confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { DermExam } from '@/data/schema';
import { cn } from '@/lib/cn';
import { formatDate, todayISO } from '@/lib/dates';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { registerFlush } from '@/lib/flush';
import { AttachmentGrid, AttachmentPicker } from '@/features/attachments/AttachmentViews';
import { GRADE_LABEL, LESIONS, ZONE_GROUPS, ZONES, deleteDermExam, dermAttachments, dermSummary, previousDermExam, zoneLabel, zonePhotoPairs } from './derm';

type Zone = DermExam['zones'][number];
type Grade = Zone['grade'];

interface FormState {
  date: string;
  zones: Zone[];
  pruritus: string;
  scales: Array<{ name: string; score: string }>;
  notes: string;
}

const formOf = (e: DermExam): FormState => ({
  date: e.date,
  zones: e.zones,
  pruritus: e.pruritus === undefined ? '' : String(e.pruritus),
  scales: e.scales.map((s) => ({ name: s.name, score: formatDecimal(s.score, 2) })),
  notes: e.notes ?? '',
});

const changesOf = (f: FormState): Partial<DermExam> => ({
  date: f.date,
  zones: f.zones,
  pruritus: f.pruritus === '' ? undefined : Number(f.pruritus),
  scales: f.scales.flatMap((s) => {
    const v = parseDecimal(s.score);
    return s.name.trim() && v !== null && v >= 0 ? [{ name: s.name.trim(), score: v }] : [];
  }),
  notes: f.notes.trim() || undefined,
});

const GRADE_STYLE: Record<Grade, string> = {
  1: 'border-amber-300 bg-amber-50 text-amber-900',
  2: 'border-orange-400 bg-orange-100 text-orange-900',
  3: 'border-red-500 bg-red-100 text-red-900',
};

/** Control dermatológico: se guarda solo mientras se escribe. */
export function DermExamPage() {
  const { id = '' } = useParams();
  const tables = useTables();
  const ex = tables.dermExams.get(id);
  if (!ex) {
    return (
      <>
        <PageHeader title="Control dermatológico" back="/pacientes" />
        <Page>
          <EmptyState title="Control no encontrado" />
        </Page>
      </>
    );
  }
  return <DermEditor key={ex.id} ex={ex} />;
}

function DermEditor({ ex }: { ex: DermExam }) {
  const tables = useTables();
  const navigate = useNavigate();
  const patient = tables.patients.get(ex.patientId);
  const prev = previousDermExam(tables, ex);
  const [f, setF] = useState<FormState>(() => formOf(ex));
  const [saved, setSaved] = useState(true);
  const [zoneOpen, setZoneOpen] = useState<string | null>(null);
  const [photoZone, setPhotoZone] = useState('');
  const dirty = useRef(false);
  const latest = useRef(f);
  latest.current = f;

  const save = async () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      await update('dermExams', ex.id, changesOf(latest.current), { audit: false });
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
  const zoneOf = (key: string) => f.zones.find((z) => z.zone === key);
  const setZone = (key: string, z: Zone | null) =>
    set((cur) => {
      const rest = cur.zones.filter((x) => x.zone !== key);
      const zones = z ? [...rest, z] : rest;
      // Se guardan en el orden del mapa para que el informe y la comparación sean estables.
      return { ...cur, zones: zones.sort((a, b) => ZONES.findIndex((d) => d.key === a.zone) - ZONES.findIndex((d) => d.key === b.zone)) };
    });

  const del = async () => {
    const ok = await confirmDialog({
      title: 'Eliminar control',
      message: 'Se eliminan el control y sus fotos. Úsalo solo si se creó por error.',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      dirty.current = false;
      await deleteDermExam(ex.id);
      toast.success('Control eliminado');
      navigate(`/pacientes/${ex.patientId}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  const pairs = zonePhotoPairs(tables, ex);
  const loose = dermAttachments(tables, ex.id).filter((a) => !a.dermZone);
  const marked = f.zones.map((z) => z.zone);

  return (
    <>
      <PageHeader title="Control dermatológico" subtitle={[patient?.name, formatDate(f.date)].filter(Boolean).join(' · ')} back={`/pacientes/${ex.patientId}`} />
      <Page>
        <p role="status" className="px-1 text-sm text-ink-500">
          {saved ? 'Guardado automáticamente' : 'Guardando…'}
        </p>

        {prev && (
          <Card className="space-y-1 bg-sand-50">
            <p className="text-sm font-semibold text-ink-800">Control anterior ({formatDate(prev.date)})</p>
            <p className="text-sm text-ink-700">{dermSummary(prev)}</p>
            {prev.zones.length > 0 && <p className="text-sm text-ink-600">{prev.zones.map((z) => `${zoneLabel(z.zone)} (${GRADE_LABEL[z.grade].toLowerCase()})`).join(', ')}</p>}
            <p className="text-xs text-ink-500">Solo como referencia: este control parte vacío.</p>
          </Card>
        )}

        <Section title="Datos del control">
          <Card className="space-y-4">
            <Field label="Fecha del control" required>
              <DateInput value={f.date} onChange={(date) => set({ date })} clearable={false} max={todayISO()} />
            </Field>
            <Field label="Picazón según el tutor" hint="De 0 (nada) a 10 (la peor). Pregúntale cómo estuvo desde el control anterior.">
              <div className="flex flex-wrap items-center gap-1.5">
                <Segmented
                  name="Picazón según el tutor"
                  size="sm"
                  value={f.pruritus || undefined}
                  onChange={(pruritus) => set({ pruritus })}
                  options={Array.from({ length: 11 }, (_, i) => ({ value: String(i), label: String(i) }))}
                />
                {f.pruritus !== '' && (
                  <button type="button" className="min-h-9 px-2 text-sm font-semibold text-ink-600" onClick={() => set({ pruritus: '' })}>
                    Sin registrar
                  </button>
                )}
              </div>
            </Field>
          </Card>
        </Section>

        <Section title="Zonas del cuerpo" description={`Toca una zona para marcar sus lesiones y la intensidad. ${marked.length === 0 ? 'Ninguna marcada.' : marked.length === 1 ? '1 zona marcada.' : `${marked.length} zonas marcadas.`}`}>
          <Card className="space-y-4">
            {ZONE_GROUPS.map((g) => (
              <div key={g.title} role="group" aria-label={g.title}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-500">{g.title}</p>
                <div className="flex flex-wrap gap-1.5">
                  {g.zones.map((d) => {
                    const z = zoneOf(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => setZoneOpen(d.key)}
                        aria-label={z ? `${d.label}: ${GRADE_LABEL[z.grade].toLowerCase()}` : d.label}
                        className={cn('min-h-11 rounded-xl border px-3 text-left text-sm font-semibold', z ? GRADE_STYLE[z.grade] : 'border-sand-300 bg-white text-ink-700')}
                      >
                        {d.label}
                        {z && <span className="block text-xs font-normal">{[GRADE_LABEL[z.grade], ...z.lesions].join(' · ')}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="flex flex-wrap gap-3 text-xs text-ink-600">
              {([1, 2, 3] as Grade[]).map((g) => (
                <span key={g} className="inline-flex items-center gap-1">
                  <span className={cn('inline-block size-3 rounded border', GRADE_STYLE[g])} aria-hidden />
                  {GRADE_LABEL[g]}
                </span>
              ))}
            </p>
          </Card>
        </Section>

        <Section title="Escalas aplicadas" description="Si usas una escala publicada, anota su nombre y el puntaje que obtuviste. La app no incluye ni calcula escalas.">
          <Card className="space-y-3">
            {f.scales.map((s, i) => (
              <div key={i} className="flex items-end gap-2">
                <Field label={`Escala ${i + 1}`} className="flex-1">
                  <TextInput value={s.name} list="derm-scales" onChange={(e) => set((cur) => ({ ...cur, scales: cur.scales.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) }))} />
                </Field>
                <Field label={`Puntaje ${i + 1}`} className="w-28">
                  <DecimalInput value={s.score} onChange={(score) => set((cur) => ({ ...cur, scales: cur.scales.map((x, j) => (j === i ? { ...x, score } : x)) }))} />
                </Field>
                <button type="button" aria-label={`Quitar escala ${i + 1}`} className="mb-1 grid size-11 place-items-center rounded-xl text-ink-500" onClick={() => set((cur) => ({ ...cur, scales: cur.scales.filter((_, j) => j !== i) }))}>
                  <X className="size-5" />
                </button>
              </div>
            ))}
            <datalist id="derm-scales">
              {[...new Set([...tables.dermExams.values()].flatMap((e) => e.scales.map((s) => s.name)))].map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
            <Button size="sm" variant="secondary" icon={<Plus className="size-4" />} onClick={() => set((cur) => ({ ...cur, scales: [...cur.scales, { name: '', score: '' }] }))}>
              Agregar escala
            </Button>
          </Card>
        </Section>

        <Section title="Fotos por zona" description="Elige la zona antes de tomar la foto: así la app la compara con la del control anterior.">
          <Card className="space-y-4">
            <Field label="Zona de la foto">
              <Select value={photoZone} onChange={(e) => setPhotoZone(e.target.value)}>
                <option value="">Sin zona</option>
                {[...ZONES].sort((a, b) => Number(marked.includes(b.key)) - Number(marked.includes(a.key))).map((z) => (
                  <option key={z.key} value={z.key}>
                    {z.label}
                  </option>
                ))}
              </Select>
            </Field>
            <AttachmentPicker base={{ ownerKind: 'derm', patientId: ex.patientId, dermExamId: ex.id, dermZone: photoZone || undefined, caption: photoZone ? zoneLabel(photoZone) : undefined }} label="Agregar fotos" accept="image/*" />
            {pairs.map((p) => (
              <div key={p.zone} className="space-y-2 border-t border-sand-100 pt-3" role="group" aria-label={`Fotos de ${zoneLabel(p.zone)}`}>
                <p className="font-semibold text-ink-900">{zoneLabel(p.zone)}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-ink-500">{p.before ? `Antes · ${formatDate(p.before.date)}` : 'Antes'}</p>
                    {p.before ? <AttachmentGrid items={[p.before.photo]} /> : <p className="text-sm text-ink-500">Sin foto anterior de esta zona.</p>}
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase text-ink-500">Ahora · {formatDate(f.date)}</p>
                    <AttachmentGrid items={p.now} />
                  </div>
                </div>
              </div>
            ))}
            {loose.length > 0 && (
              <div className="border-t border-sand-100 pt-3">
                <p className="mb-1 font-semibold text-ink-900">Sin zona</p>
                <AttachmentGrid items={loose} />
              </div>
            )}
          </Card>
        </Section>

        <Section title="Notas">
          <Card>
            <Field label="Notas del control">
              <TextArea value={f.notes} onChange={(e) => set({ notes: e.target.value })} minRows={3} placeholder="Citología, raspado, respuesta al tratamiento…" />
            </Field>
          </Card>
        </Section>

        <Button variant="ghost" className="text-red-700" icon={<Trash2 className="size-4" />} onClick={del}>
          Eliminar control
        </Button>
      </Page>
      {zoneOpen && <ZoneSheet zoneKey={zoneOpen} current={zoneOf(zoneOpen)} onClose={() => setZoneOpen(null)} onSave={(z) => setZone(zoneOpen, z)} />}
    </>
  );
}

function ZoneSheet({ zoneKey, current, onClose, onSave }: { zoneKey: string; current?: Zone; onClose: () => void; onSave: (z: Zone | null) => void }) {
  const [grade, setGrade] = useState<string | undefined>(current ? String(current.grade) : undefined);
  const [lesions, setLesions] = useState<string[]>(current?.lesions ?? []);
  const [note, setNote] = useState(current?.note ?? '');
  const [tried, setTried] = useState(false);
  const toggle = (l: string) => setLesions((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));
  const done = () => {
    setTried(true);
    if (!grade) return;
    onSave({ zone: zoneKey, grade: Number(grade) as Grade, lesions: LESIONS.filter((l) => lesions.includes(l)), note: note.trim() || undefined });
    onClose();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={zoneLabel(zoneKey)}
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
              Quitar zona
            </Button>
          )}
          <Button block onClick={done}>
            Listo
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Intensidad" required error={tried && !grade ? 'Elige la intensidad' : null}>
          <Segmented name="Intensidad" value={grade} onChange={setGrade} options={([1, 2, 3] as Grade[]).map((g) => ({ value: String(g), label: GRADE_LABEL[g] }))} />
        </Field>
        <Field label="Lesiones">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lesiones">
            {LESIONS.map((l) => {
              const on = lesions.includes(l);
              return (
                <button
                  key={l}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(l)}
                  className={cn('min-h-9 rounded-xl border px-3 text-sm font-semibold', on ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700')}
                >
                  {l}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Nota de la zona (opcional)">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
