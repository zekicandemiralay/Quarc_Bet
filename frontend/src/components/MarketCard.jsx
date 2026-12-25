import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import useSlip, { sameBet } from '../store/slipStore';
import { marketName, odd, outcomeName, price } from '../lib/format';
import Rate from './Rate';

const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_3.75rem_2.5rem_2.5rem_2.5rem_3rem] items-center gap-1 pl-3 pr-2';

const count = (c) => (c && c.n ? `${c.hit}/${c.n}` : '–');
// Bet types whose "1" and "2" do not mean what they usually do: each outcome is spelt out.
const SPELT = new Set(['2_100', '2_113', '2_115', '2_863', '2_864', '2_92', '2_77']);

/** iddaa's price as a button that puts the bet on the coupon; plain figures once it can no longer be taken. */
export function OddButton({ match, market, outcome }) {
  const { t } = useTranslation();
  const toggle = useSlip((s) => s.toggle);
  const leg = {
    matchId: match.id, start: match.start, home: match.home.name, away: match.away.name,
    key: market.key, sov: market.sov, outcome: outcome.name, odd: outcome.odd, name: market.name, mbc: market.mbc ?? match.mbc,
    say: outcome.say, foreign: outcome.foreign,
  };
  const chosen = useSlip((s) => s.legs.some((l) => sameBet(l, leg)));
  const open = match.status === 'scheduled' && match.start * 1000 > Date.now() && outcome.odd > 1;
  if (!open) return <span className="num block text-center font-cond text-sm font-semibold text-muted">{price(outcome.odd)}</span>;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      aria-label={`${t('match.addToSlip')}: ${outcomeName(outcome.name)} ${odd(outcome.odd)}`}
      onClick={() => toggle(leg)}
      className={`num h-8 w-full rounded-sm border font-cond text-base font-bold transition ${
        chosen ? 'border-brand bg-brand text-card' : 'border-line bg-raised hover:border-ink'
      }`}
    >
      {odd(outcome.odd)}
    </button>
  );
}

/** One bet type: a row per outcome, with how often it came true for each side. */
export default function MarketCard({ match, market }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState(false);
  return (
    <section className="sheet">
      <header className="flex items-center gap-2 border-b border-line bg-raised py-1 pl-3 pr-2">
        <h3 className="min-w-0 flex-1 font-cond text-base font-bold leading-tight">{marketName(market.name)}</h3>
        {market.info && (
          <button type="button" aria-expanded={info} aria-label={t('match.rowsHelp')} onClick={() => setInfo(!info)} className="h-6 w-6 shrink-0 font-cond text-sm font-bold text-muted hover:text-ink">
            ?
          </button>
        )}
      </header>
      {info && <p className="border-b border-line px-3 py-2 text-xs text-muted">{market.info}</p>}
      <div className={`${COLUMNS} border-b border-line py-0.5 text-2xs font-semibold uppercase text-muted`} aria-hidden="true">
        <span>{t('match.outcome')}</span>
        <span className="text-center normal-case">iddaa</span>
        <span className="text-center">{t('match.home')}</span>
        <span className="text-center">{t('match.away')}</span>
        <span className="truncate text-center">H2H</span>
        <span className="text-center">%</span>
      </div>
      <ul className="divide-y divide-line">
        {market.outcomes.map((o) => (
          <li key={o.name} className={`${COLUMNS} min-h-10 py-1`}>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{outcomeName(o.name)}</span>
              {SPELT.has(market.key) && o.say && <span className="block text-2xs leading-tight text-muted">{marketName(o.say)}</span>}
            </span>
            <span className="min-w-0">
              <OddButton match={match} market={market} outcome={o} />
              {o.foreign && (
                <span className="num block text-center font-cond text-2xs text-muted" title={t('match.foreignOdd')}>
                  {t('match.foreignShort')} {odd(o.foreign)}
                </span>
              )}
              {o.worth?.verdict === 'good' && <span className="block bg-good text-center font-cond text-2xs font-bold text-white">{t('match.goodPrice')}</span>}
              {o.goodFrom && o.worth?.verdict !== 'good' && (
                <span className="num block whitespace-nowrap text-center font-cond text-2xs font-semibold">{t('match.goodFrom', { odd: odd(o.goodFrom) })}</span>
              )}
            </span>
            {[o.home, o.away, o.h2h].map((c, i) => (
              <span key={i} className={`num text-center font-cond text-sm ${c?.n && c.hit / c.n >= 0.7 ? 'font-bold' : 'text-muted'}`} title={c?.n ? t('match.hitOf', c) : undefined}>
                {count(c)}
              </span>
            ))}
            <Rate rate={o.rate} title={t('match.combined')} />
          </li>
        ))}
      </ul>
    </section>
  );
}
