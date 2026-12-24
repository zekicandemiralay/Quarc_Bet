// An empty database in memory and no outside requests. Required before anything that reads the configuration.
process.env.DB_PATH = ':memory:';
process.env.OFFLINE = '1';

const { initDb, getDb } = require('../src/db');
const store = require('../src/core/store');

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

function freshDb() {
  return initDb(':memory:');
}

/** A finished football match `daysAgo` days back; returns its id. */
function match(home, away, daysAgo, hs, as, extra = {}) {
  return store.upsertMatch({
    sport: 1,
    start: now() - daysAgo * DAY,
    compCode: 'tur.1',
    compName: 'Süper Lig',
    home: { name: home },
    away: { name: away },
    status: 'finished',
    hs,
    as,
    htH: extra.htH ?? 0,
    htA: extra.htA ?? 0,
    stats: extra.stats,
    periods: extra.periods,
    ...extra.match,
  });
}

module.exports = { freshDb, getDb, store, match, now, DAY };
