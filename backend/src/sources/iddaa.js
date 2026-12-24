// iddaa (the Turkish state betting programme): the bulletin with its bet types and odds, the statistics service
// behind iddaa.com, and the shape of its live scores. No key or login is needed for any of it.
const config = require('../config');
const { getJson } = require('./http');

const SPORT_NAME = { 1: 'soccer', 2: 'basketball' };

async function unwrap(promise, what) {
  const body = await promise;
  if (!body || body.isSuccess === false || body.data === undefined) {
    throw new Error(`iddaa ${what}: ${body?.message || 'no data'}`);
  }
  return body.data;
}

const sb = (path, opts) => getJson(`${config.iddaa.sportsbook}/${path}`, opts);
const st = (path, opts) => getJson(`${config.iddaa.statistics}/${path}`, opts);

/** `type` 0 and 1 are two halves of the bulletin; `version` asks only for what changed since that version. */
const events = (sport, type, version = 0, opts) => unwrap(sb(`events?st=${sport}&type=${type}&version=${version}`, opts), 'events');
const eventDetail = (id, opts) => unwrap(sb(`event/${id}`, opts), 'event');
const marketConfig = () => unwrap(sb('get_market_config', { priority: 'low' }), 'market config');
const competitions = () => unwrap(sb('competitions', { priority: 'low' }), 'competitions');

/** history: 0 = the home team's last 20 matches, 1 = the away team's, 2 = the two against each other. */
function recentMatches(sport, eventId, history, opts) {
  const extra = sport === config.FOOTBALL ? '&isOnlyCurrentTournament=false' : '';
  return unwrap(st(`${SPORT_NAME[sport]}/recent-matches/${eventId}?matchHistoryType=${history}${extra}`, opts), 'recent matches');
}
const pastMatchDetail = (eventId, matchId) => unwrap(st(`soccer/past-match-detail/${eventId}?matchId=${matchId}`, { priority: 'low' }), 'match detail');
const basketballStandings = (eventId) => unwrap(st(`basketball/standings/${eventId}?isLive=false`, { priority: 'low' }), 'standings');

// ---- parsing ----

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function periodsOf(home, away) {
  const h = new Map((home || []).map((p) => [p.n, p.s]));
  const a = new Map((away || []).map((p) => [p.n, p.s]));
  return [...new Set([...h.keys(), ...a.keys()])]
    .filter((n) => n >= 1)
    .sort((x, y) => x - y)
    .map((n) => [h.get(n) ?? 0, a.get(n) ?? 0]);
}

/**
 * iddaa leaves overtime out of its quarters. A game level after four of them with points beyond went to overtime:
 * what is left of the final score is that period (without it the game would settle as "no overtime").
 */
function withOvertime(periods, h, a) {
  if (periods.length !== 4) return periods;
  const [qh, qa] = periods.reduce(([x, y], p) => [x + p[0], y + p[1]], [0, 0]);
  return qh === qa && h >= qh && a >= qa && h + a > qh + qa ? [...periods, [h - qh, a - qa]] : periods;
}

/** A bulletin entry -> our event. */
function parseEvent(e) {
  return {
    id: e.i,
    brId: e.bri ? String(e.bri) : null,
    sport: e.sid,
    homeName: e.hn,
    awayName: e.an,
    competitionId: e.ci,
    start: e.d,
    status: e.s,
    inPlay: e.bp === 1,
    mbc: e.mbc,
    markets: parseMarkets(e.m),
  };
}

function parseMarkets(markets) {
  return (markets || []).map((m) => ({
    key: `${m.t}_${m.st}`,
    sov: m.sov ?? null,
    mbc: m.mbc,
    open: m.s === 1,
    outcomes: (m.o || []).map((o) => ({ no: o.no, name: o.n, odd: num(o.odd) })),
  }));
}

