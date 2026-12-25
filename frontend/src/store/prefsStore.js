import { create } from 'zustand';
import i18n from '../i18n';

const read = (key, fallback) => localStorage.getItem(key) ?? fallback;

export function applyTheme(theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0c0f14' : '#ffffff');
}

/** What this device remembers about how the screens are set. */
const usePrefs = create((set) => ({
  lang: i18n.language,
  theme: read('bet_theme', 'system'),
  sport: Number(read('bet_sport', '0')), // 0 = both, 1 = football, 2 = basketball
  last: Number(read('bet_last', '10')),
  venue: read('bet_venue', 'all'),
  judge: read('bet_judge', ''), // the bookmaker to judge iddaa's odds by; '' = DraftKings

  setLang(lang) {
    localStorage.setItem('bet_lang', lang);
    document.documentElement.lang = lang;
    i18n.changeLanguage(lang);
    set({ lang });
  },
  setTheme(theme) {
    localStorage.setItem('bet_theme', theme);
    applyTheme(theme);
    set({ theme });
  },
  setSport(sport) {
    localStorage.setItem('bet_sport', String(sport));
    set({ sport });
  },
  setLast(last) {
    localStorage.setItem('bet_last', String(last));
    set({ last });
  },
  setJudge(judge) {
    localStorage.setItem('bet_judge', judge);
    set({ judge });
  },
  setVenue(venue) {
    localStorage.setItem('bet_venue', venue);
    set({ venue });
  },
}));

window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(usePrefs.getState().theme));

export default usePrefs;
