// The score feed, folded into what viewers see and what is stored.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, getDb, store, now } = require('./helpers');
const live = require('../src/core/live');
const { parseScore, parseRecentMatch, withOvertime } = require('../src/sources/iddaa');

const side = (quarters, ht) => ({
  c: quarters.reduce((a, b) => a + b, 0),
  qs: quarters.map((s, i) => ({ n: i + 1, s })),
  ht,
});

test('a half-time score is only taken once the first half is over', () => {
  freshDb();
  const id = store.upsertMatch({
    sport: 2, start: now() - 1800, compCode: 'bsl', compName: 'BSL', status: 'scheduled',
    home: { name: 'Efes' }, away: { name: 'Karsiyaka' }, iddaaId: 77,
  });
  getDb().prepare('INSERT INTO events (iddaa_id, sport, match_id, start, seen_at) VALUES (77, 2, ?, ?, ?)').run(id, now() - 1800, now());
  // As the feed sends it: "ht" is filled in from the start, with the score so far.
  const feed = (s, home, away, t, min = 5) => live.takeSnapshot({ a: { sid: 2, id: 77, s, t, min, sec: 0, ht: home, at: away } });

  feed(16, side([30, 21], 51), side([22, 11], 33), 1);
  assert.equal(live.get(id).home.ht, null);
  assert.equal(store.matchById(id).ht_home, null);
  assert.equal(store.matchById(id).home_score, 51);

  // Half time itself: "stopped" with the clock run out, then already reset for the third quarter.
  feed(25, side([30, 25], 55), side([22, 18], 40), 2, 0);
  assert.equal(live.get(id).period, 'HT');
  assert.deepEqual([store.matchById(id).ht_home, store.matchById(id).ht_away], [55, 40]);
  feed(25, side([30, 25], 55), side([22, 18], 40), 3, 12);
  assert.equal(live.get(id).period, 'HT');

  feed(17, side([30, 25, 2], 55), side([22, 18, 4], 40), 4);
  assert.equal(live.get(id).period, 'Q3');
  assert.deepEqual([live.get(id).home.ht, live.get(id).away.ht], [55, 40]);
});

test('a stop that is not half time keeps its quarter', () => {
  const stopped = (quarters, min) =>
    parseScore({ sid: 2, s: 25, min, sec: 0, ht: side(quarters), at: side(quarters) }).period;
  assert.equal(stopped([20], 0), 'Q1');
  assert.equal(stopped([20, 0], 10), 'Q2'); // the second quarter not started yet
  assert.equal(stopped([20, 18], 4), 'Q2');
  assert.equal(stopped([20, 18, 22], 0), 'Q3');
});

test('overtime iddaa leaves out of its quarters is put back', () => {
  freshDb();
  const id = store.upsertMatch({
    sport: 2, start: now() - 9000, compCode: 'nba', compName: 'NBA', status: 'scheduled',
    home: { name: 'Boston' }, away: { name: 'Portland' }, iddaaId: 78,
  });
  getDb().prepare('INSERT INTO events (iddaa_id, sport, match_id, start, seen_at) VALUES (78, 2, ?, ?, ?)').run(id, now() - 9000, now());
  // As iddaa sent it: 90-90 after four quarters, 107-104 in the end (status 10: over after extra time).
  const home = { c: 107, r: 90, ht: 40, qs: [29, 11, 28, 22].map((s, i) => ({ n: i + 1, s })) };
  const away = { c: 104, r: 90, ht: 51, qs: [31, 20, 15, 24].map((s, i) => ({ n: i + 1, s })) };
  live.prune(); // reads the list of followed events again: it is otherwise kept for a while
  live.takeSnapshot({ a: { sid: 2, id: 78, s: 10, t: 1, ht: home, at: away } });
  assert.deepEqual(store.matchById(id).periods, [[29, 31], [11, 20], [28, 15], [22, 24], [17, 14]]);
});

test('quarters that simply fall short are not taken for overtime', () => {
  const quarters = [[20, 18], [20, 18], [20, 18], [20, 18]];
  assert.deepEqual(withOvertime(quarters, 90, 80), quarters);
  const level = [[20, 20], [20, 20], [20, 20], [20, 20]];
  assert.deepEqual(withOvertime(level, 80, 80), level);
  assert.deepEqual(withOvertime(level, 85, 82)[4], [5, 2]);
  const match = parseRecentMatch(2, {
    mid: 1, t: now() - 86400,
    h: { n: 'Efes', rs: 85, ps: level.map(([s], i) => ({ n: i + 1, s })) },
    a: { n: 'Tofas', rs: 82, ps: level.map(([, s], i) => ({ n: i + 1, s })) },
  });
  assert.equal(match.periods.length, 5);
  assert.deepEqual([match.htH, match.htA], [40, 40]);
});

test('a quarter iddaa drops at a break is kept', () => {
  freshDb();
  const id = store.upsertMatch({
    sport: 2, start: now() - 4000, compCode: 'nba', compName: 'NBA', status: 'scheduled',
    home: { name: 'Lakers' }, away: { name: 'Denver' }, iddaaId: 79,
  });
  getDb().prepare('INSERT INTO events (iddaa_id, sport, match_id, start, seen_at) VALUES (79, 2, ?, ?, ?)').run(id, now() - 4000, now());
  live.prune();
  const feed = (s, home, away, t, min) => live.takeSnapshot({ a: { sid: 2, id: 79, s, t, min, sec: 0, ht: home, at: away } });
  feed(17, side([37, 21, 24], 58), side([41, 30, 36], 71), 1, 2);
  // As iddaa sent it at the end of the third quarter: two quarters listed, the score still counting three.
  feed(25, { ...side([37, 21], 58), c: 82 }, { ...side([41, 30], 71), c: 107 }, 2, 0);
  assert.equal(live.get(id).period, 'Q3');
  assert.deepEqual(live.get(id).home.q, [37, 21, 24]);
  assert.deepEqual(store.matchById(id).periods, [[37, 41], [21, 30], [24, 36]]);
});
