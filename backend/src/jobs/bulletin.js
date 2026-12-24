// The iddaa bulletin: which followed matches are offered, their odds, and each one's history.
const config = require('../config');
const { getDb, getMeta, setMeta } = require('../db');
const store = require('../core/store');
const { similarity, isSideTeam } = require('../core/names');
const { MARKETS } = require('../core/markets');
const iddaa = require('../sources/iddaa');
const follow = require('./follow');

const LEAGUE_BY_CI = Object.fromEntries(
  [...config.LEAGUES, ...config.BASKETBALL_LEAGUES].filter((l) => l.iddaaCi).map((l) => [l.iddaaCi, l]),
);
const leagueOf = (event) => {
  const found = LEAGUE_BY_CI[event.competitionId];
  return found?.sport === event.sport ? found : null;
};
const now = () => Math.floor(Date.now() / 1000);

let competitionNames = {};

async function refreshNames() {
  try {
    const list = await iddaa.competitions();
    competitionNames = Object.fromEntries(list.map((c) => [c.i, c.n]));
    setMeta('iddaa:competitions', competitionNames);
    const cfg = await iddaa.marketConfig();
    const names = Object.fromEntries(Object.entries(cfg.m || {}).map(([k, v]) => [k, { n: v.n, d: v.d }]));
    setMeta('iddaa:markets', names);
    return true;
  } catch (err) {
    console.warn(`[bulletin] names: ${err.message}`);
    competitionNames = getMeta('iddaa:competitions', {});
    return false;
  }
}

/** A fixture ESPN already knows, at the same time and with alike names: the same match under iddaa's spelling. */
function fixtureLike(event) {
  const rows = getDb()
    .prepare(
      `SELECT m.id, h.name hn, a.name an, h.tracked htr, a.tracked atr, h.id hid, a.id aid FROM matches m
       JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
       WHERE m.sport = ? AND m.espn_id IS NOT NULL AND m.start BETWEEN ? AND ?`,
    )
    .all(event.sport, event.start - 2 * 3600, event.start + 2 * 3600);
  let best = null;
  for (const row of rows) {
    const h = similarity(event.homeName, row.hn);
    const a = similarity(event.awayName, row.an);
    const score = h + a;
    if (score >= 1.25 && Math.min(h, a) >= 0.3 && (!best || score > best.score)) best = { row, score };
  }
  return best?.row || null;
}

/** Is this bulletin event one of the followed matches? */
function relevant(event) {
  if (isSideTeam(event.homeName) || isSideTeam(event.awayName)) return false;
  if (event.sport === config.BASKETBALL) {
    if (leagueOf(event)) return true;
    // A followed team in a cup or in Europe.
    return [event.homeName, event.awayName].some((n) => store.findTeam(event.sport, n)?.tracked);
  }
  if (/\bU ?\d{2}\b|Kadın|Women/i.test(competitionNames[event.competitionId] || '')) return false;
  const home = store.findTeam(event.sport, event.homeName);
  const away = store.findTeam(event.sport, event.awayName);
  if (home && away) return !!(home.tracked || away.tracked);
  const fixture = fixtureLike(event);
  if (fixture) {
    store.addAlias(event.sport, event.homeName, fixture.hid);
    store.addAlias(event.sport, event.awayName, fixture.aid);
    return !!(fixture.htr || fixture.atr);
  }
  return !!(home?.tracked || away?.tracked);
}

function saveEvent(event) {
  const db = getDb();
  const league = leagueOf(event);
  const matchId = store.upsertMatch({
    sport: event.sport,
    start: event.start,
    compCode: league?.code || null,
    compName: league?.name || competitionNames[event.competitionId] || null,
    home: { name: event.homeName },
    away: { name: event.awayName },
    status: event.status === 1 || event.inPlay ? 'live' : 'scheduled',
    brId: event.brId,
    iddaaId: event.id,
    source: 'iddaa',
  });
  const saved = store.matchById(matchId);
  store.preferName(saved.home_id, event.homeName);
  store.preferName(saved.away_id, event.awayName);
  db.prepare(
    `INSERT INTO events (iddaa_id, sport, match_id, comp_id, start, br_id, mbc, main, seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(iddaa_id) DO UPDATE SET match_id = excluded.match_id, comp_id = excluded.comp_id,
       start = excluded.start, br_id = excluded.br_id, mbc = excluded.mbc,
       -- Once a match is running the list carries in-play odds; the pre-match ones are what the statistics go with.
       main = CASE WHEN excluded.start > excluded.seen_at THEN excluded.main ELSE events.main END,
       seen_at = excluded.seen_at`,
  ).run(event.id, event.sport, matchId, event.competitionId, event.start, event.brId, event.mbc,
    event.markets.length ? JSON.stringify(event.markets) : null, now());
  if (event.start > now()) keepOdds(event.id);
  if (event.sport === config.BASKETBALL && league) {
    follow.followTeams(league, [saved.home_id, saved.away_id]);
    // The league's table is asked for through one of its matches.
    setMeta(`table:${league.code}:event`, event.id);
  }
}

