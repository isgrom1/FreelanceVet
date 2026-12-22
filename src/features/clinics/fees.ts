import type { Tables } from '@/data/store';
import type { AnesthesiaRecord, Clinic, Consultation, ImagingStudy } from '@/data/schema';
import { localDateOf } from '@/lib/dates';
import { rateFor, ratesOf } from './rates';

/**
 * Retención de las boletas de honorarios (Ley 21.133): 15,25 % en 2026, 16 % en 2027 y 17 % desde 2028.
 * La clínica retiene ese porcentaje y lo paga al SII; a la profesional le llega el monto líquido.
 */
export function honorariosRetentionRate(year: number): number {
  if (year <= 2024) return 0.1375;
  if (year === 2025) return 0.145;
  if (year === 2026) return 0.1525;
  if (year === 2027) return 0.16;
  return 0.17;
}

export interface MonthFees {
  month: string;
  finals: Consultation[];
  drafts: Consultation[];
  /** Estudios de imagen derivados por la clínica e informados (finalizados) en el mes. */
  studies: ImagingStudy[];
  /** Estudios del mes aún en borrador (no se suman). */
  draftStudies: ImagingStudy[];
  /** Anestesias en la clínica, finalizadas en el mes. */
  anesthesias: AnesthesiaRecord[];
  /** Anestesias del mes aún abiertas (no se suman). */
  openAnesthesias: AnesthesiaRecord[];
  /** Total de atenciones, estudios y anestesias que se cobran. */
  count: number;
  /** Monto habitual (el primero), o undefined si la clínica no tiene montos. */
  fee: number | undefined;
  /** Atenciones agrupadas por monto, en el orden de la clínica. */
  byRate: Array<{ id: string; name: string; amountCLP: number; count: number; subtotal: number }>;
  gross: number;
  retention: number;
  net: number;
  rate: number;
}

/** Atenciones de un mes (AAAA-MM) en una clínica y lo que corresponde cobrar con boleta. */
export function clinicMonthFees(t: Tables, clinic: Clinic, month: string): MonthFees {
  const inMonth = [...t.consultations.values()].filter((c) => c.clinicId === clinic.id && c.status !== 'voided' && localDateOf(c.startedAt).startsWith(month));
  const finals = inMonth.filter((c) => c.status === 'final').sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const drafts = inMonth.filter((c) => c.status === 'draft');
  const studiesInMonth = [...t.imagingStudies.values()].filter((st) => st.clinicId === clinic.id && st.date.startsWith(month));
  const studies = studiesInMonth.filter((st) => st.status === 'final').sort((a, b) => a.date.localeCompare(b.date));
  const draftStudies = studiesInMonth.filter((st) => st.status === 'draft' && st.stage !== 'rejected' && st.stage !== 'cancelled');
  const anInMonth = [...t.anesthesiaRecords.values()].filter((a) => a.clinicId === clinic.id && a.date.startsWith(month));
  const anesthesias = anInMonth.filter((a) => a.status === 'final').sort((a, b) => a.date.localeCompare(b.date));
  const openAnesthesias = anInMonth.filter((a) => a.status === 'open');
  const rates = ratesOf(clinic);
  const fee = rates[0]?.amountCLP;
  const counts = new Map<string, number>();
  for (const c of [...finals, ...studies, ...anesthesias]) {
    const r = rateFor(clinic, c);
    if (r) counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
  }
  const byRate = rates.filter((r) => counts.has(r.id)).map((r) => ({ ...r, count: counts.get(r.id)!, subtotal: r.amountCLP * counts.get(r.id)! }));
  const gross = byRate.reduce((s, r) => s + r.subtotal, 0);
  const rate = honorariosRetentionRate(Number(month.slice(0, 4)));
  const retention = Math.round(gross * rate);
  return { month, finals, drafts, studies, draftStudies, anesthesias, openAnesthesias, count: finals.length + studies.length + anesthesias.length, fee, byRate, gross, retention, net: gross - retention, rate };
}
