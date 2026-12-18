import { useMemo, useState } from 'react';
import { Building2, Plus, Route as RouteIcon } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { LinkButton } from '@/components/Button';
import { Badge, EmptyState, List, ListRow } from '@/components/Card';
import { SearchInput, Switch } from '@/components/form';
import { useTables } from '@/data/hooks';
import { matchesQuery, plural } from '@/lib/text';
import { hasCoords } from '@/lib/geo';
import { todayISO, parseLocalDate } from '@/lib/dates';
import { ClinicDot } from './ClinicDot';
import { clinicAddress, clinicsSorted, hoursText, patientsOfClinic } from './selectors';

export function ClinicsList() {
  const tables = useTables();
  const [q, setQ] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const today = parseLocalDate(todayISO()).getDay();
  const rows = useMemo(
    () =>
      clinicsSorted(tables, showInactive)
        .filter((c) => matchesQuery(q, c.name, c.street, c.comuna, c.city, c.contactName, c.phone, c.email))
        .map((c) => ({ c, patients: patientsOfClinic(tables, c.id).length })),
    [tables, q, showInactive],
  );
  const total = tables.clinics.size;

  return (
    <>
      <PageHeader
        title="Clínicas"
        large
        actions={
          <LinkButton to="/clinicas/nueva" size="sm" icon={<Plus className="size-4" />}>
            Nueva
          </LinkButton>
        }
      />
      <Page>
        <LinkButton to="/ruta" variant="soft" block icon={<RouteIcon className="size-5" />}>
          Planificar el día y la ruta
        </LinkButton>
        {total > 0 && <SearchInput value={q} onChange={setQ} placeholder="Buscar clínica, comuna o contacto" />}
        {rows.length === 0 ? (
          <EmptyState
            icon={<Building2 className="size-6" />}
            title={q ? 'Sin resultados' : 'Aún no hay clínicas'}
            action={!q && <LinkButton to="/clinicas/nueva">Agregar clínica</LinkButton>}
          >
            {q ? 'Prueba con otra palabra.' : 'Agrega las clínicas donde atiendes, con su dirección y horario, para separar a tus pacientes y planificar tus recorridos.'}
          </EmptyState>
        ) : (
          <List>
            {rows.map(({ c, patients }) => (
              <ListRow
                key={c.id}
                to={`/clinicas/${c.id}`}
                leading={
                  <span className="flex size-10 items-center justify-center rounded-full bg-sand-100">
                    <ClinicDot clinic={c} size={16} />
                  </span>
                }
                title={c.name}
                subtitle={clinicAddress(c) || 'Sin dirección'}
                meta={
                  <>
                    <Badge tone="brand">{plural(patients, 'paciente')}</Badge>
                    {c.hours.length > 0 && <Badge>Hoy: {hoursText(c, today)}</Badge>}
                    {!hasCoords(c) && <Badge tone="warning">Sin ubicación</Badge>}
                    {!c.active && <Badge>No activa</Badge>}
                  </>
                }
              />
            ))}
          </List>
        )}
        {[...tables.clinics.values()].some((c) => !c.active) ? (
          <Switch checked={showInactive} onChange={setShowInactive} label="Mostrar clínicas donde ya no atiendo" />
        ) : null}
      </Page>
    </>
  );
}
