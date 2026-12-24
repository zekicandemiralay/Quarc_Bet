// The coupon being put together: a button that floats while there is something on it, and the sheet behind it.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useSlip from '../store/slipStore';
import { api } from '../lib/api';
import { marketName, odd, outcomeName, time, shortDate } from '../lib/format';

export default function Slip() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { legs, open, setOpen, remove, clear, prune } = useSlip();
  const [stake, setStake] = useState(() => Number(localStorage.getItem('bet_stake')) || 100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setInterval(prune, 60000);
    return () => clearInterval(timer);
  }, [prune]);

  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, setOpen]);

  if (!legs.length) return null;

  const total = legs.reduce((product, l) => product * l.odd, 1);
  const needed = Math.max(0, ...legs.map((l) => l.mbc || 1));

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await api('/api/coupons', {
        method: 'POST',
        body: { stake, legs: legs.map((l) => ({ matchId: l.matchId, key: l.key, sov: l.sov, outcome: l.outcome })) },
      });
      localStorage.setItem('bet_stake', String(stake));
      clear();
      setOpen(false);
      navigate('/coupons');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-primary fixed bottom-20 right-4 z-30 shadow-xl sm:bottom-6">
        {t('slip.open')} · {legs.length} · <span className="num">{total.toFixed(2)}</span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 sm:items-center" onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('slip.title')}
        className="safe-bottom flex max-h-[85vh] w-full max-w-md flex-col rounded-t-3xl border border-line bg-card sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-4 py-3">
          <h2 className="text-base font-bold">{t('slip.title')}</h2>
          <span className="flex gap-2">
            <button type="button" className="btn-ghost !py-1 text-xs" onClick={clear}>
              {t('slip.clear')}
            </button>
            <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => setOpen(false)}>
              {t('app.close')}
            </button>
          </span>
        </header>
        <ul className="min-h-0 flex-1 overflow-y-auto border-y border-line">
          {legs.map((l) => (
            <li key={l.matchId} className="flex items-center gap-2 border-t border-line px-4 py-2.5 first:border-t-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {l.home} – {l.away}
                </span>
                <span className="block truncate text-xs text-muted">
                  {shortDate(l.start)} {time(l.start)} · {marketName(l.name)}: <b className="text-ink">{outcomeName(l.outcome)}</b>
                </span>
              </span>
              <span className="num text-sm font-bold">{odd(l.odd)}</span>
              <button type="button" aria-label={t('slip.remove')} className="px-1 text-muted" onClick={() => remove(l.matchId)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-2 px-4 py-3">
          {needed > legs.length && <p className="text-xs text-bad">{t('slip.mbc', { n: needed })}</p>}
          <label className="flex items-center justify-between gap-3">
            <span className="label">{t('slip.stake')}</span>
            <input className="field num w-32 text-right" type="number" inputMode="numeric" min="1" max="100000" value={stake} onChange={(e) => setStake(Number(e.target.value))} />
          </label>
          <p className="flex justify-between text-sm">
            <span className="text-muted">{t('slip.totalOdd')}</span>
            <b className="num">{total.toFixed(2)}</b>
          </p>
          <p className="flex justify-between text-sm">
            <span className="text-muted">{t('slip.potential')}</span>
            <b className="num">{(total * (stake || 0)).toFixed(2)}</b>
          </p>
          {error && <p className="text-xs text-bad">{error}</p>}
          <button type="button" className="btn-primary w-full" disabled={busy || !(stake >= 1)} onClick={submit}>
            {t('slip.save')}
          </button>
          <p className="text-center text-[11px] text-muted">{t('slip.paper')}</p>
        </div>
      </div>
    </div>
  );
}
