// Past matches -> samples -> "in how many of them would this outcome have won".
const config = require('../config');
const { MARKETS, evaluate, ownChance } = require('./markets');
const store = require('./store');

/** A match row seen from one side; `flip` puts its away team in the `h` seat. */
function sampleOf(match, flip = false) {
  const stats = match.stats || {};
  const pick = (h, a) => (flip ? [a ?? null, h ?? null] : [h ?? null, a ?? null]);
  const [h, a] = pick(match.home_score, match.away_score);
  const [h1, a1] = pick(match.ht_home, match.ht_away);
  const [ch, ca] = pick(stats.ch, stats.ca);
  const [ch1, ca1] = pick(stats.ch1, stats.ca1);
  const [yh, ya] = pick(stats.yh, stats.ya);
  const [rh, ra] = pick(stats.rh, stats.ra);
  const q = match.periods ? match.periods.map(([x, y]) => (flip ? [y, x] : [x, y])) : null;
  const sideOf = (s) => (flip ? (s === 'h' ? 'a' : 'h') : s);

  const timeline = match.timeline || [];
  const goalList = timeline.filter((e) => e.type === 'goal');
  let first = null;
  if (h !== null && a !== null) {
    // Only when the list of goals is the whole list can it say who scored first.
    if (h + a === 0) first = 'none';
    else if (goalList.length === h + a) first = sideOf(goalList[0].side);
  }

  let k1h = null;
  let k1a = null;
  if (yh !== null && ya !== null && timeline.length) {
    const firstHalfCards = (side) =>
      timeline
        .filter((e) => (e.type === 'yellow' || e.type === 'red') && sideOf(e.side) === side && e.minute !== null && e.minute <= 45)
        .reduce((sum, e) => sum + (e.type === 'red' ? 2 : 1), 0);
    k1h = firstHalfCards('h');
    k1a = firstHalfCards('a');
  }

  return { h, a, h1, a1, q, ch, ca, ch1, ca1, yh, ya, rh, ra, k1h, k1a, first };
}

/** A past match as one team saw it, for the lists and the line explorer. Pairs are [own, opponent's]. */
function rowFor(match, teamId, names) {
  const atHome = match.home_id === teamId;
  const s = sampleOf(match, !atHome);
  const opponent = names.get(atHome ? match.away_id : match.home_id);
  const cardsOf = (y, r) => (y === null || r === null ? null : y + 2 * r);
  return {
    id: match.id,
    start: match.start,
    comp: match.comp_name,
    venue: atHome ? 'H' : 'A',
    opponent: opponent?.name || '?',
    opponentLogo: opponent?.logo || null,
    ft: [s.h, s.a],
    ht: [s.h1, s.a1],
    periods: s.q,
    corners: [s.ch, s.ca],
    corners1: [s.ch1, s.ca1],
    cards: [cardsOf(s.yh, s.rh), cardsOf(s.ya, s.ra)],
  };
}

function namesFor(matches) {
  const names = new Map();
  for (const m of matches) {
    for (const id of [m.home_id, m.away_id]) if (!names.has(id)) names.set(id, store.teamById(id));
  }
  return names;
}

/** The three histories behind a fixture. `venue: 'split'` = the home team at home, the away team away. */
function histories(match, { last = 10, venue = 'all' } = {}) {
  const before = match.start;
  const wide = venue === 'split' ? last * 4 + 10 : last;
  const home = store.teamHistory(match.home_id, before, wide).filter((m) => venue !== 'split' || m.home_id === match.home_id).slice(0, last);
  const away = store.teamHistory(match.away_id, before, wide).filter((m) => venue !== 'split' || m.away_id === match.away_id).slice(0, last);
  const h2h = store.headToHead(match.home_id, match.away_id, before, last);
  return { home, away, h2h };
}

function samplesFor(match, lists) {
  return {
    home: lists.home.map((m) => sampleOf(m, m.home_id !== match.home_id)),
    away: lists.away.map((m) => sampleOf(m, m.home_id === match.away_id)),
    h2h: lists.h2h.map((m) => sampleOf(m, m.home_id !== match.home_id)),
  };
}

function tally(samples, key, sov, name) {
  let hit = 0;
  let n = 0;
  for (const s of samples) {
    const v = evaluate(key, sov, name, s);
    if (v === null) continue;
    n += 1;
    if (v) hit += 1;
  }
  return { hit, n };
}

