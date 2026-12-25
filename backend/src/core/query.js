// What the screens ask for: match lists, one match with its statistics, today's strong picks.
const config = require('../config');
const { getDb, getMeta } = require('../db');
const store = require('./store');
const stats = require('./stats');
const live = require('./live');
const { teamNumbers } = require('./numbers');
const { MARKETS, foreignPrice, foreignChance, ownChance, worth, goodFrom } = require('./markets');
const { describe } = require('./words');

const HOUR = 3600;
const now = () => Math.floor(Date.now() / 1000);
const parse = (v, fallback = null) => {
  if (!v) return fallback;
  try {
    return JSON.parse(v);
  } catch {
    return fallback;
  }
};

/** Followed matches (at least one followed team) starting in a window. */
function followedMatches(where, params, order = 'm.start', limit = 700) {
  return getDb()
    .prepare(
      `SELECT m.* FROM matches m JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
       WHERE (h.tracked = 1 OR a.tracked = 1) AND (${where}) ORDER BY ${order} LIMIT ${Number(limit)}`,
    )
    .all(...params)
    .map(store.rowToMatch);
}

const eventOf = (match) =>
  getDb().prepare('SELECT * FROM events WHERE match_id = ? ORDER BY seen_at DESC LIMIT 1').get(match.id) || null;

const offeredOf = (event) => (event ? parse(event.markets) || parse(event.main, []) : []);

const teamView = (team) => ({ id: team.id, name: team.name, logo: team.logo, rank: team.rank, tracked: !!team.tracked });

/** The 1-X-2 (or winner) prices shown in the list. */
function mainOdds(event) {
  const list = offeredOf(event);
  const market = list.find((m) => m.key === '1_1') || list.find((m) => m.key === '1_2');
  return market ? market.outcomes.map((o) => ({ name: o.name, odd: o.odd })) : null;
}

/** European bookmakers' prices of a football match, with when they were read; null when there are none. */
function booksOf(matchId) {
  const row = getDb().prepare('SELECT books, at FROM book_odds WHERE match_id = ?').get(matchId);
  return row ? { at: row.at, list: parse(row.books) || [] } : null;
}

/** The European bookmakers there are prices from, for the screens to offer: the average first. */
function judges() {
  return getDb()
    .prepare(`SELECT DISTINCT json_extract(b.value, '$.id') id, json_extract(b.value, '$.name') name
      FROM book_odds, json_each(book_odds.books) b WHERE book_odds.at > ?`)
    .all(now() - 14 * 24 * HOUR)
    // The highest odd of them all is nobody's price to judge by.
    .filter((b) => b.id !== 'Max')
    .sort((a, b) => Number(b.id === 'Avg') - Number(a.id === 'Avg') || a.name.localeCompare(b.name));
}

/**
 * The chosen European bookmaker's result and 2.5 goal prices for a match to come, shaped like `market_odds`.
 * `judge`: its id or name; nothing means DraftKings.
 */
function chosenPrices(match, judge) {
  if (!judge || match.status !== 'scheduled') return null;
  const wanted = String(judge).toLowerCase();
  const book = booksOf(match.id)?.list.find((b) => b.id.toLowerCase() === wanted || b.name.toLowerCase() === wanted);
  return book
    ? { provider: book.name, home: book.home, draw: book.draw, away: book.away, line: 2.5, over: book.over, under: book.under }
    : null;
}

/** A match's foreign prices in the order they judge: the chosen bookmaker's, then DraftKings'. */
const sourcesOf = (match, judge) => [chosenPrices(match, judge), parse(match.market_odds)].filter(Boolean);

/** What the foreign prices say of one outcome: its price, whose it is, and the odd iddaa would have to pay. */
function compared(sources, key, sov, name) {
  const source = sources.find((s) => foreignPrice(s, key, sov, name));
  const chance = source ? foreignChance(source, key, sov, name) : null;
  return {
    foreign: source ? foreignPrice(source, key, sov, name) : null,
    chance,
    by: chance === null ? null : source.provider,
    goodFrom: chance === null ? null : goodFrom(chance),
  };
}

function summary(match, judge) {
  const chosen = chosenPrices(match, judge);
  const event = eventOf(match);
  const state = live.get(match.id);
  return {
    id: match.id,
    sport: match.sport,
    start: match.start,
    comp: match.comp_name,
    compCode: match.comp_code,
    status: state?.state || match.status,
    home: teamView(store.teamById(match.home_id)),
    away: teamView(store.teamById(match.away_id)),
    score: match.home_score === null ? null : [match.home_score, match.away_score],
    ht: match.ht_home === null ? null : [match.ht_home, match.ht_away],
    periods: match.periods,
    live: state,
    odds: mainOdds(event),
    // A foreign bookmaker's result and total goals / points, beside iddaa's (closing ones once played).
    foreign: chosen?.home ? chosen : parse(match.market_odds),
    offered: !!event,
    mbc: event?.mbc ?? null,
  };
}

