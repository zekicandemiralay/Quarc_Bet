// iddaa's bet types, and how to tell whether an outcome would have won in a past match.
//
// A past match is first turned into a "sample" seen from the coming fixture: `h` is the side standing in for the
// home team and `a` the one for the away team. For the home team's history that means the team itself is `h`; for
// the away team's history the team is `a`. So the same rule answers "how often did the home side score over 1.5"
// and, in the other column, "how often did the away side concede over 1.5".
//
// Keys are iddaa's `marketType_subType`, as in its market list. `sov` is the line / handicap / quarter.
const { plain } = require('./names');

// ---- small rules ----

const have = (...v) => v.every((x) => x !== null && x !== undefined);
const res = (x, y) => (!have(x, y) ? null : x > y ? '1' : x < y ? '2' : '0');
const is = (value, word) => (value === null ? null : value === word);

/** Over/under. A result exactly on a whole-number line is a refund, so it counts neither way. */
function ou(value, line, word) {
  if (!have(value, line) || !Number.isFinite(line) || value === line) return null;
  if (word === 'alt') return value < line;
  if (word === 'ust') return value > line;
  return null;
}

function yes(flag, word) {
  if (flag === null) return null;
  if (word === 'var' || word === 'evet') return flag;
  if (word === 'yok' || word === 'hayir') return !flag;
  return null;
}

function parity(value, word) {
  if (!have(value)) return null;
  if (word === 'tek') return value % 2 === 1;
  if (word === 'cift') return value % 2 === 0;
  return null;
}

/** "0-1 gol", "6+ gol", "9-11", "< 150.5", "> 200.5". */
function range(value, word) {
  if (!have(value)) return null;
  let m = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(word);
  if (m) return value >= Number(m[1]) && value <= Number(m[2]);
  m = /^(\d+(?:\.\d+)?)\s*\+/.exec(word);
  if (m) return value >= Number(m[1]);
  m = /^<\s*(\d+(?:\.\d+)?)/.exec(word);
  if (m) return value < Number(m[1]);
  m = /^>\s*(\d+(?:\.\d+)?)/.exec(word);
  if (m) return value > Number(m[1]);
  return null;
}

/** "1." / "2." / "Eşit": which half had more. */
function half(first, second, word) {
  if (!have(first, second)) return null;
  if (word.startsWith('1')) return first > second;
  if (word.startsWith('2')) return second > first;
  if (word === 'esit') return first === second;
  return null;
}

/** "1 ve 0": either of the two results. */
const doubleChance = (result, word) => (result === null ? null : word.split(' ve ').includes(result));

const both = (x, y) => (x === null || y === null ? null : x && y);
const split = (word) => word.split(' ve ');
const halfTimeFullTime = (r1, r2, word) => {
  if (r1 === null || r2 === null) return null;
  const [x, y] = word.split('/').map((s) => s.trim());
  return r1 === x && r2 === y;
};

/** Handicap added to the home side: "-1", "1.5" or the "1:0" form. */
function handicap(sov) {
  const text = String(sov);
  if (text.includes(':')) {
    const [x, y] = text.split(':').map(Number);
    return x - y;
  }
  return Number(text);
}

const lineOf = (sov) => Number(String(sov).split('|').pop());
const quarterOf = (sov) => Number(String(sov).split('|')[0]);

// ---- values of a sample ----

const goals = (s) => (have(s.h, s.a) ? s.h + s.a : null);
const goals1 = (s) => (have(s.h1, s.a1) ? s.h1 + s.a1 : null);
const second = (s) => (have(s.h, s.a, s.h1, s.a1) ? [s.h - s.h1, s.a - s.a1] : [null, null]);
const result1 = (s) => res(s.h1, s.a1);
const result2 = (s) => res(...second(s));
const bothScored = (x, y) => (have(x, y) ? x > 0 && y > 0 : null);
const corners = (s) => (have(s.ch, s.ca) ? s.ch + s.ca : null);
const corners1 = (s) => (have(s.ch1, s.ca1) ? s.ch1 + s.ca1 : null);
// iddaa counts a yellow card as one and a red card as two.
const cardsH = (s) => (have(s.yh, s.rh) ? s.yh + 2 * s.rh : null);
const cardsA = (s) => (have(s.ya, s.ra) ? s.ya + 2 * s.ra : null);
const cards = (s) => (have(cardsH(s), cardsA(s)) ? cardsH(s) + cardsA(s) : null);
const cards1 = (s) => (have(s.k1h, s.k1a) ? s.k1h + s.k1a : null);

