import { useTranslation } from 'react-i18next';
import { fullDate, shortDate } from '../lib/format';
import { TeamLogo } from './ui';

const resultOf = ([own, opp]) => (own > opp ? 'W' : own < opp ? 'L' : 'D');
const TONE = { W: 'bg-good text-white', D: 'bg-raised text-ink', L: 'bg-bad text-white' };

export function ResultBadge({ result }) {
  const { t } = useTranslation();
  return <span className={`inline-flex h-5 w-5 items-center justify-center rounded text-[11px] font-bold ${TONE[result]}`}>{t(`form.${result}`)}</span>;
}

const pair = (p) => (p && p[0] !== null && p[1] !== null ? `${p[0]}-${p[1]}` : '–');

export default function FormTable({ rows, sport, title, team }) {
  const { t } = useTranslation();
  const basket = sport === 2;
  return (
    <section className="card overflow-hidden">
      <header className="flex items-center gap-2 border-b border-line px-3 py-2">
        {team && <TeamLogo team={team} size={22} />}
        <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</h3>
        <span className="flex gap-0.5">
          {rows.slice(0, 5).reverse().map((r) => (
            <ResultBadge key={r.id} result={resultOf(r.ft)} />
          ))}
        </span>
      </header>
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-center text-sm text-muted">{t('form.none')}</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[2.75rem_minmax(0,1fr)_auto_1.25rem] items-center gap-2 border-t border-line px-3 py-1.5 first:border-t-0">
              <span className="num text-[11px] text-muted" title={fullDate(r.start)}>
                {shortDate(r.start)}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm">
                  <span className="text-[11px] font-semibold text-muted">{r.venue === 'H' ? t('form.H') : t('form.A')}</span>
                  <TeamLogo team={{ name: r.opponent, logo: r.opponentLogo }} size={16} />
                  <span className="truncate">{r.opponent}</span>
                </span>
                <span className="num block truncate text-[11px] text-muted">
                  {r.comp}
                  {basket && r.periods && ` · ${r.periods.map((p) => `${p[0]}-${p[1]}`).join(' ')}`}
                  {!basket && r.ht[0] !== null && ` · ${t('form.ht')} ${pair(r.ht)}`}
                  {!basket && r.corners[0] !== null && ` · ${t('form.corners')} ${pair(r.corners)}`}
                  {!basket && r.cards[0] !== null && ` · ${t('form.cards')} ${pair(r.cards)}`}
                </span>
              </span>
              <span className="num text-sm font-bold">{pair(r.ft)}</span>
              <ResultBadge result={resultOf(r.ft)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
