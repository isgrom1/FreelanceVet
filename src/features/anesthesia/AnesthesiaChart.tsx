import type { AnesthesiaVital } from '@/data/schema';
import { byTime, minutesBetween } from './anesthesia';

const W = 360;
const H = 230;
const M = { left: 40, right: 12, top: 12, bottom: 28 };

/** Series del gráfico clásico de la ficha de anestesia (eje común de 0 a 200 o más). La temperatura va solo en la tabla. */
const SERIES: Array<{ key: keyof AnesthesiaVital; label: string; color: string; shape: 'circle' | 'down' | 'up' | 'square' | 'diamond' }> = [
  { key: 'hr', label: 'FC', color: '#c2410c', shape: 'circle' },
  { key: 'rr', label: 'FR', color: '#1d4ed8', shape: 'square' },
  { key: 'sys', label: 'PAS', color: '#7c3aed', shape: 'down' },
  { key: 'map', label: 'PAM', color: '#0f766e', shape: 'diamond' },
  { key: 'dia', label: 'PAD', color: '#7c3aed', shape: 'up' },
  { key: 'spo2', label: 'SpO₂', color: '#15803d', shape: 'circle' },
  { key: 'etco2', label: 'EtCO₂', color: '#a16207', shape: 'square' },
];

function Mark({ x, y, shape, color }: { x: number; y: number; shape: string; color: string }) {
  const s = 5;
  if (shape === 'circle') return <circle cx={x} cy={y} r={4} fill={color} />;
  if (shape === 'square') return <rect x={x - 4} y={y - 4} width={8} height={8} fill={color} />;
  if (shape === 'diamond') return <path d={`M${x},${y - s} L${x + s},${y} L${x},${y + s} L${x - s},${y} Z`} fill={color} />;
  if (shape === 'down') return <path d={`M${x - s},${y - s} L${x + s},${y - s} L${x},${y + s} Z`} fill={color} />;
  return <path d={`M${x - s},${y + s} L${x + s},${y + s} L${x},${y - s} Z`} fill={color} />;
}

export function AnesthesiaChart({ vitals }: { vitals: AnesthesiaVital[] }) {
  const list = byTime(vitals);
  if (list.length < 2) return null;
  const start = list[0].time;
  const xs = list.map((v) => minutesBetween(start, v.time));
  const span = Math.max(xs[xs.length - 1], 1);
  const present = SERIES.filter((s) => list.some((v) => typeof v[s.key] === 'number'));
  const maxV = Math.max(200, ...list.flatMap((v) => present.map((s) => (typeof v[s.key] === 'number' ? (v[s.key] as number) : 0))));
  const top = Math.ceil(maxV / 50) * 50;
  const px = (m: number) => M.left + (m / span) * (W - M.left - M.right);
  const py = (v: number) => M.top + (1 - v / top) * (H - M.top - M.bottom);
  const ticks = Array.from({ length: top / 50 + 1 }, (_, i) => i * 50);
  const summary = `Gráfico de monitoreo: ${list.length} registros entre las ${start} y las ${list[list.length - 1].time}. El detalle está en la tabla.`;
  return (
    <figure className="m-0 space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="block w-full select-none rounded-xl bg-white" role="img" aria-label={summary}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.left} x2={W - M.right} y1={py(t)} y2={py(t)} stroke="#e7e5e0" />
            <text x={M.left - 6} y={py(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#6b7370">
              {t}
            </text>
          </g>
        ))}
        <text x={M.left} y={H - 8} fontSize={11} fill="#6b7370">
          {start}
        </text>
        <text x={W - M.right} y={H - 8} fontSize={11} fill="#6b7370" textAnchor="end">
          {list[list.length - 1].time}
        </text>
        {present.map((s) => {
          const pts = list.flatMap((v, i) => (typeof v[s.key] === 'number' ? [{ x: px(xs[i]), y: py(v[s.key] as number) }] : []));
          return (
            <g key={s.key}>
              <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={s.color} strokeWidth={1.5} strokeOpacity={0.6} />
              {pts.map((p, i) => (
                <Mark key={i} x={p.x} y={p.y} shape={s.shape} color={s.color} />
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-x-3 gap-y-1 px-1 text-xs text-ink-600">
        {present.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
              <Mark x={6} y={6} shape={s.shape} color={s.color} />
            </svg>
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
