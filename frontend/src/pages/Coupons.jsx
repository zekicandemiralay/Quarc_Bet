import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import { api, query } from '../lib/api';
import usePrefs from '../store/prefsStore';
import { fullDate, marketName, odd, outcomeName, signed, time } from '../lib/format';
import { Empty, ErrorBox, Loading, Stat } from '../components/ui';

const STATUS_TONE = { open: 'bg-accent text-black', won: 'bg-good text-white', lost: 'bg-bad text-white', void: 'bg-line text-ink' };
const MARK = { open: '·', won: '✓', lost: '✕', void: '↺' };
const money = (v) => Number(v || 0).toFixed(2);

function Leg({ leg, live }) {
  const { t } = useTranslation();
  const match = leg.match ? withLive(leg.match, live) : null;
  return (
    <li className="flex items-center gap-2 px-3 py-1.5">
      <span className={`w-4 text-center font-bold ${leg.status === 'won' ? 'text-good' : leg.status === 'lost' ? 'text-bad' : 'text-muted'}`} title={t(`coupons.status.${leg.status}`)}>
        {MARK[leg.status]}
      </span>
      <span className="min-w-0 flex-1">
        {match ? (
          <Link to={`/match/${match.id}`} className="block truncate text-sm font-semibold">
            {match.home.name} – {match.away.name}
          </Link>
        ) : (
          <span className="text-sm text-muted">–</span>
        )}
        {leg.say && <span className="block text-sm leading-tight">{marketName(leg.say)}</span>}
        <span className="block truncate text-xs text-muted">
          {marketName(leg.name)}: <b className="text-ink">{outcomeName(leg.outcome)}</b>
        </span>
      </span>
      {match && (
        <span className={`num text-right font-cond text-xs ${match.status === 'live' ? 'font-bold text-bad' : 'text-muted'}`}>
          {match.score && match.status !== 'scheduled' ? `${match.score[0]}-${match.score[1]}` : `${fullDate(match.start).replace(/ \d{4}$/, '')} ${time(match.start)}`}
        </span>
      )}
      <span className="num w-14 text-right font-cond">
        <span className="block text-base font-bold leading-tight">{odd(leg.odd)}</span>
        {leg.foreign && <span className="block text-2xs text-muted">{t('match.foreignShort')} {odd(leg.foreign)}</span>}
      </span>
    </li>
  );
}

export default function Coupons() {
  const { t } = useTranslation();
  const live = useLive((s) => s.matches);
  const judge = usePrefs((s) => s.judge);
  const { data, error, reload } = useData(`/api/coupons${query({ judge })}`, { every: 60000 });

  if (error && !data) return <ErrorBox error={error} retry={reload} />;
  if (!data) return <Loading />;
  const { totals } = data;
  const net = totals.returned - totals.staked;

  async function remove(id) {
    if (!window.confirm(t('coupons.confirmDelete'))) return;
    await api(`/api/coupons/${id}`, { method: 'DELETE' }).catch(() => {});
    reload();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <h1 className="title">{t('coupons.title')}</h1>
      {data.coupons.length === 0 ? (
        <Empty>{t('coupons.none')}</Empty>
      ) : (
        <>
          <div className="figures !grid-cols-2 sm:!grid-cols-4">
            <Stat label={t('coupons.staked')} value={money(totals.staked)} />
            <Stat label={t('coupons.returned')} value={money(totals.returned)} />
            <Stat label={t('coupons.net')} value={signed(net)} tone={net > 0 ? 'good' : net < 0 ? 'bad' : undefined} />
            <Stat label={t('coupons.record')} value={`${totals.won} / ${totals.lost}`} hint={totals.open ? `${t('coupons.status.open')}: ${totals.open}` : null} />
          </div>
          <ul className="space-y-3">
            {/* Each coupon is printed like a betting slip: a head, the legs, a tear line, the sums. */}
            {data.coupons.map((c) => (
              <li key={c.id} className="sheet">
                <header className="bar">
                  <span className={`px-1.5 ${STATUS_TONE[c.status]}`}>{t(`coupons.status.${c.status}`)}</span>
                  <span className="num flex-1 text-xs font-medium normal-case text-muted">
                    {fullDate(c.created)} {time(c.created)}
                  </span>
                  <button type="button" className="text-xs uppercase text-muted hover:text-bad" onClick={() => remove(c.id)}>
                    {t('coupons.delete')}
                  </button>
                </header>
                <ul className="divide-y divide-line">
                  {c.legs.map((leg, i) => (
                    <Leg key={i} leg={leg} live={live} />
                  ))}
                </ul>
                <footer className="num flex justify-between gap-3 border-t-2 border-dashed border-line px-3 py-2 font-cond text-base">
                  <span>
                    {t('slip.stake')} <b>{money(c.stake)}</b> · {t('slip.totalOdd')} <b>{c.totalOdd.toFixed(2)}</b>
                  </span>
                  <span>
                    {c.payout === null ? (
                      <>
                        {t('slip.potential')} <b>{money(c.stake * c.totalOdd)}</b>
                      </>
                    ) : (
                      <>
                        {t('coupons.payout')} <b>{money(c.payout)}</b>
                      </>
                    )}
                  </span>
                </footer>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
