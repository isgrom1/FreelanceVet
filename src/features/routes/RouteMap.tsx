import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { LatLng } from '@/lib/geo';

/**
 * Mapa interactivo de OpenStreetMap (los mosaicos del mapa se descargan de tile.openstreetmap.org;
 * no se envía ningún dato de pacientes). Los puntos se dibujan numerados y unidos en el orden indicado.
 */
export interface MapPoint extends LatLng {
  key: string;
  label: string;
  /** Texto dentro del marcador (número de la visita, o «🏠» para el domicilio). */
  badge: string;
  color?: string;
}

const SANTIAGO: LatLng = { lat: -33.45, lng: -70.65 };

function markerIcon(p: MapPoint) {
  const color = p.color ?? '#1f5f57';
  return L.divIcon({
    className: 'route-marker',
    html: `<span style="background:${color}">${p.badge.replace(/[<>&]/g, '')}</span>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  });
}

export default function RouteMap({
  points,
  path = true,
  onPick,
  className,
  label = 'Mapa',
}: {
  points: MapPoint[];
  /** Une los puntos con una línea en el orden dado. */
  path?: boolean;
  /** Si se indica, tocar el mapa elige un punto (para ubicar una clínica o el domicilio). */
  onPick?: (p: LatLng) => void;
  className?: string;
  label?: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    if (!el.current) return;
    // Sin animaciones: evitan errores si el mapa se cierra a mitad de un zoom y ahorran batería.
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, zoomAnimation: false, fadeAnimation: false, markerZoomAnimation: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    m.setView([SANTIAGO.lat, SANTIAGO.lng], 11, { animate: false });
    m.on('click', (e: L.LeafletMouseEvent) => pickRef.current?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => {
      if (map.current === m) m.invalidateSize({ animate: false });
    });
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      map.current = null;
      m.remove();
    };
  }, []);

  const sig = JSON.stringify(points.map((p) => [p.key, p.lat, p.lng, p.badge, p.color])) + String(path);
  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    m.invalidateSize({ animate: false });
    for (const p of points) L.marker([p.lat, p.lng], { icon: markerIcon(p), title: p.label, alt: p.label }).bindTooltip(p.label).addTo(g);
    if (path && points.length > 1) {
      L.polyline(
        points.map((p) => [p.lat, p.lng] as [number, number]),
        { color: '#1f5f57', weight: 4, opacity: 0.75, dashArray: '8 6' },
      ).addTo(g);
    }
    if (points.length === 1) m.setView([points[0].lat, points[0].lng], 15, { animate: false });
    else if (points.length > 1) m.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [36, 36], animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return <div ref={el} role="region" aria-label={label} className={className ?? 'h-72 w-full overflow-hidden rounded-2xl border border-sand-200'} />;
}
