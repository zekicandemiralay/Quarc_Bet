const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

let db;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY,
  sport INTEGER NOT NULL,
  name TEXT NOT NULL,
  espn_id TEXT,
  logo TEXT,
  league TEXT,
  rank INTEGER,
  tracked INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS teams_espn ON teams(sport, espn_id) WHERE espn_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS aliases (
  sport INTEGER NOT NULL,
  norm TEXT NOT NULL,
  team_id INTEGER NOT NULL,
  PRIMARY KEY (sport, norm)
);
CREATE INDEX IF NOT EXISTS aliases_team ON aliases(team_id);

CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  sport INTEGER NOT NULL,
  start INTEGER NOT NULL,
  comp_code TEXT,
  comp_name TEXT,
  home_id INTEGER NOT NULL,
  away_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  home_score INTEGER,
  away_score INTEGER,
  ht_home INTEGER,
  ht_away INTEGER,
  periods TEXT,
  stats TEXT,
  timeline TEXT,
  espn_id TEXT,
  br_id TEXT,
  iddaa_id INTEGER,
  detail_at INTEGER,
  -- Prices before kick-off, kept for the simulations: iddaa's, and a bookmaker's closing 1-X-2 and over/under.
  odds TEXT,
  market_odds TEXT,
  market_odds_at INTEGER,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS matches_time ON matches(sport, start);
CREATE INDEX IF NOT EXISTS matches_home ON matches(home_id, start);
CREATE INDEX IF NOT EXISTS matches_away ON matches(away_id, start);
CREATE UNIQUE INDEX IF NOT EXISTS matches_espn ON matches(espn_id) WHERE espn_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS matches_br ON matches(br_id);

-- European bookmakers' prices for a football match, as they stood when football-data.co.uk's file was read.
CREATE TABLE IF NOT EXISTS book_odds (
  match_id INTEGER PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  books TEXT NOT NULL,
  at INTEGER NOT NULL
);

-- The iddaa bulletin entry of a followed match: its bet types and odds.
CREATE TABLE IF NOT EXISTS events (
  iddaa_id INTEGER PRIMARY KEY,
  sport INTEGER NOT NULL,
  match_id INTEGER NOT NULL,
  comp_id INTEGER,
  start INTEGER NOT NULL,
  br_id TEXT,
  mbc INTEGER,
  -- "main": the few markets of the bulletin list; "markets": all of them, from the event's own page.
  main TEXT,
  markets TEXT,
  markets_at INTEGER,
  history_at INTEGER,
  seen_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_match ON events(match_id);

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- Virtual coupons: bets on paper, settled by the app. user_id is the quarc-auth account.
CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL,
  created INTEGER NOT NULL,
  stake REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  payout REAL,
  settled_at INTEGER
);
CREATE INDEX IF NOT EXISTS coupons_user ON coupons(user_id, created);

CREATE TABLE IF NOT EXISTS coupon_legs (
  id INTEGER PRIMARY KEY,
  coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  match_id INTEGER NOT NULL,
  market_key TEXT NOT NULL,
  sov TEXT,
  outcome TEXT NOT NULL,
  odd REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS coupon_legs_coupon ON coupon_legs(coupon_id);
`;

// Takes out the zeros ESPN sends for a match it did not track (see sources/espn.js) where they were stored as counts.
// Run at every start: it finds nothing once the data is clean.
const UNTRACKED = ['ch', 'ca', 'shotsH', 'shotsA', 'sotH', 'sotA', 'possH', 'possA', 'foulsH', 'foulsA'];
const DROP_FALSE_ZEROS = `
UPDATE matches SET stats = json_remove(stats, ${UNTRACKED.map((k) => `'$.${k}'`).join(', ')})
WHERE sport = 1 AND status = 'finished'
  AND ${['ch', 'ca', 'shotsH', 'shotsA', 'foulsH', 'foulsA', 'possH', 'possA'].map((k) => `json_extract(stats, '$.${k}') = 0`).join(' AND ')}
`;

function initDb(file = config.dbPath) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  db.exec(DROP_FALSE_ZEROS);
  return db;
}

const getDb = () => db || initDb();

function getMeta(key, fallback = null) {
  const row = getDb().prepare('SELECT value FROM meta WHERE key = ?').get(key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

function setMeta(key, value) {
  getDb()
    .prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

module.exports = { initDb, getDb, getMeta, setMeta };
