const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, getDb, match } = require('./helpers');
const simulate = require('../src/core/simulate');

/** Two teams that meet every week: each match has exactly `goals[i]` goals, oldest first. */
function season(goals) {
  freshDb();
  simulate.forget();
  return goals.map((g, i) => match('Alpha', 'Beta', (goals.length - i) * 7, g, 0));
}

const ask = (more = {}) => simulate.simulate({ sport: 1, key: '2_101', line: '2.5', outcome: 'Üst', minSample: 3, minRate: 0.7, last: 5, ...more });

test('a match is judged only by what came before it', () => {
  // Three goals in each of the first four, none after: the fifth is picked (and lost), and so on while the
  // history still looks good.
  season([3, 3, 3, 3, 0, 0, 0, 0]);
  const r = ask();
  // Eligible from the 4th match on (3 earlier ones needed).
  assert.equal(r.eligible, 5);
  assert.equal(r.picks, 3); // 4th (3/3), 5th (4/4), 6th (4/5); the 7th sees 3/5
  assert.equal(r.wins, 1);
  assert.equal(r.baseRate, 1 / 5);
  assert.deepEqual(r.recent.map((p) => p.won), [false, false, true]);
  assert.deepEqual(r.recent.at(-1).homeRate, { hit: 3, n: 3 });
});

test('a typed price is paid on winners and lost on the rest', () => {
  season([3, 3, 3, 3, 3, 0]);
  const r = ask({ odd: 2 });
  assert.equal(r.picks, 3);
  assert.equal(r.wins, 2);
  assert.deepEqual(r.flat, { odd: 2, profit: 1, roi: 0.3333 });
  assert.deepEqual(r.curve.map((p) => p.flat), [1, 2, 1]);
});

test('real prices are counted only where they were offered for that very bet', () => {
  const ids = season([3, 3, 3, 3, 3, 3]);
  const set = getDb().prepare('UPDATE matches SET market_odds = ?, odds = ? WHERE id = ?');
  set.run(JSON.stringify({ line: 2.5, over: 1.8, under: 2 }), null, ids[3]);
  set.run(JSON.stringify({ line: 3.5, over: 9, under: 1.01 }), null, ids[4]); // another line
  set.run(null, JSON.stringify([{ key: '2_101', sov: '2.50', outcomes: [{ name: 'Üst', odd: 1.5 }] }]), ids[5]);
  simulate.forget();
  const r = ask();
  assert.deepEqual(r.market, { n: 1, wins: 1, profit: 0.8, roi: 0.8, avgOdd: 1.8 });
  assert.deepEqual(r.iddaa, { n: 1, wins: 1, profit: 0.5, roi: 0.5, avgOdd: 1.5 });
});

test('both teams must qualify, unless the average rule is asked for', () => {
  freshDb();
  simulate.forget();
  // Alpha's matches are full of goals, Beta's are not.
  for (let i = 0; i < 4; i += 1) {
    match('Alpha', `Gamma${i}`, 60 - i, 4, 0);
    match('Beta', `Delta${i}`, 50 - i, i < 2 ? 3 : 0, 0);
  }
  match('Alpha', 'Beta', 1, 3, 1);
  assert.equal(ask().picks, 0);
  assert.equal(ask({ rule: 'average', minRate: 0.7 }).picks, 1); // (4 + 2) / 8
});

test('the scan tries every bet and reports the earlier and later half apart', () => {
  // Goalless to begin with, so that picking the good run beats picking every match.
  season([0, 0, 0, 0, 0, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3]);
  const r = simulate.scan({ sport: 1, minPicks: 2, minSample: 3, minRate: 0.7, last: 5 });
  assert.equal(r.matches, 15);
  assert.ok(r.tried > 60);
  const over = r.rows.find((x) => x.key === '2_101' && x.sov === '2.5' && x.outcome === 'Üst');
  assert.equal(over.picks, 6);
  assert.equal(over.wins, 6);
  assert.equal(over.early.picks + over.late.picks, 6);
});

/** A league match of two clubs of their own, with the same score in every quarter. */
const code = (i) => String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26)); // names must not look alike
const filler = (i, daysAgo, home, away) =>
  match(`${code(i)}x`, `${code(i)}y`, daysAgo + i / 100, home * 4, away * 4, {
    match: { sport: 2, compCode: 'bsl', compName: 'BSL' },
    periods: Array.from({ length: 4 }, () => [home, away]),
  });

/** Two teams that meet every few days, the home side always scoring 30 in a quarter. */
const fastStarters = (n) => {
  for (let i = 0; i < n; i += 1) {
    match('Ankara', 'Izmir', (n - i) * 3, 120, 60, {
      match: { sport: 2, compCode: 'bsl', compName: 'BSL' },
      periods: Array.from({ length: 4 }, () => [30, 15]),
    });
  }
};

test('without a line, a basketball bet takes what was usual in the league before that match', () => {
  freshDb();
  simulate.forget();
  for (let i = 0; i < 40; i += 1) filler(i, 100, 20, 18);
  fastStarters(8);
  // Played afterwards, far higher: none of it may touch the line of an earlier match.
  for (let i = 0; i < 60; i += 1) filler(i, 1, 50, 45);
  const r = simulate.simulate({ sport: 2, key: 'x_tqh', quarter: 1, outcome: 'Üst', minSample: 3 });
  assert.equal(r.bet.auto, true);
  // Recent form well above the usual line is what gets picked; a line taken from that form never could be.
  assert.equal(r.picks, 5);
  assert.equal(r.hitRate, 1);
  assert.deepEqual([...new Set(r.recent.map((p) => p.sov))], ['1|20.5']);
  const fixed = simulate.simulate({ sport: 2, key: 'x_tqh', quarter: 1, line: 40.5, outcome: 'Üst', minSample: 3 });
  assert.equal(fixed.picks, 0);
});

test('a league too little played has no usual line', () => {
  freshDb();
  simulate.forget();
  fastStarters(8);
  assert.equal(simulate.simulate({ sport: 2, key: 'x_tqh', quarter: 1, outcome: 'Üst', minSample: 3 }).eligible, 0);
});

test('the scan leaves out what did no better than betting blindly', () => {
  season([3, 3, 3, 3, 3, 3, 3, 3, 0, 0]);
  const r = simulate.scan({ sport: 1, minPicks: 2, minSample: 3, minRate: 0.7, last: 5 });
  assert.ok(r.rows.every((row) => row.lift > 0));
});

test('a request for something that cannot be simulated is refused', () => {
  freshDb();
  assert.throws(() => simulate.simulate({ sport: 1, key: 'nope' }), /cannot be simulated/);
  assert.throws(() => simulate.simulate({ sport: 1, key: '1_1', outcome: 'x' }), /No such outcome/);
});

test('the interval narrows as picks pile up', () => {
  const [lo1, hi1] = simulate.wilson(8, 10);
  const [lo2, hi2] = simulate.wilson(800, 1000);
  assert.ok(lo1 < lo2 && hi2 < hi1);
  assert.equal(simulate.wilson(0, 0), null);
});
