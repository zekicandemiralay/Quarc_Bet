import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import usePrefs from '../store/prefsStore';
import useSlip, { sameBet } from '../store/slipStore';
import { query } from '../lib/api';
import { bookName, dayName, marketName, odd, outcomeName, percent, time } from '../lib/format';
import JudgeSelect from '../components/JudgeSelect';
import { OddButton } from '../components/MarketCard';
import { Choice, Empty, ErrorBox, Loading, Select } from '../components/ui';

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem('bet_picks') || '{}');
  } catch {
    return {};
  }
};

const TONE = { good: 'bg-good text-white', even: 'bg-accent text-black', bad: 'bg-bad text-white', unknown: 'bg-line text-ink', noOdd: 'bg-line text-ink' };

function Cell({ label, children, note }) {
  return (
    <div className="min-w-0 px-1 py-1">
      <dt className="truncate text-2xs text-muted">{label}</dt>
      <dd className="num flex h-8 items-center justify-center font-cond text-lg font-bold">{children}</dd>
      <dd className="num text-2xs leading-tight text-muted">{note}&nbsp;</dd>
    </div>
  );
}

/** One pick: what has to happen, both prices, and whether iddaa's is worth taking. */
function Pick({ pick: p }) {
  const { t } = useTranslation();
  const w = p.worth;
  const onSlip = useSlip((s) => s.legs.find((l) => l.matchId === p.match.id));
  const swaps = p.odd && onSlip && !sameBet(onSlip, { matchId: p.match.id, key: p.key, sov: p.sov, outcome: p.outcome });
  const verdict = !p.odd ? 'noOdd' : w?.verdict || 'unknown';
  // The team-quarter numbers are our own, not something iddaa lists.
  const bet = p.key.startsWith('x_') ? marketName(p.name) : t('picks.as', { market: marketName(p.name), outcome: outcomeName(p.outcome) });
  return (
    <li className="px-3 py-2.5">
      <Link to={`/match/${p.match.id}`} className="flex items-baseline gap-2 text-xs text-muted">
        <span className="min-w-0 flex-1 truncate font-semibold">
          {p.match.home.name} – {p.match.away.name}
        </span>
        <span className="num shrink-0">
          {dayName(p.match.start)} {time(p.match.start)}
        </span>
      </Link>
      <p className="mt-1 font-cond text-xl font-bold leading-tight">{marketName(p.say) || `${marketName(p.name)}: ${outcomeName(p.outcome)}`}</p>
      <p className="text-xs text-muted">{bet}</p>
      <dl className="mt-1.5 grid grid-cols-4 divide-x divide-line border border-line text-center">
        <Cell label={t('picks.iddaa')}>
          {p.odd ? <OddButton match={p.match} market={{ key: p.key, sov: p.sov, name: p.name }} outcome={{ name: p.outcome, odd: p.odd, say: p.say, foreign: p.foreignOdd }} /> : '–'}
        </Cell>
        <Cell label={p.by ? bookName(p.by) : t('picks.foreign')} note={p.foreignOdd ? '' : t('picks.noForeign')}>
          {odd(p.foreignOdd)}
        </Cell>
        <Cell label={t('picks.chance')} note={w?.from ? t(`picks.from.${w.from}`) : ''}>
          {w?.chance != null ? percent(w.chance) : '–'}
        </Cell>
        <Cell label={t('picks.record')} note={`${p.home.hit}/${p.home.n} · ${p.away.hit}/${p.away.n}`}>
          {percent(p.rate)}
        </Cell>
      </dl>
      <p className="mt-1.5 text-sm">
        <span className={`mr-2 inline-block px-1.5 font-cond font-bold uppercase ${TONE[verdict]}`}>{t(`picks.verdict.${verdict}`)}</span>
        {t(`picks.why.${verdict}`, { n: Math.abs(w?.per100 ?? 0), need: percent(w?.needed) })}
      </p>
      {p.goodFrom && <p className="num mt-1 text-sm font-semibold">{t('picks.goodFrom', { odd: odd(p.goodFrom) })}</p>}
      {w?.from === 'iddaa' && <p className="mt-1 text-xs text-muted">{t('picks.ownOnly')}</p>}
      {swaps && <p className="mt-1 text-xs text-muted">{t('slip.swaps')}</p>}
      {p.doubt && <p className="mt-1 text-xs text-bad">{t('picks.doubt', { rate: percent(p.rate), chance: percent(w.chance) })}</p>}
    </li>
  );
}

export default function Picks() {
  const { t } = useTranslation();
  const { sport, setSport, judge } = usePrefs();
  const [filters, setFilters] = useState(() => ({ hours: 48, minRate: 0.75, last: 10, minOdd: 1.2, ...saved() }));
  const set = (key) => (value) =>
    setFilters((f) => {
      const next = { ...f, [key]: Number(value) };
      localStorage.setItem('bet_picks', JSON.stringify(next));
      return next;
    });
  const { data, error, stale, reload } = useData(`/api/highlights${query({ ...filters, sport: sport || '', judge })}`, { every: 180000 });
  const priced = data?.picks.filter((p) => p.odd) || [];
  const good = priced.filter((p) => p.worth?.verdict === 'good').length;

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
      {sport !== 2 && <JudgeSelect judges={data?.judges} />}
      {priced.length > 0 && (
        <p className={`border-l-4 pl-2 text-sm font-semibold ${good ? 'border-good' : 'border-bad'}`}>{good ? t('picks.goodCount', { count: good }) : t('picks.noneGood')}</p>
      )}
      <p className="text-xs text-muted">
        {t('picks.caveat')} {data && t('picks.checked', { count: data.matches })}
      </p>
      {error && !data && <ErrorBox error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && data.picks.length === 0 && <Empty>{t('picks.none')}</Empty>}
      {data && data.picks.length > 0 && (
        <ul className={`sheet divide-y-4 divide-page border-t-2 !border-t-ink ${stale ? 'opacity-50' : ''}`}>
          {data.picks.map((p) => (
            <Pick key={`${p.match.id}:${p.key}@${p.sov}:${p.outcome}`} pick={p} />
          ))}
        </ul>
      )}
    </div>
  );
}