/** One row of the recent-matches answer. Returns null for a row without a final score. */
function parseRecentMatch(sport, m) {
  if (!m?.h || !m?.a || num(m.h.rs) === null || num(m.a.rs) === null) return null;
  const out = {
    brId: m.mid ? String(m.mid) : null,
    sport,
    start: m.t,
    compName: m.l?.n || null,
    homeName: m.h.n,
    awayName: m.a.n,
    hs: m.h.rs,
    as: m.a.rs,
    htH: null,
    htA: null,
    periods: null,
    status: 'finished',
    source: 'iddaa',
  };
  if (sport === config.BASKETBALL) {
    const periods = withOvertime(periodsOf(m.h.ps, m.a.ps), m.h.rs, m.a.rs);
    // iddaa now and then lists quarters that fall short of the final score: better none than wrong ones.
    const adds = (side, total) => periods.reduce((s, p) => s + p[side], 0) === total;
    if (periods.length && adds(0, m.h.rs) && adds(1, m.a.rs)) {
      out.periods = periods;
      // Four quarters (plus overtimes), or two halves as in American college games.
      const half = periods.length >= 4 ? 2 : periods.length === 2 ? 1 : 0;
      if (half) {
        out.htH = periods.slice(0, half).reduce((s, p) => s + p[0], 0);
        out.htA = periods.slice(0, half).reduce((s, p) => s + p[1], 0);
      }
    }
  } else {
    out.htH = num(m.h.fhs);
    out.htA = num(m.a.fhs);
  }
  return out;
}

const EVENT_TYPES = { Goal: 'goal', YellowCard: 'yellow', RedCard: 'red', YellowRedCard: 'red' };

/** Football only: half-time score, corners (also at half time) and every goal and card with its minute. */
function parsePastDetail(d) {
  const events = (d.e || [])
    .map((e) => ({
      type: EVENT_TYPES[e.ty] || null,
      minute: num(e.m),
      stoppage: num(e.st),
      side: e.c === 'home' ? 'h' : 'a',
      player: e.pn || null,
      own: !!e.og,
    }))
    .filter((e) => e.type)
    .sort((x, y) => (x.minute ?? 0) - (y.minute ?? 0) || (x.stoppage ?? 0) - (y.stoppage ?? 0));
  const count = (type, side) => events.filter((e) => e.type === type && e.side === side).length;
  return {
    brId: d.mid ? String(d.mid) : null,
    htH: num(d.h?.fhs),
    htA: num(d.a?.fhs),
    events,
    stats: {
      ch: num(d.h?.c),
      ca: num(d.a?.c),
      ch1: num(d.h?.fhc),
      ca1: num(d.a?.fhc),
      // `hd` says the incident list is there at all; without it a zero would be a guess.
      yh: d.hd ? count('yellow', 'h') : null,
      ya: d.hd ? count('yellow', 'a') : null,
      rh: d.hd ? count('red', 'h') : null,
      ra: d.hd ? count('red', 'a') : null,
    },
  };
}

function parseBasketballStandings(d) {
  const table = (d.g || []).find((g) => g.st === 'Total') || (d.g || [])[0];
  return (table?.t || []).map((t) => ({
    rank: t.r,
    name: t.n,
    played: t.p,
    won: t.w,
    lost: t.l,
    for: t.pf,
    against: t.pa,
    streak: t.s,
  }));
}

// ---- live scores ----

// The status numbers of iddaa's score feed, reduced to what a viewer needs: [state, label].
const STATUS = {
  1: ['scheduled', null],
  2: ['live', '1H'],
  3: ['live', '2H'],
  4: ['live', 'HT'],
  5: ['finished', 'FT'],
  6: ['finished', 'FT'],
  7: ['live', 'ET'],
  8: ['live', 'ET'],
  9: ['live', 'ET'],
  10: ['finished', 'AET'],
  11: ['live', 'PEN'],
  12: ['finished', 'PEN'],
  13: ['postponed', null],
  14: ['cancelled', null],
  15: ['live', 'Q1'],
  16: ['live', 'Q2'],
  17: ['live', 'Q3'],
  18: ['live', 'Q4'],
  24: ['postponed', null],
  25: ['live', null],
  26: ['cancelled', null],
  34: ['live', null],
  35: ['live', 'ET'],
  36: ['live', 'PEN'],
  49: ['live', 'BREAK'],
  61: ['finished', 'FT'],
  62: ['live', 'OT'],
  63: ['live', 'INT'],
  64: ['scheduled', null],
  67: ['live', 'INT'],
  72: ['live', 'Q1'],
  73: ['live', 'B1'],
  74: ['live', 'Q2'],
  75: ['live', 'HT'],
  76: ['live', 'Q3'],
  77: ['live', 'B3'],
  78: ['live', 'Q4'],
  79: ['live', 'B4'],
};

