import { Link } from 'react-router-dom';
import { Building2, Navigation } from 'lucide-react';
import { ExternalButton, LinkButton } from '@/components/Button';
import { Badge, Card, List, ListRow, Section } from '@/components/Card';
import { useSettings, useTables } from '@/data/hooks';
import { todayISO } from '@/lib/dates';
import { googleRouteHref, hasCoords } from '@/lib/geo';
import { plural } from '@/lib/text';
import { ClinicDot } from '@/features/clinics/ClinicDot';
import { clinicsSorted, patientsOfClinic } from '@/features/clinics/selectors';
import { useDayPlan } from '@/features/routes/dayPlan';
import { formatDuration, formatKm, minToHm } from '@/features/routes/optimize';
import { LazyMap } from '@/features/routes/LazyMap';
import { clinicColor } from '@/features/clinics/selectors';

/** Inicio: visitas a clínicas de hoy, orden sugerido, distancia y tiempo de trayecto, con el mapa. */
export function TodayRoute() {
  const tables = useTables();
  const settings = useSettings();
  const day = useDayPlan(tables, settings, todayISO());
  const { plan, ordered, origin } = day;
  if (!tables.clinics.size) {
    return (
      <Section title="Ruta de hoy">
        <Card className="space-y-2">
          <p className="text-sm text-ink-600">Agrega las clínicas donde atiendes para separar a tus pacientes y planificar tus recorridos.</p>
          <LinkButton to="/clinicas/nueva" size="sm" icon={<Building2 className="size-4" />}>
            Agregar clínica
          </LinkButton>
        </Card>
      </Section>
    );
  }
  const located = ordered.filter((o) => hasCoords(o.clinic)).map((o) => ({ lat: o.clinic!.lat!, lng: o.clinic!.lng! }));
  return (
    <Section title={`Ruta de hoy (${ordered.length})`} action={<Link to="/ruta" className="text-sm font-semibold text-brand-700">Planificar</Link>}>
      {ordered.length === 0 ? (
        <Card className="flex items-center justify-between gap-2">
          <p className="text-sm text-ink-600">No tienes visitas a clínicas para hoy.</p>
          <LinkButton to={`/ruta/visita/nueva?fecha=${todayISO()}`} size="sm" variant="soft">
            Agregar
          </LinkButton>
        </Card>
      ) : (
        <div className="space-y-2">
          <List>
            {ordered.map(({ visit, clinic }, i) => (
              <ListRow
                key={visit.id}
                to={`/clinicas/${visit.clinicId}`}
                leading={
                  <span className="flex size-8 items-center justify-center rounded-full text-sm font-bold text-white" style={{ background: clinicColor(clinic) }}>
                    {i + 1}
                  </span>
                }
                title={clinic?.name ?? 'Clínica'}
                subtitle={`${minToHm(plan.stops[i].startMin)}–${minToHm(plan.stops[i].endMin)}${plan.stops[i].legIn ? ` · ${formatKm(plan.stops[i].legIn!.km)} desde el punto anterior` : ''}`}
                trailing={plan.stops[i].lateMin > 0 ? <Badge tone="danger">Atraso</Badge> : visit.start ? <Badge tone="info">{visit.start}</Badge> : undefined}
              />
            ))}
          </List>
          <p className="px-1 text-sm text-ink-600">
            Total aprox.: <strong>{formatKm(plan.totalKm)}</strong> · <strong>{formatDuration(plan.totalTravelMin)}</strong> en trayectos · salida {minToHm(day.params.departMin)}
          </p>
          {located.length > 0 && (
            <>
              <LazyMap
                label="Mapa de la ruta de hoy"
                points={[
                  ...(origin ? [{ key: 'home', lat: origin.lat, lng: origin.lng, label: 'Punto de partida', badge: 'C', color: '#3c4847' }] : []),
                  ...ordered.flatMap((o, i) => (hasCoords(o.clinic) ? [{ key: o.visit.id, lat: o.clinic.lat!, lng: o.clinic.lng!, label: `${i + 1}. ${o.clinic.name}`, badge: String(i + 1), color: clinicColor(o.clinic) }] : [])),
                ]}
              />
              <ExternalButton href={googleRouteHref(origin ?? null, located, day.params.returnHome ? (origin ?? null) : null)} block icon={<Navigation className="size-4" />}>
                Abrir ruta en Google Maps
              </ExternalButton>
            </>
          )}
        </div>
      )}
    </Section>
  );
}

/** Inicio: total de pacientes y cuántos por clínica. */
export function ClinicsSummary() {
  const tables = useTables();
  const clinics = clinicsSorted(tables);
  if (!clinics.length) return null;
  const activeTreatments = new Set([...tables.treatments.values()].filter((t) => t.status === 'active').map((t) => t.patientId)).size;
  return (
    <Section title="Pacientes" action={<Link to="/pacientes" className="text-sm font-semibold text-brand-700">Ver todos</Link>}>
      <Card className="grid grid-cols-2 gap-2 text-center">
        <div>
          <p className="text-2xl font-bold text-ink-900">{tables.patients.size}</p>
          <p className="text-xs text-ink-500">registrados</p>
        </div>
        <div>
          <p className="text-2xl font-bold text-ink-900">{activeTreatments}</p>
          <p className="text-xs text-ink-500">con tratamiento en curso</p>
        </div>
      </Card>
      <List>
        {clinics.map((c) => (
          <ListRow key={c.id} to={`/pacientes?clinica=${c.id}`} leading={<ClinicDot clinic={c} size={14} />} title={c.name} trailing={plural(patientsOfClinic(tables, c.id).length, 'paciente')} />
        ))}
      </List>
    </Section>
  );
}
