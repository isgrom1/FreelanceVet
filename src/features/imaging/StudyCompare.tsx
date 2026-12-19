import { useParams } from 'react-router-dom';
import { PageHeader, Page } from '@/components/layout';
import { Card, EmptyState, Section } from '@/components/Card';
import { useTables } from '@/data/hooks';
import type { ImagingStudy } from '@/data/schema';
import { formatDate } from '@/lib/dates';
import { formatDecimal } from '@/lib/numbers';
import { AttachmentGrid } from '@/features/attachments/AttachmentViews';
import { previousStudy, studyAttachments } from './imaging';
import { measureSlots, studyTitle } from './templates';

/** Diferencia entre dos medidas, sin interpretarla (la app no dice si es normal o no). */
export function measureDelta(current: number, prev: number): string {
  const d = current - prev;
  const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
  const pct = prev !== 0 ? ` (${sign}${formatDecimal(Math.abs((d / prev) * 100), 0)} %)` : '';
  return `${sign}${formatDecimal(Math.abs(d), 2)}${pct}`;
}

function Col({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-500">{title}</p>
      {children}
    </div>
  );
}

/** Estudio actual comparado con el anterior del mismo tipo, lado a lado. */
export function StudyCompare() {
  const { id = '' } = useParams();
  const tables = useTables();
  const st = tables.imagingStudies.get(id);
  const prev = st ? previousStudy(tables, st) : undefined;
  if (!st || !prev) {
    return (
      <>
        <PageHeader title="Comparar estudios" back={st ? `/estudios/${st.id}` : '/estudios'} />
        <Page>
          <EmptyState title="No hay un estudio anterior del mismo tipo para comparar" />
        </Page>
      </>
    );
  }
  const patient = tables.patients.get(st.patientId);
  const a = `Anterior · ${formatDate(prev.date)}`;
  const b = `Actual · ${formatDate(st.date)}`;
  const keys = [...new Set([...measureSlots(prev), ...measureSlots(st)].map((d) => d.key))];
  const defOf = (k: string) => measureSlots(st).find((d) => d.key === k) ?? measureSlots(prev).find((d) => d.key === k)!;
  const val = (x: ImagingStudy, k: string) => x.measurements.find((m) => m.key === k);
  const rows = keys.filter((k) => val(st, k) || val(prev, k));
  const sectionKeys = [...new Set([...prev.sections, ...st.sections].map((x) => x.key))];
  const sectionTitle = (k: string) => (st.sections.find((x) => x.key === k) ?? prev.sections.find((x) => x.key === k))!.title;
  const findings = (x: ImagingStudy, k: string) => x.sections.find((s) => s.key === k)?.findings?.trim();

  return (
    <>
      <PageHeader title={`Comparar ${studyTitle(st).toLowerCase()}`} subtitle={patient?.name} back={`/estudios/${st.id}`} />
      <Page>
        {rows.length > 0 && (
          <Section title="Medidas">
            <Card padded={false} className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-ink-500">
                    <th className="px-3 py-2 font-semibold">Medida</th>
                    <th className="px-2 py-2 text-right font-semibold">{formatDate(prev.date)}</th>
                    <th className="px-2 py-2 text-right font-semibold">{formatDate(st.date)}</th>
                    <th className="px-3 py-2 text-right font-semibold">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((k) => {
                    const d = defOf(k);
                    const p = val(prev, k);
                    const c = val(st, k);
                    return (
                      <tr key={k} className="border-t border-sand-200">
                        <td className="px-3 py-2 text-ink-800">
                          {d.label}
                          {d.unit && <span className="text-ink-500"> ({d.unit})</span>}
                        </td>
                        <td className="px-2 py-2 text-right tabular">{p ? formatDecimal(p.value, 3) : '—'}</td>
                        <td className="px-2 py-2 text-right font-semibold tabular">{c ? formatDecimal(c.value, 3) : '—'}</td>
                        <td className="px-3 py-2 text-right tabular text-ink-600">{p && c ? measureDelta(c.value, p.value) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </Section>
        )}

        <Section title="Hallazgos">
          {sectionKeys
            .filter((k) => findings(prev, k) || findings(st, k))
            .map((k) => (
              <Card key={k} className="mb-3">
                <p className="mb-2 font-semibold text-ink-900">{sectionTitle(k)}</p>
                <div className="grid grid-cols-2 gap-3 text-[15px] text-ink-700">
                  <Col title={a}>
                    <p className="whitespace-pre-line">{findings(prev, k) || '—'}</p>
                  </Col>
                  <Col title={b}>
                    <p className="whitespace-pre-line">{findings(st, k) || '—'}</p>
                  </Col>
                </div>
              </Card>
            ))}
        </Section>

        <Section title="Conclusión">
          <Card className="grid grid-cols-2 gap-3 text-[15px] text-ink-700">
            <Col title={a}>
              <p className="whitespace-pre-line">{prev.conclusion || '—'}</p>
            </Col>
            <Col title={b}>
              <p className="whitespace-pre-line">{st.conclusion || '—'}</p>
            </Col>
          </Card>
        </Section>

        <Section title="Imágenes">
          <Card className="grid grid-cols-2 gap-3">
            <Col title={a}>
              <AttachmentGrid items={studyAttachments(tables, prev.id)} emptyText="Sin imágenes." />
            </Col>
            <Col title={b}>
              <AttachmentGrid items={studyAttachments(tables, st.id)} emptyText="Sin imágenes." />
            </Col>
          </Card>
        </Section>
      </Page>
    </>
  );
}
