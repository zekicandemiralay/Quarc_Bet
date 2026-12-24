const path = require('path');

const FOOTBALL = 1;
const BASKETBALL = 2;

// Followed football leagues: every team of each one. `top` can limit a league to the best N of its table.
// `espn` codes are ESPN's, `iddaaCi` iddaa's competition ids; a league iddaa has no id for right now (null) is still
// followed, its bulletin matches being recognised by their teams.
const league = (code, name, iddaaCi, extra = {}) => ({ code, sport: FOOTBALL, name, iddaaCi, top: null, tracked: true, ...extra });

const LEAGUES = [
  league('tur.1', 'Süper Lig', 584),
  league('eng.1', 'Premier League', 43),
  league('esp.1', 'La Liga', 129),
  league('ita.1', 'Serie A', 143),
  league('ger.1', 'Bundesliga', 45),
  league('fra.1', 'Ligue 1', 381),
  league('ned.1', 'Eredivisie', 322),
  league('por.1', 'Portekiz Premier Lig', 566),
  league('bel.1', 'Belçika Pro Lig', null),
  league('sco.1', 'İskoçya Premiership', null),
  league('aut.1', 'Avusturya Bundesliga', null),
  league('gre.1', 'Yunanistan Süper Lig', null),
  // Not followed for their own sake: they complete the form of followed teams and show their European nights.
  league('uefa.champions', 'Şampiyonlar Ligi', 46194, { tracked: false }),
  league('uefa.europa', 'Avrupa Ligi', 46195, { tracked: false }),
  league('uefa.europa.conf', 'Konferans Ligi', 23986, { tracked: false }),
];

// Followed basketball leagues. A team is followed once the bulletin shows it playing in one of them.
// `recent` is the league's name in iddaa's lists of past matches; where another country uses the same name
// (`shared`), it only counts for the history of one of this league's own matches.
// `cup`: an international competition, whose table does not say which league a team belongs to.
const hoops = (code, name, iddaaCi, recent, extra = {}) => ({ code, sport: BASKETBALL, name, iddaaCi, recent, ...extra });

const BASKETBALL_LEAGUES = [
  hoops('bsl', 'Basketbol Süper Ligi', 2179, 'Süper Lig'),
  hoops('nba', 'NBA', 138, 'NBA'),
  hoops('euroleague', 'EuroLeague', 251000, 'Euroleague', { cup: true }),
  hoops('esp.acb', 'İspanya Liga ACB', 2176, 'Liga ACB'),
  hoops('fra.proa', 'Fransa Pro A', 2023, 'Pro A', { shared: true }),
  hoops('ger.bbl', 'Almanya BBL', 619, 'BBL'),
  hoops('ita.lba', 'İtalya Serie A (Basketbol)', 2170, 'Serie A', { shared: true }),
  hoops('gre.a1', 'Yunanistan A1', 2029, 'A1', { shared: true }),
];

const BSL = BASKETBALL_LEAGUES[0];

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

module.exports = {
  FOOTBALL,
  BASKETBALL,
  LEAGUES,
  BASKETBALL_LEAGUES,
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
    // The one basketball league ESPN covers, asked only for bookmakers' prices.
    nba: env('ESPN_NBA', 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'),
    nbaOdds: env('ESPN_NBA_ODDS', 'https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'),
  },
};
