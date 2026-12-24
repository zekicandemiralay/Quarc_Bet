// "What if this had been bet on every past match?" The past is walked oldest match first, and each match is judged
// using only what was known before it: the two teams' recent matches up to that day. A bet counts as picked when
// those histories say it often came true; the result then says whether it came true that time as well.
//
// Three things keep it honest: the same bet placed blindly on every match is shown beside it (the statistics are
// only worth something if they beat that), the two halves of the period are shown apart, and money is only counted
// at prices somebody really offered (or at a price the user types in).
const config = require('../config');
const { getDb } = require('../db');
const store = require('./store');
const { sampleOf, usualLine, tally } = require('./stats');
const { MARKETS, evaluate } = require('./markets');
const { plain } = require('./names');

const DAY = 86400;
const CACHE_MS = 5 * 60 * 1000;
// What a league's usual line is taken from: its last matches, each one over before the kick-off in question.
const LEAGUE_WINDOW = 200;
const OVER_AFTER = 4 * 3600;

const OU = ['Üst', 'Alt'];
const SIDES = ['1', '0', '2'];

// The bets that can be simulated. `lines`: the usual ones; `auto`: without a line, the league's usual one is taken.
const CATALOG = {
  [config.FOOTBALL]: [
    { key: '1_1', outcomes: SIDES },
    { key: '2_92', outcomes: ['1 ve 0', '1 ve 2', '0 ve 2'] },
    { key: '2_101', lines: ['2.5', '1.5', '3.5', '4.5'], outcomes: OU },
    { key: '2_89', outcomes: ['Var', 'Yok'] },
    { key: '2_88', outcomes: SIDES },
    { key: '2_60', lines: ['0.5', '1.5'], outcomes: OU },
    { key: '2_6', outcomes: ['1.', 'Eşit', '2.'] },
    { key: '2_603', lines: ['1.5', '0.5', '2.5'], outcomes: OU },
    { key: '2_604', lines: ['1.5', '0.5', '2.5'], outcomes: OU },
    { key: '2_722', lines: ['0.5', '1.5'], outcomes: OU },
    { key: '2_723', lines: ['0.5', '1.5'], outcomes: OU },
    { key: '2_48', lines: ['9.5', '8.5', '10.5', '11.5'], outcomes: OU },
    { key: '2_49', lines: ['4.5', '3.5', '5.5'], outcomes: OU },
    { key: '2_822', lines: ['4.5', '3.5', '5.5'], outcomes: OU },
    { key: '2_823', lines: ['4.5', '3.5', '5.5'], outcomes: OU },
    { key: '2_52', outcomes: SIDES },
    { key: '2_658', lines: ['4.5', '3.5', '5.5'], outcomes: OU },
    { key: '2_17', outcomes: ['Var', 'Yok'] },
    { key: '2_91', outcomes: ['Tek', 'Çift'] },
    { key: '2_90', outcomes: ['1/1', '0/1', '2/1', '1/0', '0/0', '2/0', '1/2', '0/2', '2/2'] },
  ],
  [config.BASKETBALL]: [
    { key: '1_2', outcomes: ['1', '2'] },
    { key: '2_114', auto: true, outcomes: OU },
    { key: '2_619', auto: true, outcomes: OU },
    { key: '2_620', auto: true, outcomes: OU },
    { key: '2_621', outcomes: SIDES },
    { key: '2_116', auto: true, outcomes: OU },
    { key: '2_746', auto: true, outcomes: OU },
    { key: '2_747', auto: true, outcomes: OU },
    { key: '2_776', quarters: true, outcomes: SIDES },
    { key: '2_777', quarters: true, auto: true, outcomes: OU },
    { key: 'x_tqh', quarters: true, auto: true, outcomes: OU },
    { key: 'x_tqa', quarters: true, auto: true, outcomes: OU },
    { key: '2_104', outcomes: ['Var', 'Yok'] },
  ],
};

const competitionsOf = (sport) => (sport === config.BASKETBALL ? config.BASKETBALL_LEAGUES : config.LEAGUES);

// ---- the past, parsed once and kept for a few minutes ----

