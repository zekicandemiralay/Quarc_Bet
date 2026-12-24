import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import usePrefs from '../store/prefsStore';
import { dayName, odd, outcomeName, stamp, time } from '../lib/format';
import MarketCard from '../components/MarketCard';
import { clockOf, quartersOf } from '../components/MatchRow';
import LineExplorer from '../components/LineExplorer';
import FormTable from '../components/FormTable';
import Timeline from '../components/Timeline';
import Standings from '../components/Standings';
import Numbers from '../components/Numbers';
import { Chips, Empty, ErrorBox, Loading, Tabs, TeamLogo } from '../components/ui';

const GROUPS = ['result', 'goals', 'points', 'half', 'team', 'quarters', 'teamQuarters', 'corners', 'cards', 'other'];

/** A foreign bookmaker's result and total: now for a match to come, closing once it has been played. */
function ForeignPrices({ match }) {
  const { t } = useTranslation();
  const f = match.foreign;
  if (!f) return null;
  const prices = [
    ...(f.home && f.away ? [['1', f.home], ...(f.draw ? [['0', f.draw]] : []), ['2', f.away]] : []),
    ...(f.over && f.under ? [['Alt', f.under], ['Üst', f.over]] : []),
  ];
  return (
    <p className="num mt-3 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-0.5 border-t border-line pt-2 text-xs">
      <span className="text-muted">{t(match.status === 'finished' ? 'match.foreignClosing' : 'match.foreignNow', { provider: f.provider })}</span>
      {prices.map(([name, value]) => (
        <span key={name}>
          {name === 'Alt' || name === 'Üst' ? `${f.line} ` : ''}{outcomeName(name)} <b>{odd(value)}</b>
        </span>
      ))}
    </p>
  );
}

function Head({ match }) {
  const { t } = useTranslation();
  const { live, status } = match;
  const state = status === 'live'
    ? [live?.period ? t(`state.${live.period}`, live.period) : t('state.live'), match.sport === 1 && live?.minute && live.period !== 'HT' ? `${live.minute}${live.stoppage ? `+${live.stoppage}` : ''}'` : null,
      match.sport === 2 ? clockOf(live) : null].filter(Boolean).join(' · ')
    : status === 'finished' ? t('state.FT') : status === 'scheduled' ? `${dayName(match.start)} · ${time(match.start)}` : t(`state.${status}`);
  const quarters = quartersOf(match);
  const ht = live && live.home.ht !== null && live.home.ht !== undefined ? [live.home.ht, live.away.ht] : match.ht;

  const side = (team) => (
    <Link to={`/team/${team.id}`} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
      <TeamLogo team={team} size={52} />
      <span className="text-sm font-bold leading-tight">{team.name}</span>
      {team.tracked && team.rank && <span className="text-[11px] text-muted">{team.rank}.</span>}
    </Link>
  );

  return (
    <section className="card p-4">
      <p className="mb-3 text-center text-xs font-semibold text-muted">{match.comp}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2">
        {side(match.home)}
        <div className="px-1 text-center">
          <p className="num text-4xl font-extrabold">{match.score && status !== 'scheduled' ? `${match.score[0]} - ${match.score[1]}` : time(match.start)}</p>
          <p className={`mt-1 flex items-center justify-center gap-1.5 text-xs font-bold ${status === 'live' ? 'text-bad' : 'text-muted'}`}>
            {status === 'live' && <span className="live-dot h-1.5 w-1.5 rounded-full bg-bad" />}
            {state}
          </p>
          {match.sport === 1 && ht && status !== 'scheduled' && <p className="num mt-1 text-xs text-muted">{t('form.ht')} {ht[0]}-{ht[1]}</p>}
        </div>
        {side(match.away)}
      </div>
      {match.sport === 2 && quarters?.length > 0 && status !== 'scheduled' && (
        <table className="num mx-auto mt-3 text-xs">
          <tbody>
            <tr className="text-muted">
              {quarters.map((_, i) => (
                <th key={i} className="px-2 font-medium">{i < 4 ? t('match.q', { n: i + 1 }) : t('match.ot')}</th>
              ))}
            </tr>
            {[0, 1].map((s) => (
              <tr key={s}>
                {quarters.map((q, i) => (
                  <td key={i} className="px-2 text-center font-semibold">{q[s]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ForeignPrices match={match} />
    </section>
  );
}

function Stats({ data, match }) {
  const { t } = useTranslation();
  const [group, setGroup] = useState('all');
  const supported = data.markets.filter((m) => m.supported);
  const groups = GROUPS.filter((g) => supported.some((m) => m.group === g));
  const shown = supported.filter((m) => group === 'all' || m.group === group).sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  const noHistory = !data.history.home.length && !data.history.away.length;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        {data.source === 'iddaa' ? t('match.oddsFrom', { time: data.oddsAt ? stamp(data.oddsAt) : '' }) : match.status === 'scheduled' ? t('match.noOdds') : ''} {t('match.rowsHelp')}{match.foreign ? ` ${t('match.foreignHelp')}` : ''}
      </p>
      {noHistory && <Empty>{t('match.noHistory')}</Empty>}
      <Chips
        label={t('match.stats')}
        value={group}
        onChange={setGroup}
        options={[{ value: 'all', label: t('match.all') }, ...groups.map((g) => ({ value: g, label: t(`match.group.${g}`) }))]}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        {shown.map((m) => (
          <MarketCard key={`${m.key}@${m.sov}`} match={match} market={m} />
        ))}
      </div>
    </div>
  );
}

export default function Match() {
  const { id } = useParams();
  const { t } = useTranslation();
  const [search, setSearch] = useSearchParams();
  const { last, setLast, venue, setVenue } = usePrefs();
  const liveState = useLive((s) => s.matches[id]);
  const { data, error, stale, reload } = useData(`/api/matches/${id}?last=${last}&venue=${venue}`, { every: liveState?.state === 'live' ? 30000 : 120000 });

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
      <Tabs value={tab} onChange={(value) => setSearch({ tab: value }, { replace: true })} options={tabs.map((v) => ({ value: v, label: t(`match.${v}`) }))} />
      {history && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="flex items-center gap-2">
            <span className="label">{t('match.lastN')}</span>
            <Chips label={t('match.lastN')} value={last} onChange={setLast} options={[5, 10, 15, 20].map((n) => ({ value: n, label: String(n) }))} />
          </span>
          <Chips label="venue" value={venue} onChange={setVenue} options={[{ value: 'all', label: t('match.venueAll') }, { value: 'split', label: t('match.venueSplit') }]} />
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
