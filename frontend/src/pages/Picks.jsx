import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import usePrefs from '../store/prefsStore';
import { query } from '../lib/api';
import { dayName, marketName, odd, outcomeName, percent, time } from '../lib/format';
import HitBar from '../components/HitBar';
import { OddButton } from '../components/MarketCard';
import { Chips, Empty, ErrorBox, Loading, Select, TeamLogo } from '../components/ui';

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
    <div className="space-y-3">
      <header>
        <h1 className="text-lg font-extrabold">{t('picks.title')}</h1>
        <p className="text-xs text-muted">{t('picks.intro')}</p>
      </header>
      <Chips
        label="sport"
        value={sport}
        onChange={setSport}
        options={[
          { value: 0, label: t('sport.all') },
          { value: 1, label: `⚽ ${t('sport.football')}` },
          { value: 2, label: `🏀 ${t('sport.basketball')}` },
        ]}
      />
      <div className="card grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
        <Select label={t('picks.hours')} value={filters.hours} onChange={set('hours')} options={[24, 48, 72, 96].map((n) => ({ value: n, label: t('picks.hoursValue', { n }) }))} />
        <Select label={t('picks.minRate')} value={filters.minRate} onChange={set('minRate')} options={[0.65, 0.7, 0.75, 0.8, 0.9].map((v) => ({ value: v, label: percent(v) }))} />
        <Select label={t('picks.last')} value={filters.last} onChange={set('last')} options={[6, 8, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
        <Select label={t('picks.minOdd')} value={filters.minOdd} onChange={set('minOdd')} options={[1.01, 1.2, 1.4, 1.6, 2].map((v) => ({ value: v, label: v.toFixed(2) }))} />
      </div>
      <p className="text-xs text-muted">
        {t('picks.caveat')} {data && t('picks.checked', { count: data.matches })}
      </p>
      {error && !data && <ErrorBox error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <ul className={`grid gap-2 lg:grid-cols-2 ${stale ? 'opacity-50' : ''}`}>
          {data.picks.length === 0 && <li className="lg:col-span-2"><Empty>{t('picks.none')}</Empty></li>}
          {data.picks.map((p) => (
            <li key={`${p.match.id}:${p.key}@${p.sov}:${p.outcome}`} className="card p-3">
              <Link to={`/match/${p.match.id}`} className="flex items-center gap-2 text-sm">
                <TeamLogo team={p.match.home} size={18} />
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {p.match.home.name} – {p.match.away.name}
                </span>
                <span className="num shrink-0 text-xs text-muted">
                  {dayName(p.match.start)} {time(p.match.start)}
                </span>
              </Link>
              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_4rem_3.5rem] items-center gap-2">
                <p className="min-w-0 text-sm">
                  <span className="block truncate text-xs text-muted">{marketName(p.name)}</span>
                  <b>{outcomeName(p.outcome)}</b>
                </p>
                <span className="min-w-0 text-center">
                  {p.odd ? (
                    <OddButton match={p.match} market={{ key: p.key, sov: p.sov, name: p.name }} outcome={{ name: p.outcome, odd: p.odd }} />
                  ) : (
                    <span className="block text-[10px] leading-tight text-muted">{t('picks.noOdd')}</span>
                  )}
                  {p.foreignOdd && (
                    <span className="num mt-0.5 block text-[10px] text-muted" title={t('match.foreignOdd')}>
                      {t('match.foreignShort')} {odd(p.foreignOdd)}
                    </span>
                  )}
                </span>
                <HitBar rate={p.rate} title={t('match.combined')} />
              </div>
              <p className="num mt-1.5 text-xs text-muted">
                {t('match.home')} <b className="text-ink">{p.home.hit}/{p.home.n}</b> · {t('match.away')} <b className="text-ink">{p.away.hit}/{p.away.n}</b>
                {p.h2h.n > 0 && (
                  <>
                    {' '}· H2H <b className="text-ink">{p.h2h.hit}/{p.h2h.n}</b>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