const parse = (v) => {
  if (!v) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

const cache = new Map(); // sport -> { at, matches }
const results = new Map(); // scan parameters -> { at, value }

function dataset(sport) {
  const cached = cache.get(sport);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.matches;
  const matches = getDb()
    .prepare(`SELECT * FROM matches WHERE sport = ? AND status = 'finished' AND home_score IS NOT NULL ORDER BY start, id`)
    .all(sport)
    .map((row) => {
      const match = store.rowToMatch(row);
      return {
        id: row.id,
        start: row.start,
        comp: row.comp_code,
        homeId: row.home_id,
        awayId: row.away_id,
        s0: sampleOf(match, false),
        s1: sampleOf(match, true),
        odds: parse(row.odds),
        market: parse(row.market_odds),
      };
    });
  cache.set(sport, { at: Date.now(), matches });
  return matches;
}

const forget = () => {
  cache.clear();
  results.clear();
};

/**
 * Oldest first; `visit` sees each wanted match with only what was known before it: the two teams' recent matches and
 * the league's (`league`). Pauses now and then (yield).
 */
function* walkSteps(matches, { last, venue }, wanted, visit) {
  let visited = 0;
  const past = new Map(); // team id -> its matches so far, oldest first
  const leagues = new Map(); // competition -> samples of its recent matches, oldest first
  let over = 0; // matches[0..over) are in `leagues`
  const leagueUpTo = (start) => {
    for (; over < matches.length && matches[over].start <= start - OVER_AFTER; over += 1) {
      const { comp, s0 } = matches[over];
      if (!comp) continue;
      if (!leagues.has(comp)) leagues.set(comp, []);
      const list = leagues.get(comp);
      list.push(s0);
      if (list.length > LEAGUE_WINDOW) list.shift();
    }
  };
  // `atHome`: the team takes the home seat of the coming match (its samples carry it as `h`), else the away seat.
  const recent = (teamId, atHome) => {
    const list = past.get(teamId) || [];
    const out = [];
    for (let i = list.length - 1; i >= 0 && out.length < last; i -= 1) {
      const m = list[i];
      if (venue === 'split' && (atHome ? m.homeId : m.awayId) !== teamId) continue;
      out.push((atHome ? m.homeId : m.awayId) === teamId ? m.s0 : m.s1);
    }
    return out;
  };
  for (const match of matches) {
    leagueUpTo(match.start);
    if (wanted(match)) {
      visit(match, { home: recent(match.homeId, true), away: recent(match.awayId, false), league: leagues.get(match.comp) || [] });
      visited += 1;
      if (visited % 100 === 0) yield;
    }
    for (const id of [match.homeId, match.awayId]) {
      if (!past.has(id)) past.set(id, []);
      past.get(id).push(match);
    }
  }
}

/** Runs steps to the end in one go, or letting everything else (live scores above all) run in between. */
function finish(steps) {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

async function finishGently(steps) {
  let step = steps.next();
  while (!step.done) {
    await new Promise((resolve) => setImmediate(resolve));
    step = steps.next();
  }
  return step.value;
}

const walk = (...args) => finish(walkSteps(...args));

// ---- one bet on one match ----

function lineFor(bet, samples) {
  if (!bet.auto) return bet.sov;
  // Asked for every outcome of a bet: worked out once per match.
  samples.lines ||= new Map();
  const id = `${bet.key}|${bet.quarter}`;
  if (!samples.lines.has(id)) samples.lines.set(id, usualLine(bet.key, bet.quarter, samples.league));
  const line = samples.lines.get(id);
  if (line === null) return undefined;
  return bet.quarter ? `${bet.quarter}|${line}` : String(line);
}

/** Null when this match cannot be used: too little history, or nobody knows how the bet ended. */
function judgeOne(bet, match, samples, { minSample, minRate, rule }) {
  if (samples.home.length < minSample || samples.away.length < minSample) return null;
  const sov = lineFor(bet, samples);
  if (sov === undefined) return null;
  const won = evaluate(bet.key, sov, bet.outcome, match.s0);
  if (won === null) return null;
  const home = tally(samples.home, bet.key, sov, bet.outcome);
  const away = tally(samples.away, bet.key, sov, bet.outcome);
  if (home.n < minSample || away.n < minSample) return null;
  const picked = rule === 'average'
    ? (home.hit + away.hit) / (home.n + away.n) >= minRate
    : home.hit / home.n >= minRate && away.hit / away.n >= minRate;
  return { sov, won, picked, home, away };
}

const sameLine = (a, b) => {
  const x = String(a ?? '').split('|');
  const y = String(b ?? '').split('|');
  return x.length === y.length && x.every((v, i) => v === y[i] || (v !== '' && Number(v) === Number(y[i])));
};

/** The prices really offered on this match for this bet: iddaa's (kept since the app runs) and a bookmaker's close. */
function pricesAt(match, bet, sov) {
  const word = plain(bet.outcome);
  const iddaa = match.odds
    ?.find((m) => m.key === bet.key && sameLine(m.sov, sov))
    ?.outcomes.find((o) => plain(o.name) === word)?.odd;
  let market = null;
  if (match.market) {
    if (bet.key === '1_1') market = { 1: match.market.home, 0: match.market.draw, 2: match.market.away }[bet.outcome];
    else if (bet.key === '2_101' && match.market.line === Number(sov)) market = word === 'ust' ? match.market.over : match.market.under;
  }
  return { iddaa: iddaa > 1 ? iddaa : null, market: market > 1 ? market : null };
}

// ---- adding up ----

const money = () => ({ n: 0, wins: 0, profit: 0, odds: 0 });

function addMoney(sum, odd, won) {
  if (!odd) return;
  sum.n += 1;
  sum.odds += odd;
  if (won) sum.wins += 1;
  sum.profit += won ? odd - 1 : -1;
}

/** One unit on each priced pick. */
const moneyView = (sum) => (sum.n
  ? { n: sum.n, wins: sum.wins, profit: round(sum.profit), roi: round(sum.profit / sum.n, 4), avgOdd: round(sum.odds / sum.n) }
  : null);

const round = (v, places = 2) => Math.round(v * 10 ** places) / 10 ** places;
const rate = (wins, n) => (n ? wins / n : null);

/** 95% Wilson interval: how far the true rate may be from the one seen in n picks. */
function wilson(wins, n, z = 1.96) {
  if (!n) return null;
  const p = wins / n;
  const d = 1 + (z * z) / n;
  const centre = p + (z * z) / (2 * n);
  const spread = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (centre - spread) / d), Math.min(1, (centre + spread) / d)];
}