const START_OF = {
  // Running now, plus anything that should be running and has not been closed.
  live: () => followedMatches(`m.status = 'live' AND m.start > ?`, [now() - 6 * HOUR]),
  day: () =>
    followedMatches(`(m.start BETWEEN ? AND ?) OR (m.status = 'live' AND m.start > ?)`,
      [now() - 3 * HOUR, now() + 24 * HOUR, now() - 6 * HOUR]),
  upcoming: () => followedMatches(`m.start BETWEEN ? AND ? AND m.status = 'scheduled'`, [now(), now() + 8 * 24 * HOUR]),
  results: () => followedMatches(`m.status = 'finished' AND m.start > ?`, [now() - 3 * 24 * HOUR], 'm.start DESC'),
};

/** A sport with nothing in the next day shows its next match day instead of an empty screen. */
function nextDay(sport) {
  const [first] = followedMatches(`m.sport = ? AND m.status = 'scheduled' AND m.start > ?`, [sport, now()], 'm.start', 1);
  if (!first) return [];
  return followedMatches(`m.sport = ? AND m.status = 'scheduled' AND m.start BETWEEN ? AND ?`,
    [sport, first.start, first.start + 30 * HOUR]);
}

function list(scope = 'day', judge = '') {
  const found = (START_OF[scope] || START_OF.day)();
  const next = [];
  if (scope === 'day') {
    for (const sport of [config.FOOTBALL, config.BASKETBALL]) {
      if (!found.some((m) => m.sport === sport)) next.push(...nextDay(sport));
    }
  }
  return {
    scope,
    matches: found.map((m) => summary(m, judge)),
    next: next.map((m) => summary(m, judge)),
    liveCount: START_OF.live().length,
    generatedAt: now(),
  };
}

const LINE_TEXT = (text, sov) => {
  const [first, second] = String(sov ?? '').split('|');
  return text
    .replace('{h}', sov ?? '')
    .replace('{0}', first ?? '')
    .replace('{1}', second ?? '');
};

/** Names for a market: iddaa's own Turkish one and ours in English, with the line filled in. */
function named(market) {
  const names = getMeta('iddaa:markets', {});
  const tr = names[market.key]?.n || TR_FALLBACK[market.key] || MARKETS[market.key]?.en || market.key;
  return {
    ...market,
    name: {
      tr: LINE_TEXT(tr, market.sov).replace(/\s+/g, ' ').trim(),
      en: LINE_TEXT(MARKETS[market.key]?.en || tr, market.sov),
    },
    info: names[market.key]?.d || null,
  };
}

/** A bet type's name on its own, before a line or quarter is chosen: "Quarter {0} winner" -> "Quarter winner". */
function titled(key) {
  const { name } = named({ key, sov: '§|§' });
  const clean = (text) => text.replace(/§\.?/g, '').replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
  return { tr: clean(name.tr), en: clean(name.en) };
}

// Used before iddaa's own list has been read, and for the two statistics that are not iddaa bets.
const TR_FALLBACK = {
  '1_1': 'Maç Sonucu',
  '1_2': 'Maç Sonucu (Uzt. Dahil)',
  x_tqh: 'Ev Sahibi {0}. Çeyrek Sayı Altı/Üstü {1}',
  x_tqa: 'Deplasman {0}. Çeyrek Sayı Altı/Üstü {1}',
};

function standingsFor(code) {
  const table = getMeta(`standings:${code}`);
  if (!table) return null;
  // The name shown everywhere else (iddaa's spelling, with its accents), not the table source's.
  return { code, at: table.at, rows: table.rows.map((r) => ({ ...r, name: store.teamById(r.teamId)?.name || r.name })) };
}

const competitions = () => [...config.LEAGUES, ...config.BASKETBALL_LEAGUES].map((l) => ({ code: l.code, name: l.name, sport: l.sport }));

/** Both teams' averages over the same matches the hit rates are counted from. */
function numbersOf(match, options) {
  const lists = stats.histories(match, options);
  return { home: teamNumbers(match.sport, lists.home, match.home_id), away: teamNumbers(match.sport, lists.away, match.away_id) };
}

