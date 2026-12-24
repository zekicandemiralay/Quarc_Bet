import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSlip, { sameBet } from '../store/slipStore';
import { marketName, odd, outcomeName } from '../lib/format';
import HitBar from './HitBar';

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_3.5rem_2.75rem_2.75rem_2.75rem_3rem] items-center gap-1.5';

const count = (c) => (c && c.n ? `${c.hit}/${c.n}` : '–');

export function OddButton({ match, market, outcome }) {
  const { t } = useTranslation();
  const toggle = useSlip((s) => s.toggle);
  const leg = {
    matchId: match.id, start: match.start, home: match.home.name, away: match.away.name,
    key: market.key, sov: market.sov, outcome: outcome.name, odd: outcome.odd, name: market.name, mbc: market.mbc ?? match.mbc,
  };
  const chosen = useSlip((s) => s.legs.some((l) => sameBet(l, leg)));
  const open = match.status === 'scheduled' && match.start * 1000 > Date.now() && outcome.odd > 1;
  if (!open) return <span className="num block text-center text-xs font-semibold text-muted">{odd(outcome.odd)}</span>;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={`${t('match.addToSlip')}: ${outcomeName(outcome.name)} ${odd(outcome.odd)}`}
      onClick={() => toggle(leg)}
      className={`num w-full rounded-lg border px-1 py-1.5 text-xs font-bold transition ${
        chosen ? 'border-brand bg-brand text-black' : 'border-line bg-raised hover:border-brand'
      }`}
    >
      {odd(outcome.odd)}
    </button>
  );
}

export default function MarketCard({ match, market }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState(false);
  return (
    <section className="card overflow-hidden">
      <header className="flex items-start justify-between gap-2 border-b border-line px-3 py-2">
        <h3 className="text-sm font-semibold">{marketName(market.name)}</h3>
        {market.info && (
          <button type="button" aria-expanded={info} aria-label={t('match.rowsHelp')} onClick={() => setInfo(!info)} className="shrink-0 rounded-full border border-line px-1.5 text-xs text-muted">
            i
          </button>
        )}
      </header>
      {info && <p className="border-b border-line bg-raised px-3 py-2 text-xs text-muted">{market.info}</p>}
      <div className={`${COLUMNS} px-3 pt-2 text-[10px] font-semibold uppercase text-muted`} aria-hidden="true">
        <span>{t('match.outcome')}</span>
        <span className="text-center">{t('match.odd')}</span>
        <span className="text-center">{t('match.home')}</span>
        <span className="text-center">{t('match.away')}</span>
        <span className="truncate text-center">H2H</span>
        <span className="text-right">%</span>
      </div>
      <ul className="pb-1">
        {market.outcomes.map((o) => (
          <li key={o.name} className={`${COLUMNS} px-3 py-1.5`}>
            <span className="truncate text-sm font-medium">{outcomeName(o.name)}</span>
            <span className="min-w-0">
              <OddButton match={match} market={market} outcome={o} />
              {o.foreign && (
                <span className="num mt-0.5 block text-center text-[10px] text-muted" title={t('match.foreignOdd')}>
                  {t('match.foreignShort')} {odd(o.foreign)}
                </span>
              )}
            </span>
            {[o.home, o.away, o.h2h].map((c, i) => (
              <span key={i} className={`num text-center text-xs ${c?.n && c.hit / c.n >= 0.7 ? 'font-bold' : 'text-muted'}`} title={c?.n ? t('match.hitOf', c) : undefined}>
                {count(c)}
              </span>
            ))}
            <HitBar rate={o.rate} title={t('match.combined')} />
          </li>
        ))}
      </ul>
    </section>
  );
}
