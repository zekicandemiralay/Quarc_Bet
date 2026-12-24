import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import usePrefs from '../store/prefsStore';
import { dayKey, dayName } from '../lib/format';
import MatchRow from '../components/MatchRow';
import { Chips, Empty, ErrorBox, Loading, Tabs } from '../components/ui';

const SCOPES = ['live', 'day', 'upcoming', 'results'];

// The Turkish leagues lead, then the big ones; everything else follows in the order it is played.
const FIRST = ['tur.1', 'bsl', 'eng.1', 'esp.1', 'ita.1', 'ger.1', 'fra.1', 'uefa.champions', 'euroleague', 'uefa.europa', 'uefa.europa.conf',
  'ned.1', 'por.1', 'bel.1', 'nba'];
const placeOf = (m) => {
  const at = FIRST.indexOf(m.compCode);
  return at < 0 ? FIRST.length : at;
};

/** Day by day, and within a day competition by competition. */
function grouped(matches) {
  const days = new Map();
  for (const m of matches) {
    const day = dayKey(m.start);
    if (!days.has(day)) days.set(day, { start: m.start, comps: new Map() });
    const comps = days.get(day).comps;
    const comp = m.comp || '—';
    if (!comps.has(comp)) comps.set(comp, []);
    comps.get(comp).push(m);
  }
  return [...days.values()].map((d) => ({ start: d.start, comps: [...d.comps].sort((a, b) => placeOf(a[1][0]) - placeOf(b[1][0])) }));
}

function Days({ matches }) {
  return grouped(matches).map((day) => (
    <section key={day.start} className="space-y-2">
      <h2 className="px-1 pt-1 text-xs font-bold uppercase tracking-wide text-muted">{dayName(day.start)}</h2>
      {day.comps.map(([comp, list]) => (
        <div key={comp} className="card overflow-hidden">
          <h3 className="border-b border-line bg-raised px-3 py-1.5 text-xs font-semibold">{comp}</h3>
          <div className="divide-y divide-line">
            {list.map((m) => (
              <MatchRow key={m.id} match={m} />
            ))}
          </div>
        </div>
      ))}
    </section>
  ));
}

export default function Matches() {
  const { t } = useTranslation();
  const [scope, setScope] = useState(() => sessionStorage.getItem('bet_scope') || 'day');
  const { sport, setSport } = usePrefs();
  const [comp, setComp] = useState(() => sessionStorage.getItem('bet_comp') || '');
  const chooseComp = (value) => {
    sessionStorage.setItem('bet_comp', value);
    setComp(value);
  };
  const live = useLive((s) => s.matches);
  const { data, error, stale, reload } = useData(`/api/matches?scope=${scope}`, { every: 45000 });

  const choose = (value) => {
    sessionStorage.setItem('bet_scope', value);
    setScope(value);
  };
  const bySport = (list) => (sport ? list.filter((m) => m.sport === sport) : list).map((m) => withLive(m, live));
  let matches = data ? bySport(data.matches) : [];
  if (scope === 'live') matches = matches.filter((m) => m.status === 'live');
  let next = data && scope === 'day' ? bySport(data.next) : [];
  // One competition at a time, out of those on the screen.
  const comps = [...new Map([...matches, ...next].sort((a, b) => placeOf(a) - placeOf(b)).map((m) => [m.comp || '—', m])).keys()];
  const chosen = comps.includes(comp) ? comp : '';
  if (chosen) {
    matches = matches.filter((m) => (m.comp || '—') === chosen);
    next = next.filter((m) => (m.comp || '—') === chosen);
  }
  const liveCount = data?.liveCount || 0;

  return (
    <div className="space-y-3">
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
      <Tabs
        value={scope}
        onChange={choose}
        options={SCOPES.map((s) => ({ value: s, label: s === 'live' && liveCount ? `${t('matches.live')} (${liveCount})` : t(`matches.${s}`) }))}
      />
      {comps.length > 1 && (
        <Chips label={t('matches.competition')} value={chosen} onChange={chooseComp} options={[{ value: '', label: t('matches.allComps') }, ...comps.map((c) => ({ value: c, label: c }))]} />
      )}
      {error && !data && <ErrorBox error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className={`space-y-3 ${stale ? 'opacity-50' : ''}`}>
          {matches.length === 0 && <Empty>{t(scope === 'live' ? 'matches.noneLive' : 'matches.none')}</Empty>}
          <Days matches={matches} />
          {next.length > 0 && (
            <>
              <h2 className="px-1 pt-3 text-sm font-bold">{t('matches.next')}</h2>
              <Days matches={next} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
