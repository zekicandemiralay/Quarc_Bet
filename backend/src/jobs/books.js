// Keeps the European bookmakers' prices (sources/footballdata.js) in `book_odds`. The site collects them on Tuesday
// and Friday afternoons and allows two automated downloads a week: that is all that is ever asked, also across
// restarts. The rows read are kept and matched again every hour, so a match or a name learnt later still gets them.
const config = require('../config');
const { getDb, getMeta, setMeta } = require('../db');
const footballdata = require('../sources/footballdata');
const { plain, similarity } = require('../core/names');

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;

// The file's short names that do not resemble ours, without accents or punctuation.
const ALIASES = {
  'nott m forest': 'Nottingham Forest',
  'ath bilbao': 'Athletic Club',
  'ath madrid': 'Atletico Madrid',
  espanol: 'Espanyol',
  vallecano: 'Rayo Vallecano',
  santander: 'Racing Santander',
  'la coruna': 'Deportivo',
  'ein frankfurt': 'Eintracht Frankfurt',
  rennes: 'Stade Rennais',
  'for sittard': 'Fortuna Sittard',
  'st truiden': 'Sint-Truidense',
  'oh leuven': 'Oud-Heverlee Leuven',
  'sp lisbon': 'Sporting CP',
  'sp braga': 'Braga',
  buyuksehyr: 'Istanbul Basaksehir',
  goztep: 'Goztepe',
  erzurumspor: 'Erzurum BB',
  hearts: 'Heart of Midlothian',
  olympiakos: 'Olympiacos',
  aek: 'AEK Athens',
};

const key = (name) => plain(name).replace(/[^a-z0-9]+/g, ' ').trim();
const same = (theirs, ours) => similarity(ALIASES[key(theirs)] || theirs, ours);

/**
 * The match a row is about, among its league's matches of those days. A team plays once in them, so one certain name
 * is enough; without one, both have to resemble.
 */
function matchOf(row, candidates) {
  let best = null;
  for (const match of candidates) {
    const home = same(row.home, match.home);
    const away = same(row.away, match.away);
    if ((Math.max(home, away) === 1 || Math.min(home, away) >= 0.6) && (!best || home + away > best.score)) {
      best = { id: match.id, score: home + away };
    }
  }
  return best?.id ?? null;
}

/** Puts the rows of the last file read on their matches; says which found none. */
function apply() {
  const file = getMeta('books:file');
  if (!file) return null;
  const db = getDb();
  const around = db.prepare(`SELECT m.id, h.name home, a.name away FROM matches m
    JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
    WHERE m.sport = ${config.FOOTBALL} AND m.comp_code = ? AND m.start BETWEEN ? AND ?`);
  const save = db.prepare(`INSERT INTO book_odds (match_id, books, at) VALUES (?, ?, ?)
    ON CONFLICT(match_id) DO UPDATE SET books = excluded.books, at = excluded.at`);
  const unmatched = [];
  db.transaction(() => {
    for (const row of file.rows) {
      const id = matchOf(row, around.all(row.comp, row.day - 30 * HOUR, row.day + 30 * HOUR));
      if (id) save.run(id, JSON.stringify(row.books), file.at);
      else unmatched.push(`${row.comp}: ${row.home} - ${row.away}`);
    }
  })();
  const result = { matched: file.rows.length - unmatched.length, unmatched };
  setMeta('books:applied', result);
  return result;
}

/** The last Tuesday or Friday, 20:00 UTC: by then the site has that afternoon's prices. */
function lastSlot(now) {
  for (let back = 0; back <= 7; back += 1) {
    const day = new Date((now - back * 24 * HOUR) * 1000);
    const slot = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 20) / 1000;
    if ([2, 5].includes(day.getUTCDay()) && slot <= now) return slot;
  }
  return 0;
}

/** Whether the file may, and should, be asked for now. */
function due(now) {
  if (getMeta('books:asked', []).filter((t) => now - t < WEEK).length >= 2) return false;
  if (now - getMeta('books:failed', 0) < 6 * HOUR) return false;
  const at = getMeta('books:file')?.at || 0;
  const slot = lastSlot(now);
  // A slot the weekly cap has closed is let go after a day: asking late would push every later one back with it.
  // Nothing yet, or nothing for over a week (the server was off), is asked for at once.
  return !at || now - at > 8 * 24 * HOUR || (at < slot && now - slot < 24 * HOUR);
}

async function refresh({ now = Math.floor(Date.now() / 1000), fetch = footballdata.fixtures } = {}) {
  if (due(now)) {
    const count = () => setMeta('books:asked', [...getMeta('books:asked', []).filter((t) => now - t < WEEK), now]);
    try {
      const { columns, rows } = await fetch();
      count();
      setMeta('books:file', { at: now, columns, rows });
    } catch (err) {
      // A request that may have reached the site counts, whatever came back; one that never left does not.
      if (err.status || err.name === 'TimeoutError' || err.message === 'not a fixtures file') count();
      setMeta('books:failed', now);
      throw err;
    }
  }
  apply();
}

/** For the health page: ages, counts and the names that found no match. */
function status(now = Math.floor(Date.now() / 1000)) {
  const file = getMeta('books:file');
  if (!file) return null;
  const applied = getMeta('books:applied') || { matched: 0, unmatched: [] };
  return {
    fileAgeSeconds: now - file.at,
    rows: file.rows.length,
    matched: applied.matched,
    unmatched: applied.unmatched.slice(0, 30),
    bookmakers: [...new Set(file.rows.flatMap((r) => r.books.map((b) => b.name)))],
    columns: file.columns.join(','),
  };
}

module.exports = { refresh, apply, status, matchOf, lastSlot };
