/**
 * Utilidades geográficas que funcionan en el dispositivo, sin servicios externos
 * (salvo `geocodeAddress`, que consulta Nominatim de OpenStreetMap solo con la dirección de una clínica o del domicilio).
 */
export interface LatLng {
  lat: number;
  lng: number;
}

export function hasCoords(p: { lat?: number; lng?: number } | undefined | null): p is LatLng {
  return !!p && typeof p.lat === 'number' && typeof p.lng === 'number' && Number.isFinite(p.lat) && Number.isFinite(p.lng);
}

/** Distancia en línea recta (km) entre dos puntos. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const valid = (lat: number, lng: number) => Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/**
 * Obtiene coordenadas desde un texto pegado: "-33.45, -70.66" o un enlace largo de Google Maps
 * (con "@lat,lng", "q=lat,lng", "ll=" o "!3dlat!4dlng"). Los enlaces cortos (maps.app.goo.gl) no traen coordenadas.
 */
export function parseCoordinates(text: string): LatLng | null {
  const t = decodeURIComponent(text.trim());
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|destination|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/,
  ];
  for (const re of patterns) {
    const m = t.match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (valid(lat, lng)) return { lat, lng };
    }
  }
  return null;
}

export interface GeocodeHit extends LatLng {
  label: string;
}

/** Busca una dirección en OpenStreetMap (Nominatim). Solo se envía el texto de la dirección. */
export async function geocodeAddress(query: string, signal?: AbortSignal): Promise<GeocodeHit[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=cl&accept-language=es&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`No se pudo buscar la dirección (${res.status}).`);
  const rows = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  return rows
    .map((r) => ({ lat: Number(r.lat), lng: Number(r.lon), label: r.display_name }))
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

/** Enlace a Google Maps con la ruta completa en el orden dado (Google calcula el tráfico real). */
export function googleRouteHref(origin: LatLng | null, stops: LatLng[], destination: LatLng | null): string {
  const fmt = (p: LatLng) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
  const all = [...stops];
  const dest = destination ?? all.pop();
  const params = new URLSearchParams({ api: '1', travelmode: 'driving' });
  if (origin) params.set('origin', fmt(origin));
  if (dest) params.set('destination', fmt(dest));
  if (all.length) params.set('waypoints', all.map(fmt).join('|'));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function wazePointHref(p: LatLng): string {
  return `https://waze.com/ul?ll=${p.lat.toFixed(6)},${p.lng.toFixed(6)}&navigate=yes`;
}