function judge(market, samples) {
  const known = MARKETS[market.key];
  return {
    ...market,
    supported: !!known,
    group: known?.group || 'other',
    side: known?.side || null,
    outcomes: market.outcomes.map((o) => {
      if (!known) return { ...o };
      const home = tally(samples.home, market.key, market.sov, o.name);
      const away = tally(samples.away, market.key, market.sov, o.name);
      const h2h = tally(samples.h2h, market.key, market.sov, o.name);
      const n = home.n + away.n;
      return { ...o, home, away, h2h, rate: n ? (home.hit + away.hit) / n : null };
    }),
  };
}

// ---- standard lines: the statistics exist before iddaa opens the odds ----

const median = (values) => {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const halfLine = (value) => (value === null ? null : Math.floor(value) + 0.5);
const valuesOf = (list, f) => list.map(f).filter((v) => v !== null && v !== undefined && Number.isFinite(v));

const outcomes = (...names) => names.map((name, i) => ({ no: i + 1, name, odd: null }));
const overUnder = (key, sov) => ({ key, sov: String(sov), outcomes: outcomes('Alt', 'Üst'), standard: true });
const plainMarket = (key, ...names) => ({ key, sov: null, outcomes: outcomes(...names), standard: true });

function footballStandard() {
  return [
    plainMarket('1_1', '1', '0', '2'),
    plainMarket('2_92', '1 ve 0', '1 ve 2', '0 ve 2'),
    ...[1.5, 2.5, 3.5].map((l) => overUnder('2_101', l)),
    plainMarket('2_89', 'Var', 'Yok'),
    plainMarket('2_88', '1', '0', '2'),
    ...[0.5, 1.5].map((l) => overUnder('2_60', l)),
    ...[0.5, 1.5].map((l) => overUnder('2_603', l)),
    ...[0.5, 1.5].map((l) => overUnder('2_604', l)),
    plainMarket('2_6', '1.', 'Eşit', '2.'),
    ...[8.5, 9.5, 10.5].map((l) => overUnder('2_48', l)),
    ...[3.5, 4.5].map((l) => overUnder('2_822', l)),
    ...[3.5, 4.5].map((l) => overUnder('2_823', l)),
    ...[3.5, 4.5, 5.5].map((l) => overUnder('2_658', l)),
  ];
}

function basketballStandard(samples) {
  const all = [...samples.home, ...samples.away];
  const total = halfLine(median(valuesOf(all, (s) => (s.h === null ? null : s.h + s.a))));
  const total1 = halfLine(median(valuesOf(all, (s) => (s.h1 === null ? null : s.h1 + s.a1))));
  const home = halfLine(median(valuesOf(samples.home, (s) => s.h)));
  const away = halfLine(median(valuesOf(samples.away, (s) => s.a)));
  const home1 = halfLine(median(valuesOf(samples.home, (s) => s.h1)));
  const away1 = halfLine(median(valuesOf(samples.away, (s) => s.a1)));
  const list = [plainMarket('1_2', '1', '2')];
  if (total !== null) list.push(overUnder('2_114', total));
  if (home !== null) list.push(overUnder('2_619', home));
  if (away !== null) list.push(overUnder('2_620', away));
  list.push(plainMarket('2_621', '1', '0', '2'));
  if (total1 !== null) list.push(overUnder('2_116', total1));
  if (home1 !== null) list.push(overUnder('2_746', home1));
  if (away1 !== null) list.push(overUnder('2_747', away1));
  for (let n = 1; n <= 4; n += 1) {
    const q = halfLine(median(valuesOf(all, (s) => (s.q?.length >= 4 ? s.q[n - 1][0] + s.q[n - 1][1] : null))));
    if (q !== null) list.push({ key: '2_777', sov: `${n}|${q}`, outcomes: outcomes('Alt', 'Üst'), standard: true });
  }
  return list;
}

/** "Home team over/under 20.5 in the first quarter": iddaa does not list it for every match, the numbers are here. */
function teamQuarterMarkets(samples) {
  const list = [];
  for (const [key, group, index] of [['x_tqh', 'home', 0], ['x_tqa', 'away', 1]]) {
    for (let n = 1; n <= 4; n += 1) {
      const line = halfLine(median(valuesOf(samples[group], (s) => (s.q?.length >= 4 ? s.q[n - 1][index] : null))));
      if (line !== null) list.push({ key, sov: `${n}|${line}`, outcomes: outcomes('Alt', 'Üst'), standard: true });
    }
  }
  return list;
}

// Fewer league matches than this say nothing about what is usual there.
const LEAGUE_MIN = 30;

/**
 * The usual line of a bet in a league: the middle value over its recent matches. Null if the bet's line is not of
 * that kind, or too few matches are known. It must not come from the two teams' own recent games: a line in the
 * middle of those can never have been passed by most of them, so no past bet would ever qualify.
 */
function usualLine(key, quarterNo, league) {
  const quarterOfSample = (s, i) => (s.q?.length >= 4 ? (i === null ? s.q[quarterNo - 1][0] + s.q[quarterNo - 1][1] : s.q[quarterNo - 1][i]) : null);
  const total = (f, g) => (s) => (s[f] === null || s[g] === null ? null : s[f] + s[g]);
  const rules = {
    '2_114': total('h', 'a'),
    '2_116': total('h1', 'a1'),
    '2_619': (s) => s.h,
    '2_620': (s) => s.a,
    '2_746': (s) => s.h1,
    '2_747': (s) => s.a1,
    '2_777': (s) => quarterOfSample(s, null),
    x_tqh: (s) => quarterOfSample(s, 0),
    x_tqa: (s) => quarterOfSample(s, 1),
  };
  if (!rules[key]) return null;
  const values = valuesOf(league, rules[key]);
  return values.length >= LEAGUE_MIN ? halfLine(median(values)) : null;
}

/** `offered`: the markets of the iddaa event, if it has opened any. */
function marketsFor(match, offered, samples) {
  const hasOffer = offered && offered.length > 0;
  let list = hasOffer ? offered : match.sport === config.FOOTBALL ? footballStandard() : basketballStandard(samples);
  if (match.sport === config.BASKETBALL) list = [...list, ...teamQuarterMarkets(samples)];
  return { source: hasOffer ? 'iddaa' : 'standard', markets: list.map((m) => judge(m, samples)) };
}

/** Everything the match screen needs. */
function matchStats(match, offered, options) {
  const lists = histories(match, options);
  const samples = samplesFor(match, lists);
  const names = namesFor([...lists.home, ...lists.away, ...lists.h2h]);
  return {
    ...marketsFor(match, offered, samples),
    history: {
      home: lists.home.map((m) => rowFor(m, match.home_id, names)),
      away: lists.away.map((m) => rowFor(m, match.away_id, names)),
      h2h: lists.h2h.map((m) => rowFor(m, match.home_id, names)),
    },
  };
}

// Without a price to weed them out, these would fill the list with things that nearly always happen.
const tooEasy = (market) => market.key === '2_92' || market.sov === '0.5';

/**
 * Outcomes that came true in most of both teams' recent matches: the ones iddaa offers, or — while it has not
 * opened this match yet — the standard lines, without a price.
 */
function highlightsFor(match, offered, { last = 10, minRate = 0.75, minSample = 6, minOdd = 1.2 } = {}) {
  const samples = samplesFor(match, histories(match, { last }));
  const priced = offered?.some((m) => m.outcomes.some((o) => o.odd));
  const picks = [];
  for (const judged of marketsFor(match, priced ? offered : [], samples).markets) {
    if (!judged.supported || (!priced && tooEasy(judged))) continue;
    for (const o of judged.outcomes) {
      if (priced && o.odd && o.odd < minOdd) continue;
      // Of a priced match only what can be bet on is shown, and the team quarter numbers, which iddaa rarely lists.
      if (priced && !o.odd && !judged.key.startsWith('x_')) continue;
      if (o.home.n < minSample || o.away.n < minSample) continue;
      if (o.home.hit / o.home.n < minRate || o.away.hit / o.away.n < minRate) continue;
      picks.push({ key: judged.key, sov: judged.sov, group: judged.group, side: judged.side, own: ownChance(judged.key, judged.outcomes, o.name), ...o });
    }
  }
  // What can be bet on first: the screen keeps only a handful per match.
  return picks.sort((a, b) => Number(!!b.odd) - Number(!!a.odd) || b.rate - a.rate || (b.odd || 0) - (a.odd || 0));
}

module.exports = { sampleOf, rowFor, histories, samplesFor, tally, judge, marketsFor, matchStats, highlightsFor, usualLine };
