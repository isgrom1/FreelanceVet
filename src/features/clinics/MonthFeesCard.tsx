import { Link } from 'react-router-dom';
import { Card, Section } from '@/components/Card';
import { Field, Select, TextInput } from '@/components/form';
import { toast } from '@/components/overlay';
import { update } from '@/data/repo';
import { friendlyError } from '@/data/errors';
import { useTables } from '@/data/hooks';
import { formatCLP } from '@/lib/numbers';
import { formatDate } from '@/lib/dates';
import { plural } from '@/lib/text';
import { clinicMonthFees } from './fees';
import { rateFor, ratesOf } from './rates';
import { studyTitle } from '@/features/imaging/templates';

/** Lo que corresponde cobrar a la clínica en un mes, según las atenciones finalizadas. */
export function MonthFeesCard({ clinicId, month, onMonth }: { clinicId: string; month: string; onMonth: (m: string) => void }) {
  const tables = useTables();
  const clinic = tables.clinics.get(clinicId);
  if (!clinic) return null;
  const f = clinicMonthFees(tables, clinic, month);
  const pct = (f.rate * 100).toLocaleString('es-CL', { maximumFractionDigits: 2 });
  const rates = ratesOf(clinic);
  const multi = rates.length > 1;
  const changeRate = async (consultationId: string, rateId: string, table: 'consultations' | 'imagingStudies' | 'anesthesiaRecords' = 'consultations') => {
    try {
      await update(table, consultationId, { clinicRateId: rateId }, { summary: table === 'consultations' ? 'Monto de la clínica de la atención' : table === 'imagingStudies' ? 'Monto de la clínica del estudio' : 'Monto de la clínica de la anestesia' });
    } catch (e) {
      toast.error(friendlyError(e));
    }
  };
  return (
    <Section title="Cobro del mes">
      <Card className="space-y-3">
        <Field label="Mes">
          <TextInput type="month" value={month} onChange={(e) => e.target.value && onMonth(e.target.value)} />
        </Field>
        <p className="text-[15px] text-ink-800">
          <strong>{plural(f.finals.length, 'atención finalizada', 'atenciones finalizadas')}</strong>
          {f.studies.length > 0 && <strong> · {plural(f.studies.length, 'estudio informado', 'estudios informados')}</strong>}
          {f.anesthesias.length > 0 && <strong> · {plural(f.anesthesias.length, 'anestesia', 'anestesias')}</strong>}
          {f.drafts.length > 0 && <span className="text-amber-800"> · {plural(f.drafts.length, 'consulta en borrador', 'consultas en borrador')} (no se suman hasta finalizarlas)</span>}
          {f.draftStudies.length > 0 && <span className="text-amber-800"> · {plural(f.draftStudies.length, 'estudio en borrador', 'estudios en borrador')} (no se suman hasta finalizar el informe)</span>}
          {f.openAnesthesias.length > 0 && <span className="text-amber-800"> · {plural(f.openAnesthesias.length, 'anestesia sin finalizar', 'anestesias sin finalizar')} (no se suman hasta finalizar la ficha)</span>}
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
            {multi ? (
              <>
                {f.byRate.map((r) => (
                  <div key={r.id} className="flex justify-between">
                    <dt className="text-ink-600">
                      {r.name} ({r.count} × {formatCLP(r.amountCLP)})
                    </dt>
                    <dd className="tabular">{formatCLP(r.subtotal)}</dd>
                  </div>
                ))}
                <div className="flex justify-between">
                  <dt className="text-ink-600">Bruto</dt>
                  <dd className="font-bold tabular">{formatCLP(f.gross)}</dd>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <dt className="text-ink-600">
                  Bruto ({f.count} × {formatCLP(f.fee)})
                </dt>
                <dd className="font-bold tabular">{formatCLP(f.gross)}</dd>
              </div>
            )}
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
                <li key={c.id} className={multi ? 'flex flex-wrap items-center justify-between gap-2 py-1' : undefined}>
                  <Link to={`/consultas/${c.id}`} className="underline">
                    {formatDate(c.startedAt)} · {tables.patients.get(c.patientId)?.name ?? 'Paciente'}
                  </Link>
                  {multi && (
                    <Select
                      aria-label={`Monto de la atención del ${formatDate(c.startedAt)} de ${tables.patients.get(c.patientId)?.name ?? 'paciente'}`}
                      className="w-auto max-w-full"
                      value={rateFor(clinic, c)?.id ?? ''}
                      onChange={(e) => void changeRate(c.id, e.target.value)}
                    >
                      {rates.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {formatCLP(r.amountCLP)}
                        </option>
                      ))}
                    </Select>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {f.studies.length > 0 && (
          <details className="text-sm text-ink-700">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand-700">Ver detalle de los estudios</summary>
            <ul className="space-y-1">
              {f.studies.map((st) => (
                <li key={st.id} className={multi ? 'flex flex-wrap items-center justify-between gap-2 py-1' : undefined}>
                  <Link to={`/estudios/${st.id}`} className="underline">
                    {formatDate(st.date)} · {studyTitle(st)} · {tables.patients.get(st.patientId)?.name ?? 'Paciente'}
                  </Link>
                  {multi && (
                    <Select
                      aria-label={`Monto del estudio del ${formatDate(st.date)} de ${tables.patients.get(st.patientId)?.name ?? 'paciente'}`}
                      className="w-auto max-w-full"
                      value={rateFor(clinic, st)?.id ?? ''}
                      onChange={(e) => void changeRate(st.id, e.target.value, 'imagingStudies')}
                    >
                      {rates.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {formatCLP(r.amountCLP)}
                        </option>
                      ))}
                    </Select>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {f.anesthesias.length > 0 && (
          <details className="text-sm text-ink-700">
            <summary className="min-h-11 cursor-pointer py-2 font-semibold text-brand-700">Ver detalle de las anestesias</summary>
            <ul className="space-y-1">
              {f.anesthesias.map((st) => (
                <li key={st.id} className={multi ? 'flex flex-wrap items-center justify-between gap-2 py-1' : undefined}>
                  <Link to={`/anestesias/${st.id}`} className="underline">
                    {formatDate(st.date)} · {st.procedure || 'Anestesia'} · {tables.patients.get(st.patientId)?.name ?? 'Paciente'}
                  </Link>
                  {multi && (
                    <Select
                      aria-label={`Monto de la anestesia del ${formatDate(st.date)} de ${tables.patients.get(st.patientId)?.name ?? 'paciente'}`}
                      className="w-auto max-w-full"
                      value={rateFor(clinic, st)?.id ?? ''}
                      onChange={(e) => void changeRate(st.id, e.target.value, 'anesthesiaRecords')}
                    >
                      {rates.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {formatCLP(r.amountCLP)}
                        </option>
                      ))}
                    </Select>
                  )}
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
