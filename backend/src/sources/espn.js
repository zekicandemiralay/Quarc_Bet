// ESPN's public football feed: whole months of fixtures and results (with corners, shots and every goal and card),
// the league tables, and live scores. It gives what iddaa does not: the season beyond the last 20 matches, the
// tables that decide which teams are followed, and fixtures before iddaa has opened them.
const config = require('../config');
const { getJson } = require('./http');

const num = (v) => {
  const n = typeof v === 'string' ? Number.parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
};

/** `month` is YYYYMM, or YYYYMMDD for one day; without it ESPN answers with the current matchday. */
async function scoreboard(code, month, opts) {
  const query = month ? `?dates=${month}&limit=300` : '';
  const body = await getJson(`${config.espn.site}/${code}/scoreboard${query}`, opts);
  return (body.events || []).map((e) => parseEvent(e, code)).filter(Boolean);
}

async function standings(code) {
  const body = await getJson(`${config.espn.core}/${code}/standings`, { priority: 'low' });
  return parseStandings(body);
}

function parseStandings(body) {
  const entries = (body.children || []).flatMap((c) => c.standings?.entries || []);
  const stat = (e, name) => num(e.stats?.find((s) => s.name === name)?.value);
  return entries
    .map((e, i) => ({
      espnId: String(e.team.id),
      name: e.team.displayName,
      logo: e.team.logos?.[0]?.href || null,
      rank: stat(e, 'rank') || i + 1,
      played: stat(e, 'gamesPlayed'),
      won: stat(e, 'wins'),
      drawn: stat(e, 'ties'),
      lost: stat(e, 'losses'),
      for: stat(e, 'pointsFor'),
      against: stat(e, 'pointsAgainst'),
      points: stat(e, 'points'),
    }))
    .sort((a, b) => a.rank - b.rank);
}

const minuteOf = (clock) => {
  const m = /^(\d+)'(?:\+(\d+))?/.exec(clock?.displayValue || '');
  return m ? { minute: Number(m[1]), stoppage: m[2] ? Number(m[2]) : null } : { minute: null, stoppage: null };
};

function stateOf(status) {
  const type = status?.type || {};
  const name = type.name || '';
  if (/POSTPONED|DELAYED/.test(name)) return 'postponed';
  if (/CANCEL|ABANDONED|FORFEIT/.test(name)) return 'cancelled';
  if (type.state === 'in') return 'live';
  if (type.state === 'post') return type.completed ? 'finished' : 'postponed';
  return 'scheduled';
}

function periodOf(status) {
  const name = status?.type?.name || '';
  if (/HALFTIME/.test(name)) return 'HT';
  if (/SHOOTOUT/.test(name)) return 'PEN';
  if (/EXTRA|OVERTIME|END_OF_REGULATION/.test(name)) return 'ET';
  if (/FIRST_HALF/.test(name) || status?.period === 1) return '1H';
  if (/SECOND_HALF/.test(name) || status?.period === 2) return '2H';
  return null;
}

