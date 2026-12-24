// A team's recent matches as averages and shares. Each number carries the count of matches it comes from, since
// not every past match has its corners, cards, half-time or quarter scores.
const { sampleOf } = require('./stats');

const have = (...v) => v.every((x) => x !== null && x !== undefined);

/** `value` gives a number (or true / false) for a sample, or null when that match does not tell. */
function mean(samples, value) {
  let sum = 0;
  let n = 0;
  for (const s of samples) {
    const v = value(s);
    if (v === null) continue;
    sum += Number(v);
    n += 1;
  }
  return n ? { v: Math.round((sum / n) * 1000) / 1000, n } : null;
}

const of = (fields, f) => (s) => (have(...fields.map((k) => s[k])) ? f(s) : null);
const quarter = (n, f) => (s) => (s.q?.length >= 4 ? f(s.q[n][0], s.q[n][1]) : null);

// `share`: the value is a part of the matches (shown as a percentage), otherwise an average per match.
const FOOTBALL = [
  ['win', true, of(['h', 'a'], (s) => s.h > s.a)],
  ['draw', true, of(['h', 'a'], (s) => s.h === s.a)],
  ['loss', true, of(['h', 'a'], (s) => s.h < s.a)],
  ['scored', false, of(['h'], (s) => s.h)],
  ['conceded', false, of(['a'], (s) => s.a)],
  ['total', false, of(['h', 'a'], (s) => s.h + s.a)],
  ['over15', true, of(['h', 'a'], (s) => s.h + s.a > 1.5)],
  ['over25', true, of(['h', 'a'], (s) => s.h + s.a > 2.5)],
  ['over35', true, of(['h', 'a'], (s) => s.h + s.a > 3.5)],
  ['bothScore', true, of(['h', 'a'], (s) => s.h > 0 && s.a > 0)],
  ['cleanSheet', true, of(['a'], (s) => s.a === 0)],
  ['noGoal', true, of(['h'], (s) => s.h === 0)],
  ['scored1', false, of(['h1'], (s) => s.h1)],
  ['conceded1', false, of(['a1'], (s) => s.a1)],
  ['firstHalfGoal', true, of(['h1', 'a1'], (s) => s.h1 + s.a1 > 0)],
  ['bothHalves', true, of(['h', 'h1'], (s) => s.h1 > 0 && s.h - s.h1 > 0)],
  ['corners', false, of(['ch'], (s) => s.ch)],
  ['cornersAgainst', false, of(['ca'], (s) => s.ca)],
  ['cornersTotal', false, of(['ch', 'ca'], (s) => s.ch + s.ca)],
  // As iddaa counts them: a red card is two.
  ['cards', false, of(['yh', 'rh'], (s) => s.yh + 2 * s.rh)],
  ['cardsTotal', false, of(['yh', 'rh', 'ya', 'ra'], (s) => s.yh + 2 * s.rh + s.ya + 2 * s.ra)],
];

const BASKETBALL = [
  ['win', true, of(['h', 'a'], (s) => s.h > s.a)],
  ['scored', false, of(['h'], (s) => s.h)],
  ['conceded', false, of(['a'], (s) => s.a)],
  ['total', false, of(['h', 'a'], (s) => s.h + s.a)],
  ['margin', false, of(['h', 'a'], (s) => s.h - s.a)],
  ['scored1', false, of(['h1'], (s) => s.h1)],
  ['conceded1', false, of(['a1'], (s) => s.a1)],
  ['firstHalfWin', true, of(['h1', 'a1'], (s) => s.h1 > s.a1)],
  ...[0, 1, 2, 3].map((n) => [`q${n + 1}`, false, quarter(n, (own) => own)]),
  ...[0, 1, 2, 3].map((n) => [`q${n + 1}Against`, false, quarter(n, (own, other) => other)]),
  ['overtime', true, (s) => (s.q?.length >= 4 ? s.q.length > 4 : null)],
];

/** `matches`: the team's past matches. The team is read as `h` whether it played at home or away. */
function teamNumbers(sport, matches, teamId) {
  const samples = matches.map((m) => sampleOf(m, m.home_id !== teamId));
  const rows = (sport === 2 ? BASKETBALL : FOOTBALL)
    .map(([id, share, value]) => ({ id, share, ...mean(samples, value) }))
    .filter((row) => row.n);
  return { matches: samples.length, rows };
}

module.exports = { teamNumbers };
