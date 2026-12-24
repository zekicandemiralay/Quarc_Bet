const path = require('path');

const FOOTBALL = 1;
const BASKETBALL = 2;

// Tracked football leagues. `top` = only the best N of the current table are followed (null = every team).
// `espn` is ESPN's league code, `iddaaCi` iddaa's competition id.
const LEAGUES = [
  { code: 'tur.1', sport: FOOTBALL, name: 'Süper Lig', iddaaCi: 584, top: null, tracked: true },
  { code: 'eng.1', sport: FOOTBALL, name: 'Premier League', iddaaCi: 43, top: 10, tracked: true },
  { code: 'esp.1', sport: FOOTBALL, name: 'La Liga', iddaaCi: 129, top: 10, tracked: true },
  { code: 'ita.1', sport: FOOTBALL, name: 'Serie A', iddaaCi: 143, top: 10, tracked: true },
  { code: 'ger.1', sport: FOOTBALL, name: 'Bundesliga', iddaaCi: 45, top: 10, tracked: true },
  { code: 'fra.1', sport: FOOTBALL, name: 'Ligue 1', iddaaCi: 381, top: 10, tracked: true },
  // Not followed for their own sake: they complete the form of followed teams and show their European nights.
  { code: 'uefa.champions', sport: FOOTBALL, name: 'Şampiyonlar Ligi', iddaaCi: 46194, tracked: false },
  { code: 'uefa.europa', sport: FOOTBALL, name: 'Avrupa Ligi', iddaaCi: 46195, tracked: false },
  { code: 'uefa.europa.conf', sport: FOOTBALL, name: 'Konferans Ligi', iddaaCi: 23986, tracked: false },
];

const BSL = { code: 'bsl', sport: BASKETBALL, name: 'Basketbol Süper Ligi', iddaaCi: 2179 };

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

module.exports = {
  FOOTBALL,
  BASKETBALL,
  LEAGUES,
  BSL,
  port: Number(env('PORT', 3013)),
  dbPath: env('DB_PATH', path.join(__dirname, '..', 'data', 'bet.db')),
  userAgent: env('USER_AGENT', 'Mozilla/5.0 (compatible; QuarcBet/1.0; personal statistics app)'),
  // First month of history to load (the previous season's start).
  historyFrom: env('HISTORY_FROM', null),
  // Turns every outside request off (tests).
  offline: env('OFFLINE', '0') === '1',
  iddaa: {
    sportsbook: env('IDDAA_SPORTSBOOK', 'https://sportsbookv2.iddaa.com/sportsbook'),
    statistics: env('IDDAA_STATISTICS', 'https://statisticsv2.iddaa.com/statistics'),
    socket: env('IDDAA_SOCKET', 'wss://sportsbooksocket.iddaa.com/sportsBookHub'),
  },
  espn: {
    site: env('ESPN_SITE', 'https://site.api.espn.com/apis/site/v2/sports/soccer'),
    core: env('ESPN_CORE', 'https://site.api.espn.com/apis/v2/sports/soccer'),
    odds: env('ESPN_ODDS', 'https://sports.core.api.espn.com/v2/sports/soccer/leagues'),
  },
};
