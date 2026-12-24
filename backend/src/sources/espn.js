// ESPN's public football feed: whole months of fixtures and results (with corners, shots and every goal and card),
// the league tables, and live scores. It gives what iddaa does not: the season beyond the last 20 matches, the
// tables that decide which teams are followed, and fixtures before iddaa has opened them.
const config = require('../config');
const { getJson } = require('./http');

const num = (v) => {
  const n = typeof v === 'string' ? Number.parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
};

/** `month` is YYYYMM, or YYYYMMDD for one day; without it ESPN answers with the current matchday. */
async function scoreboard(code, month, opts) {
  const query = month ? `?dates=${month}&limit=300` : '';
  const body = await getJson(`${config.espn.site}/${code}/scoreboard${query}`, opts);
  return (body.events || []).map((e) => parseEvent(e, code)).filter(Boolean);
}

async function standings(code) {
  const body = await getJson(`${config.espn.core}/${code}/standings`, { priority: 'low' });
  return parseStandings(body);
}

function parseStandings(body) {
  const entries = (body.children || []).flatMap((c) => c.standings?.entries || []);
  const stat = (e, name) => num(e.stats?.find((s) => s.name === name)?.value);
  return entries
    .map((e, i) => ({
      espnId: String(e.team.id),
      name: e.team.displayName,
      logo: e.team.logos?.[0]?.href || null,
      rank: stat(e, 'rank') || i + 1,
      played: stat(e, 'gamesPlayed'),
      won: stat(e, 'wins'),
      drawn: stat(e, 'ties'),
      lost: stat(e, 'losses'),
      for: stat(e, 'pointsFor'),
      against: stat(e, 'pointsAgainst'),
      points: stat(e, 'points'),
    }))
    .sort((a, b) => a.rank - b.rank);
}

const minuteOf = (clock) => {
  const m = /^(\d+)'(?:\+(\d+))?/.exec(clock?.displayValue || '');
  return m ? { minute: Number(m[1]), stoppage: m[2] ? Number(m[2]) : null } : { minute: null, stoppage: null };
};

function stateOf(status) {
  const type = status?.type || {};
  const name = type.name || '';
  if (/POSTPONED|DELAYED/.test(name)) return 'postponed';
  if (/CANCEL|ABANDONED|FORFEIT/.test(name)) return 'cancelled';
  if (type.state === 'in') return 'live';
  if (type.state === 'post') return type.completed ? 'finished' : 'postponed';
  return 'scheduled';
}

function periodOf(status) {
  const name = status?.type?.name || '';
  if (/HALFTIME/.test(name)) return 'HT';
  if (/SHOOTOUT/.test(name)) return 'PEN';
  if (/EXTRA|OVERTIME|END_OF_REGULATION/.test(name)) return 'ET';
  if (/FIRST_HALF/.test(name) || status?.period === 1) return '1H';
  if (/SECOND_HALF/.test(name) || status?.period === 2) return '2H';
  return null;
}