const quarter = (s, n) => (s.q && s.q.length >= 4 && n >= 1 && n <= 4 ? s.q[n - 1] : null);
const quarterTotals = (s) => (s.q && s.q.length >= 4 ? s.q.slice(0, 4).map((p) => p[0] + p[1]) : null);
const regulation = (s) => {
  const t = quarterTotals(s);
  return t ? t.reduce((x, y) => x + y, 0) : null;
};
const quarterResult = (n) => (s, sov, w) => {
  const q = quarter(s, n ?? quarterOf(sov));
  return q ? is(res(q[0], q[1]), w) : null;
};
const quarterTotal = (n) => (s, sov, w) => {
  const q = quarter(s, n ?? quarterOf(sov));
  return q ? ou(q[0] + q[1], lineOf(sov), w) : null;
};

/** "Ev 11+", "Dep 1-5": who wins and by how much. */
function margin(s, word) {
  if (!have(s.h, s.a)) return null;
  const m = /^(ev|dep)\S*\s+(.*)$/.exec(word);
  if (!m) return null;
  const by = m[1] === 'ev' ? s.h - s.a : s.a - s.h;
  return by > 0 ? range(by, m[2]) : false;
}

// ---- catalogue ----
// group: the section on screen. side: 'h' / 'a' for a bet on one team. en: English name ({0} is the line).

const M = {};
const add = (key, group, en, f, side) => {
  M[key] = { group, en, f, side };
};

// Football.
add('1_1', 'result', 'Match result', (s, sov, w) => is(res(s.h, s.a), w));
add('2_92', 'result', 'Double chance', (s, sov, w) => doubleChance(res(s.h, s.a), w));
add('2_100', 'result', 'Handicap result ({h})', (s, sov, w) => (have(s.h, s.a) ? is(res(s.h + handicap(sov), s.a), w) : null));
add('2_7', 'result', 'Result and over/under {0}', (s, sov, w) => {
  const [r, o] = split(w);
  return both(is(res(s.h, s.a), r), ou(goals(s), lineOf(sov), o));
});
add('2_698', 'result', 'Result and both teams to score', (s, sov, w) => {
  const [r, o] = split(w);
  return both(is(res(s.h, s.a), r), yes(bothScored(s.h, s.a), o));
});
add('2_101', 'goals', 'Total goals over/under {0}', (s, sov, w) => ou(goals(s), lineOf(sov), w));
add('2_89', 'goals', 'Both teams to score', (s, sov, w) => yes(bothScored(s.h, s.a), w));
add('2_700', 'goals', 'Over/under {0} and both teams to score', (s, sov, w) => {
  const [o, b] = split(w);
  return both(ou(goals(s), lineOf(sov), o), yes(bothScored(s.h, s.a), b));
});
add('2_4', 'goals', 'Number of goals', (s, sov, w) => range(goals(s), w));
add('2_91', 'goals', 'Odd / even goals', (s, sov, w) => parity(goals(s), w));
add('2_87', 'goals', 'First team to score', (s, sov, w) => {
  if (!s.first) return null;
  return w === '1' ? s.first === 'h' : w === '2' ? s.first === 'a' : s.first === 'none';
});
add('2_603', 'team', 'Home team over/under {0}', (s, sov, w) => ou(s.h, lineOf(sov), w), 'h');
add('2_604', 'team', 'Away team over/under {0}', (s, sov, w) => ou(s.a, lineOf(sov), w), 'a');
add('2_88', 'half', 'First half result', (s, sov, w) => is(result1(s), w));
add('2_36', 'half', 'Second half result', (s, sov, w) => is(result2(s), w));
add('2_77', 'half', 'First half double chance', (s, sov, w) => doubleChance(result1(s), w));
add('2_60', 'half', 'First half over/under {0}', (s, sov, w) => ou(goals1(s), lineOf(sov), w));
add('2_720', 'half', 'First half both teams to score', (s, sov, w) => yes(bothScored(s.h1, s.a1), w));
add('2_821', 'half', 'Second half both teams to score', (s, sov, w) => yes(bothScored(...second(s)), w));
add('2_866', 'half', 'Both teams to score 1st half / 2nd half', (s, sov, w) => {
  const [x, y] = w.split('/').map((p) => p.trim());
  return both(yes(bothScored(s.h1, s.a1), x), yes(bothScored(...second(s)), y));
});
add('2_719', 'half', 'First half odd / even', (s, sov, w) => parity(goals1(s), w));
add('2_699', 'half', 'First half result and both score', (s, sov, w) => {
  const [r, o] = split(w);
  return both(is(result1(s), r), yes(bothScored(s.h1, s.a1), o));
});
add('2_724', 'half', 'First half result and over/under {0}', (s, sov, w) => {
  const [r, o] = split(w);
  return both(is(result1(s), r), ou(goals1(s), lineOf(sov), o));
});
add('2_90', 'half', 'Half time / full time', (s, sov, w) => halfTimeFullTime(result1(s), res(s.h, s.a), w));
add('2_880', 'half', 'Half time / full time', M['2_90'].f);
add('2_6', 'half', 'Half with more goals', (s, sov, w) => {
  const [h2, a2] = second(s);
  return half(goals1(s), h2 === null ? null : h2 + a2, w);
});
add('2_729', 'half', 'Both halves under 1.5', (s, sov, w) => {
  const [h2, a2] = second(s);
  return yes(h2 === null ? null : goals1(s) < 2 && h2 + a2 < 2, w);
});
add('2_730', 'half', 'Both halves over 1.5', (s, sov, w) => {
  const [h2, a2] = second(s);
  return yes(h2 === null ? null : goals1(s) > 1 && h2 + a2 > 1, w);
});
add('2_722', 'team', 'Home team first half over/under {0}', (s, sov, w) => ou(s.h1, lineOf(sov), w), 'h');
add('2_723', 'team', 'Away team first half over/under {0}', (s, sov, w) => ou(s.a1, lineOf(sov), w), 'a');
add('2_84', 'team', 'Home team: half with more goals', (s, sov, w) => half(s.h1, second(s)[0], w), 'h');
add('2_85', 'team', 'Away team: half with more goals', (s, sov, w) => half(s.a1, second(s)[1], w), 'a');
add('2_861', 'team', 'Home team scores in both halves', (s, sov, w) => yes(bothScored(s.h1, second(s)[0]), w), 'h');
add('2_862', 'team', 'Away team scores in both halves', (s, sov, w) => yes(bothScored(s.a1, second(s)[1]), w), 'a');

