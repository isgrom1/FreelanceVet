import { lazy, Suspense, type ComponentProps } from 'react';
import { Spinner } from '@/components/Card';
import { useOnline } from '@/lib/useOnline';

const RouteMap = lazy(() => import('./RouteMap'));
export type { MapPoint } from './RouteMap';

/** Carga el mapa solo cuando se muestra (la librería del mapa no se descarga al abrir la app). */
export function LazyMap(props: ComponentProps<typeof RouteMap>) {
  const online = useOnline();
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
