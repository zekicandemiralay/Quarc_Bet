// "What if I had bet like this on the past matches?" One bet in detail, or every bet at once.
// The form lives in the address bar, so a row of the scan can open the single view on exactly its terms.
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import { query } from '../lib/api';
import { fullDate, marketName, odd, outcomeName, percent, shortDate, signed } from '../lib/format';
import CurveChart from '../components/CurveChart';
import { Choice, Empty, ErrorBox, Loading, Select, Stat, Tabs } from '../components/ui';

const DEFAULTS = { sport: '1', key: '', outcome: '', line: '', quarter: '1', comp: 'all', team: '', months: '24', last: '10', minRate: '0.7', minSample: '6', rule: 'both', venue: 'all', odd: '' };

function useForm() {
  const [search, setSearch] = useSearchParams();
  const form = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, search.get(k) ?? DEFAULTS[k]]));
  const mode = search.get('mode') === 'scan' ? 'scan' : 'single';
  const run = search.get('run') === '1';
  const write = (next, more = {}) => {
    const params = { ...Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== DEFAULTS[k])), mode, ...more };
    setSearch(params, { replace: true });
  };
  return { form, mode, run, write };
}

const verdictOf = (r) => (!r.ci || r.baseRate === null ? null : r.ci[0] > r.baseRate ? 'Good' : r.ci[1] < r.baseRate ? 'Bad' : 'Same');

function Money({ title, data, total, note }) {
  const { t } = useTranslation();
  if (!data) return null;
  return (
    <Stat
      label={title}
      tone={data.profit > 0 ? 'good' : data.profit < 0 ? 'bad' : undefined}
      value={signed(data.profit)}
      hint={[data.n ? t('sim.nBets', { count: data.n, total }) : null, t('sim.roi', { roi: percent(data.roi, 1) }), data.avgOdd ? t('sim.avgOdd', { odd: odd(data.avgOdd) }) : null, note]
        .filter(Boolean)
        .join(' · ')}
    />
  );
}

