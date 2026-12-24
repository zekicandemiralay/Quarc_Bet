import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useLive from '../store/liveStore';
import useSlip from '../store/slipStore';
import Slip from './Slip';
import UpdateBanner from './UpdateBanner';

const ICONS = {
  matches: 'M4 6h16M4 12h16M4 18h16M8 3v18',
  picks: 'M18 5L6 19M7.5 4.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5zM16.5 14.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z',
  simulate: 'M4 4v16h16M7 15l4-5 3 3 5-6',
  coupons: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  settings: 'M4 7h16M4 17h16M9 4v6M15 14v6',
};

function Icon({ name }) {
  return (
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

const PAGES = [
  ['matches', '/'],
  ['picks', '/picks'],
  ['simulate', '/simulate'],
  ['coupons', '/coupons'],
];

export default function Layout() {
  const { t } = useTranslation();
  const location = useLocation();
  const start = useLive((s) => s.start);
  const stop = useLive((s) => s.stop);
  const slipShown = useSlip((s) => s.legs.length > 0);

  // Braces matter: newer browsers return a Promise from scrollTo, and React would call it as a cleanup.
  useEffect(() => {
    start();
    return stop;
  }, [start, stop]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <div className="min-h-screen">
      <header className="safe-top sticky top-0 z-20 bg-mast text-white">
        <div className="mx-auto flex h-12 max-w-5xl items-stretch gap-6 px-3">
          <Link to="/" className="flex items-center font-cond text-2xl font-bold uppercase tracking-tight">
            Quarc<span className="ml-1 bg-accent px-1 leading-7 text-black">Bet</span>
          </Link>
          <nav className="ml-auto hidden items-stretch sm:flex">
            {PAGES.map(([key, to]) => (
              <NavLink key={key} to={to} end={to === '/'} className={({ isActive }) => `flex items-center border-b-[3px] px-3 pt-[3px] font-cond text-sm font-bold uppercase tracking-wide ${isActive ? 'border-accent text-white' : 'border-transparent text-white/70 hover:text-white'}`}>
                {t(`nav.${key}`)}
              </NavLink>
            ))}
          </nav>
          <NavLink to="/settings" aria-label={t('nav.settings')} className={({ isActive }) => `ml-auto flex items-center px-1 sm:ml-0 ${isActive ? 'text-accent' : 'text-white/70 hover:text-white'}`}>
            <Icon name="settings" />
          </NavLink>
        </div>
      </header>
      <UpdateBanner />

      <main className={`mx-auto max-w-5xl px-3 pt-3 sm:pb-24 ${slipShown ? 'pb-36' : 'pb-24'}`}>
        <Outlet />
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-card sm:hidden">
        {PAGES.map(([key, to]) => (
          <NavLink key={key} to={to} end={to === '/'} className={({ isActive }) => `-mt-px flex h-14 flex-col items-center justify-center gap-0.5 border-t-[3px] font-cond text-2xs font-bold uppercase tracking-wide ${isActive ? 'border-brand text-ink' : 'border-transparent text-muted'}`}>
            <Icon name={key} />
            {t(`nav.${key}`)}
          </NavLink>
        ))}
      </nav>
      <Slip />
    </div>
  );
}
