import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { Button } from '@/components/Button';
import { List, ListRow, Section } from '@/components/Card';
import { toast } from '@/components/overlay';
import { useTables } from '@/data/hooks';
import { friendlyError } from '@/data/errors';
import { formatDate, todayISO } from '@/lib/dates';
import { chartSummary, createDentalChart, dentalChartsOf } from './dental';

/** Odontología en la ficha: odontogramas del paciente. */
export function DentalSection({ patientId }: { patientId: string }) {
  const tables = useTables();
  const navigate = useNavigate();
  const charts = dentalChartsOf(tables, patientId);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    try {
      const c = await createDentalChart(tables, patientId, todayISO());
      navigate(`/odontologia/${c.id}`);
    } catch (e) {
      toast.error(friendlyError(e));
      setBusy(false);
    }
  };
  return (
    <Section
      title="Odontología"
      action={
        <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={create} loading={busy}>
          Nuevo odontograma
        </Button>
      }
    >
      {charts.length === 0 ? (
        <p className="px-1 text-sm text-ink-500">Sin odontogramas.</p>
      ) : (
        <List>
          {charts.slice(0, 8).map((c) => (
            <ListRow key={c.id} to={`/odontologia/${c.id}`} title={`Odontograma del ${formatDate(c.date)}`} subtitle={chartSummary(c)} />
          ))}
        </List>
      )}
    </Section>
  );
}
