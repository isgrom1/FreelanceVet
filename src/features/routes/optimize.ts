import { haversineKm, hasCoords, type LatLng } from '@/lib/geo';

/**
 * Planificación del día en el dispositivo: orden de visitas, distancias y horarios estimados.
 * Las distancias por calle se estiman como la línea recta multiplicada por un factor (por defecto 1,35)
 * y el tiempo, con una velocidad promedio. No hay datos de tráfico: el tráfico real lo muestra Google Maps o Waze.
 */
export interface RouteStop {
  id: string;
  point?: LatLng;
  durationMin: number;
  /** Hora comprometida de llegada, en minutos desde la medianoche. */
  fixedStartMin?: number;
}

export interface RouteParams {
  avgSpeedKmh: number;
  roadFactor: number;
  returnHome: boolean;
  /** Hora de salida desde el origen, en minutos desde la medianoche. */
  departMin: number;
}

export const DEFAULT_ROUTING = { avgSpeedKmh: 28, roadFactor: 1.35, returnHome: true } as const;

export interface Leg {
  km: number;
  min: number;
}

export interface ScheduledStop {
  id: string;
  legIn: Leg | null;
  arriveMin: number;
  waitMin: number;
  startMin: number;
  endMin: number;
  /** Minutos de atraso respecto de la hora comprometida. */
  lateMin: number;
}

export interface RoutePlan {
  order: string[];
  stops: ScheduledStop[];
  legHome: Leg | null;
  totalKm: number;
  totalTravelMin: number;
  totalLateMin: number;
  endMin: number;
  /** Visitas sin ubicación: no se pueden considerar en distancias. */
  missingLocation: string[];
}

export function legBetween(a: LatLng | undefined, b: LatLng | undefined, p: Pick<RouteParams, 'avgSpeedKmh' | 'roadFactor'>): Leg | null {
  if (!hasCoords(a) || !hasCoords(b)) return null;
  const km = haversineKm(a, b) * p.roadFactor;
  return { km, min: (km / p.avgSpeedKmh) * 60 };
}

/** Calcula horarios y totales para un orden dado. */
export function scheduleRoute(origin: LatLng | undefined, stops: RouteStop[], params: RouteParams): RoutePlan {
  let t = params.departMin;
  let prev: LatLng | undefined = origin;
  let totalKm = 0;
  let totalTravelMin = 0;
  let totalLateMin = 0;
  const out: ScheduledStop[] = [];
  for (const s of stops) {
    const leg = legBetween(prev, s.point, params);
    if (leg) {
      totalKm += leg.km;
      totalTravelMin += leg.min;
    }
    const arrive = t + (leg?.min ?? 0);
    const start = s.fixedStartMin !== undefined ? Math.max(arrive, s.fixedStartMin) : arrive;
    const late = s.fixedStartMin !== undefined ? Math.max(0, arrive - s.fixedStartMin) : 0;
    totalLateMin += late;
    out.push({ id: s.id, legIn: leg, arriveMin: arrive, waitMin: start - arrive, startMin: start, endMin: start + s.durationMin, lateMin: late });
    t = start + s.durationMin;
    if (s.point) prev = s.point;
  }
  let legHome: Leg | null = null;
  if (params.returnHome && stops.length) {
    legHome = legBetween(prev, origin, params);
    if (legHome) {
      totalKm += legHome.km;
      totalTravelMin += legHome.min;
      t += legHome.min;
    }
  }
  return {
    order: stops.map((s) => s.id),
    stops: out,
    legHome,
    totalKm,
    totalTravelMin,
    totalLateMin,
    endMin: t,
    missingLocation: stops.filter((s) => !hasCoords(s.point)).map((s) => s.id),
  };
}

/**
 * Costo: minutos de trayecto, con fuerte penalización por llegar tarde a una hora comprometida.
 * Ante un empate (p. ej. el mismo circuito en sentido contrario) se prefiere empezar por la más cercana.
 */
const cost = (p: RoutePlan) =>
  p.totalTravelMin + p.totalLateMin * 20 + p.totalKm * 0.01 + p.stops.reduce((acc, s) => acc + (s.legIn ? s.arriveMin : 0), 0) * 1e-6;

function* permutations<T>(items: T[]): Generator<T[]> {
  if (items.length <= 1) {
    yield items.slice();
    return;
  }
  for (let i = 0; i < items.length; i++) {
    const rest = [...items.slice(0, i), ...items.slice(i + 1)];
    for (const p of permutations(rest)) yield [items[i], ...p];
  }
}

/**
 * Propone el orden más eficiente. Hasta 8 visitas con ubicación prueba todos los órdenes posibles;
 * con más, parte del vecino más cercano y lo mejora intercambiando tramos (2-opt).
 * Las visitas sin ubicación quedan al final, en el orden recibido.
 */
export function optimizeRoute(origin: LatLng | undefined, stops: RouteStop[], params: RouteParams): RoutePlan {
  const located = stops.filter((s) => hasCoords(s.point));
  const rest = stops.filter((s) => !hasCoords(s.point));
  const evalOrder = (o: RouteStop[]) => scheduleRoute(origin, [...o, ...rest], params);
  if (located.length <= 1) return evalOrder(located);

  let best: RoutePlan | null = null;
  if (located.length <= 8) {
    for (const perm of permutations(located)) {
      const plan = evalOrder(perm);
      if (!best || cost(plan) < cost(best)) best = plan;
    }
    return best!;
  }

  // Vecino más cercano.
  const remaining = [...located];
  const order: RouteStop[] = [];
  let cur = origin ?? remaining[0].point!;
  while (remaining.length) {
    let bi = 0;
    for (let i = 1; i < remaining.length; i++) {
      if (haversineKm(cur, remaining[i].point!) < haversineKm(cur, remaining[bi].point!)) bi = i;
    }
    const [next] = remaining.splice(bi, 1);
    order.push(next);
    cur = next.point!;
  }
  // 2-opt.
  let current = order;
  let currentPlan = evalOrder(current);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < current.length - 1; i++) {
      for (let k = i + 1; k < current.length; k++) {
        const cand = [...current.slice(0, i), ...current.slice(i, k + 1).reverse(), ...current.slice(k + 1)];
        const plan = evalOrder(cand);
        if (cost(plan) + 1e-9 < cost(currentPlan)) {
          current = cand;
          currentPlan = plan;
          improved = true;
        }
      }
    }
  }
  return currentPlan;
}

export function hmToMin(hm: string | undefined): number | undefined {
  if (!hm || !/^\d{2}:\d{2}$/.test(hm)) return undefined;
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

export function minToHm(min: number): string {
  const m = Math.max(0, Math.round(min));
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function formatKm(km: number): string {
  return `${km.toLocaleString('es-CL', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
}

export function formatDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
