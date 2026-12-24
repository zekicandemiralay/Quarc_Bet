// What is happening right now. iddaa's score feed is the quickest for score, clock and quarters; ESPN adds the
// goals, shots and possession of football. Both are folded into one state per match and handed to the viewers.
const config = require('../config');
const { getDb } = require('../db');
const store = require('./store');
const iddaa = require('../sources/iddaa');
const espn = require('../sources/espn');
const fixtures = require('../jobs/fixtures');

const states = new Map(); // match id -> the state sent to viewers
const raw = new Map(); // iddaa event id -> score entry
const espnSeen = new Map(); // match id -> last ESPN event
const listeners = new Set();
const versions = new Map(); // sport -> bulletin version, so that only changes are asked for
let followed = new Map(); // iddaa event id -> { matchId, sport }
let followedAt = 0;

const now = () => Math.floor(Date.now() / 1000);
const AFTER_FIRST_HALF = new Set(['HT', '2H', 'ET', 'AET', 'PEN', 'Q3', 'Q4', 'OT', 'B3', 'B4']);

function followedEvents(force = false) {
  if (force || Date.now() - followedAt > 20000) {
    followed = new Map(
      getDb().prepare('SELECT iddaa_id, match_id, sport FROM events').all().map((r) => [r.iddaa_id, { matchId: r.match_id, sport: r.sport }]),
    );
    followedAt = Date.now();
  }
  return followed;
}

function compose(match) {
  const entry = match.iddaa_id ? raw.get(match.iddaa_id) : null;
  let i = entry ? iddaa.parseScore(entry) : null;
  if (i && i.state === 'scheduled') i = null;
  const e = espnSeen.get(match.id) || null;
  const eRunning = e && e.status !== 'scheduled';
  if (!i && !eRunning) return null;

  const states_ = [i?.state, eRunning ? e.status : null];
  const state = states_.includes('finished') ? 'finished' : states_.includes('live') ? 'live' : states_.find(Boolean);
  const period = state === 'finished' ? 'FT' : i?.period || e?.period || null;
  // iddaa fills in its half-time score while the first half is still being played: it is the score so far,
  // and is only taken once that half is over.
  const quarters = Math.max(i?.home?.q?.length || 0, i?.away?.q?.length || 0);
  const halfDone = state === 'finished' || AFTER_FIRST_HALF.has(period) || (match.sport === config.BASKETBALL && quarters >= 3);

  const side = (key, scoreKey, htKey, sfx) => {
    const s = i?.[key];
    const stats = e?.stats || {};
    const q = s?.q?.length ? s.q : null;
    let ht = (halfDone ? s?.ht : null) ?? (eRunning ? e[htKey] : null);
    // The first two quarters only once a third has begun (or at half time): a game in two halves has no more than two.
    if (ht === null && q && match.sport === config.BASKETBALL && (q.length >= 3 || (period === 'HT' && q.length === 2))) ht = q[0] + q[1];
    return {
      score: s?.score ?? (eRunning ? e[scoreKey] : null),
      regular: s?.regular ?? null,
      ht,
      q,
      corners: s?.corners ?? stats[`c${sfx}`] ?? null,
      yellow: s?.yellow ?? stats[`y${sfx}`] ?? null,
      red: s?.red ?? stats[`r${sfx}`] ?? null,
      shots: stats[`shots${sfx.toUpperCase()}`] ?? null,
      onTarget: stats[`sot${sfx.toUpperCase()}`] ?? null,
      possession: stats[`poss${sfx.toUpperCase()}`] ?? null,
    };
  };

  const home = side('home', 'hs', 'htH', 'h');
  const away = side('away', 'as', 'htA', 'a');
  if (match.sport === config.BASKETBALL && (state === 'finished' || period === 'OT') && home.q && away.q?.length === home.q.length) {
    const full = iddaa.withOvertime(home.q.map((v, n) => [v, away.q[n]]), home.score, away.score);
    home.q = full.map((p) => p[0]);
    away.q = full.map((p) => p[1]);
  }

  return {
    matchId: match.id,
    state,
    period,
    minute: state === 'live' ? i?.minute ?? e?.minute ?? null : null,
    second: state === 'live' && match.sport === config.BASKETBALL ? i?.second ?? null : null,
    stoppage: state === 'live' ? e?.stoppage ?? null : null,
    home,
    away,
  };
}

function persist(match, live) {
  if (live.state !== 'live' && live.state !== 'finished' && live.state !== 'postponed' && live.state !== 'cancelled') return;
  if (match.status === 'finished' && live.state !== 'finished') return;
  let q = live.home.q && live.away.q
    ? Array.from({ length: Math.max(live.home.q.length, live.away.q.length) }, (_, n) => [live.home.q[n] ?? 0, live.away.q[n] ?? 0])
    : null;
  // Never trade stored quarters for fewer: after a restart there is nothing seen to hold a lost one with.
  if (q && match.periods && q.length < match.periods.length) q = null;
  const stats = { ...match.stats };
  for (const [key, value] of [['ch', live.home.corners], ['ca', live.away.corners], ['yh', live.home.yellow],
    ['ya', live.away.yellow], ['rh', live.home.red], ['ra', live.away.red]]) {
    // iddaa's detail, once fetched, is the final word.
    if (value !== null && !(match.detail_at && stats[key] !== undefined && stats[key] !== null)) stats[key] = value;
  }
  // Football that went past 90 minutes is stored (and settled) as it stood after 90.
  const beyond = match.sport === config.FOOTBALL && ['ET', 'AET', 'PEN'].includes(live.period);
  const scoreOf = (side) => (beyond ? side.regular : side.score);
  getDb()
    .prepare(
      `UPDATE matches SET status = ?, home_score = COALESCE(?, home_score), away_score = COALESCE(?, away_score),
       ht_home = COALESCE(?, ht_home), ht_away = COALESCE(?, ht_away), periods = COALESCE(?, periods), stats = ?, updated = ?
       WHERE id = ?`,
    )
    .run(live.state, scoreOf(live.home), scoreOf(live.away), live.home.ht, live.away.ht, q ? JSON.stringify(q) : null,
      Object.keys(stats).length ? JSON.stringify(stats) : null, now(), match.id);
}

