import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { odd, price, time } from '../lib/format';
import { TeamLogo } from './ui';

/** A basketball clock; 0:00 means it is not being sent (a time-out, a break), so nothing is shown. */
export const clockOf = (live) =>
  live && live.period !== 'HT' && (live.minute > 0 || live.second > 0) ? `${live.minute ?? 0}:${String(live.second ?? 0).padStart(2, '0')}` : null;

/** A basketball score quarter by quarter as [home, away] pairs: the live ones while there are any. */
export const quartersOf = (match) => {
  const { live } = match;
  return live?.home?.q?.length ? live.home.q.map((v, i) => [v, live.away.q?.[i] ?? 0]) : match.periods || [];
};

/** The narrow column on the left: kick-off time, or how far the match has got. */
export function When({ match }) {
  const { t } = useTranslation();
  const { live, status } = match;
  if (status === 'live') {
    const quarter = /^Q([1-4])$/.exec(live?.period || '')?.[1];
    const label = live?.minute && match.sport === 1 && live.period !== 'HT'
      ? `${live.minute}${live.stoppage ? `+${live.stoppage}` : ''}'`
      : quarter ? t('match.q', { n: quarter }) : live?.period === 'HT' ? t('form.ht') : live?.period ? t(`state.${live.period}`, live.period) : t('state.live');
    return (
      <span className="num flex flex-col items-center text-center font-cond text-sm font-bold leading-tight text-bad">
        {label}
        {match.sport === 2 && clockOf(live) && <span className="text-xs font-semibold">{clockOf(live)}</span>}
        <span className="live-dot mt-1 h-0.5 w-4 bg-bad" />
      </span>
    );
  }
  return (
    <span className="num flex flex-col items-center font-cond text-sm font-semibold leading-tight text-muted">
      {status === 'postponed' || status === 'cancelled' ? (
        <span className="text-center text-2xs">{t(`state.${status}`)}</span>
      ) : (
        <>
          {time(match.start)}
          {status === 'finished' && <span className="text-2xs uppercase">{t('state.FT')}</span>}
        </>
      )}
    </span>
  );
}

function Side({ team, tone }) {
  return (
    <span className="flex h-6 items-center gap-2">
      <TeamLogo team={team} size={18} />
      <span className={`min-w-0 truncate ${team.tracked ? 'font-semibold' : ''} ${tone}`}>{team.name}</span>
    </span>
  );
}

export default function MatchRow({ match }) {
  const { t } = useTranslation();
  const [hs, as] = match.score || [null, null];
  const done = match.status === 'finished';
  const live = match.status === 'live';
  const played = match.status !== 'scheduled' && match.score;
  const quarters = match.sport === 2 && played ? quartersOf(match) : [];
  const abroad = { 1: match.foreign?.home, 0: match.foreign?.draw, 2: match.foreign?.away };
  // Once a match is over the winner is printed dark and the loser pale.
  const tone = (own, other) => (done && own < other ? 'text-muted' : '');
  return (
    <Link to={`/match/${match.id}`} className="flex items-stretch transition hover:bg-raised">
      <span className="flex w-12 shrink-0 items-center justify-center">
        <When match={match} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center py-1.5 pl-1 text-sm">
        <Side team={match.home} tone={tone(hs, as)} />
        <Side team={match.away} tone={tone(as, hs)} />
      </span>
      {played && (
        <span className={`num flex w-10 shrink-0 flex-col items-end justify-center font-cond text-lg font-bold ${live ? 'text-bad' : ''}`}>
          <span className={`h-6 leading-6 ${tone(hs, as)}`}>{hs}</span>
          <span className={`h-6 leading-6 ${tone(as, hs)}`}>{as}</span>
        </span>
      )}
      {quarters.length > 0 && (
        // One line per team, level with its name.
        <span className="num ml-2 flex shrink-0 flex-col justify-center border-l border-line pl-1 font-cond text-xs text-muted">
          {[0, 1].map((side) => (
            <span key={side} className="flex h-6 items-center">
              {quarters.map((q, i) => (
                <span key={i} className="w-5 text-right">{q[side]}</span>
              ))}
            </span>
          ))}
        </span>
      )}
      {match.sport === 1 && played && (
        <span className="num flex w-12 shrink-0 items-center justify-end font-cond text-2xs text-muted">
          {match.ht && `${t('form.ht')} ${match.ht[0]}-${match.ht[1]}`}
        </span>
      )}
      {match.status === 'scheduled' &&
        match.odds?.map((o) => (
          <span key={o.name} className="num flex w-11 shrink-0 flex-col items-center justify-center border-l border-line font-cond leading-none">
            <span className="mb-1 text-2xs text-muted">{o.name}</span>
            <span className="text-sm font-bold">{price(o.odd)}</span>
            <span className="mt-1 text-2xs text-muted">{odd(abroad[o.name])}</span>
          </span>
        ))}
      <span className={match.status === 'scheduled' ? 'w-0' : 'w-3'} />
    </Link>
  );
}
