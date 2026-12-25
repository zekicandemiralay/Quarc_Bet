import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import usePrefs from '../store/prefsStore';
import { dayKey, dayName } from '../lib/format';
import { query } from '../lib/api';
import MatchRow from '../components/MatchRow';
import { Choice, Empty, ErrorBox, Loading, Tabs } from '../components/ui';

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
    <section key={day.start}>
      <h2 className="mb-1 font-cond text-lg font-bold uppercase leading-tight">{dayName(day.start)}</h2>
      <div className="sheet border-t-2 !border-t-ink">
        {day.comps.map(([comp, list]) => (
          <div key={comp} className="border-t border-line first:border-t-0">
            <h3 className="bar normal-case !tracking-normal">{comp}</h3>
            <div className="divide-y divide-line">
              {list.map((m) => (
                <MatchRow key={m.id} match={m} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  ));
}

export default function Matches() {
  const { t } = useTranslation();
  const [scope, setScope] = useState(() => sessionStorage.getItem('bet_scope') || 'day');
  const { sport, setSport, judge } = usePrefs();
  const [comp, setComp] = useState(() => sessionStorage.getItem('bet_comp') || '');
  const chooseComp = (value) => {
    sessionStorage.setItem('bet_comp', value);
    setComp(value);
  };
  const live = useLive((s) => s.matches);
  const { data, error, stale, reload } = useData(`/api/matches${query({ scope, judge })}`, { every: 45000 });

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
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="-mt-3">
        <Tabs
          value={scope}
          onChange={choose}
          options={SCOPES.map((s) => ({ value: s, label: s === 'live' && liveCount ? `${t('matches.live')} ${liveCount}` : t(`matches.${s}`) }))}
        />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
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
        {comps.length > 1 && (
          <select aria-label={t('matches.competition')} className="field !w-auto !h-8 max-w-[9.25rem] font-cond font-semibold" value={chosen} onChange={(e) => chooseComp(e.target.value)}>
            <option value="">{t('matches.allComps')}</option>
            {comps.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}
      </div>
      {[...matches, ...next].some((m) => m.status === 'scheduled' && m.odds) && <p className="text-xs text-muted">{t('matches.oddsKey')}</p>}
      {error && !data && <ErrorBox error={error} retry={reload} />}
      {!data && !error && <Loading />}
      {data && (
        <div className={`space-y-4 ${stale ? 'opacity-50' : ''}`}>
          {matches.length === 0 && <Empty>{t(scope === 'live' ? 'matches.noneLive' : 'matches.none')}</Empty>}
          <Days matches={matches} />
          {next.length > 0 && (
            <>
              <h2 className="border-t-2 border-dashed border-line pt-3 text-sm text-muted">{t('matches.next')}</h2>
              <Days matches={next} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
