import type { Tables } from '@/data/store';
import type { Clinic, Consultation } from '@/data/schema';
import { localDateOf } from '@/lib/dates';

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
  fee: number | undefined;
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
  const fee = clinic.feePerConsultationCLP;
  const gross = (fee ?? 0) * finals.length;
  const rate = honorariosRetentionRate(Number(month.slice(0, 4)));
  const retention = Math.round(gross * rate);
  return { month, finals, drafts, fee, gross, retention, net: gross - retention, rate };
}