/** Recomputes one match and tells the viewers if anything changed. */
function publish(matchId) {
  const match = store.matchById(matchId);
  if (!match) return;
  const live = compose(match);
  if (!live) return;
  const previous = states.get(matchId);
  const signature = JSON.stringify(live);
  if (previous?.signature === signature) return;
  const state = { ...live, updatedAt: Date.now() };
  states.set(matchId, { signature, state });
  persist(match, live);
  for (const listener of listeners) listener(state);
}

// ---- iddaa ----

let pollSoon = false;

/** A pushed change. It only makes sense on top of the full entry, so an unknown one asks for that first. */
function onSocketScore(delta) {
  const event = followedEvents().get(delta.id);
  if (!event) return;
  const base = raw.get(delta.id);
  if (!base) {
    pollSoon = true;
    return;
  }
  raw.set(delta.id, iddaa.mergeScore(base, delta));
  publish(event.matchId);
}

function takeSnapshot(sc) {
  const events = followedEvents();
  for (const entry of Object.values(sc || {})) {
    const event = events.get(entry.id);
    if (!event) continue;
    const previous = raw.get(entry.id);
    if (previous && previous.t > entry.t) continue;
    raw.set(entry.id, iddaa.keepQuarters(previous, entry));
    publish(event.matchId);
  }
}

/** Matches that are running, or about to, or should have ended but have not been closed. */
const activeMatches = () =>
  getDb()
    .prepare(
      `SELECT * FROM matches WHERE status NOT IN ('finished','cancelled','postponed') AND start BETWEEN ? AND ?`,
    )
    .all(now() - 5 * 3600, now() + 120);

/** Still "live" long after it must have ended: the server was not watching when it did. */
const stuckMatches = () =>
  getDb()
    .prepare(`SELECT * FROM matches WHERE status = 'live' AND start BETWEEN ? AND ?`)
    .all(now() - 72 * 3600, now() - 5 * 3600);

async function pollIddaa() {
  const events = followedEvents();
  const sports = new Set(activeMatches().filter((m) => m.iddaa_id && events.has(m.iddaa_id)).map((m) => m.sport));
  for (const sport of sports) {
    const data = await iddaa.events(sport, 1, versions.get(sport) || 0);
    versions.set(sport, data.version);
    takeSnapshot(data.sc);
  }
  return sports.size > 0;
}

// ---- ESPN ----

async function pollEspn() {
  const active = activeMatches().filter((m) => m.sport === config.FOOTBALL && m.espn_id);
  const codes = [...new Set(active.map((m) => m.comp_code).filter(Boolean))];
  for (const code of codes) {
    let events = await espn.scoreboard(code);
    // A late match may belong to a matchday the current page has already left behind.
    const missing = active.filter((m) => m.comp_code === code && !events.some((e) => e.espnId === m.espn_id));
    for (const day of new Set(missing.map((m) => new Date(m.start * 1000).toISOString().slice(0, 10).replace(/-/g, '')))) {
      events = events.concat(await espn.scoreboard(code, day));
    }
    for (const event of events) {
      if (event.status === 'scheduled') continue;
      const matchId = fixtures.saveEspn(event);
      espnSeen.set(matchId, event);
      publish(matchId);
    }
  }
}

// ---- closing matches the feeds have dropped ----

async function finalize() {
  const events = followedEvents();
  const late = [...activeMatches(), ...stuckMatches()].filter((m) => m.iddaa_id && events.has(m.iddaa_id) && now() - m.start > 95 * 60);
  for (const match of late) {
    const entry = raw.get(match.iddaa_id);
    // Still being pushed: leave it alone.
    if (entry && Date.now() - entry.t < 4 * 60 * 1000) continue;
    try {
      const card = iddaa.cardToScore(await iddaa.matchCard(match.sport, match.iddaa_id));
      if (!card) continue;
      raw.set(match.iddaa_id, iddaa.keepQuarters(entry, card));
      publish(match.id);
    } catch (err) {
      console.warn(`[live] card ${match.iddaa_id}: ${err.message}`);
    }
  }
}

/** Drops what is long over, so a server that runs for months does not grow. */
function prune() {
  for (const [matchId, { state }] of states) {
    if (state.state !== 'live' && Date.now() - state.updatedAt > 30 * 60 * 1000) {
      states.delete(matchId);
      espnSeen.delete(matchId);
    }
  }
  const events = followedEvents(true);
  for (const id of raw.keys()) if (!events.has(id)) raw.delete(id);
}

const get = (matchId) => states.get(matchId)?.state || null;
const all = () => [...states.values()].map((s) => s.state);
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const takePollRequest = () => {
  const value = pollSoon;
  pollSoon = false;
  return value;
};

module.exports = {
  get,
  all,
  subscribe,
  publish,
  onSocketScore,
  takeSnapshot,
  takePollRequest,
  pollIddaa,
  pollEspn,
  finalize,
  prune,
  listenerCount: () => listeners.size,
};