/** The last prices seen before kick-off stay with the match, for simulating past bets later. */
function keepOdds(eventId) {
  const db = getDb();
  const event = db.prepare('SELECT match_id, main, markets FROM events WHERE iddaa_id = ?').get(eventId);
  if (!event) return;
  const merged = new Map();
  // The full list is read less often than the bulletin's main bets, so the latter win.
  for (const source of [event.markets, event.main]) {
    for (const m of JSON.parse(source || '[]')) {
      if (MARKETS[m.key]) merged.set(`${m.key}@${m.sov ?? ''}`, { key: m.key, sov: m.sov, outcomes: m.outcomes });
    }
  }
  if (merged.size) db.prepare('UPDATE matches SET odds = ? WHERE id = ?').run(JSON.stringify([...merged.values()]), event.match_id);
}

async function refreshBulletin() {
  if (!Object.keys(competitionNames).length) await refreshNames();
  let ok = true;
  let saved = 0;
  for (const sport of [config.BASKETBALL, config.FOOTBALL]) {
    const all = new Map();
    for (const type of [0, 1]) {
      try {
        const data = await iddaa.events(sport, type);
        for (const raw of data.events || []) {
          const event = iddaa.parseEvent(raw);
          // An event may sit in both halves; keep the entry that carries the odds.
          if (event.markets.length || !all.get(event.id)?.markets.length) all.set(event.id, event);
        }
      } catch (err) {
        ok = false;
        console.warn(`[bulletin] sport ${sport} type ${type}: ${err.message}`);
      }
    }
    // League matches first: they decide which teams count in cups and in Europe.
    const events = [...all.values()].sort((a, b) => Number(!!leagueOf(b)) - Number(!!leagueOf(a)));
    for (const event of events) {
      try {
        if (!relevant(event)) continue;
        saveEvent(event);
        saved += 1;
      } catch (err) {
        console.warn(`[bulletin] event ${event.id} ${event.homeName} - ${event.awayName}: ${err.message}`);
      }
    }
  }
  getDb().prepare('DELETE FROM events WHERE start < ?').run(now() - 3 * 86400);
  if (ok) setMeta('iddaa:bulletin', { at: Date.now(), followed: saved });
  return ok;
}

// ---- all bet types of one event ----

async function refreshMarkets(eventId, priority = 'high') {
  const data = await iddaa.eventDetail(eventId, { priority });
  const markets = iddaa.parseMarkets(data.m);
  const db = getDb();
  // Never trade a full list for an empty one (iddaa empties it around kick-off).
  if (markets.length && !(data.s === 1 || data.bp === 1 || data.d <= now())) {
    db.prepare('UPDATE events SET markets = ?, markets_at = ? WHERE iddaa_id = ?').run(JSON.stringify(markets), now(), eventId);
    keepOdds(eventId);
  } else {
    db.prepare('UPDATE events SET markets_at = ? WHERE iddaa_id = ?').run(now(), eventId);
  }
}

/** Odds move: often for today's matches, now and then for later ones. */
async function refreshStaleMarkets(limit = 8) {
  const t = now();
  const rows = getDb()
    .prepare(
      `SELECT iddaa_id FROM events WHERE start > ? AND start < ?
       AND (markets_at IS NULL OR markets_at < CASE WHEN start < ? THEN ? ELSE ? END)
       ORDER BY markets_at IS NOT NULL, start LIMIT ?`,
    )
    .all(t, t + 8 * 86400, t + 30 * 3600, t - 240, t - 1800, limit);
  for (const row of rows) {
    try {
      await refreshMarkets(row.iddaa_id, 'low');
    } catch (err) {
      getDb().prepare('UPDATE events SET markets_at = ? WHERE iddaa_id = ?').run(t, row.iddaa_id);
      console.warn(`[markets] ${row.iddaa_id}: ${err.message}`);
    }
  }
  return true;
}

