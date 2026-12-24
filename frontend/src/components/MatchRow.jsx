import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { odd, time } from '../lib/format';
import { TeamLogo } from './ui';

/** A basketball clock; 0:00 means it is not being sent (a time-out, a break), so nothing is shown. */
export const clockOf = (live) =>
  live && live.period !== 'HT' && (live.minute > 0 || live.second > 0) ? `${live.minute ?? 0}:${String(live.second ?? 0).padStart(2, '0')}` : null;

/** The little column on the left: kick-off time, or how far the match has got. */
export function When({ match }) {
  const { t } = useTranslation();
  const { live, status } = match;
  if (status === 'live') {
    const label = live?.minute && match.sport === 1 && live.period !== 'HT' ? `${live.minute}${live.stoppage ? `+${live.stoppage}` : ''}'` : live?.period ? t(`state.${live.period}`, live.period) : t('state.live');
    return (
      <span className="flex flex-col items-center gap-0.5 text-center text-[11px] font-bold leading-tight text-bad">
        <span className="live-dot h-1.5 w-1.5 rounded-full bg-bad" />
        {label}
        {match.sport === 2 && clockOf(live) && (
          <span className="num font-semibold">{clockOf(live)}</span>
        )}
      </span>
    );
  }
  return (
    <span className="num flex flex-col items-center text-xs font-semibold text-muted">
      {status === 'postponed' || status === 'cancelled' ? (
        <span className="text-center text-[11px] leading-tight">{t(`state.${status}`)}</span>
      ) : (
        <>
          {time(match.start)}
          {status === 'finished' && <span className="text-[10px] uppercase">{t('state.FT')}</span>}
        </>
      )}
    </span>
  );
}

function Side({ team, score, strong }) {
  return (
    <span className="flex items-center gap-2">
      <TeamLogo team={team} size={20} />
      <span className={`min-w-0 flex-1 truncate ${team.tracked ? 'font-semibold' : 'text-muted'} ${strong ? '!font-bold !text-ink' : ''}`}>{team.name}</span>
      {score !== null && <span className="num w-7 text-right font-bold">{score}</span>}
    </span>
  );
}

export default function MatchRow({ match }) {
  const { t } = useTranslation();
  const [hs, as] = match.score || [null, null];
  const done = match.status === 'finished';
  return (
    <Link to={`/match/${match.id}`} className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 transition hover:bg-raised">
      <When match={match} />
      <span className="min-w-0 space-y-1 text-sm">
        <Side team={match.home} score={hs} strong={done && hs > as} />
        <Side team={match.away} score={as} strong={done && as > hs} />
      </span>
      <span className="flex w-[7.25rem] justify-end gap-1 sm:w-40">
        {match.status === 'scheduled' &&
          match.odds?.map((o) => (
            <span key={o.name} className="num flex flex-1 flex-col items-center rounded-lg bg-raised px-1 py-1 text-xs font-semibold">
              <span className="text-[10px] font-medium text-muted">{o.name}</span>
              {odd(o.odd)}
            </span>
          ))}
        {match.status !== 'scheduled' && match.ht && (
          <span className="num self-center text-[11px] text-muted">
            {match.sport === 1 ? `${t('form.ht')} ${match.ht[0]}-${match.ht[1]}` : match.periods?.map((p) => `${p[0]}-${p[1]}`).join(' ')}
          </span>
        )}
      </span>
    </Link>
  );
}
