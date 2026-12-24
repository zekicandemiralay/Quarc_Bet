// Which teams are followed: the top of the big European tables, all of the Süper Lig, all of the basketball league.
const config = require('../config');
const { getDb, getMeta, setMeta } = require('../db');
const store = require('../core/store');
const espn = require('../sources/espn');
const iddaa = require('../sources/iddaa');

/** Applies one league's table: `entries` in rank order, each with a name and (football) ESPN id. */
function applyTable(league, entries) {
  if (!entries.length) return 0;
  const db = getDb();
  const rows = db.transaction(() => {
    db.prepare('UPDATE teams SET tracked = 0, rank = NULL WHERE sport = ? AND league = ?').run(league.sport, league.code);
    return entries.map((e, i) => {
      const team = store.resolveTeam(league.sport, { name: e.name, espnId: e.espnId, logo: e.logo });
      const rank = e.rank || i + 1;
      const tracked = !league.top || rank <= league.top ? 1 : 0;
      db.prepare('UPDATE teams SET league = ?, rank = ?, tracked = ? WHERE id = ?').run(league.code, rank, tracked, team.id);
      return { ...e, rank, teamId: team.id, logo: e.logo || team.logo };
    });
  })();
  setMeta(`standings:${league.code}`, { at: Date.now(), rows });
  return rows.length;
}

async function refreshFootball() {
  let failed = 0;
  for (const league of config.LEAGUES) {
    try {
      // A UEFA league table is only for display: nobody is followed because of it.
      const entries = await espn.standings(league.code);
      if (league.tracked) applyTable(league, entries);
      else if (entries.length) {
        setMeta(`standings:${league.code}`, {
          at: Date.now(),
          rows: entries.map((e) => ({ ...e, teamId: store.resolveTeam(league.sport, e).id })),
        });
      }
    } catch (err) {
      failed += 1;
      console.warn(`[follow] ${league.code}: ${err.message}`);
    }
  }
  return failed === 0;
}

/** iddaa gives the basketball table through any of the league's bulletin events. */
async function refreshBasketball() {
  const last = getMeta('bsl:event');
  if (!last) return false;
  const rows = iddaa.parseBasketballStandings(await iddaa.basketballStandings(last));
  return applyTable(config.BSL, rows) > 0;
}

const trackedCount = (sport) => getDb().prepare('SELECT COUNT(*) n FROM teams WHERE sport = ? AND tracked = 1').get(sport).n;

module.exports = { applyTable, refreshFootball, refreshBasketball, trackedCount };
