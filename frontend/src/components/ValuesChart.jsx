// One column per past match, growing up or down from the chosen line: above it blue, below it orange. The line is
// the baseline, so a column's length is exactly "how much more or less". The same numbers are listed in the table
// under the chart.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shortDate } from '../lib/format';
import useWidth from './useWidth';

const HEIGHT = 170;
const PAD = { top: 18, bottom: 18, left: 30, right: 4 };

/** A column from the line (square end) to the value (4px rounded end). */
function columnPath(x, w, yLine, yValue) {
  const up = yValue < yLine;
  const h = Math.abs(yLine - yValue);
  const r = Math.min(4, h, w / 2);
  const dir = up ? 1 : -1;
  return `M${x},${yLine} V${yValue + dir * r} Q${x},${yValue} ${x + r},${yValue} H${x + w - r} Q${x + w},${yValue} ${x + w},${yValue + dir * r} V${yLine} Z`;
}

/** `points`: newest first, each { row, value }. */
export default function ValuesChart({ points, line, title }) {
  const { t } = useTranslation();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const ordered = [...points].reverse();

  const values = ordered.map((p) => p.value);
  const low = Math.min(line, ...values);
  const high = Math.max(line, ...values);
  const span = Math.max(high - low, 1);
  const min = Math.max(0, low - span * 0.12);
  const max = high + span * 0.12;
  const plot = width - PAD.left - PAD.right;
  const band = ordered.length ? plot / ordered.length : 0;
  const bar = Math.max(2, Math.min(24, band - 2));
  const y = (v) => PAD.top + (1 - (v - min) / (max - min)) * (HEIGHT - PAD.top - PAD.bottom);
  const yLine = y(line);
  const active = hover === null ? null : ordered[hover];

  return (
    <figure className="m-0">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-x-3 text-xs">
        <span className="font-semibold">{title}</span>
        <span className="flex items-center gap-3 text-muted">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-over" /> {t('lines.over')}
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-under" /> {t('lines.under')}
          </span>
        </span>
      </figcaption>
      <div ref={ref} className="relative" onPointerLeave={() => setHover(null)}>
        {width > 0 && ordered.length > 0 && (
          <svg width={width} height={HEIGHT} role="img" aria-label={`${title}. ${t('lines.lineAt', { line })}`}>
            {[max - span * 0.12, min + span * 0.12]
              .filter((v) => Math.abs(y(v) - yLine) > 12)
              .map((v) => (
                <text key={v} x={PAD.left - 6} y={y(v) + 3} textAnchor="end" className="num fill-muted text-[10px]">
                  {Math.round(v)}
                </text>
              ))}
            {ordered.map((p, i) => {
              const x = PAD.left + i * band + (band - bar) / 2;
              const over = p.value > line;
              const yValue = y(p.value);
              return (
                <g key={`${p.row.id}-${i}`} opacity={hover === null || hover === i ? 1 : 0.55}>
                  {p.value === line ? (
                    <rect x={x} y={yLine - 2} width={bar} height={4} rx={2} className="fill-muted" />
                  ) : (
                    <path d={columnPath(x, bar, yLine, yValue)} className={over ? 'fill-over' : 'fill-under'} />
                  )}
                  {band >= 18 && (
                    <text x={x + bar / 2} y={p.value < line ? yValue + 11 : yValue - 4} textAnchor="middle" className="num fill-ink text-[10px] font-semibold">
                      {p.value}
                    </text>
                  )}
                  <rect
                    x={PAD.left + i * band}
                    y={0}
                    width={band}
                    height={HEIGHT}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${shortDate(p.row.start)} ${p.row.opponent}: ${p.value}`}
                    onPointerEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                  />
                </g>
              );
            })}
            <line x1={PAD.left} x2={width - PAD.right} y1={yLine} y2={yLine} className="stroke-muted" strokeWidth="1.5" strokeDasharray="6 4" pointerEvents="none" />
            <text x={PAD.left - 6} y={yLine + 3} textAnchor="end" className="num fill-ink text-[10px] font-bold">
              {line}
            </text>
          </svg>
        )}
        {active && (
          <div
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-card px-2 py-1 text-xs shadow-lg"
            style={{ left: Math.min(Math.max(PAD.left + (hover + 0.5) * band, 70), width - 70) }}
          >
            <p className="font-bold">{active.value}</p>
            <p className="text-muted">
              {shortDate(active.row.start)} · {active.row.venue === 'H' ? t('form.H') : t('form.A')} · {active.row.opponent}
            </p>
          </div>
        )}
      </div>
    </figure>
  );
}