function Single({ path, compNames }) {
  const { t } = useTranslation();
  const { data, error, stale, reload } = useData(path);
  if (error && (!data || stale)) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  // Some numbers (first-half corners) are known for few past matches: then a lower hit rate would not help.
  const scarce = !data.settings.team && data.scope >= 200 && data.eligible < data.scope / 10;
  if (!data.picks) return <Empty>{t(scarce ? 'sim.scarce' : 'sim.noPicks', data)}</Empty>;
  const verdict = verdictOf(data);
  const profits = [data.flat && 'flat', data.market && 'market'].filter(Boolean);

  return (
    <div className={`space-y-3 ${stale ? 'opacity-50' : ''}`}>
      <h2 className="border-b-2 border-ink pb-1 font-cond text-lg font-bold">
        {marketName(data.name)}: {outcomeName(data.bet.outcome)}
      </h2>
      <div className="figures !grid-cols-2 sm:!grid-cols-4">
        <Stat label={t('sim.hitRate')} value={percent(data.hitRate, 1)} hint={`${t('sim.of', data)} · ${t('sim.interval', { lo: percent(data.ci[0]), hi: percent(data.ci[1]) })}`} />
        <Stat label={t('sim.baseRate')} value={percent(data.baseRate, 1)} hint={t('sim.of', { wins: Math.round(data.baseRate * data.eligible), picks: data.eligible })} />
        <Stat label={t('sim.lift')} value={data.lift === null ? '–' : `${signed(data.lift * 100, 1)}`} tone={verdict === 'Good' ? 'good' : verdict === 'Bad' ? 'bad' : undefined} />
        <Stat label={t('sim.breakEven')} value={odd(data.breakEvenOdd)} />
      </div>
      <p className={`border-l-4 pl-2 text-sm ${verdict === 'Good' ? 'border-good' : verdict === 'Bad' ? 'border-bad' : 'border-line'}`}>
        {verdict && t(`sim.verdict${verdict}`)} {data.picks < 30 && <span className="text-muted">{t('sim.smallSample', { n: data.picks })}</span>}
      </p>
      {data.bet.auto && <p className="text-xs text-muted">{t('sim.autoHelp')}</p>}
      {scarce && <p className="text-xs text-muted">{t('sim.scarce', data)}</p>}

      <section className="space-y-2">
        <h3 className="font-cond text-lg font-bold uppercase">{t('sim.money')}</h3>
        {data.flat || data.market || data.iddaa ? (
          <div className="figures">
            {data.flat && <Money title={t('sim.flat', { odd: odd(data.flat.odd) })} data={data.flat} />}
            <Money title={t('sim.market')} data={data.market} total={data.picks} />
            <Money title={t('sim.iddaa')} data={data.iddaa} total={data.picks} />
          </div>
        ) : (
          <Empty>{t('sim.noPrice')}</Empty>
        )}
        {data.market && <p className="text-xs text-muted">{t('sim.marketNote')}</p>}
        {data.iddaa && <p className="text-xs text-muted">{t('sim.iddaaNote')}</p>}
      </section>

      <div className="sheet p-3">
        <CurveChart
          title={t('sim.curve')}
          points={data.curve}
          series={[
            { key: 'wins', label: t('sim.curveWins'), stroke: 'stroke-over', fill: 'fill-over' },
            { key: 'expected', label: t('sim.curveExpected'), stroke: 'stroke-muted', fill: 'fill-muted', dashed: true },
          ]}
        />
      </div>
      {profits.map((key) => (
        <div key={key} className="sheet p-3">
          <CurveChart
            zero
            title={`${t('sim.curveProfit')} — ${key === 'flat' ? t('sim.flat', { odd: odd(data.flat.odd) }) : t('sim.market')}`}
            // Only the bets that had such a price belong on this line.
            points={data.curve.filter((p) => p[key] !== null)}
            series={[{ key, label: t('sim.profitLine'), stroke: 'stroke-over', fill: 'fill-over' }]}
          />
        </div>
      ))}

      <div className="grid gap-3 sm:grid-cols-2">
        {data.halves && (
          <section className="sheet">
            <h3 className="bar">{t('sim.halves')}</h3>
            <table className="num w-full text-sm [&_td:first-child]:pl-3 [&_td:last-child]:pr-3">
              <tbody>
                {data.halves.map((h, i) => (
                  <tr key={i} className="border-t border-line first:border-t-0">
                    <td className="py-1.5">
                      {t(i ? 'sim.late' : 'sim.early')}
                      <span className="block text-[11px] text-muted">{h.from && `${shortDate(h.from)} – ${shortDate(h.to)}`}</span>
                    </td>
                    <td className="py-1.5 text-right text-muted">{t('sim.of', h)}</td>
                    <td className="py-1.5 pl-3 text-right font-bold">{percent(h.picks ? h.wins / h.picks : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        <section className="sheet">
          <h3 className="bar">{t('sim.byComp')}</h3>
          <table className="num w-full text-sm [&_td:first-child]:pl-3 [&_td:last-child]:pr-3">
            <tbody>
              {data.byComp.map((c) => (
                <tr key={c.code} className="border-t border-line first:border-t-0">
                  <td className="py-1.5">{compNames[c.code] || c.code}</td>
                  <td className="py-1.5 text-right text-muted">{t('sim.of', c)}</td>
                  <td className="py-1.5 pl-3 text-right font-bold">{percent(c.wins / c.picks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="sheet">
        <h3 className="bar">{t('sim.recent')}</h3>
        <ul>
          {data.recent.map((p) => (
            <li key={p.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto_1.5rem] items-center gap-2 border-t border-line px-3 py-1.5 first:border-t-0">
              <span className="num text-[11px] text-muted" title={fullDate(p.start)}>
                {shortDate(p.start)}
              </span>
              <span className="min-w-0 text-sm">
                <span className="block truncate">
                  {p.home} – {p.away}
                </span>
                <span className="num block truncate text-[11px] text-muted">
                  {t('match.home')} {p.homeRate.hit}/{p.homeRate.n} · {t('match.away')} {p.awayRate.hit}/{p.awayRate.n}
                  {p.sov && ` · ${String(p.sov).split('|').pop()}`}
                  {p.marketOdd ? ` · @${odd(p.marketOdd)}` : ''}
                  {p.iddaaOdd ? ` · iddaa @${odd(p.iddaaOdd)}` : ''}
                </span>
              </span>
              <span className="num font-cond text-base font-bold">{p.score[0]}-{p.score[1]}</span>
              <span className={`text-center text-sm font-bold ${p.won ? 'text-good' : 'text-bad'}`} aria-label={p.won ? t('coupons.status.won') : t('coupons.status.lost')}>
                {p.won ? '✓' : '✕'}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Scan({ path, open }) {
  const { t } = useTranslation();
  const { data, error, stale, reload } = useData(path);
  if (error && (!data || stale)) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <div className={`space-y-2 ${stale ? 'opacity-50' : ''}`}>
      <p className="text-xs text-muted">{t('sim.scanHelp', { tried: data.tried })}</p>
      {data.rows.some((r) => r.auto) && <p className="text-xs text-muted">{t('sim.autoHelp')}</p>}
      {data.rows.length === 0 && <Empty>{t('sim.scanNone')}</Empty>}
      <div className={data.rows.length ? 'sheet divide-y divide-line border-t-2 !border-t-ink' : ''}>
      {data.rows.map((r) => {
        const verdict = verdictOf(r);
        return (
          <button key={`${r.key}:${r.sov}:${r.quarter}:${r.outcome}`} type="button" onClick={() => open(r)} className="block w-full px-3 py-2 text-left transition hover:bg-raised">
            <span className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 text-sm font-semibold">
                {marketName(r.name)}: {outcomeName(r.outcome)}
                {r.auto && <span className="ml-1.5 border border-line px-1 text-2xs font-medium text-muted">{t('sim.usualLine')}</span>}
              </span>
              <span className="num shrink-0 font-cond text-xl font-bold">{percent(r.hitRate)}</span>
            </span>
            <span className="num mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
              <span>{t('sim.of', r)}</span>
              <span>
                {t('sim.baseRate')} {percent(r.baseRate)}
              </span>
              <span className={verdict === 'Good' ? 'font-bold text-good' : ''}>
                {t('sim.lift')} {signed(r.lift * 100, 1)}
              </span>
              <span>
                {t('sim.earlyLate')} {percent(r.early.picks ? r.early.wins / r.early.picks : null)} / {percent(r.late.picks ? r.late.wins / r.late.picks : null)}
              </span>
              <span>
                {t('sim.breakEven')} {odd(r.breakEvenOdd)}
              </span>
              {r.market && (
                <span className={r.market.profit > 0 ? 'text-good' : 'text-bad'}>
                  {t('sim.market')}: {signed(r.market.profit)} ({r.market.n})
                </span>
              )}
            </span>
          </button>
        );
      })}
      </div>
    </div>
  );
}

export default function Simulate() {
  const { t } = useTranslation();
  const { form, mode, run, write } = useForm();
  const [draft, setDraft] = useState(form);
  const [seen, setSeen] = useState(JSON.stringify(form));
  // The address changed (a scan row, the back button): the form follows it.
  if (JSON.stringify(form) !== seen) {
    setSeen(JSON.stringify(form));
    setDraft(form);
  }

  const options = useData(`/api/simulate/options?sport=${draft.sport}`);
  const table = useData(draft.comp !== 'all' ? `/api/standings/${draft.comp}` : null);
  const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));
  const setSport = (value) => setDraft({ ...DEFAULTS, sport: value, months: draft.months, last: draft.last, minRate: draft.minRate });

  const data = options.data && String(options.data.sport) === draft.sport ? options.data : null;
  const def = data?.bets.find((b) => b.key === draft.key) || data?.bets[0];
  const outcome = def?.outcomes.includes(draft.outcome) ? draft.outcome : def?.outcomes[0];
  const comps = data?.competitions.filter((c) => c.matches > 0) || [];
  const teams = table.data && table.data.code === draft.comp ? table.data.rows : [];

  const submit = () => {
    const next = { ...draft, key: mode === 'single' ? def.key : draft.key, outcome: mode === 'single' ? outcome : draft.outcome };
    write(next, { run: '1' });
  };
  const chooseMode = (value) => write(draft, { mode: value });

  const common = { sport: form.sport, comp: form.comp, months: form.months, last: form.last, minRate: form.minRate, minSample: form.minSample, rule: form.rule, venue: form.venue };
  const path = !run
    ? null
    : mode === 'scan'
      ? `/api/simulate/scan${query(common)}`
      : `/api/simulate${query({ ...common, key: form.key, outcome: form.outcome, line: form.line, quarter: form.quarter, team: form.team, odd: form.odd })}`;
  const compNames = Object.fromEntries((data?.competitions || []).map((c) => [c.code, c.name]));

  const openRow = (r) =>
    write(
      { ...form, key: r.key, outcome: r.outcome, line: r.sov && !r.auto ? String(r.sov).split('|').pop() : '', quarter: String(r.quarter || 1) },
      { mode: 'single', run: '1' },
    );

  const coverage = data?.coverage;

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <header>
        <h1 className="title">{t('sim.title')}</h1>
        <p className="text-sm text-muted">{t('sim.intro')}</p>
      </header>
      <Tabs value={mode} onChange={chooseMode} options={[{ value: 'single', label: t('sim.single') }, { value: 'scan', label: t('sim.scan') }]} />
      <Choice
        label="sport"
        value={draft.sport}
        onChange={setSport}
        options={[
          { value: '1', label: t('sport.football') },
          { value: '2', label: t('sport.basketball') },
        ]}
      />
      {options.error && !data && <ErrorBox error={options.error} retry={options.reload} />}
      {!data && !options.error && <Loading />}
      {data && def && (
        <div className="sheet grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
          {mode === 'single' && (
            <>
              <Select
                label={t('sim.bet')}
                className="col-span-2"
                value={def.key}
                onChange={(value) => setDraft((d) => ({ ...d, key: value, outcome: '', line: '' }))}
                options={data.bets.map((b) => ({ value: b.key, label: marketName(b.name) }))}
              />
              <Select label={t('sim.outcome')} value={outcome} onChange={set('outcome')} options={def.outcomes.map((o) => ({ value: o, label: outcomeName(o) }))} />
              {def.quarters && <Select label={t('sim.quarter')} value={draft.quarter} onChange={set('quarter')} options={['1', '2', '3', '4'].map((q) => ({ value: q, label: q }))} />}
              {def.lines && !def.auto && (
                <Select label={t('sim.line')} value={def.lines.includes(draft.line) ? draft.line : def.lines[0]} onChange={set('line')} options={[...def.lines].sort((a, b) => a - b).map((l) => ({ value: l, label: l }))} />
              )}
              {def.auto && (
                <label className="block min-w-0">
                  <span className="label">{t('sim.line')}</span>
                  <input className="field num mt-1" type="number" inputMode="decimal" step="0.5" placeholder={t('sim.auto')} value={draft.line} onChange={(e) => set('line')(e.target.value)} />
                </label>
              )}
              <label className="block min-w-0">
                <span className="label">{t('sim.odd')}</span>
                <input className="field num mt-1" type="number" inputMode="decimal" step="0.05" min="1.01" value={draft.odd} onChange={(e) => set('odd')(e.target.value)} />
              </label>
            </>
          )}
            <Select
              label={t('sim.competition')}
              value={draft.comp}
              onChange={(value) => setDraft((d) => ({ ...d, comp: value, team: '' }))}
              options={[{ value: 'all', label: t('sim.allCompetitions') }, ...comps.map((c) => ({ value: c.code, label: `${c.name} (${c.matches})` }))]}
            />
            {mode === 'single' && teams.length > 0 && (
              <Select label={t('sim.team')} value={draft.team} onChange={set('team')} options={[{ value: '', label: t('sim.allTeams') }, ...teams.map((r) => ({ value: String(r.teamId), label: r.name }))]} />
            )}
            <Select label={t('sim.months')} value={draft.months} onChange={set('months')} options={['3', '6', '12', '24'].map((n) => ({ value: n, label: t('sim.monthsValue', { n }) }))} />
            <Select label={t('sim.last')} value={draft.last} onChange={set('last')} options={['5', '8', '10', '15', '20'].map((n) => ({ value: n, label: n }))} />
            <Select label={t('sim.minRate')} value={draft.minRate} onChange={set('minRate')} options={['0.5', '0.6', '0.65', '0.7', '0.75', '0.8', '0.9'].map((v) => ({ value: v, label: percent(Number(v)) }))} />
            <Select label={t('sim.rule')} value={draft.rule} onChange={set('rule')} options={[{ value: 'both', label: t('sim.ruleBoth') }, { value: 'average', label: t('sim.ruleAverage') }]} />
            <Select label={t('sim.venue')} value={draft.venue} onChange={set('venue')} options={[{ value: 'all', label: t('match.venueAll') }, { value: 'split', label: t('match.venueSplit') }]} />
            <Select label={t('sim.minSample')} value={draft.minSample} onChange={set('minSample')} options={['3', '5', '6', '8', '10'].map((n) => ({ value: n, label: n }))} />
          <button type="button" className="btn-primary col-span-full mt-1 w-full" onClick={submit}>
            {t(mode === 'scan' ? 'sim.scanRun' : 'sim.run')}
          </button>
          {coverage?.matches > 0 && (
            <p className="col-span-full text-2xs text-muted">
              {draft.sport === '2'
                ? t('sim.coverageBasket', { matches: coverage.matches, from: fullDate(coverage.from), to: fullDate(coverage.to) })
                : t('sim.coverage', { matches: coverage.matches, from: fullDate(coverage.from), to: fullDate(coverage.to), odds: coverage.marketOdds })}
            </p>
          )}
        </div>
      )}
      {path && mode === 'single' && <Single path={path} compNames={compNames} />}
      {path && mode === 'scan' && <Scan path={path} open={openRow} />}
    </div>
  );
}