function parseEvent(e, code) {
  const comp = e.competitions?.[0];
  const home = comp?.competitors?.find((c) => c.homeAway === 'home');
  const away = comp?.competitors?.find((c) => c.homeAway === 'away');
  if (!home || !away) return null;
  const status = comp.status || e.status;
  const state = stateOf(status);
  const played = state === 'live' || state === 'finished';
  const sideOf = (teamId) => (String(teamId) === String(home.team.id) ? 'h' : 'a');

  let timeline = (comp.details || [])
    .filter((d) => !d.shootout)
    .map((d) => {
      const type = d.scoringPlay ? 'goal' : d.redCard ? 'red' : d.yellowCard ? 'yellow' : null;
      if (!type) return null;
      return {
        type,
        ...minuteOf(d.clock),
        side: sideOf(d.team?.id),
        player: d.athletesInvolved?.[0]?.displayName || null,
        own: !!d.ownGoal,
        penalty: !!d.penaltyKick,
      };
    })
    .filter(Boolean);

  const hs = played ? num(home.score) : null;
  const as = played ? num(away.score) : null;

  // An own goal is credited to one side or the other depending on the feed; take whichever adds up to the score.
  const goals = (list, side) => list.filter((x) => x.type === 'goal' && x.side === side).length;
  if (played && timeline.some((x) => x.own) && (goals(timeline, 'h') !== hs || goals(timeline, 'a') !== as)) {
    const flipped = timeline.map((x) => (x.own ? { ...x, side: x.side === 'h' ? 'a' : 'h' } : x));
    if (goals(flipped, 'h') === hs && goals(flipped, 'a') === as) timeline = flipped;
  }
  const complete = played && goals(timeline, 'h') === hs && goals(timeline, 'a') === as;
  const firstHalf = (side) => timeline.filter((x) => x.type === 'goal' && x.side === side && x.minute !== null && x.minute <= 45).length;

  // After extra time the score includes it; bets are settled on the 90 minutes.
  const extraTime = state === 'finished' && /AET|PEN/.test(status?.type?.name || '');
  const regular = (side) => timeline.filter((x) => x.type === 'goal' && x.side === side && (x.minute ?? 0) <= 90).length;

  const value = (c, name) => num(c.statistics?.find((s) => s.name === name)?.displayValue);
  const hasStats = played && home.statistics?.some((s) => s.name === 'wonCorners');
  // For a match it does not track, ESPN still sends these numbers, all zero. No match is played without a corner, a
  // shot, a foul or a spell of possession on either side: all zero means "not known", never "none".
  const tracked = [home, away].some((c) => ['wonCorners', 'totalShots', 'foulsCommitted', 'possessionPct'].some((n) => value(c, n) > 0));
  const counted = (c, name) => (tracked ? value(c, name) : null);
  // The cards come from the list of incidents, which is there either way.
  const cards = (type, side) => timeline.filter((x) => x.type === type && x.side === side).length;
  const stats = hasStats
    ? {
        ch: counted(home, 'wonCorners'),
        ca: counted(away, 'wonCorners'),
        yh: cards('yellow', 'h'),
        ya: cards('yellow', 'a'),
        rh: cards('red', 'h'),
        ra: cards('red', 'a'),
        shotsH: counted(home, 'totalShots'),
        shotsA: counted(away, 'totalShots'),
        sotH: counted(home, 'shotsOnTarget'),
        sotA: counted(away, 'shotsOnTarget'),
        possH: counted(home, 'possessionPct'),
        possA: counted(away, 'possessionPct'),
        foulsH: counted(home, 'foulsCommitted'),
        foulsA: counted(away, 'foulsCommitted'),
      }
    : null;

  const team = (c) => ({ espnId: String(c.team.id), name: c.team.displayName, logo: c.team.logo || null });

  return {
    espnId: String(e.id),
    sport: config.FOOTBALL,
    compCode: code,
    start: Math.floor(Date.parse(e.date) / 1000),
    home: team(home),
    away: team(away),
    status: state,
    period: state === 'live' ? periodOf(status) : null,
    minute: state === 'live' ? minuteOf({ displayValue: status?.displayClock }).minute : null,
    stoppage: state === 'live' ? minuteOf({ displayValue: status?.displayClock }).stoppage : null,
    hs: extraTime && complete ? regular('h') : hs,
    as: extraTime && complete ? regular('a') : as,
    htH: complete && (state === 'finished' || status?.period >= 2) ? firstHalf('h') : null,
    htA: complete && (state === 'finished' || status?.period >= 2) ? firstHalf('a') : null,
    timeline: played ? timeline : null,
    stats,
    source: 'espn',
  };
}

/** NBA games of one day (YYYYMMDD, US Eastern): only what it takes to find a match's prices. */
async function nbaDay(day) {
  const body = await getJson(`${config.espn.nba}/scoreboard?dates=${day}`, { priority: 'low', timeout: 40000 });
  return (body.events || []).map(parseGame).filter(Boolean);
}

