// Football fixtures and results from ESPN, a month at a time.
const config = require('../config');
const { getDb, getMeta, setMeta } = require('../db');
const store = require('../core/store');
const espn = require('../sources/espn');

const LEAGUE = Object.fromEntries(config.LEAGUES.map((l) => [l.code, l]));

function saveEspn(event) {
  return store.upsertMatch({
    sport: config.FOOTBALL,
    start: event.start,
    compCode: event.compCode,
    compName: LEAGUE[event.compCode]?.name || event.compCode,
    home: event.home,
    away: event.away,
    status: event.status,
    hs: event.hs,
    as: event.as,
    htH: event.htH,
    htA: event.htA,
    stats: event.stats,
    timeline: event.timeline,
    espnId: event.espnId,
    source: 'espn',
  });
}

const monthKey = (date) => `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
const addMonths = (date, n) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + n, 1));

/** Months from the start of last season up to the next one, newest first. */
function months(now = new Date()) {
  const year = now.getUTCFullYear();
  const seasonStart = now.getUTCMonth() >= 6 ? year : year - 1;
  const from = config.historyFrom
    ? new Date(`${config.historyFrom}-01T00:00:00Z`)
    : new Date(Date.UTC(seasonStart - 1, 7, 1));
  const out = [];
  for (let d = addMonths(now, 1); d >= from; d = addMonths(d, -1)) out.push(monthKey(d));
  return out;
}

async function loadMonth(code, month, priority = 'high') {
  const events = await espn.scoreboard(code, month, { priority, timeout: 40000 });
  getDb().transaction(() => events.forEach(saveEspn))();
  return events.length;
}

/** This month and the next: the fixtures people are looking at. */
async function refreshCurrent(now = new Date()) {
  let ok = true;
  for (const league of config.LEAGUES) {
    for (const month of [monthKey(now), monthKey(addMonths(now, 1))]) {
      try {
        await loadMonth(league.code, month);
      } catch (err) {
        ok = false;
        console.warn(`[fixtures] ${league.code} ${month}: ${err.message}`);
      }
    }
  }
  if (ok) setMeta('espn:current', Date.now());
  return ok;
}

/** Older months, once each (the last one again for late corrections). Survives restarts. */
async function backfill(now = new Date()) {
  const recent = new Set([monthKey(now), monthKey(addMonths(now, 1))]);
  const last = monthKey(addMonths(now, -1));
  let complete = true;
  for (const month of months(now)) {
    if (recent.has(month)) continue;
    for (const league of config.LEAGUES) {
      const key = `espn:month:${league.code}:${month}`;
      const done = getMeta(key);
      if (done && (month !== last || Date.now() - done < 12 * 3600 * 1000)) continue;
      try {
        await loadMonth(league.code, month, 'low');
        setMeta(key, Date.now());
      } catch (err) {
        complete = false;
        console.warn(`[fixtures] ${league.code} ${month}: ${err.message}`);
      }
    }
  }
  if (complete) setMeta('espn:backfill', Date.now());
  return complete;
}

/** Closing odds of finished matches, newest first, a few at a time (see espn.odds). Asked once per match. */
async function fillOdds(limit = 20, now = Date.now()) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, comp_code, espn_id FROM matches WHERE status = 'finished' AND espn_id IS NOT NULL AND comp_code IS NOT NULL
       AND market_odds_at IS NULL AND start < ? ORDER BY start DESC LIMIT ?`,
    )
    .all(Math.floor(now / 1000) - 4 * 3600, limit);
  const save = db.prepare('UPDATE matches SET market_odds = ?, market_odds_at = ? WHERE id = ?');
  let ok = true;
  for (const row of rows) {
    try {
      const found = await espn.odds(row.comp_code, row.espn_id);
      save.run(found ? JSON.stringify(found) : null, Math.floor(now / 1000), row.id);
    } catch (err) {
      // No odds for this one at all is an answer too; anything else is tried again later.
      if (err.status === 404) save.run(null, Math.floor(now / 1000), row.id);
      else ok = false;
    }
  }
  return ok;
}

module.exports = { saveEspn, loadMonth, refreshCurrent, backfill, fillOdds, months, monthKey };
