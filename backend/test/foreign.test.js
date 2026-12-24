const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, getDb, store, now, DAY } = require('./helpers');
const espn = require('../src/sources/espn');
const foreign = require('../src/jobs/foreign');
const { foreignPrice } = require('../src/core/markets');

const priced = { provider: 'Book', home: 2.5, draw: null, away: 1.6, line: 214.5, over: 1.9, under: 1.92 };

const game = (home, away, start, extra = {}) =>
  store.upsertMatch({ sport: 2, start, compCode: 'nba', compName: 'NBA', home: { name: home }, away: { name: away }, status: 'scheduled', ...extra });

const stored = (id) => JSON.parse(getDb().prepare('SELECT market_odds FROM matches WHERE id = ?').get(id).market_odds);

/** Stands in for ESPN: `asked` lists the price requests, `answer.price` is what they get. */
function fakeEspn(t, games) {
  const asked = [];
  const answer = { price: priced };
  t.mock.method(espn, 'nbaDay', async () => games);
  t.mock.method(espn, 'odds', async (code, event, { coming }) => {
    asked.push([code, event, coming]);
    return answer.price;
  });
  return { asked, answer };
}

test('the price of a coming NBA game is found by its teams, and kept when the bookmaker drops it', async (t) => {
  freshDb();
  const start = now() + DAY;
  const id = game('LA Lakers', 'Oklahoma', start);
  getDb().exec('UPDATE teams SET tracked = 1');
  const { asked, answer } = fakeEspn(t, [
    { espnId: '1', start, home: 'LA Clippers', away: 'Oklahoma City Thunder' },
    { espnId: '2', start, home: 'Los Angeles Lakers', away: 'Oklahoma City Thunder' },
  ]);
  await foreign.refreshComing();
  assert.deepEqual(asked, [['nba', '2', true]]);
  assert.deepEqual(stored(id), priced);

  await foreign.refreshComing();
  assert.equal(asked.length, 1, 'a fresh price is not asked for again');

  getDb().prepare('UPDATE matches SET market_odds_at = ? WHERE id = ?').run(now() - 7 * 3600, id);
  answer.price = null;
  await foreign.refreshComing();
  assert.equal(asked.length, 2);
  assert.deepEqual(stored(id), priced);
});

test('once a match is played its closing price is asked for, once, and replaces the earlier one', async (t) => {
  freshDb();
  const start = now() - DAY;
  const id = game('Boston', 'Portland', start, { status: 'finished', hs: 107, as: 104 });
  getDb().prepare('UPDATE matches SET market_odds = ?, market_odds_at = ? WHERE id = ?').run(JSON.stringify(priced), start - 3600, id);
  const { asked, answer } = fakeEspn(t, [{ espnId: '7', start, home: 'Boston Celtics', away: 'Portland Trail Blazers' }]);
  answer.price = { ...priced, home: 1.05 };
  await foreign.fillClosing();
  await foreign.fillClosing();
  assert.deepEqual(asked, [['nba', '7', false]]);
  assert.equal(stored(id).home, 1.05);
});

test('the other bet types last seen before the start stay when the closing price comes', async (t) => {
  freshDb();
  const start = now() - DAY;
  const id = game('Boston', 'Portland', start, { status: 'finished', hs: 107, as: 104 });
  const more = { '2_104': { evet: 11, hayir: 1.04 } };
  getDb().prepare('UPDATE matches SET market_odds = ?, market_odds_at = ? WHERE id = ?').run(JSON.stringify({ ...priced, more }), start - 3600, id);
  fakeEspn(t, [{ espnId: '7', start, home: 'Boston Celtics', away: 'Portland Trail Blazers' }]);
  await foreign.fillClosing();
  assert.deepEqual(stored(id), { ...priced, more });
});

test('the NBA day list is picked by the US date of the tip-off', () => {
  assert.equal(foreign.usDay(Date.parse('2026-12-26T01:00:00Z') / 1000), '20261225');
  assert.equal(foreign.sameTeam('New York Knicks', 'New York'), true);
  assert.equal(foreign.sameTeam('New Orleans Pelicans', 'New York'), false);
});

test('a foreign price is given only for the very same bet', () => {
  assert.equal(foreignPrice(priced, '1_2', null, '1'), 2.5);
  assert.equal(foreignPrice(priced, '2_114', '214.5', 'Üst'), 1.9);
  assert.equal(foreignPrice(priced, '2_114', '214.5', 'Alt'), 1.92);
  assert.equal(foreignPrice(priced, '2_114', '215.5', 'Üst'), null);
  assert.equal(foreignPrice(priced, '1_1', null, '1'), null, 'the winner with overtime is not the result without it');
  assert.equal(foreignPrice({ ...priced, draw: 3.4 }, '1_1', null, '0'), 3.4);
  // Half the money at 2 and half at 4, shared so that either pays the same: 1 / (1/2 + 1/4).
  assert.equal(foreignPrice({ home: 2, draw: 4, away: 5 }, '2_92', null, '1 ve 0'), 1.33);
  assert.equal(foreignPrice(priced, '2_92', null, '1 ve 0'), null);
  assert.equal(foreignPrice(null, '1_2', null, '1'), null);
});