function parseGame(e) {
  const sides = e.competitions?.[0]?.competitors || [];
  const name = (which) => sides.find((c) => c.homeAway === which)?.team?.displayName;
  if (!name('home') || !name('away')) return null;
  return { espnId: String(e.id), start: Math.floor(Date.parse(e.date) / 1000), home: name('home'), away: name('away') };
}

// ---- DraftKings' other bet types (`propBets`) ----
//
// ESPN's type id -> our bet key (a team's: home's, then away's). The entries do not say which side of a bet they
// price: each pair comes "over" (or "yes") first. `overUnders` checks that against the lines before using any.
// Basketball's over/unders come one line at a time, so nothing can check them: they are not read.
const OVER_UNDER = { 72: '2_60', 253: ['2_603', '2_604'], 255: ['2_722', '2_723'], 257: '2_48', 260: ['2_822', '2_823'], 302: '2_49' };
const THREE_WAY = { 73: '2_88', 286: '2_36' };
const YES_NO = { 152: '2_89', 261: '2_720', 262: '2_821' };

const teamOf = (ref) => /teams\/(\d+)/.exec(ref?.$ref || '')?.[1] || null;
/** Prices that can be the sides of one bet: each above 1, with a bookmaker's usual margin between them. */
const oneBet = (odds) => {
  const sum = odds.reduce((total, o) => total + 1 / o, 0);
  return odds.every((o) => o > 1) && sum >= 1 && sum <= 1.35;
};
const priceOf = (item) => num(item.current?.over?.decimal ?? item.odds?.decimal?.value);
const lineOfProp = (item) => num(item.current?.target?.value);

/**
 * Over / under pairs by line. Where a side has several lines the over must pay more and the under less as the line
 * rises. A side that breaks this is left out, and then so is every side with only one line.
 */
function overUnders(items, homeId) {
  const sides = new Map();
  for (const item of items) {
    const keys = OVER_UNDER[item.type?.id];
    if (!keys) continue;
    const team = teamOf(item.team);
    if (Array.isArray(keys) !== Boolean(team)) continue;
    const key = team ? keys[team === homeId ? 0 : 1] : keys;
    const line = lineOfProp(item);
    if (line === null || Math.abs(line % 1) !== 0.5) continue;
    if (!sides.has(key)) sides.set(key, new Map());
    const lines = sides.get(key);
    lines.set(line, [...(lines.get(line) || []), priceOf(item)]);
  }
  const read = [...sides].map(([key, lines]) => {
    const pairs = [...lines].filter(([, p]) => p.length === 2 && oneBet(p)).sort((a, b) => a[0] - b[0]);
    const rising = pairs.every(([, p], i) => !i || (p[0] >= pairs[i - 1][1][0] && p[1] <= pairs[i - 1][1][1]));
    return { key, pairs, rising };
  });
  const proven = read.some((s) => s.rising && s.pairs.length > 1);
  const broken = read.some((s) => !s.rising);
  const out = {};
  for (const { key, pairs, rising } of read) {
    if (!rising || !proven || (broken && pairs.length < 2)) continue;
    for (const [line, [over, under]] of pairs) out[`${key}|${line}`] = { ust: over, alt: under };
  }
  return out;
}

/** The other bet types as `{ "key|line": { outcome: price } }`, or `{ key: … }` for those without a line. */
function parseProps(items, homeId) {
  const out = overUnders(items, homeId);
  const of = (id) => items.filter((item) => item.type?.id === String(id));
  for (const [id, key] of Object.entries(THREE_WAY)) {
    const list = of(id);
    const home = list.find((i) => teamOf(i.team) === homeId);
    const away = list.find((i) => teamOf(i.team) && teamOf(i.team) !== homeId);
    const draw = list.find((i) => !i.team);
    if (list.length !== 3 || !home || !away || !draw) continue;
    const prices = [priceOf(home), priceOf(draw), priceOf(away)];
    if (oneBet(prices)) out[key] = { 1: prices[0], 0: prices[1], 2: prices[2] };
  }
  for (const [id, key] of Object.entries(YES_NO)) {
    const prices = of(id).map(priceOf);
    if (prices.length === 2 && oneBet(prices)) out[key] = { var: prices[0], yok: prices[1] };
  }
  // Basketball. Overtime is the long shot, whichever comes first; a first-half handicap names its team.
  const overtime = of(153).map(priceOf);
  if (overtime.length === 2 && oneBet(overtime)) out['2_104'] = { evet: Math.max(...overtime), hayir: Math.min(...overtime) };
  const spread = of(74);
  const home = spread.find((i) => teamOf(i.team) === homeId);
  const away = spread.find((i) => teamOf(i.team) && teamOf(i.team) !== homeId);
  if (spread.length === 2 && home && away && lineOfProp(home) !== null && lineOfProp(home) === -lineOfProp(away) && oneBet([priceOf(home), priceOf(away)])) {
    out[`2_115|${lineOfProp(home)}`] = { 1: priceOf(home), 2: priceOf(away) };
  }
  return out;
}

