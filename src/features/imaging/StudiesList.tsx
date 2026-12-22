import { useState } from 'react';
import { ScanLine } from 'lucide-react';
import { PageHeader, Page } from '@/components/layout';
import { EmptyState, List, Section } from '@/components/Card';
import { TextInput } from '@/components/form';
import { useTables } from '@/data/hooks';
import type { ImagingStudy } from '@/data/schema';
import { cn } from '@/lib/cn';
import { WORK_STATE_LABEL, allStudies, isPending, matchesSearch, workState, workbenchCounts, workbenchOrder, type WorkState } from './imaging';
import { StudyRow } from './ImagingSection';

type Filter = 'pending' | 'all' | WorkState;
const FILTERS: Filter[] = ['pending', 'all', 'requested', 'in_progress', 'delivered', 'rejected', 'cancelled'];
const filterLabel = (f: Filter) => (f === 'pending' ? 'Pendientes' : f === 'all' ? 'Todos' : WORK_STATE_LABEL[f]);
const matchFilter = (s: ImagingStudy, f: Filter) => (f === 'all' ? true : f === 'pending' ? isPending(s) : workState(s) === f);

/** Más › Estudios de imagen: mesa de trabajo con pendientes, prioridades, plazos y búsqueda. */
export function StudiesList() {
  const tables = useTables();
  const [filter, setFilter] = useState<Filter>('pending');
  const [q, setQ] = useState('');
  const all = allStudies(tables).sort(workbenchOrder);
  const c = workbenchCounts(all);
  const list = all.filter((s) => matchFilter(s, filter) && matchesSearch(tables, s, q));

  return (
    <>
      <PageHeader title="Estudios de imagen" back="/mas" />
      <Page>
        <div className="grid grid-cols-2 gap-3" role="group" aria-label="Mesa de trabajo">
          <div className="card p-4">
            <p className="text-xs text-ink-500">Pendientes</p>
            <p className="text-2xl font-bold text-ink-900">{c.pending}</p>
            <p className="text-xs text-ink-600">{c.prioritized === 1 ? '1 con prioridad' : `${c.prioritized} con prioridad`}</p>
          </div>
          <div className="card p-4">
            <p className="text-xs text-ink-500">Hoy</p>
            <p className="text-2xl font-bold text-ink-900">{c.deliveredToday}</p>
            <p className="text-xs text-ink-600">{c.deliveredToday === 1 ? 'informe entregado' : 'informes entregados'}</p>
          </div>
          {c.overdue > 0 && (
            <p className="col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">
              {c.overdue === 1 ? '1 estudio atrasado' : `${c.overdue} estudios atrasados`} según su plazo de entrega.
            </p>
          )}
        </div>

        <TextInput aria-label="Buscar estudios" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paciente, tutor, clínica, quien deriva o folio" />

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtro de estudios">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn('min-h-9 rounded-xl border px-3 text-sm font-semibold', filter === f ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-sand-300 bg-white text-ink-700')}
            >
              {filterLabel(f)} ({all.filter((s) => matchFilter(s, f)).length})
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <EmptyState icon={<ScanLine className="size-8" />} title={q.trim() ? 'Sin resultados' : filter === 'pending' ? 'No hay estudios pendientes' : 'No hay estudios aquí'}>
            {q.trim() ? 'Prueba con otro nombre o folio.' : 'Para crear uno, abre la ficha del paciente y toca «Nuevo estudio».'}
          </EmptyState>
        ) : (
          <Section>
            <List>
              {list.map((st) => (
                <StudyRow key={st.id} st={st} tables={tables} showPatient />
              ))}
            </List>
          </Section>
        )}
      </Page>
    </>
  );
}
