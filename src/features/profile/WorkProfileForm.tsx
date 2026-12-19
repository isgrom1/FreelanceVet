import type { ReactNode } from 'react';
import { Building2, Car, Check, Stethoscope, Microscope, Shuffle } from 'lucide-react';
import { Checkbox } from '@/components/form';
import { Notice } from '@/components/Card';
import type { WorkProfile } from '@/data/schema';
import { cn } from '@/lib/cn';
import { SPECIALTIES } from './profile';

type Place = 'home' | 'clinics' | 'both';
const placeOf = (p: WorkProfile): Place => (p.homeVisits && p.clinics ? 'both' : p.clinics ? 'clinics' : 'home');
const fromPlace = (pl: Place) => ({ homeVisits: pl !== 'clinics', clinics: pl !== 'home' });

/** Tarjeta grande para tocar (opción única). */
function Choice({ checked, onSelect, icon, title, children }: { checked: boolean; onSelect: () => void; icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={cn(
        'flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 bg-white p-3 text-left transition-colors',
        checked ? 'border-brand-600 bg-brand-50' : 'border-sand-200 active:bg-sand-50',
      )}
    >
      <span className={cn('grid size-10 shrink-0 place-items-center rounded-xl', checked ? 'bg-brand-700 text-white' : 'bg-sand-100 text-ink-600')}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] font-semibold text-ink-900">{title}</span>
        {children && <span className="block text-sm text-ink-500">{children}</span>}
      </span>
      {checked && <Check className="size-5 shrink-0 text-brand-700" aria-hidden />}
    </button>
  );
}

/**
 * Formulario del perfil de trabajo: primero medicina general o especialidad; después dónde atiende.
 * El lugar no queda fijado por la especialidad: hay especialistas que también van a domicilio.
 */
export function WorkProfileForm({ value, onChange }: { value: WorkProfile; onChange: (p: WorkProfile) => void }) {
  const kind = value.kind ?? (value.specialties.length ? 'specialist' : 'general');
  const place = placeOf(value);
  const setKind = (k: 'general' | 'specialist') => {
    if (k === kind) return;
    // Sugerencia inicial del lugar (se puede cambiar abajo).
    const suggested: Place = k === 'general' ? 'home' : 'clinics';
    onChange({ ...value, kind: k, specialties: k === 'general' ? [] : value.specialties, ...fromPlace(suggested) });
  };
  const toggleSpecialty = (id: string, on: boolean) =>
    onChange({ ...value, kind: 'specialist', specialties: on ? [...new Set([...value.specialties, id])] : value.specialties.filter((x) => x !== id) });

  return (
    <div className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="mb-2 px-1 text-lg font-bold text-ink-900">¿Cómo trabajas?</legend>
        <div role="radiogroup" aria-label="Cómo trabajas" className="space-y-2">
          <Choice checked={kind === 'general'} onSelect={() => setKind('general')} icon={<Stethoscope className="size-5" />} title="Medicina general">
            Atención general; habitualmente a domicilio.
          </Choice>
          <Choice checked={kind === 'specialist'} onSelect={() => setKind('specialist')} icon={<Microscope className="size-5" />} title="Especialidad">
            Nefrología, anestesia, dermatología, cardiología…
          </Choice>
        </div>
        {kind === 'specialist' && (
          <div className="card mt-2 space-y-1 p-3">
            <p className="text-sm font-semibold text-ink-700">Tu especialidad (puedes marcar más de una)</p>
            {SPECIALTIES.map((s) => (
              <Checkbox key={s.id} checked={value.specialties.includes(s.id)} onChange={(v) => toggleSpecialty(s.id, v)} label={s.label} description={s.tools} />
            ))}
          </div>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="mb-2 px-1 text-lg font-bold text-ink-900">¿Dónde atiendes?</legend>
        <p className="px-1 text-sm text-ink-500">Hay especialistas que también van a domicilio: elige lo que corresponda a tu caso.</p>
        <div role="radiogroup" aria-label="Dónde atiendes" className="space-y-2">
          <Choice checked={place === 'home'} onSelect={() => onChange({ ...value, ...fromPlace('home') })} icon={<Car className="size-5" />} title="A domicilio">
            Visitas con dirección del tutor y tiempos de traslado.
          </Choice>
          <Choice checked={place === 'clinics'} onSelect={() => onChange({ ...value, ...fromPlace('clinics') })} icon={<Building2 className="size-5" />} title="En clínicas">
            Una o varias clínicas, con el monto que te paga cada una.
          </Choice>
          <Choice checked={place === 'both'} onSelect={() => onChange({ ...value, ...fromPlace('both') })} icon={<Shuffle className="size-5" />} title="En ambas">
            Cada cita indica si es en una clínica o a domicilio.
          </Choice>
        </div>
      </fieldset>

      <Notice tone="neutral">Puedes cambiar esto cuando quieras en Más › Mi forma de trabajar. Cambiarlo no borra ningún dato: solo muestra u oculta herramientas.</Notice>
    </div>
  );
}
