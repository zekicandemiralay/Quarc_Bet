import test from 'node:test';
import assert from 'node:assert/strict';
import { METRICS, defaultLine, summarise, valueOf } from '../src/lib/lines.js';

const row = {
  ft: [88, 80], ht: [40, 42], periods: [[22, 18], [18, 24], [30, 15], [18, 23]],
  corners: [null, null], corners1: [null, null], cards: [null, null],
};
const metric = (sport, id) => METRICS[sport].find((m) => m.id === id);

test('team points in one quarter against a line', () => {
  const own = metric('basketball', 'ownPoints');
  assert.equal(valueOf(row, own, 'q1'), 22);
  assert.equal(valueOf(row, own, 'h2'), 48);
  const rows = [row, { ...row, periods: [[20, 25], [1, 1], [1, 1], [1, 1]] }, { ...row, periods: null }];
  const r = summarise(rows, own, 'q1', 20.5);
  assert.deepEqual([r.n, r.over, r.under, r.push], [2, 1, 1, 0]);
});

test('a whole-number line can be hit exactly', () => {
  const r = summarise([row], metric('basketball', 'totalPoints'), 'full', 168);
  assert.deepEqual([r.over, r.under, r.push], [0, 0, 1]);
});

test('matches without the number are left out, not counted as zero', () => {
  assert.equal(summarise([row], metric('football', 'totalCorners'), 'full', 9.5).n, 0);
});

test('football starts at the usual line, basketball in the middle of the values', () => {
  assert.equal(defaultLine([row], metric('football', 'totalGoals'), 'full'), 2.5);
  assert.equal(defaultLine([row], metric('basketball', 'ownPoints'), 'q1'), 22.5);
});
