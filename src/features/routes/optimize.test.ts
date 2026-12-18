import { describe, expect, it } from 'vitest';
import { optimizeRoute, scheduleRoute, hmToMin, minToHm, DEFAULT_ROUTING, type RouteStop } from './optimize';
import { parseCoordinates, googleRouteHref, haversineKm } from '@/lib/geo';

const params = { ...DEFAULT_ROUTING, departMin: 8 * 60 };
const home = { lat: -33.45, lng: -70.6 };
// Tres clínicas en línea hacia el oriente: A (cerca), B (medio), C (lejos).
const A: RouteStop = { id: 'A', point: { lat: -33.45, lng: -70.58 }, durationMin: 60 };
const B: RouteStop = { id: 'B', point: { lat: -33.45, lng: -70.55 }, durationMin: 60 };
const C: RouteStop = { id: 'C', point: { lat: -33.45, lng: -70.5 }, durationMin: 60 };

describe('planificación de rutas', () => {
  it('ordena las visitas para no ir y volver', () => {
    const plan = optimizeRoute(home, [C, A, B], params);
    expect(plan.order).toEqual(['A', 'B', 'C']);
    expect(plan.totalLateMin).toBe(0);
  });

  it('respeta una hora comprometida aunque el trayecto sea mayor', () => {
    const fixedC = { ...C, fixedStartMin: 8 * 60 + 30 };
    const plan = optimizeRoute(home, [A, B, fixedC], params);
    expect(plan.order[0]).toBe('C');
    expect(plan.totalLateMin).toBe(0);
  });

  it('calcula horarios, esperas y regreso a casa', () => {
    const plan = scheduleRoute(home, [{ ...A, fixedStartMin: 9 * 60 }], params);
    const s = plan.stops[0];
    expect(s.arriveMin).toBeLessThan(9 * 60);
    expect(s.startMin).toBe(9 * 60);
    expect(s.waitMin).toBeGreaterThan(0);
    expect(plan.legHome).not.toBeNull();
    expect(plan.totalKm).toBeCloseTo(2 * haversineKm(home, A.point!) * params.roadFactor, 5);
  });

  it('deja al final las visitas sin ubicación y lo informa', () => {
    const plan = optimizeRoute(home, [{ id: 'X', durationMin: 30 }, B, A], params);
    expect(plan.order).toEqual(['A', 'B', 'X']);
    expect(plan.missingLocation).toEqual(['X']);
  });

  it('con muchas visitas usa una heurística y no repite ninguna', () => {
    const many: RouteStop[] = Array.from({ length: 11 }, (_, i) => ({ id: `S${i}`, point: { lat: -33.4 - (i % 4) * 0.02, lng: -70.7 + i * 0.015 }, durationMin: 20 }));
    const plan = optimizeRoute(home, many.reverse(), params);
    expect(new Set(plan.order).size).toBe(11);
  });

  it('convierte horas', () => {
    expect(hmToMin('09:30')).toBe(570);
    expect(minToHm(570)).toBe('09:30');
    expect(hmToMin('')).toBeUndefined();
  });
});

describe('coordenadas', () => {
  it('lee coordenadas escritas o de enlaces de Google Maps', () => {
    expect(parseCoordinates('-33.4372, -70.6506')).toEqual({ lat: -33.4372, lng: -70.6506 });
    expect(parseCoordinates('https://www.google.com/maps/place/X/@-33.4372,-70.6506,17z')).toEqual({ lat: -33.4372, lng: -70.6506 });
    expect(parseCoordinates('https://maps.google.com/?q=-33.41,-70.57')).toEqual({ lat: -33.41, lng: -70.57 });
    expect(parseCoordinates('https://www.google.com/maps/place/X/data=!3d-33.1!4d-70.2')).toEqual({ lat: -33.1, lng: -70.2 });
    expect(parseCoordinates('https://maps.app.goo.gl/abc')).toBeNull();
    expect(parseCoordinates('Av. Providencia 1234')).toBeNull();
  });

  it('arma el enlace de la ruta para Google Maps', () => {
    const href = googleRouteHref(home, [A.point!, B.point!], home);
    const u = new URL(href);
    expect(u.searchParams.get('origin')).toBe('-33.450000,-70.600000');
    expect(u.searchParams.get('waypoints')).toBe('-33.450000,-70.580000|-33.450000,-70.550000');
    expect(u.searchParams.get('destination')).toBe('-33.450000,-70.600000');
  });
});

import { hoursText } from '@/features/clinics/selectors';
import type { Clinic } from '@/data/schema';

describe('horario de clínicas', () => {
  it('agrupa días seguidos con el mismo horario', () => {
    const c = { hours: [1, 2, 3, 4, 5].map((day) => ({ day, open: '09:00', close: '19:00' })).concat([{ day: 6, open: '10:00', close: '14:00' }]) } as unknown as Clinic;
    expect(hoursText(c)).toBe('Lun–Vie 09:00–19:00 · Sáb 10:00–14:00');
    expect(hoursText(c, 0)).toBe('Cerrada');
    expect(hoursText(c, 6)).toBe('10:00–14:00');
  });
});
