import { useState } from 'react';
import { MapPin, Search, X } from 'lucide-react';
import { Button } from '@/components/Button';
import { Field, TextInput } from '@/components/form';
import { toast } from '@/components/overlay';
import { geocodeAddress, hasCoords, parseCoordinates, type GeocodeHit, type LatLng } from '@/lib/geo';
import { LazyMap } from './LazyMap';
import { SERVICES } from '@/lib/identity';

/**
 * Elegir la ubicación de una clínica o del domicilio: buscando la dirección en OpenStreetMap,
 * pegando coordenadas o un enlace de Google Maps, o tocando el mapa.
 */
export function LocationPicker({
  value,
  onChange,
  addressQuery,
  label,
  color,
}: {
  value: LatLng | undefined;
  onChange: (v: LatLng | undefined) => void;
  addressQuery: string;
  label: string;
  color?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<GeocodeHit[] | null>(null);
  const [paste, setPaste] = useState('');

  const search = async () => {
    if (!addressQuery.trim()) {
      toast.error('Escribe primero la dirección.');
      return;
    }
    setBusy(true);
    try {
      const res = await geocodeAddress(`${addressQuery}, Chile`);
      setHits(res);
      if (res.length === 1) {
        onChange({ lat: res[0].lat, lng: res[0].lng });
        setHits(null);
        toast.success('Ubicación encontrada. Revísala en el mapa.');
      } else if (!res.length) toast.error('No se encontró. Prueba tocando el mapa o pegando un enlace de Google Maps.');
    } catch {
      toast.error('No se pudo buscar (¿sin conexión?). Puedes tocar el mapa o pegar un enlace de Google Maps.');
    } finally {
      setBusy(false);
    }
  };

  const applyPaste = (text: string) => {
    setPaste(text);
    const p = parseCoordinates(text);
    if (p) {
      onChange(p);
      setPaste('');
      toast.success('Ubicación tomada del enlace.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {SERVICES.maps && (
          <Button variant="soft" size="sm" onClick={search} loading={busy} icon={<Search className="size-4" />}>
            Buscar la dirección en el mapa
          </Button>
        )}
        {hasCoords(value) && (
          <Button variant="ghost" size="sm" onClick={() => onChange(undefined)} icon={<X className="size-4" />}>
            Quitar ubicación
          </Button>
        )}
      </div>
      {hits && hits.length > 1 && (
        <div className="card divide-y divide-sand-200" role="listbox" aria-label="Resultados de la búsqueda">
          {hits.map((h) => (
            <button
              key={`${h.lat},${h.lng}`}
              type="button"
              role="option"
              aria-selected={false}
              className="flex min-h-11 w-full items-start gap-2 px-3 py-2 text-left text-sm active:bg-sand-100"
              onClick={() => {
                onChange({ lat: h.lat, lng: h.lng });
                setHits(null);
              }}
            >
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
              {h.label}
            </button>
          ))}
        </div>
      )}
      <LazyMap
        label={`Mapa para ubicar: ${label}`}
        points={hasCoords(value) ? [{ key: 'p', lat: value.lat, lng: value.lng, label, badge: '•', color }] : []}
        path={false}
        onPick={(p) => onChange(p)}
      />
      <p className="text-sm text-ink-500">
        {hasCoords(value)
          ? `Ubicación guardada (${value.lat.toFixed(5)}, ${value.lng.toFixed(5)}). Toca el mapa para corregirla.`
          : 'Sin ubicación: toca el mapa en el lugar exacto, busca la dirección o pega un enlace de Google Maps.'}
      </p>
      <Field label="Pegar coordenadas o enlace de Google Maps" hint="En Google Maps: mantén presionado el lugar y copia las coordenadas que aparecen arriba.">
        <TextInput value={paste} onChange={(e) => applyPaste(e.target.value)} placeholder="-33.4372, -70.6506" inputMode="text" />
      </Field>
    </div>
  );
}