function summarise(acc) {
  const hitRate = rate(acc.wins, acc.picks);
  const baseRate = rate(acc.baseWins, acc.eligible);
  return {
    eligible: acc.eligible,
    picks: acc.picks,
    wins: acc.wins,
    hitRate,
    baseRate,
    lift: hitRate === null || baseRate === null ? null : hitRate - baseRate,
    // The price at which betting this would have come out even.
    breakEvenOdd: hitRate ? round(1 / hitRate) : null,
    ci: wilson(acc.wins, acc.picks),
    market: moneyView(acc.market),
    iddaa: moneyView(acc.iddaa),
  };
}

const accumulator = () => ({ eligible: 0, baseWins: 0, picks: 0, wins: 0, market: money(), iddaa: money() });

function add(acc, match, bet, judged) {
  acc.eligible += 1;
  if (judged.won) acc.baseWins += 1;
  if (!judged.picked) return null;
  acc.picks += 1;
  if (judged.won) acc.wins += 1;
  const prices = pricesAt(match, bet, judged.sov);
  addMoney(acc.market, prices.market, judged.won);
  addMoney(acc.iddaa, prices.iddaa, judged.won);
  return prices;
}

// ---- parameters ----

const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return value !== '' && value !== null && value !== undefined && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

function settingsOf(input) {
  const sport = Number(input.sport) === config.BASKETBALL ? config.BASKETBALL : config.FOOTBALL;
  const codes = competitionsOf(sport).map((c) => c.code);
  return {
    sport,
    comp: codes.includes(input.comp) ? input.comp : 'all',
    team: Number(input.team) > 0 ? Number(input.team) : null,
    months: clamp(input.months, 1, 48, 24),
    last: Math.round(clamp(input.last, 3, 40, 10)),
    venue: input.venue === 'split' ? 'split' : 'all',
    minRate: clamp(input.minRate, 0, 1, 0.7),
    minSample: Math.round(clamp(input.minSample, 1, 30, 6)),
    rule: input.rule === 'average' ? 'average' : 'both',
  };
}

