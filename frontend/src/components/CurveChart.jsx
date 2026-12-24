// Running totals over the bets of a simulation: thin lines on one axis, a crosshair that reads them out.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shortDate } from '../lib/format';
import useWidth from './useWidth';

const HEIGHT = 190;
const PAD = { top: 10, bottom: 20, left: 38, right: 8 };

/** Round steps for the y axis. */
function ticks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const unit = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * unit).find((s) => s >= raw) || unit * 10;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step / 1000; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

/**
 * `points`: oldest first, each with t (time), n (bet number) and one value per series key.
 * `series`: { key, label, stroke (class), dashed, fill (class for the legend) }.
 */
export default function CurveChart({ points, series, title, zero = false }) {
  const { t } = useTranslation();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  if (points.length < 2) return null;

  const all = points.flatMap((p) => series.map((s) => p[s.key])).filter((v) => v !== null && v !== undefined);
  const min = Math.min(0, ...all);
  const max = Math.max(zero ? 0 : 1, ...all);
  const first = points[0].n;
  const lastN = points.at(-1).n;
  const x = (n) => PAD.left + ((n - first) / (lastN - first || 1)) * (width - PAD.left - PAD.right);
  const y = (v) => PAD.top + (1 - (v - min) / (max - min || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const path = (key) => points.map((p, i) => `${i ? 'L' : 'M'}${x(p.n).toFixed(1)},${y(p[key]).toFixed(1)}`).join(' ');

  const move = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const n = first + ((event.clientX - box.left - PAD.left) / (width - PAD.left - PAD.right)) * (lastN - first);
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(p.n - n) < Math.abs(points[best].n - n)) best = i;
    });
    setHover(best);
  };
  const active = hover === null ? null : points[hover];

  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <span className="font-semibold">{title}</span>
        {series.length > 1 && (
          <span className="flex flex-wrap items-center gap-3 text-muted">
            {series.map((s) => (
              <span key={s.key} className="flex items-center gap-1.5">
                <svg width="16" height="4" aria-hidden="true">
                  <line x1="0" x2="16" y1="2" y2="2" className={s.stroke} strokeWidth="2" strokeDasharray={s.dashed ? '5 3' : undefined} />
                </svg>
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
        {width > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={title} onPointerMove={move} onPointerDown={move} style={{ touchAction: 'pan-y' }}>
            {ticks(min, max).map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className={v === 0 ? 'stroke-muted' : 'stroke-line'} strokeWidth="1" />
                <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" className="num fill-muted text-[10px]">
                  {v}
                </text>
              </g>
            ))}
            <text x={PAD.left} y={HEIGHT - 6} className="num fill-muted text-[10px]">
              {shortDate(points[0].t)}
            </text>
            <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end" className="num fill-muted text-[10px]">
              {shortDate(points.at(-1).t)}
            </text>
            {series.map((s) => (
              <path key={s.key} d={path(s.key)} fill="none" className={s.stroke} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '6 4' : undefined} />
            ))}
            {active && (
              <g pointerEvents="none">
                <line x1={x(active.n)} x2={x(active.n)} y1={PAD.top} y2={HEIGHT - PAD.bottom} className="stroke-muted" strokeWidth="1" />
                {series.filter((s) => !s.dashed).map((s) => (
                  <circle key={s.key} cx={x(active.n)} cy={y(active[s.key])} r="4" className={`${s.fill} stroke-card`} strokeWidth="2" />
                ))}
              </g>
            )}
          </svg>
        )}
        {active && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-card px-2 py-1 text-xs shadow-lg"
            style={{ left: Math.min(Math.max(x(active.n), 90), width - 90) }}
          >
            <p className="text-muted">
              {t('sim.pickNo', { n: active.n })} · {shortDate(active.t)}
            </p>
            {series.map((s) => (
              <p key={s.key}>
                {s.label}: <b className="num">{active[s.key]}</b>
              </p>
            ))}
          </div>
        )}
      </div>
    </figure>
  );
}
