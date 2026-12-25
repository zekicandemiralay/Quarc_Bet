// The European bookmakers' file: how it is read, which of our matches a row is about, and how seldom it is asked for.
// The team names are the two sources' own; the prices are made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, getDb, store, match, DAY } = require('./helpers');
const { setMeta, getMeta } = require('../src/db');
const { parseFixtures } = require('../src/sources/footballdata');
const books = require('../src/jobs/books');
const query = require('../src/core/query');

const HEAD = 'Div,Date,Time,HomeTeam,AwayTeam,B365H,B365D,B365A,PSH,PSD,PSA,AvgH,AvgD,AvgA,B365>2.5,B365<2.5,P>2.5,P<2.5';
const line = (div, date, home, away, prices = '2.1,3.4,3.2,2.15,3.45,3.3,2.08,3.35,3.15,1.8,2.0,1.83,2.05') =>
  `${div},${date},15:00,${home},${away},${prices}`;
const dmy = (seconds) => {
  const d = new Date(seconds * 1000);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
};

test('the file is read by its column names; other divisions and missing prices are left out', () => {
  const text = `\uFEFF${HEAD}\r\n${line('E0', '26/12/2026', 'Arsenal', 'Chelsea', '2.1,3.4,3.2,,,,2.08,3.35,3.15,1.8,2.0,,')}\r\n${
    line('E1', '26/12/2026', 'Leicester', 'Derby')}\r\n,,,,,,,,,,,,,,,,,,\r\n`;
  const { columns, rows } = parseFixtures(text);
  assert.equal(columns[0], 'Div');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].comp, 'eng.1');
  assert.equal(rows[0].day, Date.UTC(2026, 11, 26, 12) / 1000);
  assert.deepEqual(rows[0].books, [
    { id: 'B365', name: 'Bet365', home: 2.1, draw: 3.4, away: 3.2, over: 1.8, under: 2 },
    { id: 'Avg', name: 'average', home: 2.08, draw: 3.35, away: 3.15 },
  ]);
  assert.throws(() => parseFixtures('<html>blocked</html>'), /not a fixtures file/);
});

test('rows find our matches under the short names, and no other match', async () => {
  freshDb();
  const start = Math.floor(Date.now() / 1000) + 2 * DAY;
  const add = (compCode, home, away) => match(home, away, 0, null, null, { match: { status: 'scheduled', start, compCode } });
  const forest = add('eng.1', 'Nottingham Forest', 'Manchester City');
  const lisbon = add('por.1', 'Sporting CP', 'Braga');
  const dundee = add('sco.1', 'Dundee', 'Heart of Midlothian');
  const united = add('sco.1', 'Dundee United', 'Rangers');
  const file = parseFixtures([
    HEAD,
    line('E0', dmy(start), "Nott'm Forest", 'Man City'),
    line('P1', dmy(start), 'Sp Lisbon', 'Sp Braga'),
    line('SC0', dmy(start), 'Dundee', 'Hearts'),
    line('SC0', dmy(start), 'Dundee United', 'Rangers'),
    line('E0', dmy(start), 'Liverpool', 'Everton'),
    line('E0', dmy(start + 7 * DAY), "Nott'm Forest", 'Man City'),
  ].join('\n'));
  await books.refresh({ fetch: async () => file });
  const found = getDb().prepare('SELECT match_id FROM book_odds ORDER BY match_id').all().map((r) => r.match_id);
  assert.deepEqual(found, [forest, lisbon, dundee, united].sort((a, b) => a - b));
  assert.deepEqual(books.status().unmatched.length, 2, 'a match we do not have, and the same pair a week later');
  assert.equal(query.detail(dundee).books.list[0].name, 'Pinnacle');
});

