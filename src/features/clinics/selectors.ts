import type { Tables } from '@/data/store';
import type { Clinic, ClinicVisit, Consultation, Patient } from '@/data/schema';

export const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;
export const WEEKDAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] as const;
/** Colores para distinguir clínicas (contraste suficiente con texto blanco). */
export const CLINIC_COLORS = ['#1f5f57', '#9c5233', '#3b5ba5', '#7a3f8f', '#a1372f', '#2f6f2f', '#8a6d1a', '#245f80'];

export const VISIT_STATUS = { planned: 'Planificada', done: 'Realizada', cancelled: 'Cancelada' } as const;
export const VISIT_STATUS_TONE = { planned: 'info', done: 'success', cancelled: 'danger' } as const;

export function clinicsSorted(t: Tables, includeInactive = false): Clinic[] {
  return [...t.clinics.values()].filter((c) => includeInactive || c.active).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function clinicColor(c: Clinic | undefined): string {
  return c?.color ?? CLINIC_COLORS[0];
}

export function patientsOfClinic(t: Tables, clinicId: string): Patient[] {
  return [...t.patients.values()]
    .filter((p) => p.clinicIds?.includes(clinicId) || [...t.consultations.values()].some((c) => c.clinicId === clinicId && c.patientId === p.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function consultationsOfClinic(t: Tables, clinicId: string): Consultation[] {
  return [...t.consultations.values()].filter((c) => c.clinicId === clinicId && c.status !== 'voided').sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function visitsOfClinic(t: Tables, clinicId: string): ClinicVisit[] {
  return [...t.clinicVisits.values()].filter((v) => v.clinicId === clinicId).sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? '').localeCompare(a.start ?? ''));
}

export function visitsOn(t: Tables, date: string): ClinicVisit[] {
  return [...t.clinicVisits.values()].filter((v) => v.date === date && v.status !== 'cancelled');
}

/** Clínicas asociadas al paciente (las marcadas en su ficha y aquellas donde tiene atenciones). */
export function clinicsOfPatient(t: Tables, p: Patient): Clinic[] {
  const ids = new Set(p.clinicIds ?? []);
  for (const c of t.consultations.values()) if (c.patientId === p.id && c.clinicId) ids.add(c.clinicId);
  return [...ids].map((id) => t.clinics.get(id)).filter((c): c is Clinic => !!c).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Horario de la clínica para un día (0 = domingo), o completo agrupando días seguidos iguales ("Lun–Vie 09:00–19:00"). */
export function hoursText(c: Clinic, day?: number): string {
  if (day !== undefined) {
    const rows = c.hours.filter((h) => h.day === day);
    return rows.length ? rows.map((h) => `${h.open}–${h.close}`).join(', ') : 'Cerrada';
  }
  const mondayFirst = (d: number) => (d + 6) % 7;
  const byDay = new Map<number, string>();
  for (const h of c.hours) byDay.set(h.day, [byDay.get(h.day), `${h.open}–${h.close}`].filter(Boolean).join(', '));
  const days = [...byDay.keys()].sort((a, b) => mondayFirst(a) - mondayFirst(b));
  const groups: Array<{ from: number; to: number; text: string }> = [];
  for (const d of days) {
    const g = groups[groups.length - 1];
    if (g && g.text === byDay.get(d) && mondayFirst(d) === mondayFirst(g.to) + 1) g.to = d;
    else groups.push({ from: d, to: d, text: byDay.get(d)! });
  }
  return groups.map((g) => `${WEEKDAYS_SHORT[g.from]}${g.to !== g.from ? `–${WEEKDAYS_SHORT[g.to]}` : ''} ${g.text}`).join(' · ');
}

export function clinicAddress(c: Pick<Clinic, 'street' | 'comuna' | 'city'>): string {
  return [c.street, c.comuna, c.city].map((s) => s?.trim()).filter(Boolean).join(', ');
}
