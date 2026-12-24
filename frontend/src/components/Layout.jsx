import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import useLive from '../store/liveStore';
import Slip from './Slip';
import UpdateBanner from './UpdateBanner';

const ICONS = {
  matches: 'M4 6h16M4 12h16M4 18h10',
  picks: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7z',
  simulate: 'M4 19V5M4 19h16M8 15l3-4 3 2 5-7',
  coupons: 'M4 7a2 2 0 012-2h12a2 2 0 012 2v3a2 2 0 000 4v3a2 2 0 01-2 2H6a2 2 0 01-2-2v-3a2 2 0 000-4zM14 6v12',
  settings: 'M4 6h9M17 6h3M15 4v4M4 12h3M11 12h9M9 10v4M4 18h9M17 18h3M15 16v4',
};

function Icon({ name }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
      <header className="safe-top sticky top-0 z-20 border-b border-line bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-3">
          <Link to="/" className="flex items-center gap-2 text-base font-extrabold tracking-tight">
            <img src="/icon.svg" alt="" className="h-8 w-8" />
            Quarc Bet
          </Link>
          <nav className="ml-auto hidden items-center gap-1 sm:flex">
            {PAGES.map(([key, to]) => (
              <NavLink key={key} to={to} end={to === '/'} className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-semibold ${isActive ? 'bg-brand/15 text-ink' : 'text-muted hover:text-ink'}`}>
                {t(`nav.${key}`)}
              </NavLink>
            ))}
          </nav>
          <NavLink to="/settings" aria-label={t('nav.settings')} className={({ isActive }) => `ml-auto rounded-lg p-2 sm:ml-0 ${isActive ? 'text-brand' : 'text-muted hover:text-ink'}`}>
            <Icon name="settings" />
          </NavLink>
        </div>
      </header>
      <UpdateBanner />

      <main className="mx-auto max-w-5xl px-3 pb-36 pt-3 sm:pb-24">
        <Outlet />
      </main>

      <nav className="safe-bottom fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-card sm:hidden">
        {PAGES.map(([key, to]) => (
          <NavLink key={key} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-brand' : 'text-muted'}`}>
            <Icon name={key} />
            {t(`nav.${key}`)}
          </NavLink>
        ))}
      </nav>
      <Slip />
    </div>
  );
}