test('the chosen bookmaker judges what it has, DraftKings the rest', async () => {
  freshDb();
  const start = Math.floor(Date.now() / 1000) + 2 * DAY;
  const id = match('Dundee', 'Celtic', 0, null, null, { match: { status: 'scheduled', start, compCode: 'sco.1' } });
  const dk = { provider: 'DraftKings', home: 6, draw: 4.5, away: 1.4, line: 2.5, over: 1.6, under: 2.2, more: { '2_89': { var: 1.9, yok: 1.8 } } };
  getDb().prepare('UPDATE matches SET market_odds = ? WHERE id = ?').run(JSON.stringify(dk), id);
  const rows = parseFixtures(`${HEAD}\n${line('SC0', dmy(start), 'Dundee', 'Celtic', '7,5,1.35,,,,,,,1.7,2.1,,')}`);
  await books.refresh({ fetch: async () => rows });
  const stored = store.matchById(id);
  const seen = (judge, key, sov, name) => query.compared(query.sourcesOf(stored, judge), key, sov, name);
  assert.equal(seen('', '1_1', null, '1').foreign, 6);
  assert.equal(seen('B365', '1_1', null, '1').foreign, 7);
  assert.equal(seen('bet365', '1_1', null, '1').by, 'Bet365', 'the name will do as well as the id');
  assert.equal(seen('B365', '2_101', '2.5', 'Üst').foreign, 1.7);
  assert.equal(seen('B365', '2_89', null, 'Var').by, 'DraftKings', 'a bet the European file does not carry');
  assert.equal(seen('NOPE', '1_1', null, '1').by, 'DraftKings');
  assert.equal(seen('B365', '2_101', '4.5', 'Üst').goodFrom, null, 'no price for that line, so no needed odd');
  assert.equal(query.summary(stored, 'B365').foreign.provider, 'Bet365');
  assert.equal(query.summary(stored).foreign.provider, 'DraftKings');
  assert.deepEqual(query.detail(id, { judge: 'B365' }).judges.map((j) => j.id), ['B365'], 'only those that priced something');
});

test('asked after Tuesday and Friday evenings, never more than twice in a week, also across restarts', async () => {
  freshDb();
  const at = (d, h) => Date.UTC(2026, 11, d, h) / 1000;
  let asked = 0;
  const fetch = async () => {
    asked += 1;
    return { columns: [], rows: [] };
  };
  // Every hour for three weeks, from Thursday 24 December 2026.
  const times = [];
  for (let now = at(24, 10); now < at(24, 10) + 21 * DAY; now += 3600) {
    const before = asked;
    await books.refresh({ now, fetch });
    if (asked > before) times.push(now);
  }
  // At once when there is nothing yet, then Fridays and Tuesdays; the Tuesday the cap closes is skipped, not moved.
  const january = (d) => Date.UTC(2027, 0, d, 20) / 1000;
  assert.deepEqual(times, [at(24, 10), at(25, 20), january(1), january(5), january(8), january(12)]);
  for (const t of times) assert.ok(times.filter((x) => x >= t && x < t + 7 * DAY).length <= 2);
  assert.equal(books.lastSlot(at(24, 10)), at(22, 20));
  assert.equal(books.lastSlot(at(25, 19)), at(22, 20));
  assert.equal(books.lastSlot(at(25, 20)), at(25, 20));
});

test('a refused request counts, one that never left does not, and neither is repeated within hours', async () => {
  freshDb();
  const now = Date.UTC(2026, 11, 26, 10) / 1000;
  const refused = async () => {
    throw Object.assign(new Error('HTTP 403'), { status: 403 });
  };
  const unreachable = async () => {
    throw new Error('fetch failed');
  };
  await assert.rejects(books.refresh({ now, fetch: unreachable }), /fetch failed/);
  assert.deepEqual(getMeta('books:asked', []), []);
  await books.refresh({ now: now + 3600, fetch: refused });
  await assert.rejects(books.refresh({ now: now + 7 * 3600, fetch: refused }), /403/);
  assert.equal(getMeta('books:asked').length, 1);
  setMeta('books:failed', 0);
  await assert.rejects(books.refresh({ now: now + 8 * 3600, fetch: refused }), /403/);
  setMeta('books:failed', 0);
  await books.refresh({ now: now + 9 * 3600, fetch: refused });
  assert.equal(getMeta('books:asked').length, 2, 'the third is not sent');
});
