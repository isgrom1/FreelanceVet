import { Link } from 'react-router-dom';
import { Card, Section } from '@/components/Card';
import { Field, TextInput } from '@/components/form';
import { useTables } from '@/data/hooks';
import { formatCLP } from '@/lib/numbers';
import { formatDate } from '@/lib/dates';
import { plural } from '@/lib/text';
import { clinicMonthFees } from './fees';

/** Lo que corresponde cobrar a la clínica en un mes, según las atenciones finalizadas. */
export function MonthFeesCard({ clinicId, month, onMonth }: { clinicId: string; month: string; onMonth: (m: string) => void }) {
  const tables = useTables();
  const clinic = tables.clinics.get(clinicId);
  if (!clinic) return null;
  const f = clinicMonthFees(tables, clinic, month);
  const pct = (f.rate * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 });
  return (
    <Section title="Cobro del mes">
      <Card className="space-y-3">
        <Field label="Mes">
          <TextInput type="month" value={month} onChange={(e) => e.target.value && onMonth(e.target.value)} />
        </Field>
        <p className="text-[15px] text-ink-800">
          <strong>{plural(f.finals.length, 'atención finalizada', 'atenciones finalizadas')}</strong>
          {f.drafts.length > 0 && <span className="text-amber-800"> · {plural(f.drafts.length, 'consulta en borrador', 'consultas en borrador')} (no se suman hasta finalizarlas)</span>}
        </p>
        {f.fee === undefined ? (
          <p className="text-sm text-ink-600">
            Indica el monto por atención en{' '}
            <Link to={`/clinicas/${clinic.id}/editar`} className="font-semibold text-brand-700 underline">
              Editar clínica
            </Link>{' '}
            para calcular el total.
          </p>
        ) : (
          <dl className="space-y-1 text-[15px]" data-testid="month-fees">
            <div className="flex justify-between">
              <dt className="text-ink-600">
                Bruto ({f.finals.length} × {formatCLP(f.fee)})
              </dt>
              <dd className="font-bold tabular">{formatCLP(f.gross)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-ink-600">Retención boleta ({pct} %)</dt>
              <dd className="tabular">−{formatCLP(f.retention)}</dd>
            </div>
            <div className="flex justify-between border-t border-sand-200 pt-1">
              <dt className="text-ink-800">Líquido a recibir</dt>
              <dd className="font-bold tabular">{formatCLP(f.net)}</dd>
            </div>
          </dl>
        )}
        {f.finals.length > 0 && (
          <details className="text-sm text-ink-700">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand-700">Ver detalle de las atenciones</summary>
            <ul className="space-y-1">
              {f.finals.map((c) => (
                <li key={c.id}>
                  <Link to={`/consultas/${c.id}`} className="underline">
                    {formatDate(c.startedAt)} · {tables.patients.get(c.patientId)?.name ?? 'Paciente'}
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-xs text-ink-500">La boleta se emite en el sitio del SII por el monto bruto; la clínica retiene el porcentaje indicado.</p>
      </Card>
    </Section>
  );
}
