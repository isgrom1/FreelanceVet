import { lazy, Suspense, type ComponentProps } from 'react';
import { Spinner } from '@/components/Card';
import { useOnline } from '@/lib/useOnline';
import { SERVICES } from '@/lib/identity';

const RouteMap = lazy(() => import('./RouteMap'));
export type { MapPoint } from './RouteMap';

/** Carga el mapa solo cuando se muestra (la librería del mapa no se descarga al abrir la app). */
export function LazyMap(props: ComponentProps<typeof RouteMap>) {
  const online = useOnline();
  if (!SERVICES.maps) {
    return <p className="rounded-2xl border border-sand-200 bg-white p-3 text-sm text-ink-500">El mapa no está activado en esta app. El orden y las distancias se calculan igual con las coordenadas que pegues.</p>;
  }
  return (
    <div className="space-y-1">
      <Suspense
        fallback={
          <div className="flex h-72 items-center justify-center rounded-2xl border border-sand-200 bg-white text-sm text-ink-500">
            <Spinner /> Cargando mapa…
          </div>
        }
      >
        <RouteMap {...props} />
      </Suspense>
      {!online && <p className="text-xs text-ink-500">Sin conexión: el mapa puede verse incompleto, pero el orden y las distancias se calculan igual.</p>}
    </div>
  );
}
