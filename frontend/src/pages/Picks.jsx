import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import usePrefs from '../store/prefsStore';
import { query } from '../lib/api';
import { dayName, marketName, odd, outcomeName, percent, time } from '../lib/format';
import Rate from '../components/Rate';
import { OddButton } from '../components/MarketCard';
import { Choice, Empty, ErrorBox, Loading, Select } from '../components/ui';

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem('bet_picks') || '{}');
  } catch {
    return {};
  }
};

export default function Picks() {
  const { t } = useTranslation();
  const { sport, setSport } = usePrefs();
  const [filters, setFilters] = useState(() => ({ hours: 48, minRate: 0.75, last: 10, minOdd: 1.2, ...saved() }));
  const set = (key) => (value) =>
    setFilters((f) => {
      const next = { ...f, [key]: Number(value) };
      localStorage.setItem('bet_picks', JSON.stringify(next));
      return next;
    });
  const { data, error, stale, reload } = useData(`/api/highlights${query({ ...filters, sport: sport || '' })}`, { every: 180000 });

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <header>
        <h1 className="title">{t('picks.title')}</h1>
        <p className="text-sm text-muted">{t('picks.intro')}</p>
      </header>
      <Choice
        label="sport"
        value={sport}
        onChange={setSport}
        options={[
          { value: 0, label: t('sport.all') },
          { value: 1, label: t('sport.football') },
          { value: 2, label: t('sport.basketball') },
        ]}
      />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Select label={t('picks.hours')} value={filters.hours} onChange={set('hours')} options={[24, 48, 72, 96].map((n) => ({ value: n, label: t('picks.hoursValue', { n }) }))} />
        <Select label={t('picks.minRate')} value={filters.minRate} onChange={set('minRate')} options={[0.65, 0.7, 0.75, 0.8, 0.9].map((v) => ({ value: v, label: percent(v) }))} />
        <Select label={t('picks.last')} value={filters.last} onChange={set('last')} options={[6, 8, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
        <Select label={t('picks.minOdd')} value={filters.minOdd} onChange={set('minOdd')} options={[1.01, 1.2, 1.4, 1.6, 2].map((v) => ({ value: v, label: v.toFixed(2) }))} />
      </div>
      <p className="border-l-4 border-accent pl-2 text-xs text-muted">
        {t('picks.caveat')} {data && t('picks.checked', { count: data.matches })}
      </p>
      {error && !data && <ErrorBox error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && data.picks.length === 0 && <Empty>{t('picks.none')}</Empty>}
      {data && data.picks.length > 0 && (
        <ul className={`sheet divide-y divide-line border-t-2 !border-t-ink ${stale ? 'opacity-50' : ''}`}>
          {data.picks.map((p) => (
            <li key={`${p.match.id}:${p.key}@${p.sov}:${p.outcome}`} className="px-3 py-2">
              <Link to={`/match/${p.match.id}`} className="flex items-baseline gap-2 font-cond">
                <span className="min-w-0 flex-1 truncate text-base font-bold">
                  {p.match.home.name} – {p.match.away.name}
                </span>
                <span className="num shrink-0 text-xs text-muted">
                  {dayName(p.match.start)} {time(p.match.start)}
                </span>
              </Link>
              <div className="mt-1 grid grid-cols-[minmax(0,1fr)_4rem_3.5rem] items-center gap-2">
                <p className="min-w-0 text-sm">
                  <b>{outcomeName(p.outcome)}</b> <span className="text-muted">{marketName(p.name)}</span>
                  <span className="num block font-cond text-xs text-muted">
                    {t('match.home')} <b className="text-ink">{p.home.hit}/{p.home.n}</b> · {t('match.away')} <b className="text-ink">{p.away.hit}/{p.away.n}</b>
                    {p.h2h.n > 0 && (
                      <>
                        {' '}· H2H <b className="text-ink">{p.h2h.hit}/{p.h2h.n}</b>
                      </>
                    )}
                  </span>
                </p>
                <span className="min-w-0 text-center">
                  {p.odd ? (
                    <OddButton match={p.match} market={{ key: p.key, sov: p.sov, name: p.name }} outcome={{ name: p.outcome, odd: p.odd }} />
                  ) : (
                    <span className="block text-2xs text-muted">{t('picks.noOdd')}</span>
                  )}
                  {p.foreignOdd && (
                    <span className="num block font-cond text-2xs text-muted" title={t('match.foreignOdd')}>
                      {t('match.foreignShort')} {odd(p.foreignOdd)}
                    </span>
                  )}
                </span>
                <Rate plain rate={p.rate} title={t('match.combined')} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
