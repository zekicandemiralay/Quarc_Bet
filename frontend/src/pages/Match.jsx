import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import usePrefs from '../store/prefsStore';
import { bookName, dayName, odd, outcomeName, stamp, time } from '../lib/format';
import { query } from '../lib/api';
import MarketCard from '../components/MarketCard';
import { clockOf, quartersOf } from '../components/MatchRow';
import LineExplorer from '../components/LineExplorer';
import JudgeSelect from '../components/JudgeSelect';
import FormTable from '../components/FormTable';
import Timeline from '../components/Timeline';
import Standings from '../components/Standings';
import Numbers from '../components/Numbers';
import { Choice, Empty, ErrorBox, Loading, Tabs, TeamLogo } from '../components/ui';

const GROUPS = ['result', 'goals', 'points', 'half', 'team', 'quarters', 'teamQuarters', 'corners', 'cards', 'other'];
// The plain result and double chance head their group, before the combined bets.
const LEADING = ['1_1', '1_2', '2_92'];
const rank = (m) => {
  const lead = LEADING.indexOf(m.key);
  return GROUPS.indexOf(m.group) * 10 + (lead < 0 ? LEADING.length : lead);
};

/** A foreign bookmaker's result and total: now for a match to come, closing once it has been played. */
function ForeignPrices({ match }) {
  const { t } = useTranslation();
  const f = match.foreign;
  if (!f) return null;
  const prices = [
    ...(f.home && f.away ? [['1', f.home], ...(f.draw ? [['0', f.draw]] : []), ['2', f.away]] : []),
    ...(f.over && f.under ? [['Alt', f.under], ['Üst', f.over]] : []),
  ];
  if (!prices.length) return null;
  return (
    <section className="sheet">
      <h2 className="bar !normal-case !tracking-normal">{t(match.status === 'finished' ? 'match.foreignClosing' : 'match.foreignNow', { provider: bookName(f.provider) })}</h2>
      <dl className="num flex divide-x divide-line">
        {prices.map(([name, value]) => (
          <div key={name} className="min-w-0 flex-1 px-1 py-1.5 text-center font-cond">
            <dt className="truncate text-xs text-muted">
              {outcomeName(name)}
              {name === 'Alt' || name === 'Üst' ? ` ${f.line}` : ''}
            </dt>
            <dd className="text-lg font-bold leading-tight">{odd(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The scoreboard. */
/** European bookmakers' result and 2.5 goal prices, under iddaa's for the same bets. Read twice a week, not live. */
function Books({ data }) {
  const { t } = useTranslation();
  const judge = usePrefs((s) => s.judge);
  if (!data.books?.list.length) return null;
  const odds = (find) => Object.fromEntries((data.markets.find(find)?.outcomes || []).map((o) => [o.name, o.odd]));
  const result = odds((m) => m.key === '1_1');
  const goals = odds((m) => m.key === '2_101' && Number(m.sov) === 2.5);
  const rows = [
    { id: 'iddaa', label: 'iddaa', values: [result['1'], result['0'], result['2'], goals.Alt, goals['Üst']] },
    ...data.books.list.map((b) => ({
      id: b.id,
      label: bookName(b.name),
      values: [b.home, b.draw, b.away, b.under, b.over],
    })),
  ];
  return (
    <section className="sheet">
      <h2 className="bar">{t('match.books')}</h2>
      <table className="num w-full font-cond text-sm">
        <thead>
          <tr className="text-xs text-muted">
            <th className="px-3 py-1 text-left font-medium">{t('match.bookmaker')}</th>
            {['1', '0', '2'].map((name) => (
              <th key={name} className="px-1 py-1 text-right font-medium">
                {name}
              </th>
            ))}
            {['Alt', 'Üst'].map((name) => (
              <th key={name} className="whitespace-nowrap px-1 py-1 text-right font-medium last:pr-3">
                {outcomeName(name)} 2.5
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className={`border-t border-line ${r.id === 'iddaa' ? 'bg-accent/25 font-bold' : r.id === judge ? 'bg-raised font-bold' : ''}`}>
              <td className="max-w-0 truncate px-3 py-1" style={{ width: '36%' }}>
                {r.label}
              </td>
              {r.values.map((value, i) => (
                <td key={i} className="px-1 py-1 text-right last:pr-3">
                  {value ? odd(value) : '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-line px-3 py-1 text-xs text-muted">{t('match.booksAt', { time: stamp(data.books.at) })}</p>
    </section>
  );
}

function Head({ match }) {
  const { t } = useTranslation();
  const { live, status } = match;
  const state = status === 'live'
    ? [live?.period ? t(`state.${live.period}`, live.period) : t('state.live'), match.sport === 1 && live?.minute && live.period !== 'HT' ? `${live.minute}${live.stoppage ? `+${live.stoppage}` : ''}'` : null,
      match.sport === 2 ? clockOf(live) : null].filter(Boolean).join(' · ')
    : status === 'finished' ? t('state.FT') : status === 'scheduled' ? dayName(match.start) : t(`state.${status}`);
  const quarters = quartersOf(match);
  const ht = live && live.home.ht !== null && live.home.ht !== undefined ? [live.home.ht, live.away.ht] : match.ht;
  const scored = match.score && status !== 'scheduled';

  const side = (team) => (
    <Link to={`/team/${team.id}`} className="flex min-w-0 flex-col items-center gap-2 text-center">
      {/* A white patch: many crests are drawn for a light background. */}
      <span className="flex h-16 w-16 items-center justify-center rounded-sm bg-white text-black [--line:219_224_218] [--ink:17_22_19]">
        <TeamLogo team={team} size={48} />
      </span>
      <span className="font-cond text-xl font-bold leading-none">{team.name}</span>
      {team.tracked && team.rank && <span className="num -mt-1 font-cond text-xs text-white/60">{team.rank}.</span>}
    </Link>
  );

  return (
    <section className="-mx-3 -mt-3 bg-mast text-white sm:mx-0 sm:mt-0">
      <p className="border-b border-white/15 px-3 py-1.5 text-center font-cond text-sm font-semibold text-white/75">{match.comp}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 px-3 py-4">
        {side(match.home)}
        <div className="px-1 pt-1 text-center">
          <p className="num font-cond text-5xl font-bold leading-none">{scored ? `${match.score[0]} - ${match.score[1]}` : time(match.start)}</p>
          <p className={`mx-auto mt-2 inline-block font-cond text-sm font-bold uppercase ${status === 'live' ? 'bg-[#d51f26] px-2 text-white' : 'text-white/75'}`}>{state}</p>
          {match.sport === 1 && ht && status !== 'scheduled' && <p className="num mt-1 font-cond text-sm text-white/70">{t('form.ht')} {ht[0]}-{ht[1]}</p>}
        </div>
        {side(match.away)}
      </div>
      {match.sport === 2 && quarters?.length > 0 && status !== 'scheduled' && (
        <table className="num w-full table-fixed border-t border-white/15 font-cond text-sm">
          <tbody>
            <tr className="text-white/60">
              <th className="w-2/5" />
              {quarters.map((_, i) => (
                <th key={i} className="pt-1 text-xs font-medium">{i < 4 ? t('match.q', { n: i + 1 }) : t('match.ot')}</th>
              ))}
            </tr>
            {[0, 1].map((s) => (
              <tr key={s} className="[&:last-child>td]:pb-2">
                <td className="truncate pl-3 font-semibold text-white/80">{(s ? match.away : match.home).name}</td>
                {quarters.map((q, i) => (
                  <td key={i} className="text-center font-bold">{q[s]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Stats({ data, match }) {
  const { t } = useTranslation();
  const [group, setGroup] = useState('all');
  const supported = data.markets.filter((m) => m.supported);
  const groups = GROUPS.filter((g) => supported.some((m) => m.group === g));
  const shown = supported.filter((m) => group === 'all' || m.group === group).sort((a, b) => rank(a) - rank(b));
  const noHistory = !data.history.home.length && !data.history.away.length;
  const source = data.source === 'iddaa' ? t('match.oddsFrom', { time: data.oddsAt ? stamp(data.oddsAt) : '' }) : match.status === 'scheduled' ? t('match.noOdds') : '';

  return (
    <div className="space-y-3">
      {match.status === 'scheduled' && match.sport === 1 && data.books && <JudgeSelect judges={data.judges} />}
      <ForeignPrices match={match} />
      <Books data={data} />
      {noHistory && <Empty>{t('match.noHistory')}</Empty>}
      <Choice
        strip
        label={t('match.stats')}
        value={group}
        onChange={setGroup}
        options={[{ value: 'all', label: t('match.all') }, ...groups.map((g) => ({ value: g, label: t(`match.group.${g}`) }))]}
      />
      {source && <p className="text-xs text-muted">{source}</p>}
      <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
        {shown.map((m) => (
          <MarketCard key={`${m.key}@${m.sov}`} match={match} market={m} />
        ))}
      </div>
      <p className="text-xs text-muted">
        {t('match.rowsHelp')}
        {` ${match.foreign ? `${t('match.foreignHelp')} ${t('match.worthHelp')} ${t('match.goodFromHelp')}` : t('match.noForeign')}`}
      </p>
    </div>
  );
}

export default function Match() {
  const { id } = useParams();
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const { last, setLast, venue, setVenue, judge } = usePrefs();
  const liveState = useLive((s) => s.matches[id]);
  const { data, error, stale, reload } = useData(`/api/matches/${id}${query({ last, venue, judge })}`, { every: liveState?.state === 'live' ? 30000 : 120000 });

  if (error && !data) return <ErrorBox error={error} retry={reload} />;
  if (!data || String(data.match.id) !== String(id)) return <Loading />;

  const match = withLive(data.match, liveState ? { [data.match.id]: liveState } : {});
  // Goals, cards and possession: only football has them, so only a football match has that tab.
  const events = match.sport === 1 && (match.status === 'live' || match.status === 'finished');
  const tabs = ['stats', 'numbers', 'lines', 'form', ...(events ? ['live'] : []), ...(data.standings ? ['table'] : [])];
  const fallback = events && match.status === 'live' ? 'live' : 'stats';
  const tab = tabs.includes(search.get('tab')) ? search.get('tab') : fallback;
  const history = ['stats', 'numbers', 'lines', 'form'].includes(tab);

  return (
    <div className="space-y-3">
      <Head match={match} />
      <div className="!mt-0">
        <Tabs value={tab} onChange={(value) => setSearch({ tab: value }, { replace: true })} options={tabs.map((v) => ({ value: v, label: t(`match.${v}`) }))} />
      </div>
      {history && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <span className="label">{t('match.lastN')}</span>
            <Choice label={t('match.lastN')} value={last} onChange={setLast} options={[5, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
          </span>
          <Choice label="venue" value={venue} onChange={setVenue} options={[{ value: 'all', label: t('match.venueAll') }, { value: 'split', label: t('match.venueSplit') }]} />
        </div>
      )}
      <div className={stale ? 'opacity-50' : ''}>
        {tab === 'stats' && <Stats data={data} match={match} />}
        {tab === 'numbers' && (
          <Numbers
            sport={match.sport}
            columns={[{ title: match.home.name, numbers: data.numbers.home }, { title: match.away.name, numbers: data.numbers.away }]}
          />
        )}
        {tab === 'lines' && <LineExplorer match={match} history={data.history} />}
        {tab === 'form' && (
          <div className="space-y-3">
            <p className="text-xs text-muted">{t('form.venueNote')}</p>
            <div className="grid gap-3 lg:grid-cols-2">
              <FormTable team={match.home} title={match.home.name} rows={data.history.home} sport={match.sport} />
              <FormTable team={match.away} title={match.away.name} rows={data.history.away} sport={match.sport} />
            </div>
            <FormTable title={`${t('form.h2h')} (${match.home.name})`} rows={data.history.h2h} sport={match.sport} />
          </div>
        )}
        {tab === 'live' && <Timeline match={match} live={match.live} />}
        {tab === 'table' && <Standings table={data.standings} highlight={[match.home.id, match.away.id]} />}
      </div>
    </div>
  );
}
