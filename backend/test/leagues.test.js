const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, store, match, getDb } = require('./helpers');
const config = require('../src/config');
const follow = require('../src/jobs/follow');
const bulletin = require('../src/jobs/bulletin');
const query = require('../src/core/query');
const { teamNumbers } = require('../src/core/numbers');

const valueOf = (numbers, id) => numbers.rows.find((r) => r.id === id);

test('a reserve or youth side is never taken for the club, and is not created twice', () => {
  freshDb();
  const porto = store.resolveTeam(1, { name: 'Porto', espnId: '437' });
  for (const name of ['Porto B', 'Porto II', 'Porto U19']) assert.equal(store.findTeam(1, name), null);
  const first = store.resolveTeam(1, { name: 'Porto B' });
  assert.notEqual(first.id, porto.id);
  assert.equal(store.resolveTeam(1, { name: 'Porto B' }).id, first.id);
  assert.equal(store.findTeam(1, 'Jong Ajax'), null);
});

test('a basketball team met first in the EuroLeague moves to its own league when seen there', () => {
  freshDb();
  const [league, cup] = ['bsl', 'euroleague'].map((code) => config.BASKETBALL_LEAGUES.find((l) => l.code === code));
  const efes = store.resolveTeam(2, { name: 'Anadolu Efes' });
  follow.followTeams(cup, [efes.id]);
  assert.deepEqual([store.teamById(efes.id).tracked, store.teamById(efes.id).league], [1, 'euroleague']);
  follow.followTeams(league, [efes.id]);
  assert.equal(store.teamById(efes.id).league, 'bsl');
  follow.followTeams(cup, [efes.id]);
  assert.equal(store.teamById(efes.id).league, 'bsl');
});

test('every team in a match of a followed basketball league is followed', () => {
  freshDb();
  const event = {
    id: 1, sport: 2, competitionId: 138, homeName: 'Boston', awayName: 'Miami', start: Math.floor(Date.now() / 1000) + 3600,
    status: 0, inPlay: false, brId: '11', mbc: 1, markets: [],
  };
  assert.equal(bulletin.relevant(event), true);
  assert.equal(bulletin.relevant({ ...event, competitionId: 999 }), false);
  bulletin.saveEvent(event);
  const rows = getDb().prepare('SELECT tracked, league FROM teams ORDER BY name').all();
  assert.deepEqual(rows, [{ tracked: 1, league: 'nba' }, { tracked: 1, league: 'nba' }]);
  assert.equal(query.list('day').matches[0].compCode, 'nba');
});

test('a past match is put in a league by its name, and by the fixture where two countries share it', () => {
  const by = (code) => config.BASKETBALL_LEAGUES.find((l) => l.code === code);
  assert.equal(bulletin.pastLeague({ sport: 2, compName: 'NBA' }, null).code, 'nba');
  assert.equal(bulletin.pastLeague({ sport: 2, compName: 'Pro A' }, by('fra.proa')).code, 'fra.proa');
  // Germany's second division is also called "Pro A".
  assert.equal(bulletin.pastLeague({ sport: 2, compName: 'Pro A' }, by('ger.bbl')), null);
  assert.equal(bulletin.pastLeague({ sport: 1, compName: 'Süper Lig' }, null), null);
});

test('team averages are read from the team’s side and say how many matches they rest on', () => {
  freshDb();
  match('Göztepe', 'Kayserispor', 2, 3, 1, { htH: 1, htA: 0, stats: { ch: 6, ca: 2, yh: 2, ya: 1, rh: 0, ra: 0 } });
  match('Rizespor', 'Göztepe', 9, 0, 0, { htH: 0, htA: 0 });
  const team = store.findTeam(1, 'Göztepe');
  const numbers = teamNumbers(1, store.teamHistory(team.id, Math.floor(Date.now() / 1000), 10), team.id);
  assert.equal(numbers.matches, 2);
  assert.deepEqual(valueOf(numbers, 'scored'), { id: 'scored', share: false, v: 1.5, n: 2 });
  assert.equal(valueOf(numbers, 'win').v, 0.5);
  assert.equal(valueOf(numbers, 'cleanSheet').v, 0.5);
  assert.equal(valueOf(numbers, 'over25').v, 0.5);
  // Corners and cards are known for one of the two only.
  assert.deepEqual([valueOf(numbers, 'corners').v, valueOf(numbers, 'corners').n, valueOf(numbers, 'cards').v], [6, 1, 2]);
  assert.equal(query.team(team.id).numbers.matches, 2);
});

test('basketball averages go quarter by quarter', () => {
  freshDb();
  const id = store.upsertMatch({
    sport: 2, start: Math.floor(Date.now() / 1000) - 86400, home: { name: 'Fenerbahçe' }, away: { name: 'Beşiktaş' }, status: 'finished',
    hs: 90, as: 80, htH: 45, htA: 38, periods: [[25, 20], [20, 18], [22, 24], [23, 18]],
  });
  const away = store.matchById(id).away_id;
  const numbers = teamNumbers(2, [store.matchById(id)], away);
  assert.equal(valueOf(numbers, 'q1').v, 20);
  assert.equal(valueOf(numbers, 'q1Against').v, 25);
  assert.equal(valueOf(numbers, 'margin').v, -10);
  assert.equal(valueOf(numbers, 'overtime').v, 0);
});