function wantedBy(settings) {
  const codes = new Set(settings.comp === 'all' ? competitionsOf(settings.sport).map((c) => c.code) : [settings.comp]);
  const since = Math.floor(Date.now() / 1000) - settings.months * 30 * DAY;
  return (m) => codes.has(m.comp) && m.start >= since && (!settings.team || m.homeId === settings.team || m.awayId === settings.team);
}

const bad = (message) => Object.assign(new Error(message), { status: 400 });

function betOf(sport, { key, outcome, line, quarter }) {
  const def = CATALOG[sport].find((d) => d.key === key);
  if (!def) throw bad('This bet type cannot be simulated');
  const pick = outcome || def.outcomes[0];
  if (!def.outcomes.includes(pick)) throw bad('No such outcome');
  const quarterNo = def.quarters ? Math.round(clamp(quarter, 1, 4, 1)) : null;
  const wanted = line === undefined || line === null || line === '' || line === 'auto' ? null : Number(line);
  if (wanted !== null && !Number.isFinite(wanted)) throw bad('Bad line');
  const bet = { key, outcome: pick, quarter: quarterNo, auto: false, sov: null };
  if (def.auto || def.lines) {
    const number = wanted ?? (def.auto ? null : Number(def.lines[0]));
    if (number === null) bet.auto = true;
    else bet.sov = quarterNo ? `${quarterNo}|${number}` : String(number);
  } else if (quarterNo) bet.sov = String(quarterNo);
  return bet;
}

/** Every bet of the catalogue with every line and outcome (auto lines where the sport has them). */
function allBets(sport) {
  const list = [];
  for (const def of CATALOG[sport]) {
    for (const quarter of def.quarters ? [1, 2, 3, 4] : [null]) {
      for (const line of def.lines || [null]) {
        for (const outcome of def.outcomes) list.push(betOf(sport, { key: def.key, outcome, line, quarter }));
      }
    }
  }
  return list;
}

// ---- the two questions ----

const CURVE_POINTS = 240;

function thin(points) {
  if (points.length <= CURVE_POINTS) return points;
  const step = (points.length - 1) / (CURVE_POINTS - 1);
  return Array.from({ length: CURVE_POINTS }, (_, i) => points[Math.round(i * step)]);
}

/** One bet, in detail. `odd`: an optional price to count every pick at. */
function simulate(input) {
  const settings = settingsOf(input);
  const bet = betOf(settings.sport, input);
  const odd = clamp(input.odd, 1.01, 100, null);
  const acc = accumulator();
  const picks = [];
  const byComp = new Map();
  let scope = 0;

  walk(dataset(settings.sport), settings, wantedBy(settings), (match, samples) => {
    scope += 1;
    const judged = judgeOne(bet, match, samples, settings);
    if (!judged) return;
    const prices = add(acc, match, bet, judged);
    if (!prices) return;
    picks.push({ match, judged, prices });
    const comp = byComp.get(match.comp) || { code: match.comp, picks: 0, wins: 0 };
    comp.picks += 1;
    if (judged.won) comp.wins += 1;
    byComp.set(match.comp, comp);
  });

  // Running totals, one point per pick: wins above what blind betting would have won, and money.
  const baseRate = rate(acc.baseWins, acc.eligible) || 0;
  let wins = 0;
  let flat = 0;
  let market = 0;
  const curve = picks.map(({ match, judged, prices }, i) => {
    if (judged.won) wins += 1;
    if (odd) flat += judged.won ? odd - 1 : -1;
    if (prices.market) market += judged.won ? prices.market - 1 : -1;
    return {
      t: match.start,
      n: i + 1,
      wins,
      expected: round(baseRate * (i + 1)),
      flat: odd ? round(flat) : null,
      market: prices.market ? round(market) : null,
    };
  });

  const half = Math.floor(picks.length / 2);
  const part = (list) => ({
    picks: list.length,
    wins: list.filter((p) => p.judged.won).length,
    from: list[0]?.match.start ?? null,
    to: list.at(-1)?.match.start ?? null,
  });

  const teams = new Map();
  const nameOf = (id) => {
    if (!teams.has(id)) teams.set(id, store.teamById(id)?.name || '?');
    return teams.get(id);
  };
  const recent = picks.slice(-60).reverse().map(({ match, judged, prices }) => ({
    id: match.id,
    start: match.start,
    comp: match.comp,
    home: nameOf(match.homeId),
    away: nameOf(match.awayId),
    score: [match.s0.h, match.s0.a],
    ht: [match.s0.h1, match.s0.a1],
    periods: match.s0.q,
    sov: judged.sov,
    won: judged.won,
    homeRate: judged.home,
    awayRate: judged.away,
    marketOdd: prices.market,
    iddaaOdd: prices.iddaa,
  }));

  return {
    settings,
    bet,
    scope,
    ...summarise(acc),
    flat: odd && acc.picks
      ? { odd, profit: round(acc.wins * odd - acc.picks), roi: round((acc.wins * odd - acc.picks) / acc.picks, 4) }
      : null,
    halves: picks.length >= 4 ? [part(picks.slice(0, half)), part(picks.slice(half))] : null,
    byComp: [...byComp.values()].sort((a, b) => b.picks - a.picks),
    curve: thin(curve),
    recent,
  };
}

