// The line explorer's arithmetic: any number, any period, any line, over the matches already on the screen.
// A history row carries pairs as [the team's own, the opponent's].

const has = (v) => v !== null && v !== undefined && Number.isFinite(v);
const pairOk = (p) => Array.isArray(p) && has(p[0]) && has(p[1]);

/** The pair of a period: 'full', 'h1', 'h2', 'q1'…'q4'. */
export function periodPair(row, period) {
  if (period === 'full') return pairOk(row.ft) ? row.ft : null;
  if (period === 'h1') return pairOk(row.ht) ? row.ht : null;
  if (period === 'h2') return pairOk(row.ft) && pairOk(row.ht) ? [row.ft[0] - row.ht[0], row.ft[1] - row.ht[1]] : null;
  const n = Number(period.slice(1));
  return row.periods?.length >= 4 && pairOk(row.periods[n - 1]) ? row.periods[n - 1] : null;
}

/** What to count, and in which periods it is known. */
export const METRICS = {
  football: [
    { id: 'totalGoals', source: 'score', part: 'total', periods: ['full', 'h1', 'h2'], line: 2.5 },
    { id: 'ownGoals', source: 'score', part: 'own', periods: ['full', 'h1', 'h2'], line: 1.5 },
    { id: 'oppGoals', source: 'score', part: 'opp', periods: ['full', 'h1', 'h2'], line: 0.5 },
    { id: 'totalCorners', source: 'corners', part: 'total', periods: ['full', 'h1', 'h2'], line: 9.5 },
    { id: 'ownCorners', source: 'corners', part: 'own', periods: ['full', 'h1', 'h2'], line: 4.5 },
    { id: 'totalCards', source: 'cards', part: 'total', periods: ['full'], line: 4.5 },
    { id: 'ownCards', source: 'cards', part: 'own', periods: ['full'], line: 2.5 },
  ],
  basketball: [
    { id: 'ownPoints', source: 'score', part: 'own', periods: ['q1', 'q2', 'q3', 'q4', 'h1', 'h2', 'full'] },
    { id: 'oppPoints', source: 'score', part: 'opp', periods: ['q1', 'q2', 'q3', 'q4', 'h1', 'h2', 'full'] },
    { id: 'totalPoints', source: 'score', part: 'total', periods: ['q1', 'q2', 'q3', 'q4', 'h1', 'h2', 'full'] },
  ],
};

function pairOf(row, metric, period) {
  if (metric.source === 'score') return periodPair(row, period);
  if (metric.source === 'cards') return pairOk(row.cards) ? row.cards : null;
  const all = pairOk(row.corners) ? row.corners : null;
  const first = pairOk(row.corners1) ? row.corners1 : null;
  if (period === 'h1') return first;
  if (period === 'h2') return all && first ? [all[0] - first[0], all[1] - first[1]] : null;
  return all;
}

/** The number for one past match, or null when that match does not have it. */
export function valueOf(row, metric, period) {
  const pair = pairOf(row, metric, period);
  if (!pair) return null;
  if (metric.part === 'own') return pair[0];
  if (metric.part === 'opp') return pair[1];
  return pair[0] + pair[1];
}

export const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The starting line: the usual one for the metric, or (basketball) the middle of the values, ending in .5. */
export function defaultLine(rows, metric, period) {
  if (metric.line !== undefined && period === 'full') return metric.line;
  const values = rows.map((r) => valueOf(r, metric, period)).filter(has);
  const mid = median(values);
  if (mid === null) return metric.line ?? 0.5;
  return Math.max(0.5, Math.floor(mid) + 0.5);
}

/** How many matches went over, under, or landed exactly on the line. `rows` newest first. */
export function summarise(rows, metric, period, line) {
  const points = rows
    .map((row) => ({ row, value: valueOf(row, metric, period) }))
    .filter((p) => has(p.value));
  const values = points.map((p) => p.value);
  const over = values.filter((v) => v > line).length;
  const under = values.filter((v) => v < line).length;
  return {
    points,
    n: values.length,
    over,
    under,
    push: values.length - over - under,
    average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
    median: median(values),
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
  };
}
