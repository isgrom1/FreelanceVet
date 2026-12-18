import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarPlus, Pencil, Stethoscope } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { Button, LinkButton, ActionLink } from '@/components/Button';
import { Badge, Card, EmptyState, KeyValue, List, ListRow, Section } from '@/components/Card';
import { ContactActions } from '@/components/ContactActions';
import { SearchInput, Segmented } from '@/components/form';
import { confirmDialog, toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { remove } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { CONSULT_KIND } from '@/data/labels';
import { formatDate, formatDateTime, todayISO } from '@/lib/dates';
import { hasCoords, wazePointHref } from '@/lib/geo';
import { matchesQuery, plural } from '@/lib/text';
import { formatPhone } from '@/lib/phone';
import { patientSubtitle } from '@/features/patients/selectors';
import { LazyMap } from '@/features/routes/LazyMap';
import { minToHm, hmToMin } from '@/features/routes/optimize';
import { clinicAddress, clinicColor, consultationsOfClinic, hoursText, patientsOfClinic, visitsOfClinic, VISIT_STATUS, VISIT_STATUS_TONE } from './selectors';
import { ClinicDot } from './ClinicDot';
import { MonthFeesCard } from './MonthFeesCard';

type Tab = 'patients' | 'consultations' | 'visits';

export function ClinicDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const tables = useTables();
  const clinic = id ? tables.clinics.get(id) : undefined;
  const [tab, setTab] = useState<Tab>('patients');
  const [q, setQ] = useState('');
  const [month, setMonth] = useState(todayISO().slice(0, 7));
  const patients = useMemo(() => (clinic ? patientsOfClinic(tables, clinic.id) : []), [tables, clinic]);
  const consultations = useMemo(() => (clinic ? consultationsOfClinic(tables, clinic.id) : []), [tables, clinic]);
  const visits = useMemo(() => (clinic ? visitsOfClinic(tables, clinic.id) : []), [tables, clinic]);

  if (!clinic) {
    return (
      <>
        <PageHeader title="Clínica" back="/clinicas" />
        <Page>
          <EmptyState title="No se encontró la clínica" />
        </Page>
      </>
    );
  }

  const shownPatients = patients.filter((p) => matchesQuery(q, p.name, p.breed, p.microchip, ...p.tutors.map((r) => tables.tutors.get(r.tutorId)?.fullName)));
  const del = async () => {
    const ok = await confirmDialog({
      title: '¿Eliminar esta clínica?',
      message: 'Solo se puede eliminar si no tiene pacientes, atenciones ni visitas asociadas. Si ya no atiendes ahí, mejor márcala como no activa.',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await remove('clinics', clinic.id);
      toast.success('Clínica eliminada');
      navigate('/clinicas', { replace: true });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };

  return (
    <>
      <PageHeader
        title={clinic.name}
        back="/clinicas"
        actions={
          <LinkButton to={`/clinicas/${clinic.id}/editar`} size="sm" variant="ghost" icon={<Pencil className="size-4" />}>
            Editar
          </LinkButton>
        }
      />
      <Page>
        <Card className="space-y-3">
          <div className="flex items-center gap-2">
            <ClinicDot clinic={clinic} size={14} />
            <h2 className="text-lg font-bold text-ink-900">{clinic.name}</h2>
            {!clinic.active && <Badge>No activa</Badge>}
          </div>
          <dl>
            <KeyValue label="Dirección" value={clinicAddress(clinic)} />
            <KeyValue label="Contacto" value={clinic.contactName} />
            <KeyValue label="Teléfono" value={clinic.phone && formatPhone(clinic.phone)} />
            <KeyValue label="Correo" value={clinic.email} />
            <KeyValue label="Horario" value={hoursText(clinic)} />
            <KeyValue label="Notas del horario" value={clinic.hoursNotes} />
            <KeyValue label="Notas" value={clinic.notes} />
          </dl>
          <ContactActions phone={clinic.phone} email={clinic.email} />
        </Card>

        <Section title="Ubicación">
          {hasCoords(clinic) ? (
            <div className="space-y-2">
              <LazyMap label={`Ubicación de ${clinic.name}`} points={[{ key: clinic.id, lat: clinic.lat, lng: clinic.lng, label: clinic.name, badge: '•', color: clinicColor(clinic) }]} path={false} />
              <div className="grid grid-cols-2 gap-2">
                <ActionLink href={`https://www.google.com/maps/dir/?api=1&destination=${clinic.lat},${clinic.lng}`}>Cómo llegar (Google)</ActionLink>
                <ActionLink href={wazePointHref(clinic)}>Waze</ActionLink>
              </div>
            </div>
          ) : (
            <Card>
              <p className="text-sm text-ink-600">Esta clínica aún no tiene ubicación. Agrégala en «Editar» para incluirla en el cálculo de rutas.</p>
            </Card>
          )}
        </Section>

        <div className="grid grid-cols-2 gap-2">
          <LinkButton to={`/consulta?clinica=${clinic.id}`} icon={<Stethoscope className="size-4" />}>
            Atender aquí
          </LinkButton>
          <LinkButton to={`/ruta/visita/nueva?clinica=${clinic.id}`} variant="secondary" icon={<CalendarPlus className="size-4" />}>
            Agendar visita
          </LinkButton>
        </div>

        <MonthFeesCard clinicId={clinic.id} month={month} onMonth={setMonth} />

        <Segmented
          name="Ver"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'patients', label: `Pacientes (${patients.length})` },
            { value: 'consultations', label: `Atenciones (${consultations.length})` },
            { value: 'visits', label: `Visitas (${visits.length})` },
          ]}
        />

        {tab === 'patients' &&
          (patients.length === 0 ? (
            <EmptyState title="Sin pacientes en esta clínica">Al crear o editar un paciente puedes marcar las clínicas donde se atiende. También aparecen aquí los que atendiste en esta clínica.</EmptyState>
          ) : (
            <>
              <SearchInput value={q} onChange={setQ} placeholder="Buscar paciente o tutor" />
              <List>
                {shownPatients.map((p) => (
                  <ListRow key={p.id} to={`/pacientes/${p.id}`} title={p.name} subtitle={patientSubtitle(tables, p)} trailing={tables.tutors.get(p.tutors[0]?.tutorId)?.fullName} />
                ))}
              </List>
            </>
          ))}

        {tab === 'consultations' &&
          (consultations.length === 0 ? (
            <EmptyState title="Sin atenciones registradas aquí" />
          ) : (
            <List>
              {consultations.map((c) => (
                <ListRow
                  key={c.id}
                  to={`/consultas/${c.id}`}
                  title={`${tables.patients.get(c.patientId)?.name ?? 'Paciente'} · ${c.reason.main || CONSULT_KIND[c.kind]}`}
                  subtitle={formatDateTime(c.startedAt)}
                  meta={c.status === 'draft' ? <Badge tone="warning">Borrador</Badge> : undefined}
                />
              ))}
            </List>
          ))}

        {tab === 'visits' &&
          (visits.length === 0 ? (
            <EmptyState title="Sin visitas registradas" action={<LinkButton to={`/ruta/visita/nueva?clinica=${clinic.id}`}>Agendar visita</LinkButton>} />
          ) : (
            <List>
              {visits.map((v) => {
                const start = hmToMin(v.start);
                return (
                  <ListRow
                    key={v.id}
                    to={`/ruta/visita/${v.id}`}
                    title={formatDate(v.date, 'long')}
                    subtitle={[start !== undefined ? `${minToHm(start)}–${minToHm(start + v.durationMin)}` : `${plural(v.durationMin, 'minuto')}`, v.notes].filter(Boolean).join(' · ')}
                    meta={<Badge tone={VISIT_STATUS_TONE[v.status]}>{VISIT_STATUS[v.status]}</Badge>}
                  />
                );
              })}
            </List>
          ))}

        <Button variant="ghost" className="text-red-700" onClick={del}>
          Eliminar clínica
        </Button>
      </Page>
    </>
  );
}
