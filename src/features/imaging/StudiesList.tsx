import { useState } from 'react';
import { PageHeader, Page } from '@/components/layout';
import { EmptyState, List, Section } from '@/components/Card';
import { Segmented } from '@/components/form';
import { useTables } from '@/data/hooks';
import { ScanLine } from 'lucide-react';
import { allStudies } from './imaging';
import { StudyRow } from './ImagingSection';

/** Más › Estudios de imagen: todos los estudios, con los borradores pendientes de informar. */
export function StudiesList() {
  const tables = useTables();
  const [filter, setFilter] = useState<'all' | 'draft'>('all');
  const all = allStudies(tables);
  const drafts = all.filter((s) => s.status === 'draft');
  const list = filter === 'draft' ? drafts : all;
  return (
    <>
      <PageHeader title="Estudios de imagen" back="/mas" />
      <Page>
        <Segmented
          name="Filtro de estudios"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `Todos (${all.length})` },
            { value: 'draft', label: `Por informar (${drafts.length})` },
          ]}
        />
        {list.length === 0 ? (
          <EmptyState icon={<ScanLine className="size-8" />} title={filter === 'draft' ? 'No hay informes pendientes' : 'Aún no hay estudios'}>
            Para crear uno, abre la ficha del paciente y toca «Nuevo estudio».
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