// Corners.
add('2_48', 'corners', 'Total corners over/under {0}', (s, sov, w) => ou(corners(s), lineOf(sov), w));
add('2_49', 'corners', 'First half corners over/under {0}', (s, sov, w) => ou(corners1(s), lineOf(sov), w));
add('2_52', 'corners', 'Most corners', (s, sov, w) => is(res(s.ch, s.ca), w));
add('2_53', 'corners', 'Most first half corners', (s, sov, w) => is(res(s.ch1, s.ca1), w));
add('2_67', 'corners', 'Number of corners', (s, sov, w) => range(corners(s), w));
add('2_68', 'corners', 'Number of first half corners', (s, sov, w) => range(corners1(s), w));
add('2_737', 'corners', 'Odd / even corners', (s, sov, w) => parity(corners(s), w));
add('2_863', 'corners', 'Corner handicap ({h})', (s, sov, w) => (have(s.ch, s.ca) ? is(res(s.ch + handicap(sov), s.ca), w) : null));
add('2_864', 'corners', 'First half corner handicap ({h})', (s, sov, w) => (have(s.ch1, s.ca1) ? is(res(s.ch1 + handicap(sov), s.ca1), w) : null));
add('2_822', 'corners', 'Home team corners over/under {0}', (s, sov, w) => ou(s.ch, lineOf(sov), w), 'h');
add('2_823', 'corners', 'Away team corners over/under {0}', (s, sov, w) => ou(s.ca, lineOf(sov), w), 'a');

// Cards.
add('2_658', 'cards', 'Total cards over/under {0}', (s, sov, w) => ou(cards(s), lineOf(sov), w));
add('2_865', 'cards', 'First half cards over/under {0}', (s, sov, w) => ou(cards1(s), lineOf(sov), w));
add('2_824', 'cards', 'Most cards', (s, sov, w) => is(res(cardsH(s), cardsA(s)), w));
add('2_17', 'cards', 'Any red card', (s, sov, w) => yes(have(s.rh, s.ra) ? s.rh + s.ra > 0 : null, w));

