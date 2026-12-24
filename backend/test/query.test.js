const test = require('node:test');
const assert = require('node:assert');
const { freshDb, getDb, store, now, DAY } = require('./helpers');
const query = require('../src/core/query');
const stats = require('../src/core/stats');

const HOUR = 3600;

const play = (input) => store.upsertMatch({ sport: 2, compCode: 'bsl', compName: 'BSL', status: 'finished', ...input });

test('a match left "live" long ago is not shown as running', () => {
  freshDb();
  play({ start: now() - HOUR, home: { name: 'Efes' }, away: { name: 'Karsiyaka' }, status: 'live' });
  play({ start: now() - 10 * HOUR, home: { name: 'Tofas' }, away: { name: 'Bursaspor' }, status: 'live' });
  getDb().prepare('UPDATE teams SET tracked = 1').run();
  const live = query.list('live').matches;
  assert.deepEqual(live.map((m) => m.home.name), ['Efes']);
});

test('what can be bet on leads the picks of a match', () => {
  freshDb();
  // The home side always wins, the away side always loses, every quarter the same.
  const periods = [[25, 18], [22, 19], [24, 17], [21, 20]];
  for (let i = 1; i <= 8; i += 1) {
    const at = now() - i * 3 * DAY;
    play({ start: at, home: { name: 'Efes' }, away: { name: `Rakip ${i}` }, hs: 92, as: 74, periods });
    play({ start: at - DAY, home: { name: `Diger ${i}` }, away: { name: 'Karsiyaka' }, hs: 92, as: 74, periods });
  }
  const id = play({ start: now() + HOUR, home: { name: 'Efes' }, away: { name: 'Karsiyaka' }, status: 'scheduled' });
  const offered = [{ key: '1_2', sov: null, outcomes: [{ name: '1', odd: 1.5 }, { name: '2', odd: 2.4 }] }];
  const picks = stats.highlightsFor(store.matchById(id), offered);
  assert.ok(picks.length > 1);
  assert.equal(picks[0].key, '1_2');
  assert.equal(picks[0].odd, 1.5);
  assert.ok(picks.slice(1).some((p) => p.key.startsWith('x_')));
});