// ---- history ----

const detailQueue = new Map(); // match id -> event id that lists it

/** Which followed basketball league a past match belongs to, going by its name in iddaa's lists. */
function pastLeague(match, eventLeague) {
  if (match.sport !== config.BASKETBALL) return null;
  return config.BASKETBALL_LEAGUES.find((l) => l.recent === match.compName && (!l.shared || l === eventLeague)) || null;
}

/** Both teams' last 20 and their meetings, with half-time and quarter scores. */
async function loadHistory(event) {
  const ids = [];
  const eventLeague = LEAGUE_BY_CI[event.comp_id] || null;
  for (const which of [0, 1, 2]) {
    const data = await iddaa.recentMatches(event.sport, event.iddaa_id, which);
    const parsed = (data.m || []).map((m) => iddaa.parseRecentMatch(event.sport, m)).filter(Boolean);
    getDb().transaction(() => {
      for (const m of parsed) {
        // A followed league's own matches are marked as such, so they can be told apart from cups and Europe.
        const league = pastLeague(m, eventLeague);
        const id = store.upsertMatch({
          ...m,
          compCode: league?.code || null,
          compName: league?.name || m.compName,
          home: { name: m.homeName },
          away: { name: m.awayName },
        });
        ids.push(id);
        const saved = store.matchById(id);
        store.preferName(saved.home_id, m.homeName, { accentsOnly: true });
        store.preferName(saved.away_id, m.awayName, { accentsOnly: true });
      }
    })();
  }
  if (event.sport === config.FOOTBALL) queueDetails(ids, event.iddaa_id);
  getDb().prepare('UPDATE events SET history_at = ? WHERE iddaa_id = ?').run(now(), event.iddaa_id);
}

/** Corners (also at half time) and cards of past football matches, one request each, kept for good. */
function queueDetails(matchIds, eventId) {
  const check = getDb().prepare('SELECT br_id, detail_at FROM matches WHERE id = ?');
  for (const id of matchIds) {
    const row = check.get(id);
    if (row?.br_id && !row.detail_at) detailQueue.set(id, eventId);
  }
}

async function drainDetails(limit = 12) {
  for (const [matchId, eventId] of [...detailQueue].slice(0, limit)) {
    detailQueue.delete(matchId);
    const match = store.matchById(matchId);
    if (!match || match.detail_at || !match.br_id) continue;
    try {
      store.saveDetail(matchId, iddaa.parsePastDetail(await iddaa.pastMatchDetail(eventId, match.br_id)));
    } catch (err) {
      // Lower leagues often have no detail: that answer is noted, so it is not asked for ever. A network or server
      // failure is not an answer: the match stays open and is queued again with the next history refresh.
      const answered = err.message.startsWith('iddaa ') || (err.status >= 400 && err.status < 500 && err.status !== 429);
      if (answered) getDb().prepare('UPDATE matches SET detail_at = ? WHERE id = ?').run(now(), matchId);
      else console.warn(`[detail] ${match.br_id}: ${err.message}`);
    }
  }
  return true;
}

/** The soonest matches first; refreshed a few times a day so last night's results are in. */
async function refreshStaleHistory(limit = 4) {
  const t = now();
  const rows = getDb()
    .prepare(
      `SELECT * FROM events WHERE start > ? AND start < ? AND (history_at IS NULL OR history_at < ?)
       ORDER BY history_at IS NOT NULL, start LIMIT ?`,
    )
    .all(t - 3 * 3600, t + 8 * 86400, t - 6 * 3600, limit);
  for (const event of rows) {
    try {
      await loadHistory(event);
    } catch (err) {
      // Try again in an hour rather than at once.
      getDb().prepare('UPDATE events SET history_at = ? WHERE iddaa_id = ?').run(t - 5 * 3600, event.iddaa_id);
      console.warn(`[history] ${event.iddaa_id}: ${err.message}`);
    }
  }
  return true;
}

module.exports = {
  refreshNames,
  refreshBulletin,
  refreshMarkets,
  refreshStaleMarkets,
  refreshStaleHistory,
  loadHistory,
  drainDetails,
  relevant,
  saveEvent,
  pastLeague,
  detailQueue,
};
