import { useMemo } from 'react';
import type { Tables } from '@/data/store';
import type { Clinic, ClinicVisit, Settings } from '@/data/schema';
import { hasCoords, type LatLng } from '@/lib/geo';
import { visitsOn } from '@/features/clinics/selectors';
import { DEFAULT_ROUTING, hmToMin, optimizeRoute, scheduleRoute, type RoutePlan, type RouteStop } from './optimize';

export interface DayPlan {
  date: string;
  visits: ClinicVisit[];
  /** Visitas en el orden del plan. */
  ordered: Array<{ visit: ClinicVisit; clinic: Clinic | undefined }>;
  plan: RoutePlan;
  origin: LatLng | undefined;
  /** true si la profesional fijó el orden a mano. */
  manual: boolean;
  params: { avgSpeedKmh: number; roadFactor: number; returnHome: boolean; departMin: number };
}

export function routingParams(settings: Settings) {
  return { ...DEFAULT_ROUTING, ...(settings.routing ?? {}) };
}

export function homeLocation(settings: Settings): LatLng | undefined {
  return hasCoords(settings.home) ? { lat: settings.home.lat, lng: settings.home.lng } : undefined;
}

export function computeDayPlan(t: Tables, settings: Settings, date: string): DayPlan {
  const visits = visitsOn(t, date);
  const origin = homeLocation(settings);
  const base = routingParams(settings);
  const stops: RouteStop[] = visits.map((v) => {
    const c = t.clinics.get(v.clinicId);
    return { id: v.id, point: hasCoords(c) ? { lat: c.lat, lng: c.lng } : undefined, durationMin: v.durationMin, fixedStartMin: hmToMin(v.start) };
  });
  const manual = visits.length > 0 && visits.every((v) => v.order !== undefined);
  const params = { ...base, departMin: hmToMin(settings.agenda.dayStart) ?? 8 * 60 };
  const run = (p: typeof params) =>
    manual
      ? scheduleRoute(origin, [...stops].sort((a, b) => (visits.find((v) => v.id === a.id)!.order ?? 0) - (visits.find((v) => v.id === b.id)!.order ?? 0)), p)
      : optimizeRoute(origin, stops, p);
  let plan = run(params);
  // Salir justo a tiempo para la primera visita con hora comprometida (sin esperas al llegar).
  const firstWait = plan.stops[0]?.waitMin ?? 0;
  if (firstWait > 0) {
    params.departMin += firstWait;
    plan = run(params);
  }
  const byId = new Map(visits.map((v) => [v.id, v]));
  return {
    date,
    visits,
    ordered: plan.order.map((id) => ({ visit: byId.get(id)!, clinic: t.clinics.get(byId.get(id)!.clinicId) })),
    plan,
    origin,
    manual,
    params,
  };
}

export function useDayPlan(t: Tables, settings: Settings, date: string): DayPlan {
  return useMemo(() => computeDayPlan(t, settings, date), [t.clinicVisits, t.clinics, settings, date]); // eslint-disable-line react-hooks/exhaustive-deps
}