/** A change to a score entry: only the changed fields are sent, and only the changed quarter in `qs`. */
function mergeScore(previous, delta) {
  if (!previous) return structuredClone(delta);
  const out = { ...previous, ...delta };
  for (const side of ['ht', 'at']) {
    if (!delta[side]) continue;
    out[side] = { ...previous[side], ...delta[side] };
    if (delta[side].qs) {
      const byN = new Map((previous[side]?.qs || []).map((q) => [q.n, q]));
      for (const q of delta[side].qs) byN.set(q.n, q);
      out[side].qs = [...byN.values()].sort((a, b) => a.n - b.n);
    }
  }
  return out;
}

/**
 * At a break iddaa's quarter list can lose the quarter just played for some minutes, while the score keeps its
 * points (it would read as an earlier quarter, or as half time after the third). Quarters once seen are kept.
 */
function keepQuarters(previous, entry) {
  if (!previous) return entry;
  const out = { ...entry };
  for (const side of ['ht', 'at']) {
    const sent = entry[side]?.qs || [];
    const lost = (previous[side]?.qs || []).filter((q) => !sent.some((s) => s.n === q.n));
    if (lost.length) out[side] = { ...entry[side], qs: [...sent, ...lost].sort((a, b) => a.n - b.n) };
  }
  return out;
}

function liveSide(s) {
  if (!s) return null;
  const q = (s.qs || []).filter((p) => p.n >= 1).sort((a, b) => a.n - b.n).map((p) => p.s);
  const sum = q.length ? q.reduce((a, b) => a + b, 0) : null;
  return {
    score: num(s.c) ?? num(s.r) ?? sum,
    // Without extra time and penalties: what bets on a football match are settled on.
    regular: num(s.r),
    ht: num(s.ht),
    q,
    corners: num(s.co),
    yellow: num(s.yc),
    red: num(s.rc),
  };
}

/** A (merged) score entry -> what the app shows. */
function parseScore(entry) {
  const [state, label] = STATUS[entry.s] || (entry.s ? ['live', null] : ['scheduled', null]);
  const home = liveSide(entry.ht);
  const away = liveSide(entry.at);
  let period = label;
  const quarters = Math.max(home?.q.length || 0, away?.q.length || 0);
  // "Stopped" (a time-out, a break) carries no quarter of its own: take it from the quarters scored so far.
  if (state === 'live' && !period && entry.sid === config.BASKETBALL && quarters) {
    // Half time comes as "stopped" too: two quarters played, and the clock run out or already set for the third.
    const halfTime = quarters === 2 && !num(entry.sec) && [0, 10, 12].includes(num(entry.min) ?? 0)
      && (home.q[1] || 0) + (away.q[1] || 0) > 0;
    period = halfTime ? 'HT' : quarters > 4 ? 'OT' : `Q${quarters}`;
  }
  return {
    state,
    period,
    minute: num(entry.min),
    second: num(entry.sec),
    home,
    away,
    at: num(entry.t),
  };
}

/** The statistics service's view of one match, running or over; used when the score feed has gone quiet. */
const matchCard = (sport, eventId) => unwrap(st(`${SPORT_NAME[sport]}/match-card/${eventId}?isLive=true`), 'match card');

/** A match card in the shape of a score-feed entry, or null if it carries no score. */
function cardToScore(d) {
  if (!d?.h || !d?.a) return null;
  const side = (s) => ({ r: s.sr ?? s.sc, c: s.sc ?? s.sr, ht: s.fh, qs: s.ps, co: s.co, yc: s.yc, rc: s.rc });
  const entry = { sid: d.sp, id: d.ei, s: d.st, min: d.m, sec: d.s, ht: side(d.h), at: side(d.a), t: Date.now() };
  const has = (s) => num(s.c) !== null || (s.qs || []).length > 0;
  return has(entry.ht) && has(entry.at) ? entry : null;
}

module.exports = {
  matchCard,
  cardToScore,
  events,
  eventDetail,
  marketConfig,
  competitions,
  recentMatches,
  pastMatchDetail,
  basketballStandings,
  parseEvent,
  parseMarkets,
  parseRecentMatch,
  parsePastDetail,
  parseBasketballStandings,
  mergeScore,
  parseScore,
  withOvertime,
  keepQuarters,
};
