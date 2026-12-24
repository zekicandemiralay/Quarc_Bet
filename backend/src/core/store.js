// Teams and matches, gathered from both sources into one copy of each.
const { getDb } = require('../db');
const { norm, plain, similarity, isSideTeam } = require('./names');

const HOUR = 3600;
const json = (v) => (v === null || v === undefined ? null : JSON.stringify(v));
const parse = (v) => {
  if (!v) return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};

// ---- teams ----

const teamById = (id) => getDb().prepare('SELECT * FROM teams WHERE id = ?').get(id);

const aliasOf = (sport, name) =>
  getDb()
    .prepare('SELECT t.* FROM aliases a JOIN teams t ON t.id = a.team_id WHERE a.sport = ? AND a.norm = ?')
    .get(sport, norm(name));

function addAlias(sport, name, teamId) {
  const key = norm(name);
  if (key) getDb().prepare('INSERT OR IGNORE INTO aliases (sport, norm, team_id) VALUES (?, ?, ?)').run(sport, key, teamId);
}

/** The known team a name most likely means, without creating or learning anything. */
function findTeam(sport, name) {
  const exact = aliasOf(sport, name);
  if (exact) return exact;
  // A youth or reserve side is only ever itself, however much its name looks like the club's.
  if (isSideTeam(name)) return null;
  const scored = getDb()
    .prepare('SELECT a.norm, t.* FROM aliases a JOIN teams t ON t.id = a.team_id WHERE a.sport = ?')
    .all(sport)
    .map((row) => ({ row, score: similarity(name, row.norm) }))
    .filter((c) => c.score >= 0.75)
    .sort((a, b) => b.score - a.score);
  const [best] = scored;
  if (!best || best.score < 0.88) return null;
  // Two different clubs about equally alike ("Real", "Manchester"): better none than the wrong one.
  if (scored.some((c) => c.row.id !== best.row.id && c.score > best.score - 0.05)) return null;
  return teamById(best.row.id);
}

/** Finds or creates the team. A source id (ESPN) settles identity; otherwise the name does. */
function resolveTeam(sport, { name, espnId = null, logo = null }) {
  const db = getDb();
  let team = null;
  if (espnId) team = db.prepare('SELECT * FROM teams WHERE sport = ? AND espn_id = ?').get(sport, espnId);
  if (!team) {
    const byName = espnId ? aliasOf(sport, name) : findTeam(sport, name);
    // A name shared with a team that has another ESPN id belongs to a different club.
    if (byName && !(espnId && byName.espn_id && byName.espn_id !== espnId)) team = byName;
  }
  if (!team) {
    const info = db.prepare('INSERT INTO teams (sport, name, espn_id, logo) VALUES (?, ?, ?, ?)').run(sport, name, espnId, logo);
    addAlias(sport, name, info.lastInsertRowid);
    return teamById(info.lastInsertRowid);
  }
  if ((espnId && !team.espn_id) || (logo && !team.logo)) {
    db.prepare('UPDATE teams SET espn_id = COALESCE(espn_id, ?), logo = COALESCE(logo, ?) WHERE id = ?').run(espnId, logo, team.id);
  }
  addAlias(sport, name, team.id);
  return teamById(team.id);
}

/**
 * iddaa writes names as its users know them. Its spelling is shown for Süper Lig clubs, and for anyone whose name
 * it only writes better ("Goztepe" -> "Göztepe", "Besiktas" -> "Beşiktaş").
 */
function preferName(teamId, iddaaName, { accentsOnly = false } = {}) {
  const team = teamById(teamId);
  if (!team || !iddaaName || team.name === iddaaName) return;
  const accented = (s) => (s.match(/[^\x00-\x7F]/g) || []).length;
  const onlyBetter = plain(team.name) === plain(iddaaName) && accented(iddaaName) > accented(team.name);
  if ((team.league === 'tur.1' && !accentsOnly) || onlyBetter) getDb().prepare('UPDATE teams SET name = ? WHERE id = ?').run(iddaaName, teamId);
}

