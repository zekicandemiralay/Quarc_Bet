import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useData from '../lib/useData';
import useLive, { withLive } from '../store/liveStore';
import { api } from '../lib/api';
import { fullDate, marketName, odd, outcomeName, signed, time } from '../lib/format';
import { Empty, ErrorBox, Loading, Stat } from '../components/ui';

const STATUS_TONE = { open: 'bg-raised text-ink', won: 'bg-good text-white', lost: 'bg-bad text-white', void: 'bg-raised text-muted' };
const MARK = { open: '·', won: '✓', lost: '✕', void: '↺' };
const money = (v) => Number(v || 0).toFixed(2);

function Leg({ leg, live }) {
  const { t } = useTranslation();
  const match = leg.match ? withLive(leg.match, live) : null;
  return (
    <li className="flex items-center gap-2 border-t border-line px-3 py-2">
      <span className={`w-4 text-center font-bold ${leg.status === 'won' ? 'text-good' : leg.status === 'lost' ? 'text-bad' : 'text-muted'}`} title={t(`coupons.status.${leg.status}`)}>
        {MARK[leg.status]}
      </span>
      <span className="min-w-0 flex-1">
        {match ? (
          <Link to={`/match/${match.id}`} className="block truncate text-sm font-medium">
            {match.home.name} – {match.away.name}
          </Link>
        ) : (
          <span className="text-sm text-muted">–</span>
        )}
        <span className="block truncate text-xs text-muted">
          {marketName(leg.name)}: <b className="text-ink">{outcomeName(leg.outcome)}</b>
        </span>
      </span>
      {match && (
        <span className={`num text-right text-xs ${match.status === 'live' ? 'font-bold text-bad' : 'text-muted'}`}>
          {match.score && match.status !== 'scheduled' ? `${match.score[0]}-${match.score[1]}` : `${fullDate(match.start).replace(/ \d{4}$/, '')} ${time(match.start)}`}
        </span>
      )}
      <span className="num w-10 text-right text-sm font-bold">{odd(leg.odd)}</span>
    </li>
  );
}

export default function Coupons() {
  const { t } = useTranslation();
  const live = useLive((s) => s.matches);
  const { data, error, reload } = useData('/api/coupons', { every: 60000 });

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
    <div className="space-y-3">
      <h1 className="text-lg font-extrabold">{t('coupons.title')}</h1>
      {data.coupons.length === 0 ? (
        <Empty>{t('coupons.none')}</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label={t('coupons.staked')} value={money(totals.staked)} />
            <Stat label={t('coupons.returned')} value={money(totals.returned)} />
            <Stat label={t('coupons.net')} value={signed(net)} tone={net > 0 ? 'good' : net < 0 ? 'bad' : undefined} />
            <Stat label={t('coupons.record')} value={`${totals.won} / ${totals.lost}`} hint={totals.open ? `${t('coupons.status.open')}: ${totals.open}` : null} />
          </div>
          <ul className="space-y-3">
            {data.coupons.map((c) => (
              <li key={c.id} className="card overflow-hidden">
                <header className="flex items-center gap-2 px-3 py-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[c.status]}`}>{t(`coupons.status.${c.status}`)}</span>
                  <span className="num flex-1 text-xs text-muted">
                    {fullDate(c.created)} {time(c.created)}
                  </span>
                  <button type="button" className="text-xs text-muted hover:text-bad" onClick={() => remove(c.id)}>
                    {t('coupons.delete')}
                  </button>
                </header>
                <ul>
                  {c.legs.map((leg, i) => (
                    <Leg key={i} leg={leg} live={live} />
                  ))}
                </ul>
                <footer className="num flex justify-between border-t border-line bg-raised px-3 py-2 text-sm">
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
