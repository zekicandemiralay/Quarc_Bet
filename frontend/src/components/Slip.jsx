// The coupon being put together: a bar along the bottom while there is something on it, and the sheet behind it.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useSlip from '../store/slipStore';
import { api } from '../lib/api';
import { marketName, odd, outcomeName, time, shortDate } from '../lib/format';

export default function Slip() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { legs, open, swapped, setOpen, remove, clear, prune } = useSlip();
  const [stake, setStake] = useState(() => Number(localStorage.getItem('bet_stake')) || 100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setInterval(prune, 60000);
    return () => clearInterval(timer);
  }, [prune]);

  useEffect(() => {
    if (!swapped) return undefined;
    const timer = setTimeout(() => useSlip.setState({ swapped: null }), 6000);
    return () => clearTimeout(timer);
  }, [swapped]);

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
      <>
      {swapped && (
        <p role="status" className="fixed inset-x-0 bottom-[6.25rem] z-30 bg-ink px-4 py-2 text-sm text-card sm:bottom-16 sm:left-auto sm:right-4 sm:w-72">
          {t('slip.replaced', { match: swapped.match })}
        </p>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed inset-x-0 bottom-14 z-30 flex h-11 items-center gap-3 bg-accent px-4 font-cond text-base font-bold uppercase text-black shadow-[0_-2px_8px_rgba(0,0,0,0.25)] sm:bottom-4 sm:left-auto sm:right-4 sm:w-72"
      >
        {t('slip.open')}
        <span className="num bg-black px-1.5 text-sm text-white">{legs.length}</span>
        <span className="num ml-auto text-lg">{total.toFixed(2)}</span>
        <span aria-hidden="true">▲</span>
      </button>
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center" onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('slip.title')}
        className="safe-bottom flex max-h-[85vh] w-full max-w-md flex-col bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between bg-mast px-4 py-2 text-white">
          <h2 className="font-cond text-lg font-bold uppercase">{t('slip.title')}</h2>
          <span className="flex gap-4 font-cond text-sm font-semibold uppercase">
            <button type="button" className="text-white/70 hover:text-white" onClick={clear}>
              {t('slip.clear')}
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              {t('app.close')}
            </button>
          </span>
        </header>
        <ul className="min-h-0 flex-1 divide-y divide-line overflow-y-auto">
          {legs.map((l) => (
            <li key={l.matchId} className="flex items-center gap-2 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {l.home} – {l.away}
                </span>
                {l.say && <span className="block text-sm leading-tight">{marketName(l.say)}</span>}
                <span className="block truncate text-xs text-muted">
                  {shortDate(l.start)} {time(l.start)} · {marketName(l.name)}: <b className="text-ink">{outcomeName(l.outcome)}</b>
                </span>
              </span>
              <span className="num text-right font-cond">
                <span className="block text-lg font-bold leading-tight">{odd(l.odd)}</span>
                {l.foreign && <span className="block text-2xs text-muted">{t('match.foreignShort')} {odd(l.foreign)}</span>}
              </span>
              <button type="button" aria-label={t('slip.remove')} className="px-1 text-muted hover:text-bad" onClick={() => remove(l.matchId)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
        <div className="space-y-2 border-t-2 border-dashed border-line px-4 py-3">
          {needed > legs.length && <p className="text-xs text-bad">{t('slip.mbc', { n: needed })}</p>}
          <label className="flex items-center justify-between gap-3">
            <span className="label">{t('slip.stake')}</span>
            <input className="field num !w-32 text-right" type="number" inputMode="numeric" min="1" max="100000" value={stake} onChange={(e) => setStake(Number(e.target.value))} />
          </label>
          <p className="flex justify-between text-sm">
            <span className="text-muted">{t('slip.totalOdd')}</span>
            <b className="num font-cond text-lg">{total.toFixed(2)}</b>
          </p>
          <p className="flex justify-between text-sm">
            <span className="text-muted">{t('slip.potential')}</span>
            <b className="num font-cond text-lg">{(total * (stake || 0)).toFixed(2)}</b>
          </p>
          {error && <p className="text-xs text-bad">{error}</p>}
          <button type="button" className="btn-primary w-full" disabled={busy || !(stake >= 1)} onClick={submit}>
            {t('slip.save')}
          </button>
          <p className="text-center text-2xs text-muted">{t('slip.paper')}</p>
        </div>
      </div>
    </div>
  );
}