/** Two rows turned out to be one club. */
function mergeTeams(fromId, intoId) {
  if (fromId === intoId) return;
  const db = getDb();
  db.transaction(() => {
    const from = teamById(fromId);
    db.prepare('UPDATE matches SET home_id = ? WHERE home_id = ?').run(intoId, fromId);
    db.prepare('UPDATE matches SET away_id = ? WHERE away_id = ?').run(intoId, fromId);
    db.prepare('UPDATE aliases SET team_id = ? WHERE team_id = ?').run(intoId, fromId);
    db.prepare('UPDATE teams SET tracked = MAX(tracked, ?), league = COALESCE(league, ?), rank = COALESCE(rank, ?) WHERE id = ?')
      .run(from?.tracked || 0, from?.league || null, from?.rank || null, intoId);
    db.prepare('DELETE FROM teams WHERE id = ?').run(fromId);
  })();
}

// ---- matches ----

const rowToMatch = (row) =>
  row && { ...row, periods: parse(row.periods), stats: parse(row.stats), timeline: parse(row.timeline) };

const matchById = (id) => rowToMatch(getDb().prepare('SELECT * FROM matches WHERE id = ?').get(id));

const near = (sport, start, hours, homeId, awayId) =>
  getDb()
    .prepare(
      `SELECT * FROM matches WHERE sport = ? AND start BETWEEN ? AND ? AND (home_id = ? OR away_id = ?)
       ORDER BY (home_id = ? AND away_id = ?) DESC, ABS(start - ?) LIMIT 1`,
    )
    .get(sport, start - hours * HOUR, start + hours * HOUR, homeId, awayId, homeId, awayId, start);

/** The same match by teams and time. When only one side is recognised the other name is learned from it. */
function sameMatch(input, home, away) {
  const found = near(input.sport, input.start, 36, home.id, away.id);
  if (!found) return null;
  const homeSame = found.home_id === home.id;
  const awaySame = found.away_id === away.id;
  if (homeSame && awaySame) return found;
  // A club cannot play twice within a few hours, so one recognised side at the same time means the same match.
  if (Math.abs(found.start - input.start) > 12 * HOUR) return null;
  const other = homeSame ? { mine: away, theirs: teamById(found.away_id) } : { mine: home, theirs: teamById(found.home_id) };
  if (!other.theirs || (other.mine.espn_id && other.theirs.espn_id)) return null;
  const [keep, drop] = other.mine.espn_id ? [other.mine, other.theirs] : [other.theirs, other.mine];
  mergeTeams(drop.id, keep.id);
  return getDb().prepare('SELECT * FROM matches WHERE id = ?').get(found.id);
}

const RANK = { scheduled: 0, postponed: 1, cancelled: 1, live: 2, finished: 3 };

/**
 * Adds or completes a match. `input`: sport, start, home/away ({name, espnId?, logo?}), and whatever is known of
 * compCode, compName, status, hs, as, htH, htA, periods, stats, timeline, espnId, brId, iddaaId, source.
 * Returns the match id.
 */
