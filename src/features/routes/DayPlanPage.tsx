import { useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, CalendarPlus, ChevronLeft, ChevronRight, Home, Navigation, Sparkles, TriangleAlert } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button, ExternalButton, LinkButton } from '@/components/Button';
import { Badge, Card, EmptyState, Notice, Section } from '@/components/Card';
import { DateInput, Field } from '@/components/form';
import { toast } from '@/components/overlay';
import { useSettings, useTables } from '@/data/hooks';
import { batch } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { addDays, formatDate, relativeDays, todayISO } from '@/lib/dates';
import { googleRouteHref, hasCoords, type LatLng } from '@/lib/geo';
import { ClinicDot } from '@/features/clinics/ClinicDot';
import { clinicAddress, clinicColor } from '@/features/clinics/selectors';
import { formatDuration, formatKm, minToHm } from './optimize';
import { useDayPlan } from './dayPlan';
import { LazyMap, type MapPoint } from './LazyMap';

export function DayPlanPage() {
  const [params, setParams] = useSearchParams();
  const date = params.get('fecha') ?? todayISO();
  const setDate = (d: string) => setParams({ fecha: d }, { replace: true });
  const tables = useTables();
  const settings = useSettings();
  const day = useDayPlan(tables, settings, date);
  const { plan, ordered, origin } = day;

  const saveOrder = async (ids: string[] | null) => {
    try {
      const b = batch();
      for (const v of day.visits) {
        const idx = ids ? ids.indexOf(v.id) : -1;
        b.update('clinicVisits', v.id, (cur) => ({ ...cur, order: idx >= 0 ? idx : undefined }));
      }
      await b.commit();
      if (!ids) toast.success('Orden sugerido aplicado');
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  const move = (i: number, dir: -1 | 1) => {
    const ids = plan.order.slice();
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    void saveOrder(ids);
  };

  const located = ordered.filter((o) => hasCoords(o.clinic)).map((o) => ({ lat: o.clinic!.lat!, lng: o.clinic!.lng! }) as LatLng);
  const mapPoints: MapPoint[] = [
    ...(origin ? [{ key: 'home', lat: origin.lat, lng: origin.lng, label: 'Domicilio (partida)', badge: 'C', color: '#3c4847' }] : []),
    ...ordered.flatMap((o, i) => (hasCoords(o.clinic) ? [{ key: o.visit.id, lat: o.clinic.lat!, lng: o.clinic.lng!, label: `${i + 1}. ${o.clinic.name}`, badge: String(i + 1), color: clinicColor(o.clinic) }] : [])),
    ...(origin && day.params.returnHome && ordered.length ? [{ key: 'home-end', lat: origin.lat, lng: origin.lng, label: 'Regreso', badge: 'C', color: '#3c4847' }] : []),
  ];
  const routeHref = located.length ? googleRouteHref(origin ?? null, located, day.params.returnHome ? (origin ?? null) : null) : null;

  return (
    <>
      <PageHeader title="Ruta del día" back="/clinicas" actions={<LinkButton to={`/ruta/visita/nueva?fecha=${date}`} size="sm" icon={<CalendarPlus className="size-4" />}>Visita</LinkButton>} />
      <Page>
        <div className="flex items-end gap-2">
          <Button variant="secondary" aria-label="Día anterior" onClick={() => setDate(addDays(date, -1))} icon={<ChevronLeft className="size-5" />} />
          <Field label="Día" className="flex-1">
            <DateInput value={date} onChange={(d) => d && setDate(d)} clearable={false} />
          </Field>
          <Button variant="secondary" aria-label="Día siguiente" onClick={() => setDate(addDays(date, 1))} icon={<ChevronRight className="size-5" />} />
        </div>
        <p className="px-1 text-sm text-ink-500">
          {formatDate(date, 'long')} · {relativeDays(date)}
        </p>

        {!origin && (
          <Notice tone="info" title="Agrega tu domicilio como punto de partida">
            Así la ruta considera el trayecto desde tu casa a la primera clínica y el regreso.{' '}
            <LinkButton to="/ajustes/domicilio" size="sm" variant="ghost">
              Configurar domicilio
            </LinkButton>
          </Notice>
        )}

        {ordered.length === 0 ? (
          <EmptyState title="No hay visitas este día" action={<LinkButton to={`/ruta/visita/nueva?fecha=${date}`}>Agregar visita</LinkButton>}>
            Agrega las clínicas que visitarás, con la hora comprometida si la hay y cuánto te quedarás. La app propone el orden más eficiente.
          </EmptyState>
        ) : (
          <>
            <Card className="grid grid-cols-3 gap-2 text-center" >
              <div>
                <p className="text-xs text-ink-500">Distancia aprox.</p>
                <p className="text-lg font-bold text-ink-900" data-testid="route-km">{formatKm(plan.totalKm)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-500">En trayectos</p>
                <p className="text-lg font-bold text-ink-900">{formatDuration(plan.totalTravelMin)}</p>
              </div>
              <div>
                <p className="text-xs text-ink-500">Salida / término</p>
                <p className="text-lg font-bold text-ink-900">
                  {minToHm(day.params.departMin)}–{minToHm(plan.endMin)}
                </p>
              </div>
            </Card>

            {plan.totalLateMin > 0 && (
              <Notice tone="warning" icon={<TriangleAlert className="size-5" />}>
                Con este orden llegas tarde a una hora comprometida ({formatDuration(plan.totalLateMin)} en total). Prueba el orden sugerido o ajusta las horas.
              </Notice>
            )}
            {plan.missingLocation.length > 0 && (
              <Notice tone="warning">Hay clínicas sin ubicación: quedan al final y no se cuentan en distancias. Agrégales la ubicación en su ficha.</Notice>
            )}

            <LazyMap label="Mapa de la ruta del día" points={mapPoints} />

            <div className="grid gap-2 sm:grid-cols-2">
              {routeHref && (
                <ExternalButton href={routeHref} icon={<Navigation className="size-4" />}>
                  Abrir ruta en Google Maps (con tráfico)
                </ExternalButton>
              )}
              {day.manual ? (
                <Button variant="soft" onClick={() => void saveOrder(null)} icon={<Sparkles className="size-4" />}>
                  Usar el orden sugerido
                </Button>
              ) : (
                <p className="self-center px-1 text-sm text-ink-500">Orden sugerido por la app. Puedes cambiarlo con las flechas.</p>
              )}
            </div>

            <Section title={day.manual ? 'Orden elegido por ti' : 'Orden sugerido'}>
              <ol className="space-y-2">
                {origin && (
                  <li className="flex items-center gap-2 px-1 text-sm text-ink-600">
                    <Home className="size-4" aria-hidden /> Salida desde tu domicilio a las {minToHm(day.params.departMin)}
                  </li>
                )}
                {ordered.map(({ visit, clinic }, i) => {
                  const s = plan.stops[i];
                  return (
                    <li key={visit.id}>
                      {s.legIn && (
                        <p className="px-3 pb-1 text-xs text-ink-500">
                          ↓ {formatKm(s.legIn.km)} · {formatDuration(s.legIn.min)} aprox.
                        </p>
                      )}
                      <Card className="flex items-start gap-3">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: clinicColor(clinic) }}>
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <LinkButton to={`/ruta/visita/${visit.id}`} variant="ghost" size="sm" className="-ml-3 max-w-full justify-start">
                            <ClinicDot clinic={clinic} />
                            <span className="truncate">{clinic?.name ?? 'Clínica'}</span>
                          </LinkButton>
                          <p className="text-sm text-ink-700">
                            Llegada {minToHm(s.arriveMin)}
                            {s.waitMin > 0 && ` · espera ${formatDuration(s.waitMin)}`} · {minToHm(s.startMin)}–{minToHm(s.endMin)}
                          </p>
                          <p className="truncate text-xs text-ink-500">{clinic ? clinicAddress(clinic) : ''}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {visit.start && <Badge tone="info">Comprometida {visit.start}</Badge>}
                            {s.lateMin > 0 && <Badge tone="danger">Atraso {formatDuration(s.lateMin)}</Badge>}
                            {!hasCoords(clinic) && <Badge tone="warning">Sin ubicación</Badge>}
                            {visit.status === 'done' && <Badge tone="success">Realizada</Badge>}
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <Button variant="secondary" size="sm" aria-label={`Subir ${clinic?.name ?? 'visita'}`} disabled={i === 0} onClick={() => move(i, -1)} icon={<ArrowUp className="size-4" />} className="min-h-11 min-w-11" />
                          <Button variant="secondary" size="sm" aria-label={`Bajar ${clinic?.name ?? 'visita'}`} disabled={i === ordered.length - 1} onClick={() => move(i, 1)} icon={<ArrowDown className="size-4" />} className="min-h-11 min-w-11" />
                        </div>
                      </Card>
                    </li>
                  );
                })}
                {origin && day.params.returnHome && plan.legHome && (
                  <li className="flex items-center gap-2 px-1 text-sm text-ink-600">
                    <Home className="size-4" aria-hidden /> Regreso: {formatKm(plan.legHome.km)} · {formatDuration(plan.legHome.min)} · llegada {minToHm(plan.endMin)}
                  </li>
                )}
              </ol>
            </Section>
            <p className="px-1 text-xs text-ink-500">
              Distancias y tiempos estimados en el teléfono (línea recta × {day.params.roadFactor.toLocaleString('es-CL')} a {day.params.avgSpeedKmh} km/h promedio). No consideran el
              tráfico: para eso abre la ruta en Google Maps. Puedes ajustar estos valores en Más › Domicilio y rutas.
            </p>
          </>
        )}
      </Page>
    </>
  );
}