// Basketball.
add('1_2', 'result', 'Winner (incl. overtime)', (s, sov, w) => is(res(s.h, s.a), w));
add('2_113', 'result', 'Handicap winner ({h})', (s, sov, w) => (have(s.h, s.a) ? is(res(s.h + handicap(sov), s.a), w) : null));
add('2_105', 'result', 'Winning margin', (s, sov, w) => margin(s, w));
add('2_104', 'result', 'Overtime', (s, sov, w) => yes(s.q && s.q.length >= 4 ? s.q.length > 4 : null, w));
add('2_114', 'points', 'Total points over/under {0}', (s, sov, w) => ou(goals(s), lineOf(sov), w));
add('2_622', 'points', 'Winner and total {0}', (s, sov, w) => {
  const [r, o] = split(w);
  return both(is(res(s.h, s.a), r), ou(goals(s), lineOf(sov), o));
});
add('2_769', 'points', 'Total points range (regulation)', (s, sov, w) => range(regulation(s), w));
add('2_619', 'team', 'Home team points over/under {0}', (s, sov, w) => ou(s.h, lineOf(sov), w), 'h');
add('2_620', 'team', 'Away team points over/under {0}', (s, sov, w) => ou(s.a, lineOf(sov), w), 'a');
add('2_621', 'half', 'First half winner', (s, sov, w) => is(result1(s), w));
add('2_115', 'half', 'First half handicap ({h})', (s, sov, w) => (have(s.h1, s.a1) ? is(res(s.h1 + handicap(sov), s.a1), w) : null));
add('2_116', 'half', 'First half total over/under {0}', (s, sov, w) => ou(goals1(s), lineOf(sov), w));
add('2_111', 'half', 'Half time / full time', M['2_90'].f);
add('2_746', 'team', 'Home team first half over/under {0}', M['2_722'].f, 'h');
add('2_747', 'team', 'Away team first half over/under {0}', M['2_723'].f, 'a');
add('2_776', 'quarters', 'Quarter {0} winner', quarterResult(null));
add('2_777', 'quarters', 'Quarter {0} over/under {1}', quarterTotal(null));
[['2_739', 1], ['2_755', 2], ['2_756', 3], ['2_757', 4]].forEach(([k, n]) => add(k, 'quarters', `Quarter ${n} winner`, quarterResult(n)));
[['2_749', 1], ['2_758', 2], ['2_759', 3], ['2_760', 4]].forEach(([k, n]) => add(k, 'quarters', `Quarter ${n} over/under {0}`, quarterTotal(n)));
add('2_107', 'quarters', 'Highest scoring quarter', (s, sov, w) => {
  const t = quarterTotals(s);
  if (!t) return null;
  const top = Math.max(...t);
  const at = t.map((v, i) => (v === top ? i + 1 : 0)).filter(Boolean);
  if (w === 'esit') return at.length > 1;
  return at.length === 1 && w.startsWith(String(at[0]));
});
add('2_869', 'quarters', 'Highest scoring quarter over/under {0}', (s, sov, w) => {
  const t = quarterTotals(s);
  return t ? ou(Math.max(...t), lineOf(sov), w) : null;
});
add('2_870', 'quarters', 'Lowest scoring quarter over/under {0}', (s, sov, w) => {
  const t = quarterTotals(s);
  return t ? ou(Math.min(...t), lineOf(sov), w) : null;
});
add('2_867', 'quarters', 'Home team wins every quarter', (s, sov, w) =>
  yes(s.q && s.q.length >= 4 ? s.q.slice(0, 4).every(([h, a]) => h > a) : null, w), 'h');
add('2_868', 'quarters', 'Away team wins every quarter', (s, sov, w) =>
  yes(s.q && s.q.length >= 4 ? s.q.slice(0, 4).every(([h, a]) => a > h) : null, w), 'a');

// Our own, not iddaa bets: one team's points in one quarter. sov = "quarter|line".
const teamQuarter = (i) => (s, sov, w) => {
  const q = quarter(s, quarterOf(sov));
  return q ? ou(q[i], lineOf(sov), w) : null;
};
add('x_tqh', 'teamQuarters', 'Home team quarter {0} points over/under {1}', teamQuarter(0), 'h');
add('x_tqa', 'teamQuarters', 'Away team quarter {0} points over/under {1}', teamQuarter(1), 'a');

// The same few outcome names are asked about millions of times by the simulations.
const words = new Map();
function wordOf(name) {
  let word = words.get(name);
  if (word === undefined) {
    word = plain(name).trim();
    if (words.size > 5000) words.clear();
    words.set(name, word);
  }
  return word;
}

/** true / false, or null when the past match does not tell (or the bet type is not one we can judge). */
function evaluate(key, sov, outcomeName, sample) {
  const market = M[key];
  if (!market) return null;
  const value = market.f(sample, sov, wordOf(outcomeName));
  return value === undefined ? null : value;
}

