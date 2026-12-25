const test = require('node:test');
const assert = require('node:assert/strict');
require('./helpers');
const { evaluate, goodFrom, worth } = require('../src/core/markets');
const { sampleOf } = require('../src/core/stats');

const football = { h: 2, a: 1, h1: 0, a1: 1, ch: 7, ca: 3, ch1: 2, ca1: 2, yh: 2, ya: 3, rh: 1, ra: 0, k1h: 1, k1a: 0, first: 'a', q: null };
const basket = { h: 88, a: 80, h1: 40, a1: 42, q: [[22, 18], [18, 24], [30, 15], [18, 23]], ch: null, ca: null };

const check = (sample, rows) => {
  for (const [key, sov, outcome, expected] of rows) {
    assert.equal(evaluate(key, sov, outcome, sample), expected, `${key} ${sov} ${outcome}`);
  }
};

test('football results, goals and halves', () => {
  check(football, [
    ['1_1', null, '1', true],
    ['1_1', null, '2', false],
    ['2_92', null, '1 ve 0', true],
    ['2_92', null, '0 ve 2', false],
    ['2_101', '2.5', 'Üst', true],
    ['2_101', '2.5', 'Alt', false],
    ['2_101', '3', 'Üst', null], // exactly on the line: the stake comes back
    ['2_89', null, 'Var', true],
    ['2_88', null, '2', true],
    ['2_36', null, '1', true],
    ['2_90', null, '2/1', true],
    ['2_100', '-1', '0', true],
    ['2_6', null, '2.', true],
    ['2_87', null, '2', true],
    ['2_4', null, '2-3 Gol', true],
    ['2_603', '1.5', 'Üst', true],
    ['2_604', '1.5', 'Alt', true],
  ]);
});

test('corners and cards; a red card counts as two', () => {
  check(football, [
    ['2_48', '9.5', 'Üst', true],
    ['2_52', null, '1', true],
    ['2_822', '6.5', 'Üst', true],
    ['2_658', '6.5', 'Üst', true], // 2 + 2x1 + 3 = 7
    ['2_17', null, 'Var', true],
    ['2_865', '1.5', 'Alt', true],
  ]);
});

test('a match without the numbers gives no answer', () => {
  const bare = { h: 1, a: 0, h1: null, a1: null, ch: null, ca: null, yh: null, ya: null, rh: null, ra: null, k1h: null, k1a: null, first: null, q: null };
  check(bare, [
    ['2_48', '9.5', 'Üst', null],
    ['2_658', '4.5', 'Alt', null],
    ['2_88', null, '1', null],
    ['2_87', null, '1', null],
    ['2_776', '1', '1', null],
    ['nope', null, '1', null],
  ]);
});

test('basketball quarters, team quarter points and totals', () => {
  check(basket, [
    ['1_2', null, '1', true],
    ['2_114', '167.5', 'Üst', true],
    ['2_621', null, '2', true],
    ['2_739', null, '1', true],
    ['2_755', null, '2', true],
    ['2_776', '3', '1', true],
    ['2_777', '1|39.5', 'Üst', true],
    ['x_tqh', '1|20.5', 'Üst', true],
    ['x_tqh', '2|20.5', 'Üst', false],
    ['x_tqa', '4|20.5', 'Üst', true],
    ['2_104', null, 'Yok', true],
    ['2_113', '-10.5', '1', false],
    ['2_105', null, 'Ev 6-10', true],
  ]);
});

test('seen from the other side, home and away swap', () => {
  const sample = sampleOf({ home_score: 3, away_score: 1, ht_home: 2, ht_away: 0, periods: null, stats: { ch: 8, ca: 2 }, timeline: null }, true);
  assert.deepEqual([sample.h, sample.a, sample.h1, sample.a1, sample.ch, sample.ca], [1, 3, 0, 2, 2, 8]);
});

test('who scored first is only known when every goal is listed', () => {
  const base = { home_score: 1, away_score: 1, ht_home: 0, ht_away: 1, stats: null, periods: null };
  const goal = (side, minute) => ({ type: 'goal', side, minute });
  assert.equal(sampleOf({ ...base, timeline: [goal('a', 10), goal('h', 60)] }).first, 'a');
  assert.equal(sampleOf({ ...base, timeline: [goal('a', 10), goal('h', 60)] }, true).first, 'h');
  assert.equal(sampleOf({ ...base, timeline: [goal('a', 10)] }).first, null);
});

test('the needed odd is the lowest one, to the cent, that counts as a good price', () => {
  for (const chance of [0.02, 0.17, 0.3333, 0.5, 0.643, 0.9, 0.97]) {
    const needed = goodFrom(chance);
    const cent = (needed * 100 - 1) / 100;
    assert.equal(worth(needed, chance, null).verdict, 'good', `${chance} at ${needed}`);
    assert.notEqual(worth(cent, chance, null)?.verdict, 'good', `${chance} at ${cent}`);
  }
  assert.equal(goodFrom(0.48), 2.12);
});