/** NBA's full-game handicap, from the main prices: "-2.5" is added to the home side, as iddaa writes its own. */
function spreadOf(item, when) {
  const home = item.homeTeamOdds?.[when];
  const away = item.awayTeamOdds?.[when];
  const line = num(home?.pointSpread?.american);
  const prices = [num(home?.spread?.decimal), num(away?.spread?.decimal)];
  if (line === null || num(away?.pointSpread?.american) !== -line || !oneBet(prices)) return {};
  return { [`2_113|${line}`]: { 1: prices[0], 2: prices[1] } };
}

/** Every page of a match's other bet types; big football matches have two. */
async function propItems(ref) {
  const url = `${ref.replace(/^http:/, 'https:')}&limit=1000`;
  const first = await getJson(url, { priority: 'low' });
  const items = [...(first.items || [])];
  for (let page = 2; page <= Math.min(first.pageCount || 1, 3); page += 1) {
    items.push(...((await getJson(`${url}&page=${page}`, { priority: 'low' })).items || []));
  }
  return items;
}

/**
 * A foreign bookmaker's prices for one match (decimal), or null: the current ones for a match still to come, the
 * closing ones once it has been played. ESPN keeps those, which iddaa does not. Never iddaa's odds.
 * `code` is a football league's, or 'nba'.
 */
async function odds(code, eventId, { coming = false } = {}) {
  const league = code === 'nba' ? config.espn.nbaOdds : `${config.espn.odds}/${code}`;
  const body = await getJson(`${league}/events/${eventId}/competitions/${eventId}/odds`, { priority: 'low' });
  const found = parseOdds(body, { coming });
  if (!found) return null;
  const item = body.items.find((i) => i.provider?.name === found.provider);
  const spread = code === 'nba' && item ? spreadOf(item, coming ? 'current' : 'close') : {};
  const props = coming ? body.items.find((i) => i.propBets?.$ref) : null;
  // `more` is left out when the other bet types were not read, so that what was seen before is kept.
  if (!props) return Object.keys(spread).length ? { ...found, more: spread } : found;
  try {
    return { ...found, more: { ...spread, ...parseProps(await propItems(props.propBets.$ref), teamOf(props.homeTeamOdds?.team)) } };
  } catch {
    return found;
  }
}

function parseOdds(body, { coming = false } = {}) {
  const price = (v) => (Number.isFinite(v) && v > 1 ? v : null);
  const when = coming ? 'current' : 'close';
  for (const item of body?.items || []) {
    const at = item[when];
    // "Live Odds" are in-play prices: by the end of a match they only repeat its result.
    if (/live/i.test(item.provider?.name || '') || !at) continue;
    const found = {
      provider: item.provider.name,
      home: price(item.homeTeamOdds?.[when]?.moneyLine?.decimal),
      draw: price(at.draw?.decimal),
      away: price(item.awayTeamOdds?.[when]?.moneyLine?.decimal),
      line: num(at.total?.american),
      over: price(at.over?.decimal),
      under: price(at.under?.decimal),
    };
    if ((found.home && found.away) || (found.over && found.under)) return found;
  }
  return null;
}

module.exports = { scoreboard, standings, nbaDay, odds, parseEvent, parseGame, parseStandings, parseOdds, parseProps };
