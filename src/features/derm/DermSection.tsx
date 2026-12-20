import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/Button';
import { Card, List, ListRow, Section } from '@/components/Card';
import { toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { friendlyError } from '@/data/errors';
import { formatDate, todayISO } from '@/lib/dates';
import { LabChart } from '@/features/exams/LabChart';
import { createDermExam, dermExamsOf, dermSummary, pruritusSeries, scaleSeries, zonesSeries } from './derm';

/** Dermatología en la ficha: controles, y la evolución de la picazón, las zonas y las escalas aplicadas. */
export function DermSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const navigate = useNavigate();
  const exams = dermExamsOf(tables, patientId);
  const [busy, setBusy] = useState(false);
  const pruritus = pruritusSeries(exams);
  const zones = zonesSeries(exams);
  const scales = scaleSeries(exams).filter((s) => s.points.length >= 2);

  const create = async () => {
    setBusy(true);
    try {
      const ex = await createDermExam(patientId, todayISO());
      navigate(`/dermatologia/${ex.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <Section
      title="Dermatología"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={create} loading={busy}>
          Nuevo control
        </Button>
      }
    >
      {exams.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin controles dermatológicos.</p>
      ) : (
        <>
          <List>
            {exams.slice(0, 8).map((e) => (
              <ListRow key={e.id} to={`/dermatologia/${e.id}`} title={`Control del ${formatDate(e.date)}`} subtitle={dermSummary(e)} />
            ))}
          </List>
          {pruritus.length >= 2 && (
            <Card className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">Picazón según el tutor (0 a 10)</p>
              <LabChart points={pruritus} unit="/10" digits={0} label="Picazón según el tutor" />
            </Card>
          )}
          {zones.length >= 2 && (
            <Card className="mt-3">
              <p className="text-sm font-semibold text-ink-800">Zonas afectadas</p>
              <p className="mb-1 text-xs text-ink-500">Suma de las intensidades marcadas (leve 1, moderada 2, severa 3). No es una escala publicada.</p>
              <LabChart points={zones} unit="puntos" digits={0} label="Zonas afectadas" />
            </Card>
          )}
          {scales.map((s) => (
            <Card key={s.name} className="mt-3">
              <p className="mb-1 text-sm font-semibold text-ink-800">{s.name}</p>
              <LabChart points={s.points} unit="puntos" digits={1} label={s.name} />
            </Card>
          ))}
        </>
      )}
    </Section>
  );
}
