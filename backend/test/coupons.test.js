const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, getDb, store, match, now, DAY } = require('./helpers');
const coupons = require('../src/core/coupons');

/** A match tomorrow that iddaa offers 1-X-2 and over/under 2.5 on. */
function offered(home, away) {
  const id = store.upsertMatch({ sport: 1, start: now() + DAY, compCode: 'tur.1', home: { name: home }, away: { name: away }, status: 'scheduled' });
  const markets = [
    { key: '1_1', sov: null, outcomes: [{ name: '1', odd: 2 }, { name: '0', odd: 3 }, { name: '2', odd: 4 }] },
    { key: '2_101', sov: '2.5', outcomes: [{ name: 'Üst', odd: 1.5 }, { name: 'Alt', odd: 2.5 }] },
  ];
  getDb()
    .prepare('INSERT INTO events (iddaa_id, sport, match_id, start, markets, seen_at) VALUES (?, 1, ?, ?, ?, ?)')
    .run(1000 + id, id, now() + DAY, JSON.stringify(markets), now());
  return id;
}

const finish = (id, hs, as) => getDb()
  .prepare(`UPDATE matches SET status = 'finished', home_score = ?, away_score = ?, start = ? WHERE id = ?`)
  .run(hs, as, now() - 5 * 3600, id);

test('the price comes from the bulletin, not from the request', () => {
  freshDb();
  const id = offered('Alpha', 'Beta');
  coupons.create('7', { stake: 10, legs: [{ matchId: id, key: '1_1', sov: null, outcome: '1', odd: 999 }] });
  assert.equal(coupons.list('7').coupons[0].totalOdd, 2);
  assert.equal(coupons.list('8').coupons.length, 0);
});

test('a coupon wins only when every bet does', () => {
  freshDb();
  const one = offered('Alpha', 'Beta');
  const two = offered('Gamma', 'Delta');
  const legs = [{ matchId: one, key: '1_1', outcome: '1' }, { matchId: two, key: '2_101', sov: '2.5', outcome: 'Üst' }];
  coupons.create('7', { stake: 10, legs });
  coupons.create('7', { stake: 5, legs: [legs[0], { matchId: two, key: '2_101', sov: '2.5', outcome: 'Alt' }] });
  finish(one, 2, 0);
  let view = coupons.list('7');
  assert.deepEqual(view.coupons.map((c) => c.status), ['open', 'open']);
  finish(two, 3, 1);
  view = coupons.list('7');
  assert.deepEqual(view.coupons.map((c) => [c.status, c.payout]), [['lost', 0], ['won', 30]]);
  assert.deepEqual(view.totals, { coupons: 2, won: 1, lost: 1, open: 0, staked: 15, returned: 30 });
});

test('a cancelled match counts at 1.00', () => {
  freshDb();
  const one = offered('Alpha', 'Beta');
  const two = offered('Gamma', 'Delta');
  coupons.create('7', { stake: 10, legs: [{ matchId: one, key: '1_1', outcome: '1' }, { matchId: two, key: '1_1', outcome: '2' }] });
  finish(one, 1, 0);
  getDb().prepare(`UPDATE matches SET status = 'cancelled' WHERE id = ?`).run(two);
  assert.equal(coupons.list('7').coupons[0].payout, 20);
});

test('bets that are not on offer are refused', () => {
  freshDb();
  const id = offered('Alpha', 'Beta');
  const leg = { matchId: id, key: '1_1', outcome: '1' };
  assert.throws(() => coupons.create('7', { stake: 0, legs: [leg] }), /stake/);
  assert.throws(() => coupons.create('7', { stake: 10, legs: [] }), /1 to 20/);
  assert.throws(() => coupons.create('7', { stake: 10, legs: [leg, { ...leg, outcome: '2' }] }), /One bet per match/);
  assert.throws(() => coupons.create('7', { stake: 10, legs: [{ ...leg, key: '2_89', outcome: 'Var' }] }), /not offered/);
  finish(id, 1, 0);
  assert.throws(() => coupons.create('7', { stake: 10, legs: [leg] }), /already started/);
});
