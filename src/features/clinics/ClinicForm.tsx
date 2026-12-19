import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageHeader, Page, StickyActions } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, Section } from '@/components/Card';
import { Checkbox, Field, MoneyInput, Switch, TextArea, TextInput, TimeInput } from '@/components/form';
import { AddressFields } from '@/components/AddressFields';
import { toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { insert, update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import type { WeekdayHours } from '@/data/schema';
import { emptyToUndef } from '@/lib/objects';
import { isValidEmail } from '@/lib/text';
import type { LatLng } from '@/lib/geo';
import { LocationPicker } from '@/features/routes/LocationPicker';
import { newId } from '@/lib/ids';
import { Plus, Trash2 } from 'lucide-react';
import { CLINIC_COLORS, WEEKDAYS, clinicAddress } from './selectors';
import { ratesOf } from './rates';

interface RateDraft {
  id: string;
  name: string;
  amount: string;
}

/** Orden de los días en el formulario: lunes a domingo. */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function ClinicForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const tables = useTables();
  const existing = id ? tables.clinics.get(id) : undefined;
  const [name, setName] = useState(existing?.name ?? '');
  const [address, setAddress] = useState({ street: existing?.street ?? '', comuna: existing?.comuna ?? '', city: existing?.city ?? 'Santiago' });
  const [loc, setLoc] = useState<LatLng | undefined>(existing?.lat !== undefined && existing.lng !== undefined ? { lat: existing.lat, lng: existing.lng } : undefined);
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [contactName, setContactName] = useState(existing?.contactName ?? '');
  const [hours, setHours] = useState<WeekdayHours[]>(existing?.hours ?? []);
  const [hoursNotes, setHoursNotes] = useState(existing?.hoursNotes ?? '');
  const [color, setColor] = useState(existing?.color ?? CLINIC_COLORS[tables.clinics.size % CLINIC_COLORS.length]);
  const [active, setActive] = useState(existing?.active ?? true);
  const [rates, setRates] = useState<RateDraft[]>(() => {
    const list = existing ? ratesOf(existing) : [];
    return list.length ? list.map((r) => ({ id: r.id === 'default' ? newId() : r.id, name: r.name, amount: String(r.amountCLP) })) : [{ id: newId(), name: 'Atención', amount: '' }];
  });
  const setRate = (i: number, patch: Partial<RateDraft>) => setRates((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [busy, setBusy] = useState(false);

  const dayRow = (day: number) => hours.find((h) => h.day === day);
  const setDay = (day: number, row: WeekdayHours | null) =>
    setHours((cur) => [...cur.filter((h) => h.day !== day), ...(row ? [row] : [])].sort((a, b) => ((a.day + 6) % 7) - ((b.day + 6) % 7)));

  const save = async () => {
    if (!name.trim()) {
      toast.error('Ingresa el nombre de la clínica.');
      return;
    }
    if (email && !isValidEmail(email)) {
      toast.error('El correo no parece válido.');
      return;
    }
    if (hours.some((h) => h.open >= h.close)) {
      toast.error('Revisa los horarios: la hora de cierre debe ser posterior a la de apertura.');
      return;
    }
    const filled = rates
      .filter((r) => r.amount.replace(/\D/g, ''))
      .map((r, i) => ({ id: r.id, name: r.name.trim() || (i === 0 ? 'Atención' : ''), amountCLP: Number(r.amount.replace(/\D/g, '')) }));
    if (filled.some((r) => !r.name)) {
      toast.error('Ponle nombre a cada monto (por ejemplo: Control, Anestesia).');
      return;
    }
    setBusy(true);
    const data = {
      name: name.trim(),
      street: address.street.trim(),
      comuna: emptyToUndef(address.comuna),
      city: emptyToUndef(address.city),
      lat: loc?.lat,
      lng: loc?.lng,
      phone: emptyToUndef(phone),
      email: emptyToUndef(email),
      contactName: emptyToUndef(contactName),
      hours,
      hoursNotes: emptyToUndef(hoursNotes),
      color,
      feePerConsultationCLP: filled[0]?.amountCLP,
      rates: filled.length ? filled : undefined,
      active,
      notes: emptyToUndef(notes),
    };
    try {
      const rec = existing ? await update('clinics', existing.id, (cur) => ({ ...cur, ...data })) : await insert('clinics', data);
      toast.success('Clínica guardada');
      navigate(`/clinicas/${rec.id}`, { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title={existing ? 'Editar clínica' : 'Nueva clínica'} back={existing ? `/clinicas/${existing.id}` : '/clinicas'} />
      <Page>
        <Section title="Clínica">
          <Card className="space-y-4">
            <Field label="Nombre de la clínica" required>
              <TextInput value={name} onChange={(e) => setName(e.target.value)} autoCapitalize="words" />
            </Field>
            <Field label="Color" hint="Para distinguirla en las listas y en el mapa.">
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Color">
                {CLINIC_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={`Color ${c}`}
                    onClick={() => setColor(c)}
                    className="flex size-11 items-center justify-center rounded-full"
                  >
                    <span className={`block size-8 rounded-full ${color === c ? 'ring-4 ring-offset-2 ring-sand-400' : ''}`} style={{ background: c }} />
                  </button>
                ))}
              </div>
            </Field>
            <Switch checked={active} onChange={setActive} label="Atiendo actualmente en esta clínica" />
          </Card>
        </Section>

        <Section title="Dirección y ubicación">
          <Card className="space-y-4">
            <AddressFields value={address} onChange={(v) => setAddress({ street: v.street, comuna: v.comuna ?? '', city: v.city ?? '' })} showLabel={false} />
            <LocationPicker value={loc} onChange={setLoc} addressQuery={clinicAddress(address)} label={name || 'Clínica'} color={color} />
          </Card>
        </Section>

        <Section title="Contacto">
          <Card className="space-y-4">
            <Field label="Persona de contacto" hint="Por ejemplo: administradora, recepción.">
              <TextInput value={contactName} onChange={(e) => setContactName(e.target.value)} autoCapitalize="words" />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Teléfono">
                <TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />
              </Field>
              <Field label="Correo">
                <TextInput value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" autoComplete="email" autoCapitalize="none" />
              </Field>
            </div>
          </Card>
        </Section>

        <Section title="Horario de atención" description="Marca los días que abre la clínica. Se usa para avisarte si una visita queda fuera de horario.">
          <Card className="space-y-3">
            {DAY_ORDER.map((day) => {
              const row = dayRow(day);
              return (
                <div key={day} className="flex flex-wrap items-center gap-3">
                  <div className="w-36">
                    <Checkbox checked={!!row} onChange={(v) => setDay(day, v ? { day, open: '09:00', close: '19:00' } : null)} label={WEEKDAYS[day]} />
                  </div>
                  {row && (
                    <div className="flex items-center gap-2">
                      <Field label={`Abre (${WEEKDAYS[day]})`} className="w-32">
                        <TimeInput value={row.open} onChange={(v) => setDay(day, { ...row, open: v })} />
                      </Field>
                      <Field label={`Cierra (${WEEKDAYS[day]})`} className="w-32">
                        <TimeInput value={row.close} onChange={(v) => setDay(day, { ...row, close: v })} />
                      </Field>
                    </div>
                  )}
                </div>
              );
            })}
            <Field label="Notas del horario" hint="Por ejemplo: festivos cerrado, turnos de urgencia.">
              <TextInput value={hoursNotes} onChange={(e) => setHoursNotes(e.target.value)} />
            </Field>
          </Card>
        </Section>

        <Section title="Pago" description="Cuánto te paga esta clínica por cada atención. Con eso la app suma lo que corresponde cobrar cada mes con tu boleta de honorarios.">
          <Card className="space-y-4">
            {rates.map((r, i) => (
              <div key={r.id} className={i > 0 ? 'space-y-2 border-t border-sand-200 pt-3' : 'space-y-2'}>
                {(rates.length > 1 || i > 0) && (
                  <Field label={i === 0 ? 'Nombre del monto habitual' : `Nombre del monto ${i + 1}`} hint={i === 0 ? 'Se usa cuando no eliges otro.' : 'Por ejemplo: Control, Anestesia cirugía mayor.'}>
                    <TextInput value={r.name} onChange={(e) => setRate(i, { name: e.target.value })} maxLength={120} />
                  </Field>
                )}
                <div className="flex items-end gap-2">
                  <Field label={i === 0 ? 'Monto bruto por atención' : `Monto bruto ${i + 1}`} hint={i === 0 ? 'Antes de la retención de la boleta.' : undefined} className="flex-1">
                    <MoneyInput value={r.amount} onChange={(v) => setRate(i, { amount: v })} />
                  </Field>
                  {i > 0 && (
                    <Button variant="ghost" aria-label={`Quitar monto ${i + 1}`} icon={<Trash2 className="size-5" />} onClick={() => setRates((cur) => cur.filter((_, j) => j !== i))} />
                  )}
                </div>
              </div>
            ))}
            <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => setRates((cur) => [...cur, { id: newId(), name: '', amount: '' }])}>
              Agregar otro monto
            </Button>
            {rates.length > 1 && <p className="text-sm text-ink-500">Al iniciar cada consulta eliges cuál corresponde; también puedes cambiarlo después en «Cobro del mes».</p>}
          </Card>
        </Section>

        <Section title="Notas">
          <Card>
            <Field label="Notas sobre la clínica" hint="Estacionamiento, acceso, con quién coordinar…">
              <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} minRows={3} />
            </Field>
          </Card>
        </Section>
      </Page>
      <StickyActions>
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Cancelar
        </Button>
        <Button block onClick={save} loading={busy}>
          Guardar
        </Button>
      </StickyActions>
    </>
  );
}
