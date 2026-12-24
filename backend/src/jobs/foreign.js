// Foreign bookmakers' prices (from ESPN), kept in `matches.market_odds` beside iddaa's in `matches.odds`: the current
// ones for football and NBA matches to come, the closing ones once they have been played.
const config = require('../config');
const { getDb } = require('../db');
const espn = require('../sources/espn');
const { plain } = require('../core/names');

const HOUR = 3600;

const MATCHES = `SELECT m.id, m.sport, m.start, m.comp_code, m.espn_id, h.name home, a.name away FROM matches m
  JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
  WHERE ((m.sport = ${config.FOOTBALL} AND m.espn_id IS NOT NULL AND m.comp_code IS NOT NULL)
    OR (m.sport = ${config.BASKETBALL} AND m.comp_code = 'nba'))`;

/** iddaa says "Oklahoma" and "LA Lakers", ESPN "Oklahoma City Thunder" and "Los Angeles Lakers". */
function sameTeam(full, short) {
  const a = plain(full);
  const b = plain(short);
  return b.startsWith('la ') ? a.endsWith(b.slice(2)) : a === b || a.startsWith(`${b} `);
}

/** The US Eastern date of a tip-off, which is how the NBA's day lists are cut. */
const usDay = (start) => new Date((start - 5 * HOUR) * 1000).toISOString().slice(0, 10).replace(/-/g, '');

/** ESPN's id of a match; null when its list of that day does not have it. */
async function eventOf(row, days) {
  if (row.sport === config.FOOTBALL) return row.espn_id;
  const day = usDay(row.start);
  if (!days.has(day)) days.set(day, await espn.nbaDay(day));
  const game = days.get(day).find((g) => Math.abs(g.start - row.start) <= 3 * HOUR && sameTeam(g.home, row.home) && sameTeam(g.away, row.away));
  return game?.espnId || null;
}

async function ask(rows, coming) {
  // A bookmaker that has stopped listing a match does not wipe the price already seen.
  const save = getDb().prepare('UPDATE matches SET market_odds = COALESCE(?, market_odds), market_odds_at = ? WHERE id = ?');
  const seen = getDb().prepare('SELECT market_odds FROM matches WHERE id = ?');
  const keep = (row, found) => {
    // The other bet types have no closing price: the last ones seen before the start stay.
    const more = found && !found.more ? JSON.parse(seen.get(row.id)?.market_odds || 'null')?.more : null;
    const prices = found && more ? { ...found, more } : found;
    save.run(prices ? JSON.stringify(prices) : null, Math.floor(Date.now() / 1000), row.id);
  };
  const days = new Map();
  let ok = true;
  for (const row of rows) {
    try {
      const id = await eventOf(row, days);
      const found = id ? await espn.odds(row.comp_code, id, { coming }) : null;
      // Kicked off while we were asking: the closing price is asked for once it has been played.
      if (coming && Date.now() / 1000 >= row.start) continue;
      keep(row, found);
    } catch (err) {
      // No odds for this one at all is an answer too; anything else is tried again later.
      if (err.status === 404) keep(row, null);
      else ok = false;
    }
  }
  return ok;
}

/** Closing prices of played matches, newest first, a few at a time. Asked once after each match. */
async function fillClosing(limit = 20, now = Date.now()) {
  const rows = getDb()
    .prepare(
      `${MATCHES} AND m.status = 'finished' AND m.start < ? AND (m.market_odds_at IS NULL OR m.market_odds_at < m.start)
       ORDER BY m.start DESC LIMIT ?`,
    )
    .all(Math.floor(now / 1000) - 4 * HOUR, limit);
  return ask(rows, false);
}

/** After an update that reads more: matches priced without the other bet types are asked about again, once. */
function askAgain(now = Date.now()) {
  getDb()
    .prepare(`UPDATE matches SET market_odds_at = NULL WHERE status = 'scheduled' AND start > ? AND market_odds NOT LIKE '%"more"%'`)
    .run(Math.floor(now / 1000));
}

/** Today's prices of the followed matches to come: every few hours, and often in the last three before the start. */
async function refreshComing(limit = 20, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const rows = getDb()
    .prepare(
      `${MATCHES} AND m.status = 'scheduled' AND m.start > ? AND m.start < ? AND (h.tracked = 1 OR a.tracked = 1)
       AND (m.market_odds_at IS NULL OR m.market_odds_at < CASE WHEN m.start < ? THEN ? ELSE ? END)
       ORDER BY m.market_odds_at IS NOT NULL, m.start LIMIT ?`,
    )
    .all(t, t + 8 * 24 * HOUR, t + 3 * HOUR, t - 20 * 60, t - 6 * HOUR, limit);
  return ask(rows, true);
}

module.exports = { fillClosing, refreshComing, askAgain, sameTeam, usDay };
