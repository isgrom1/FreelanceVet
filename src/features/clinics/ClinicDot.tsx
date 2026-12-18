import type { Clinic } from '@/data/schema';
import { clinicColor } from './selectors';

export function ClinicDot({ clinic, size = 10 }: { clinic: Clinic | undefined; size?: number }) {
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: clinicColor(clinic) }} />;
}

export function ClinicBadge({ clinic }: { clinic: Clinic | undefined }) {
  if (!clinic) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-ink-700 ring-1 ring-sand-300">
      <ClinicDot clinic={clinic} size={8} />
      {clinic.name}
    </span>
  );
}