function upsertMatch(input) {
  const db = getDb();
  let row = null;
  if (input.espnId) row = db.prepare('SELECT * FROM matches WHERE espn_id = ?').get(input.espnId);
  if (!row && input.brId) row = db.prepare('SELECT * FROM matches WHERE sport = ? AND br_id = ?').get(input.sport, input.brId);

  let home;
  let away;
  if (!row) {
    home = resolveTeam(input.sport, input.home);
    away = resolveTeam(input.sport, input.away);
    row = sameMatch(input, home, away);
    if (row && input.espnId && row.espn_id && row.espn_id !== input.espnId) row = null;
    // Merging may have replaced a team row.
    home = resolveTeam(input.sport, input.home);
    away = resolveTeam(input.sport, input.away);
  } else {
    // Keep team names and crests current, and learn this source's spelling of them.
    if (input.home.espnId) resolveTeam(input.sport, input.home);
    else addAlias(input.sport, input.home.name, row.home_id);
    if (input.away.espnId) resolveTeam(input.sport, input.away);
    else addAlias(input.sport, input.away.name, row.away_id);
  }

  const now = Math.floor(Date.now() / 1000);
  const fromEspn = input.source === 'espn';

  if (!row) {
    const info = db
      .prepare(
        `INSERT INTO matches (sport, start, comp_code, comp_name, home_id, away_id, status, home_score, away_score,
           ht_home, ht_away, periods, stats, timeline, espn_id, br_id, iddaa_id, updated)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        input.sport, input.start, input.compCode || null, input.compName || null, home.id, away.id,
        input.status || 'scheduled', input.hs ?? null, input.as ?? null, input.htH ?? null, input.htA ?? null,
        json(input.periods), json(input.stats), json(input.timeline), input.espnId || null, input.brId || null,
        input.iddaaId || null, now,
      );
    return Number(info.lastInsertRowid);
  }

  // iddaa settles the bets: its corner and card numbers are kept over ESPN's.
  const oldStats = parse(row.stats);
  const known = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== null && v !== undefined));
  let stats = oldStats;
  if (input.stats) {
    stats = row.detail_at && fromEspn ? { ...known(input.stats), ...known(oldStats) } : { ...known(oldStats), ...known(input.stats) };
  }
  const status = input.status && RANK[input.status] >= RANK[row.status] ? input.status : row.status;
  // A postponed or moved match may go back to "scheduled" at a new time.
  const moved = input.status === 'scheduled' && (row.status === 'postponed' || row.status === 'scheduled');
  const hasTimeline = input.timeline && (input.timeline.length || !row.timeline);

  db.prepare(
    `UPDATE matches SET start = ?, comp_code = ?, comp_name = ?, status = ?, home_score = ?, away_score = ?,
       ht_home = ?, ht_away = ?, periods = ?, stats = ?, timeline = ?, espn_id = ?, br_id = ?, iddaa_id = ?, updated = ?
     WHERE id = ?`,
  ).run(
    // The bulletin and the fixture list know the kick-off; a history row may carry a rounded one.
    fromEspn || input.iddaaId ? input.start : row.start,
    row.comp_code || input.compCode || null,
    row.comp_code ? row.comp_name : input.compName || row.comp_name,
    moved ? 'scheduled' : status,
    input.hs ?? row.home_score,
    input.as ?? row.away_score,
    input.htH ?? row.ht_home,
    input.htA ?? row.ht_away,
    json(input.periods) || row.periods,
    json(stats),
    hasTimeline && !(row.detail_at && fromEspn) ? json(input.timeline) : row.timeline,
    row.espn_id || input.espnId || null,
    row.br_id || input.brId || null,
    input.iddaaId || row.iddaa_id,
    now,
    row.id,
  );
  return row.id;
}

/** iddaa's own account of a finished football match (see parsePastDetail). */
function saveDetail(matchId, detail) {
  const match = matchById(matchId);
  if (!match) return;
  const known = Object.fromEntries(Object.entries(detail.stats).filter(([, v]) => v !== null));
  getDb()
    .prepare('UPDATE matches SET ht_home = ?, ht_away = ?, stats = ?, timeline = ?, detail_at = ? WHERE id = ?')
    .run(
      detail.htH ?? match.ht_home,
      detail.htA ?? match.ht_away,
      json({ ...match.stats, ...known }),
      detail.events.length ? json(detail.events) : json(match.timeline),
      Math.floor(Date.now() / 1000),
      matchId,
    );
}

/** A team's finished matches before a moment, newest first. */
const teamHistory = (teamId, before, limit) =>
  getDb()
    .prepare(
      `SELECT * FROM matches WHERE (home_id = ? OR away_id = ?) AND status = 'finished' AND home_score IS NOT NULL
       AND start < ? ORDER BY start DESC LIMIT ?`,
    )
    .all(teamId, teamId, before, limit)
    .map(rowToMatch);

const headToHead = (a, b, before, limit) =>
  getDb()
    .prepare(
      `SELECT * FROM matches WHERE ((home_id = ? AND away_id = ?) OR (home_id = ? AND away_id = ?))
       AND status = 'finished' AND home_score IS NOT NULL AND start < ? ORDER BY start DESC LIMIT ?`,
    )
    .all(a, b, b, a, before, limit)
    .map(rowToMatch);

module.exports = {
  teamById,
  findTeam,
  preferName,
  resolveTeam,
  addAlias,
  mergeTeams,
  matchById,
  rowToMatch,
  upsertMatch,
  saveDetail,
  teamHistory,
  headToHead,
};