function parseEvent(e, code) {
  const comp = e.competitions?.[0];
  const home = comp?.competitors?.find((c) => c.homeAway === 'home');
  const away = comp?.competitors?.find((c) => c.homeAway === 'away');
  if (!home || !away) return null;
  const status = comp.status || e.status;
  const state = stateOf(status);
  const played = state === 'live' || state === 'finished';
  const sideOf = (teamId) => (String(teamId) === String(home.team.id) ? 'h' : 'a');

  let timeline = (comp.details || [])
    .filter((d) => !d.shootout)
    .map((d) => {
      const type = d.scoringPlay ? 'goal' : d.redCard ? 'red' : d.yellowCard ? 'yellow' : null;
      if (!type) return null;
      return {
        type,
        ...minuteOf(d.clock),
        side: sideOf(d.team?.id),
        player: d.athletesInvolved?.[0]?.displayName || null,
        own: !!d.ownGoal,
        penalty: !!d.penaltyKick,
      };
    })
    .filter(Boolean);

  const hs = played ? num(home.score) : null;
  const as = played ? num(away.score) : null;

  // An own goal is credited to one side or the other depending on the feed; take whichever adds up to the score.
  const goals = (list, side) => list.filter((x) => x.type === 'goal' && x.side === side).length;
  if (played && timeline.some((x) => x.own) && (goals(timeline, 'h') !== hs || goals(timeline, 'a') !== as)) {
    const flipped = timeline.map((x) => (x.own ? { ...x, side: x.side === 'h' ? 'a' : 'h' } : x));
    if (goals(flipped, 'h') === hs && goals(flipped, 'a') === as) timeline = flipped;
  }
  const complete = played && goals(timeline, 'h') === hs && goals(timeline, 'a') === as;
  const firstHalf = (side) => timeline.filter((x) => x.type === 'goal' && x.side === side && x.minute !== null && x.minute <= 45).length;

  // After extra time the score includes it; bets are settled on the 90 minutes.
  const extraTime = state === 'finished' && /AET|PEN/.test(status?.type?.name || '');
  const regular = (side) => timeline.filter((x) => x.type === 'goal' && x.side === side && (x.minute ?? 0) <= 90).length;

  const value = (c, name) => num(c.statistics?.find((s) => s.name === name)?.displayValue);
  const hasStats = played && home.statistics?.some((s) => s.name === 'wonCorners');
  // For a match it does not track, ESPN still sends these numbers, all zero. No match is played without a corner, a
  // shot, a foul or a spell of possession on either side: all zero means "not known", never "none".
  const tracked = [home, away].some((c) => ['wonCorners', 'totalShots', 'foulsCommitted', 'possessionPct'].some((n) => value(c, n) > 0));
  const counted = (c, name) => (tracked ? value(c, name) : null);
  // The cards come from the list of incidents, which is there either way.
  const cards = (type, side) => timeline.filter((x) => x.type === type && x.side === side).length;
  const stats = hasStats
    ? {
        ch: counted(home, 'wonCorners'),
        ca: counted(away, 'wonCorners'),
        yh: cards('yellow', 'h'),
        ya: cards('yellow', 'a'),
        rh: cards('red', 'h'),
        ra: cards('red', 'a'),
        shotsH: counted(home, 'totalShots'),
        shotsA: counted(away, 'totalShots'),
        sotH: counted(home, 'shotsOnTarget'),
        sotA: counted(away, 'shotsOnTarget'),
        possH: counted(home, 'possessionPct'),
        possA: counted(away, 'possessionPct'),
        foulsH: counted(home, 'foulsCommitted'),
        foulsA: counted(away, 'foulsCommitted'),
      }
    : null;

  const team = (c) => ({ espnId: String(c.team.id), name: c.team.displayName, logo: c.team.logo || null });

  return {
    espnId: String(e.id),
    sport: config.FOOTBALL,
    compCode: code,
    start: Math.floor(Date.parse(e.date) / 1000),
    home: team(home),
    away: team(away),
    status: state,
    period: state === 'live' ? periodOf(status) : null,
    minute: state === 'live' ? minuteOf({ displayValue: status?.displayClock }).minute : null,
    stoppage: state === 'live' ? minuteOf({ displayValue: status?.displayClock }).stoppage : null,
    hs: extraTime && complete ? regular('h') : hs,
    as: extraTime && complete ? regular('a') : as,
    htH: complete && (state === 'finished' || status?.period >= 2) ? firstHalf('h') : null,
    htA: complete && (state === 'finished' || status?.period >= 2) ? firstHalf('a') : null,
    timeline: played ? timeline : null,
    stats,
    source: 'espn',
  };
}

/** NBA games of one day (YYYYMMDD, US Eastern): only what it takes to find a match's prices. */
async function nbaDay(day) {
  const body = await getJson(`${config.espn.nba}/scoreboard?dates=${day}`, { priority: 'low', timeout: 40000 });
  return (body.events || []).map(parseGame).filter(Boolean);
}

function parseGame(e) {
  const sides = e.competitions?.[0]?.competitors || [];
  const name = (which) => sides.find((c) => c.homeAway === which)?.team?.displayName;
  if (!name('home') || !name('away')) return null;
  return { espnId: String(e.id), start: Math.floor(Date.parse(e.date) / 1000), home: name('home'), away: name('away') };
}

/**
 * A foreign bookmaker's prices for one match (decimal), or null: the current ones for a match still to come, the
 * closing ones once it has been played. ESPN keeps those, which iddaa does not. Never iddaa's odds.
 * `code` is a football league's, or 'nba'.
 */
async function odds(code, eventId, { coming = false } = {}) {
  const league = code === 'nba' ? config.espn.nbaOdds : `${config.espn.odds}/${code}`;
  return parseOdds(await getJson(`${league}/events/${eventId}/competitions/${eventId}/odds`, { priority: 'low' }), { coming });
}

function parseOdds(body, { coming = false } = {}) {
  const price = (v) => (Number.isFinite(v) && v > 1 ? v : null);
  const when = coming ? 'current' : 'close';
  for (const item of body?.items || []) {
    const at = item[when];
    // "Live Odds" are in-play prices: by the end of a match they only repeat its result.
    if (/live/i.test(item.provider?.name || '') || !at) continue;
    const found = {
      provider: item.provider.name,
      home: price(item.homeTeamOdds?.[when]?.moneyLine?.decimal),
      draw: price(at.draw?.decimal),
      away: price(item.awayTeamOdds?.[when]?.moneyLine?.decimal),
      line: num(at.total?.american),
      over: price(at.over?.decimal),
      under: price(at.under?.decimal),
    };
    if ((found.home && found.away) || (found.over && found.under)) return found;
  }
  return null;
}

module.exports = { scoreboard, standings, nbaDay, odds, parseEvent, parseGame, parseStandings, parseOdds };
