// "In how many of their last matches did this team score more than 20.5 in the first quarter?" — any number, any
// period, any line, for both teams and their meetings.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { METRICS, defaultLine, summarise } from '../lib/lines';
import { percent, shortDate } from '../lib/format';
import { Choice, Empty, TeamLogo } from './ui';
import ValuesChart from './ValuesChart';

function Count({ label, value, n, tone }) {
  return (
    <div className="bg-raised">
      <span className={`block h-1 ${tone}`} />
      <p className="px-2 pt-1 text-xs font-medium text-muted">{label}</p>
      <p className="num px-2 pb-1 font-cond text-3xl font-bold leading-tight">
        {value}
        <span className="ml-1.5 text-sm font-medium text-muted">{percent(n ? value / n : null)}</span>
      </p>
    </div>
  );
}

function TeamPanel({ team, rows, metric, period, line, title }) {
  const { t } = useTranslation();
  const result = summarise(rows, metric, period, line);
  return (
    <section className="sheet">
      <header className="bar !normal-case !tracking-normal">
        {team && <TeamLogo team={team} size={18} />}
        <h3 className="min-w-0 flex-1 truncate text-base">{title}</h3>
        <span className="text-xs font-medium text-muted">{t('lines.matches', { count: result.n })}</span>
      </header>
      <div className="p-3">
      {result.n === 0 ? (
        <p className="py-4 text-center text-sm text-muted">{t('lines.none')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Count label={`${t('lines.over')} ${line}`} value={result.over} n={result.n} tone="bg-over" />
            <Count label={`${t('lines.under')} ${line}`} value={result.under} n={result.n} tone="bg-under" />
          </div>
          <p className="num my-2 text-xs text-muted">
            {t('lines.average')} <b className="text-ink">{result.average.toFixed(1)}</b> · {t('lines.median')} <b className="text-ink">{result.median}</b> ·{' '}
            {t('lines.range')} <b className="text-ink">{result.min}–{result.max}</b>
            {result.push > 0 && ` · ${t('lines.push')} ${result.push}`}
          </p>
          <ValuesChart points={result.points} line={line} title={t('lines.chart', { team: title })} />
          <table className="mt-2 w-full text-xs">
            <thead className="sr-only">
              <tr>
                <th>{t('lines.date')}</th>
                <th>{t('lines.opponent')}</th>
                <th>{t('lines.value')}</th>
              </tr>
            </thead>
            <tbody>
              {result.points.map((p) => (
                <tr key={p.row.id} className="border-t border-line">
                  <td className="num w-12 py-1 text-muted">{shortDate(p.row.start)}</td>
                  <td className="max-w-0 truncate py-1">
                    <span className="text-muted">{p.row.venue === 'H' ? t('form.H') : t('form.A')}</span> {p.row.opponent}
                  </td>
                  <td className="num w-16 py-1 text-right font-semibold">
                    {p.value}
                    <span className={`ml-1.5 inline-block h-2 w-2 ${p.value > line ? 'bg-over' : p.value < line ? 'bg-under' : 'bg-muted'}`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      </div>
    </section>
  );
}

export default function LineExplorer({ match, history }) {
  const { t } = useTranslation();
  const sport = match.sport === 2 ? 'basketball' : 'football';
  const metrics = METRICS[sport];
  const [metricId, setMetricId] = useState(metrics[0].id);
  const metric = metrics.find((m) => m.id === metricId) || metrics[0];
  const [periodId, setPeriodId] = useState(metric.periods[0]);
  const period = metric.periods.includes(periodId) ? periodId : metric.periods[0];
  const [chosen, setChosen] = useState({}); // metric+period -> the line the viewer set

  const start = useMemo(() => defaultLine([...history.home, ...history.away], metric, period), [history, metric, period]);
  const key = `${metric.id}:${period}`;
  const line = chosen[key] ?? start;
  const setLine = (value) => Number.isFinite(value) && value >= 0 && setChosen((c) => ({ ...c, [key]: value }));

  if (!history.home.length && !history.away.length) return <Empty>{t('match.noHistory')}</Empty>;

  // In the meetings the numbers are written from the coming home team's side.
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">{t('lines.intro')}</p>
      <div className="sheet space-y-2.5 p-3">
        <div>
          <p className="label mb-1">{t('lines.what')}</p>
          <Choice strip label={t('lines.what')} value={metric.id} onChange={setMetricId} options={metrics.map((m) => ({ value: m.id, label: t(`lines.metric.${m.id}`) }))} />
        </div>
        {metric.periods.length > 1 && (
          <div>
            <p className="label mb-1">{t('lines.period')}</p>
            <Choice strip label={t('lines.period')} value={period} onChange={setPeriodId} options={metric.periods.map((p) => ({ value: p, label: t(`lines.periodName.${p}`) }))} />
          </div>
        )}
        <div className="flex items-end gap-2">
          <label className="block">
            <span className="label">{t('lines.line')}</span>
            <span className="mt-1 flex items-center gap-1.5">
              <button type="button" className="btn-ghost w-10" aria-label="-1" onClick={() => setLine(line - 1)}>
                −
              </button>
              <input
                className="field num w-24 text-center text-base font-bold"
                type="number"
                inputMode="decimal"
                step="0.5"
                min="0"
                value={line}
                onChange={(e) => setLine(e.target.value === '' ? NaN : Number(e.target.value))}
              />
              <button type="button" className="btn-ghost w-10" aria-label="+1" onClick={() => setLine(line + 1)}>
                +
              </button>
            </span>
          </label>
        </div>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <TeamPanel team={match.home} title={match.home.name} rows={history.home} metric={metric} period={period} line={line} />
        <TeamPanel team={match.away} title={match.away.name} rows={history.away} metric={metric} period={period} line={line} />
      </div>
      {history.h2h.length > 0 && <TeamPanel title={`${t('lines.h2h')} (${match.home.name})`} rows={history.h2h} metric={metric} period={period} line={line} />}
    </div>
  );
}