/** Every bet of the catalogue at once: which ones did the statistics really help with? */
function* scanSteps(input) {
  const settings = settingsOf(input);
  const minPicks = Math.round(clamp(input.minPicks, 1, 500, 20));
  const cacheKey = JSON.stringify([settings, minPicks]);
  const cached = results.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value;

  const bets = allBets(settings.sport).map((bet) => ({ bet, acc: accumulator(), early: [0, 0], late: [0, 0] }));
  const wanted = wantedBy(settings);
  const matches = dataset(settings.sport);
  // The middle of the period's matches divides "earlier" from "later".
  const inScope = matches.filter(wanted);
  const middle = inScope[Math.floor(inScope.length / 2)]?.start ?? 0;

  yield* walkSteps(matches, settings, wanted, (match, samples) => {
    for (const row of bets) {
      const judged = judgeOne(row.bet, match, samples, settings);
      if (!judged) continue;
      if (!add(row.acc, match, row.bet, judged)) continue;
      const half = match.start < middle ? row.early : row.late;
      half[1] += 1;
      if (judged.won) half[0] += 1;
    }
  });

  const rows = bets
    .filter((row) => row.acc.picks >= minPicks)
    .map((row) => ({
      ...row.bet,
      ...summarise(row.acc),
      early: { wins: row.early[0], picks: row.early[1] },
      late: { wins: row.late[0], picks: row.late[1] },
    }))
    // Only what did better than the same bet placed blindly, by what is safely there: the low end of the interval.
    .filter((row) => row.lift > 0)
    .sort((a, b) => b.ci[0] - b.baseRate - (a.ci[0] - a.baseRate));

  const value = { settings, minPicks, matches: inScope.length, tried: bets.length, rows: rows.slice(0, 80) };
  if (results.size > 40) results.clear();
  results.set(cacheKey, { at: Date.now(), value });
  return value;
}

// It takes seconds on a full database: the server uses the gentle one.
const scan = (input) => finish(scanSteps(input));
const scanGently = async (input) => finishGently(scanSteps(input));

/** What can be asked, and how much past there is to ask about. */
function options(sportInput) {
  const sport = Number(sportInput) === config.BASKETBALL ? config.BASKETBALL : config.FOOTBALL;
  const codes = new Set(competitionsOf(sport).map((c) => c.code));
  const matches = dataset(sport).filter((m) => codes.has(m.comp));
  const count = (f) => matches.filter(f).length;
  return {
    sport,
    bets: CATALOG[sport].map((d) => ({
      key: d.key,
      lines: d.lines || null,
      auto: !!d.auto,
      quarters: !!d.quarters,
      outcomes: d.outcomes,
      known: !!MARKETS[d.key],
    })),
    competitions: competitionsOf(sport).map((c) => ({ code: c.code, name: c.name, matches: count((m) => m.comp === c.code) })),
    coverage: {
      matches: matches.length,
      from: matches[0]?.start ?? null,
      to: matches.at(-1)?.start ?? null,
      corners: count((m) => m.s0.ch !== null),
      cards: count((m) => m.s0.yh !== null),
      halfTime: count((m) => m.s0.h1 !== null),
      quarters: count((m) => (m.s0.q?.length || 0) >= 4),
      marketOdds: count((m) => m.market),
      iddaaOdds: count((m) => m.odds),
    },
  };
}

module.exports = { simulate, scan, scanGently, options, walk, judgeOne, betOf, allBets, wilson, pricesAt, forget, CATALOG };
