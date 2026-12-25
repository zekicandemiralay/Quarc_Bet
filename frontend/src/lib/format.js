import i18n from '../i18n';

export const locale = () => (i18n.language === 'en' ? 'en-GB' : 'tr-TR');

const date = (seconds) => new Date(seconds * 1000);

export const time = (s) => date(s).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
export const shortDate = (s) => date(s).toLocaleDateString(locale(), { day: '2-digit', month: '2-digit' });
export const fullDate = (s) => date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
export const dayKey = (s) => {
  const d = date(s);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** A time alone when it is today, with the date when it is not. */
export const stamp = (s, now = Date.now()) => (dayKey(s) === dayKey(now / 1000) ? time(s) : `${shortDate(s)} ${time(s)}`);

/** "Bugün" / "Yarın" / "Dün", otherwise the weekday and date. */
export function dayName(s, now = Date.now()) {
  const d = date(s);
  const today = new Date(now);
  const diff = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000,
  );
  if (diff === 0) return i18n.t('day.today');
  if (diff === 1) return i18n.t('day.tomorrow');
  if (diff === -1) return i18n.t('day.yesterday');
  return d.toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
}

export const odd = (v) => (v ? v.toFixed(2) : '–');
/** A bookmaker's name; the average and the highest of them all are said in the viewer's language. */
export const bookName = (name) => (name === 'average' ? i18n.t('match.booksAverage') : name === 'best' ? i18n.t('match.booksBest') : name);
/** A bookmaker's price; iddaa lists 1.00 for a side it is not taking bets on, which is no price. */
export const price = (v) => (v > 1 ? v.toFixed(2) : '–');

/** 0.754 -> "%75" (Turkish) / "75%". */
export function percent(v, digits = 0) {
  if (v === null || v === undefined) return '–';
  const n = (v * 100).toFixed(digits);
  return i18n.language === 'en' ? `${n}%` : `%${n}`;
}

export const signed = (v, digits = 2) => (v === null || v === undefined ? '–' : `${v > 0 ? '+' : ''}${v.toFixed(digits)}`);

/** iddaa names its outcomes in Turkish. */
const OUTCOMES = {
  'Üst': 'Over', Alt: 'Under', Var: 'Yes', Yok: 'No', Evet: 'Yes', 'Hayır': 'No', Tek: 'Odd', 'Çift': 'Even',
  'Eşit': 'Equal', 'Olmaz': 'Neither',
};
export function outcomeName(name) {
  if (i18n.language !== 'en') return name;
  return String(name)
    .split(' ve ')
    .map((part) => OUTCOMES[part] || part.replace(/^Ev\b/, 'Home').replace(/^Dep\b/, 'Away').replace(/\bGol$/, 'goals'))
    .join(' & ');
}

export const marketName = (name) => (i18n.language === 'en' ? name?.en : name?.tr) || name?.en || '';

/** 'over', 'under' or null: which of the two series colours an outcome wears. */
export const leaning = (name) => (name === 'Üst' ? 'over' : name === 'Alt' ? 'under' : null);
