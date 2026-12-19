import type { Clinic, ClinicRate, Consultation } from '@/data/schema';

/** Montos de la clínica; si solo tiene el monto antiguo por atención, se presenta como uno solo. */
export function ratesOf(clinic: Clinic): ClinicRate[] {
  if (clinic.rates?.length) return clinic.rates;
  if (clinic.feePerConsultationCLP !== undefined) return [{ id: 'default', name: 'Atención', amountCLP: clinic.feePerConsultationCLP }];
  return [];
}

/** Monto que corresponde a una atención: el elegido, o el habitual (el primero) si no se eligió o ya no existe. */
export function rateFor(clinic: Clinic, c: Pick<Consultation, 'clinicRateId'>): ClinicRate | undefined {
  const rates = ratesOf(clinic);
  return rates.find((r) => r.id === c.clinicRateId) ?? rates[0];
}