const PAIRS = { '1 ve 0': ['1', '0'], '1 ve 2': ['1', '2'], '0 ve 2': ['0', '2'] };
// A double chance is worked out from the result prices of the same stretch of play.
const DOUBLES = { '2_92': '1_1', '2_77': '2_88' };

/**
 * A foreign bookmaker's prices (`matches.market_odds`) for a whole bet type, as `{ outcome: price }`, or null: the
 * result, one total line, and the others under `more` (`sources/espn.js`).
 */
function quoted(prices, key, sov) {
  if (!prices) return null;
  if (key === '1_1') return prices.draw ? { 1: prices.home, 0: prices.draw, 2: prices.away } : null;
  if (key === '1_2') return { 1: prices.home, 2: prices.away };
  if ((key === '2_101' || key === '2_114') && prices.line === Number(sov)) return { ust: prices.over, alt: prices.under };
  return prices.more?.[key] ?? prices.more?.[`${key}|${Number(sov)}`] ?? null;
}

/**
 * The foreign price for the very same bet, or null: basketball's winner is its `1_2`, and a three-way `1_1` needs a
 * price on the draw. A double chance is what a stake split over its two results would pay.
 */
function foreignPrice(prices, key, sov, outcomeName) {
  const quote = quoted(prices, DOUBLES[key] || key, sov);
  if (!quote) return null;
  const word = wordOf(outcomeName);
  let odd = quote[word];
  if (DOUBLES[key]) {
    const [x, y] = (PAIRS[word] || []).map((side) => quote[side]);
    odd = x > 1 && y > 1 ? Math.round(100 / (1 / x + 1 / y)) / 100 : null;
  }
  return odd > 1 ? odd : null;
}

// ---- is the price worth it? Judged from prices alone: past counts know nothing of how strong the opponent was. ----

/** Prices -> chances with the bookmaker's cut taken out, or null if one of them is missing. */
function fair(odds) {
  if (!odds.every((o) => o > 1)) return null;
  const sum = odds.reduce((total, o) => total + 1 / o, 0);
  return odds.map((o) => 1 / o / sum);
}

/** The chance a foreign bookmaker's prices give the very same bet, or null. */
function foreignChance(prices, key, sov, outcomeName) {
  const quote = quoted(prices, DOUBLES[key] || key, sov);
  if (!quote) return null;
  const sides = Object.keys(quote);
  const chances = fair(Object.values(quote));
  if (!chances) return null;
  const word = wordOf(outcomeName);
  const wanted = DOUBLES[key] ? PAIRS[word] : [word];
  if (!wanted?.every((side) => sides.includes(side))) return null;
  return wanted.reduce((sum, side) => sum + chances[sides.indexOf(side)], 0);
}

/** The chance iddaa's own prices for the whole bet type give an outcome. Null unless every outcome has a price. */
function ownChance(key, outcomes, outcomeName) {
  // Of a double chance two of the three come true at once.
  const together = key === '2_92' || key === '2_77' ? 2 : 1;
  const mine = outcomes.find((o) => o.name === outcomeName);
  if (!mine || !outcomes.every((o) => o.odd > 1)) return null;
  const sum = outcomes.reduce((total, o) => total + 1 / o.odd, 0);
  // Prices that do not add up to a whole have an outcome missing from the list.
  return sum < together ? null : together / sum / mine.odd;
}

const per100Of = (chance, odd) => Math.round((chance * odd - 1) * 100);

/** The lowest odd, to the cent, that `worth` calls good for this chance. */
function goodFrom(chance) {
  let cents = Math.floor(101 / chance);
  while (per100Of(chance, cents / 100) < 2) cents += 1;
  return cents / 100;
}

/**
 * Whether iddaa's price pays for the chance: the foreign bookmaker's if there is one, else what iddaa's own prices
 * say (which can never come out ahead, since they carry iddaa's cut). `per100`: expected gain or loss on 100 staked.
 */
function worth(odd, foreign, own) {
  if (!(odd > 1)) return null;
  const chance = foreign ?? own ?? null;
  if (chance === null) return { verdict: 'unknown', chance: null, from: null, needed: 1 / odd, per100: null };
  const per100 = per100Of(chance, odd);
  return {
    verdict: per100 >= 2 ? 'good' : per100 > -5 ? 'even' : 'bad',
    chance,
    from: foreign === null || foreign === undefined ? 'iddaa' : 'foreign',
    needed: 1 / odd,
    per100,
  };
}

module.exports = { MARKETS: M, evaluate, foreignPrice, foreignChance, ownChance, worth, goodFrom };
