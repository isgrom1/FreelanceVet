import { useState } from 'react';
import { PageHeader, Page, StickyActions } from '@/components/layout';
import { Button } from '@/components/Button';
import { Card, Section } from '@/components/Card';
import { DecimalInput, Field, IntegerInput, Switch, TimeInput } from '@/components/form';
import { AddressFields } from '@/components/AddressFields';
import { toast } from '@/components/overlay';
import { useSettings } from '@/data/hooks';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { formatDecimal, parseDecimal } from '@/lib/numbers';
import { emptyToUndef } from '@/lib/objects';
import { hasCoords, type LatLng } from '@/lib/geo';
import { LocationPicker } from '@/features/routes/LocationPicker';
import { routingParams } from '@/features/routes/dayPlan';
import { clinicAddress } from '@/features/clinics/selectors';

/** Domicilio de la profesional (punto de partida y regreso) y parámetros para estimar trayectos. */
export function HomeSettings() {
  const s = useSettings();
  const r = routingParams(s);
  const [address, setAddress] = useState({ street: s.home?.street ?? '', comuna: s.home?.comuna ?? '', city: s.home?.city ?? 'Santiago' });
  const [loc, setLoc] = useState<LatLng | undefined>(hasCoords(s.home) ? { lat: s.home.lat, lng: s.home.lng } : undefined);
  const [speed, setSpeed] = useState(String(r.avgSpeedKmh));
  const [factor, setFactor] = useState(formatDecimal(r.roadFactor));
  const [returnHome, setReturnHome] = useState(r.returnHome);
  const [dayStart, setDayStart] = useState(s.agenda.dayStart);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const sp = Number(speed);
    const f = parseDecimal(factor);
    if (!(sp >= 5 && sp <= 120)) {
      toast.error('La velocidad promedio debe estar entre 5 y 120 km/h.');
      return;
    }
    if (f === null || f < 1 || f > 3) {
      toast.error('El factor de calles debe estar entre 1 y 3.');
      return;
    }
    setBusy(true);
    try {
      await update('settings', 'settings', (cur) => ({
        ...cur,
        home: { street: address.street.trim(), comuna: emptyToUndef(address.comuna), city: emptyToUndef(address.city), lat: loc?.lat, lng: loc?.lng },
        routing: { avgSpeedKmh: sp, roadFactor: f, returnHome },
        agenda: { ...cur.agenda, dayStart: /^\d{2}:\d{2}$/.test(dayStart) ? dayStart : cur.agenda.dayStart },
      }));
      toast.success('Guardado');
    } catch (e) {
      toast.error(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Punto de partida y rutas" back="/mas" />
      <Page>
        <Section title="Tu punto de partida" description="Normalmente tu casa: desde ahí sales a la primera clínica y vuelves. Se guarda cifrado en este dispositivo; para ubicarlo en el mapa solo se envía la dirección a OpenStreetMap si tocas «Buscar».">
          <Card className="space-y-4">
            <AddressFields value={address} onChange={(v) => setAddress({ street: v.street, comuna: v.comuna ?? '', city: v.city ?? '' })} showLabel={false} />
            <LocationPicker value={loc} onChange={setLoc} addressQuery={clinicAddress(address)} label="Punto de partida" color="#3c4847" />
          </Card>
        </Section>
        <Section title="Cálculo de trayectos" description="Sin servicios pagados, la app estima la distancia por calle como la línea recta multiplicada por un factor, y el tiempo con una velocidad promedio. El tráfico real lo ves al abrir la ruta en Google Maps.">
          <Card className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Velocidad promedio">
                <IntegerInput value={speed} onChange={setSpeed} unit="km/h" />
              </Field>
              <Field label="Factor de calles" hint="1,35 funciona bien en ciudad.">
                <DecimalInput value={factor} onChange={setFactor} />
              </Field>
            </div>
            <Field label="Hora habitual de salida" hint="Si la primera clínica tiene hora comprometida, la app calcula a qué hora salir.">
              <TimeInput value={dayStart} onChange={setDayStart} />
            </Field>
            <Switch checked={returnHome} onChange={setReturnHome} label="Incluir el regreso a casa" />
          </Card>
        </Section>
      </Page>
      <StickyActions>
        <Button block onClick={save} loading={busy}>
          Guardar
        </Button>
      </StickyActions>
    </>
  );
}
