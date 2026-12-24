// The foreign bookmaker's other bet types (DraftKings through ESPN). The entries do not say which side they price,
// so these hold the reading of them: the figures are real ones for Celtic - Motherwell.
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseProps } = require('../src/sources/espn');
const { foreignPrice, foreignChance } = require('../src/core/markets');

const HOME = '256';
const AWAY = '266';
const item = (type, price, { team, line } = {}) => ({
  type: { id: String(type) },
  ...(team && { team: { $ref: `http://x/seasons/2026/teams/${team}?lang=en` } }),
  current: { over: { decimal: price }, ...(line !== undefined && { target: { value: line } }) },
});
/** All the overs of one side, then all its unders, as ESPN lists them. */
const lines = (type, team, rows) => [0, 1].flatMap((side) => rows.map((r) => item(type, r[side + 1], { team, line: r[0] })));

const celtic = lines(253, HOME, [[1.5, 1.17, 4.01], [2.5, 1.6, 2.09], [3.5, 2.54, 1.41], [0.5, 1.01, 9.9]]);
const motherwell = lines(253, AWAY, [[1.5, 3.9, 1.18], [0.5, 1.62, 2.07]]);

test('team totals are read over first, on every line', () => {
  const more = parseProps([...celtic, ...motherwell], HOME);
  assert.deepEqual(more['2_603|3.5'], { ust: 2.54, alt: 1.41 });
  assert.deepEqual(more['2_604|0.5'], { ust: 1.62, alt: 2.07 });
  assert.equal(foreignPrice({ more }, '2_603', '3.5', 'Alt'), 1.41);
  assert.ok(Math.abs(foreignChance({ more }, '2_603', '3.5', 'Alt') - 0.643) < 0.001);
  assert.equal(foreignPrice({ more }, '2_603', '4.5', 'Alt'), null, 'another line is another bet');
});

test('a side whose prices move the wrong way is left out, and a lone line needs another side to vouch for it', () => {
  const swapped = lines(253, AWAY, [[0.5, 2.07, 1.62], [1.5, 1.18, 3.9]]);
  const corners = [item(260, 1.8, { team: HOME, line: 4.5 }), item(260, 1.95, { team: HOME, line: 4.5 })];
  assert.deepEqual(parseProps(swapped, HOME), {});
  assert.deepEqual(parseProps(corners, HOME), {}, 'nothing shows which of the two is the over');
  assert.deepEqual(parseProps([...celtic, ...corners], HOME)['2_822|4.5'], { ust: 1.8, alt: 1.95 });
  assert.equal(parseProps([...celtic, ...swapped, ...corners], HOME)['2_822|4.5'], undefined);
});

test('results and yes / no bets: first-half result by team, both-score "yes" first', () => {
  const items = [item(73, 6.5, { team: AWAY }), item(73, 3.3), item(73, 1.5, { team: HOME }), item(261, 3.7), item(261, 1.15), item(154, 1.83), item(154, 1.86)];
  const more = parseProps(items, HOME);
  assert.deepEqual(more, { '2_88': { 1: 1.5, 0: 3.3, 2: 6.5 }, '2_720': { var: 3.7, yok: 1.15 } });
  assert.equal(foreignPrice({ more }, '2_88', null, '0'), 3.3);
  assert.equal(foreignPrice({ more }, '2_77', null, '1 ve 0'), 1.03, 'worked out from the first-half result');
  assert.equal(foreignPrice({ more }, '2_720', null, 'Yok'), 1.15);
});

test('basketball: overtime by its price, a first-half handicap by its team, no unlabelled over/under', () => {
  const nba = (type, price, extra = {}) => ({ type: { id: String(type) }, odds: { decimal: { value: String(price) } }, ...extra });
  const side = (team, line) => ({ team: { $ref: `http://x/teams/${team}` }, current: { target: { value: line } } });
  const more = parseProps([nba(153, 1.04), nba(153, 11), nba(74, 1.9, side(HOME, -1.5)), nba(74, 1.87, side(AWAY, 1.5)), nba(98, 1.84, side(HOME, 104.5)), nba(98, 1.98, side(HOME, 104.5))], HOME);
  assert.deepEqual(more, { '2_104': { evet: 11, hayir: 1.04 }, '2_115|-1.5': { 1: 1.9, 2: 1.87 } });
  assert.equal(foreignPrice({ more }, '2_104', null, 'Hayır'), 1.04);
});
