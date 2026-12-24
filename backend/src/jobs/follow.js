// Which teams are followed: everyone in the big European football leagues and the top basketball leagues.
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

/**
 * Basketball teams are followed as they show up in a followed league's matches. Their own league is noted too: a
 * team met first in the EuroLeague is moved to its domestic league once it is seen there.
 */
function followTeams(league, teamIds) {
  const mark = getDb().prepare(
    `UPDATE teams SET tracked = 1, league = CASE WHEN ? = 0 AND (league IS NULL OR league = 'euroleague') THEN ? ELSE COALESCE(league, ?) END
     WHERE id = ?`,
  );
  for (const id of teamIds) mark.run(league.cup ? 1 : 0, league.code, league.code, id);
}

/** A basketball league's table: ranks for its teams, or, for an international cup, only the table to show. */
function applyBasketballTable(league, entries) {
  if (!entries.length) return 0;
  const db = getDb();
  const rows = db.transaction(() => entries.map((e, i) => {
    const team = store.resolveTeam(league.sport, { name: e.name });
    const rank = e.rank || i + 1;
    followTeams(league, [team.id]);
    if (!league.cup) db.prepare('UPDATE teams SET rank = ? WHERE id = ? AND league = ?').run(rank, team.id, league.code);
    return { ...e, rank, teamId: team.id, logo: team.logo };
  }))();
  setMeta(`standings:${league.code}`, { at: Date.now(), rows });
  return rows.length;
}

/** iddaa gives a basketball table through any of the league's bulletin events. */
async function refreshBasketball() {
  let applied = 0;
  for (const league of config.BASKETBALL_LEAGUES) {
    const last = getMeta(`table:${league.code}:event`);
    if (!last) continue;
    try {
      applied += applyBasketballTable(league, iddaa.parseBasketballStandings(await iddaa.basketballStandings(last)));
    } catch (err) {
      console.warn(`[follow] ${league.code}: ${err.message}`);
    }
  }
  return applied > 0;
}

const trackedCount = (sport) => getDb().prepare('SELECT COUNT(*) n FROM teams WHERE sport = ? AND tracked = 1').get(sport).n;

module.exports = { applyTable, applyBasketballTable, followTeams, refreshFootball, refreshBasketball, trackedCount };