/** One match: header, live state, bet types with their hit rates, and the histories behind them. */
function detail(id, { last = 10, venue = 'all', judge = '' } = {}) {
  const match = store.matchById(id);
  if (!match) return null;
  const event = eventOf(match);
  const data = stats.matchStats(match, offeredOf(event), { last, venue });
  const head = summary(match, judge);
  const sources = sourcesOf(match, judge);
  const withForeign = (market) => ({
    ...market,
    outcomes: market.outcomes.map((o) => {
      const { chance, ...seen } = compared(sources, market.key, market.sov, o.name);
      return {
        ...o,
        ...seen,
        say: describe(market.key, market.sov, o.name, head.home.name, head.away.name),
        worth: worth(o.odd, chance, ownChance(market.key, market.outcomes, o.name)),
      };
    }),
  });
  return {
    match: { ...head, timeline: match.timeline, stats: match.stats },
    source: data.source,
    books: booksOf(match.id),
    judges: judges(),
    markets: data.markets.map((m) => named(withForeign(m))),
    history: data.history,
    numbers: numbersOf(match, { last, venue }),
    standings: match.comp_code ? standingsFor(match.comp_code) : null,
    oddsAt: event?.markets_at || event?.seen_at || null,
    historyAt: event?.history_at || null,
    options: { last, venue },
  };
}

// A record this far above what the prices say was made against other kinds of opponent.
const DOUBT = 0.25;
const RANK = { good: 0, even: 1 };
/** What can be bet on first, a price worth having before the rest, and doubtful records last. */
const bestFirst = (a, b) =>
  Number(!!b.odd) - Number(!!a.odd) ||
  (RANK[a.worth?.verdict] ?? 2) - (RANK[b.worth?.verdict] ?? 2) ||
  Number(a.doubt) - Number(b.doubt) ||
  b.rate - a.rate ||
  (b.odd || 0) - (a.odd || 0);

/** A pick with its words and with what the prices make of it. */
function weighed(pick, head, sources) {
  const { own, ...rest } = pick;
  const { chance, foreign, by, goodFrom: from } = compared(sources, pick.key, pick.sov, pick.name);
  const price = worth(pick.odd, chance, own);
  return {
    ...rest,
    worth: price,
    doubt: price?.chance != null && pick.rate - price.chance >= DOUBT,
    say: describe(pick.key, pick.sov, pick.name, head.home.name, head.away.name),
    foreignOdd: foreign,
    by,
    goodFrom: from,
  };
}

/** Offered outcomes that came true in most of both teams' recent matches, for the matches of the coming hours. */
function highlights({ hours = 36, minRate = 0.75, last = 10, minOdd = 1.2, sport = null, judge = '' } = {}) {
  const matches = followedMatches(`m.status = 'scheduled' AND m.start BETWEEN ? AND ?`, [now(), now() + hours * HOUR]);
  const picks = [];
  for (const match of matches) {
    if (sport && match.sport !== sport) continue;
    const found = stats.highlightsFor(match, offeredOf(eventOf(match)), { last, minRate, minOdd });
    if (!found.length) continue;
    const head = summary(match, judge);
    const sources = sourcesOf(match, judge);
    // A handful per match, so one lopsided fixture does not fill the screen.
    for (const pick of found.map((p) => weighed(p, head, sources)).sort(bestFirst).slice(0, 5)) {
      picks.push({ match: head, ...named(pick), outcome: pick.name, name: named(pick).name });
    }
  }
  // What can be bet on comes first; unpriced picks (no odds from iddaa yet) follow.
  picks.sort(bestFirst);
  return { picks: picks.slice(0, 150), matches: matches.length, judges: judges(), options: { hours, minRate, last, minOdd } };
}

function team(id, { last = 10, judge = '' } = {}) {
  const found = store.teamById(id);
  if (!found) return null;
  const history = store.teamHistory(id, now() + 4 * HOUR, 30);
  const names = new Map();
  for (const m of history) for (const t of [m.home_id, m.away_id]) if (!names.has(t)) names.set(t, store.teamById(t));
  const coming = followedMatches(`(m.home_id = ? OR m.away_id = ?) AND m.status IN ('scheduled','live') AND m.start > ?`,
    [id, id, now() - 4 * HOUR], 'm.start', 8);
  return {
    team: { ...teamView(found), sport: found.sport, league: found.league },
    history: history.map((m) => stats.rowFor(m, id, names)),
    numbers: teamNumbers(found.sport, history.slice(0, last), id),
    coming: coming.map((m) => summary(m, judge)),
  };
}

module.exports = { list, detail, highlights, team, standingsFor, competitions, summary, sourcesOf, compared, eventOf, offeredOf, named, titled };
