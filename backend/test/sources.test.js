const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { freshDb, store, match } = require('./helpers');
const { initDb } = require('../src/db');
const iddaa = require('../src/sources/iddaa');
const espn = require('../src/sources/espn');
const stats = require('../src/core/stats');

test('a basketball row of iddaa history carries the quarters and the half', () => {
  const side = (n, rs, ps) => ({ n, rs, ps: ps.map((s, i) => ({ n: i + 1, s })) });
  const row = iddaa.parseRecentMatch(2, { t: 1790000000, mid: 5, l: { n: 'Süper Lig' }, h: side('A', 80, [20, 22, 18, 20]), a: side('B', 70, [15, 20, 17, 18]) });
  assert.deepEqual(row.periods, [[20, 15], [22, 20], [18, 17], [20, 18]]);
  assert.deepEqual([row.htH, row.htA], [42, 35]);
  assert.equal(iddaa.parseRecentMatch(2, { h: {}, a: {} }), null);
  const short = iddaa.parseRecentMatch(2, { t: 1790000000, h: side('A', 94, [14, 19, 27, 14]), a: side('B', 86, [18, 24, 12, 6]) });
  assert.deepEqual([short.hs, short.as, short.periods, short.htH], [94, 86, null, null]);
});

test('a bulletin entry keeps its bet types, lines and prices', () => {
  const event = iddaa.parseEvent({
    i: 1, bri: 2, sid: 1, hn: 'A', an: 'B', ci: 584, d: 1790000000, s: 0, bp: 0, mbc: 2,
    m: [{ t: 2, st: 101, sov: '2.5', mbc: 1, s: 1, o: [{ no: 1, odd: 1.8, wodd: 1.9, n: 'Üst' }] }],
  });
  assert.deepEqual(event.markets[0], { key: '2_101', sov: '2.5', mbc: 1, open: true, outcomes: [{ no: 1, name: 'Üst', odd: 1.8 }] });
});

test('the push feed sends only what changed, quarter by quarter', () => {
  const full = { id: 1, s: 17, t: 1, sid: 2, ht: { c: 40, qs: [{ n: 1, s: 20 }, { n: 2, s: 20 }] }, at: { c: 38, qs: [{ n: 1, s: 19 }, { n: 2, s: 19 }] } };
  const next = iddaa.mergeScore(full, { id: 1, t: 2, ht: { c: 43, qs: [{ n: 3, s: 3 }] } });
  const score = iddaa.parseScore(next);
  assert.equal(score.period, 'Q3');
  assert.deepEqual(score.home.q, [20, 20, 3]);
  assert.equal(score.home.score, 43);
  assert.deepEqual(score.away.q, [19, 19]);
});

test('an ESPN result gives half time, cards and the 90-minute score after extra time', () => {
  const detail = (clock, teamId, more) => ({ clock: { displayValue: clock }, team: { id: teamId }, ...more });
  const event = espn.parseEvent({
    id: '9', date: '2026-03-01T17:00Z',
    competitions: [{
      status: { type: { name: 'STATUS_FINAL_AET', state: 'post', completed: true }, period: 4 },
      competitors: [
        { homeAway: 'home', score: '2', team: { id: '1', displayName: 'Home' }, statistics: [{ name: 'wonCorners', displayValue: '7' }] },
        { homeAway: 'away', score: '1', team: { id: '2', displayName: 'Away' }, statistics: [{ name: 'wonCorners', displayValue: '3' }] },
      ],
      details: [
        detail("30'", '1', { scoringPlay: true }),
        detail("45'+2'", '2', { yellowCard: true }),
        detail("80'", '2', { scoringPlay: true }),
        detail("104'", '1', { scoringPlay: true }),
      ],
    }],
  }, 'uefa.champions');
  assert.deepEqual([event.hs, event.as, event.htH, event.htA], [1, 1, 1, 0]);
  assert.deepEqual([event.stats.ch, event.stats.ca, event.stats.yh, event.stats.ya], [7, 3, 0, 1]);
});

test('ESPN’s all-zero numbers for a match it does not track are not counts', () => {
  const zeros = ['wonCorners', 'totalShots', 'shotsOnTarget', 'foulsCommitted', 'possessionPct'].map((name) => ({ name, displayValue: '0' }));
  const side = (homeAway, id) => ({ homeAway, score: '1', team: { id, displayName: homeAway }, statistics: zeros });
  const event = espn.parseEvent({
    id: '10', date: '2026-10-01T17:00Z',
    competitions: [{
      status: { type: { name: 'STATUS_FULL_TIME', state: 'post', completed: true }, period: 2 },
      competitors: [side('home', '1'), side('away', '2')],
      details: [{ clock: { displayValue: "10'" }, team: { id: '1' }, yellowCard: true }],
    }],
  }, 'aut.1');
  assert.deepEqual([event.stats.ch, event.stats.ca, event.stats.shotsH, event.stats.possA], [null, null, null, null]);
  assert.deepEqual([event.stats.yh, event.stats.ya], [1, 0]);
});

test('such zeros stored earlier are taken out when the database is opened, real zeros stay', () => {
  const file = path.join(os.tmpdir(), `quarcbet-zeros-${process.pid}.db`);
  const none = { ch: 0, ca: 0, shotsH: 0, shotsA: 0, foulsH: 0, foulsA: 0, possH: 0, possA: 0, yh: 2, ya: 0 };
  const real = { ch: 0, ca: 6, shotsH: 3, shotsA: 12, foulsH: 9, foulsA: 11, possH: 31, possA: 69, yh: 1, ya: 1 };
  const first = initDb(file);
  const add = first.prepare("INSERT INTO matches (sport, start, home_id, away_id, status, stats, updated) VALUES (1, 1, 1, 2, 'finished', ?, 1)");
  for (const stats of [none, real]) add.run(JSON.stringify(stats));
  first.close();
  const again = initDb(file);
  const stored = again.prepare('SELECT stats FROM matches ORDER BY id').all().map((r) => JSON.parse(r.stats));
  again.close();
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(file + suffix, { force: true });
  assert.deepEqual(stored, [{ yh: 2, ya: 0 }, real]);
});

test('closing odds are read from the bookmaker, never from the in-play list', () => {
  const close = { over: { decimal: 1.9 }, under: { decimal: 1.95 }, total: { american: '2.5' }, draw: { decimal: 3.4 } };
  const item = (name) => ({ provider: { name }, close, homeTeamOdds: { close: { moneyLine: { decimal: 2.1 } } }, awayTeamOdds: { close: { moneyLine: { decimal: 3.2 } } } });
  assert.deepEqual(espn.parseOdds({ items: [item('X - Live Odds'), item('Book')] }),
    { provider: 'Book', home: 2.1, draw: 3.4, away: 3.2, line: 2.5, over: 1.9, under: 1.95 });
  assert.equal(espn.parseOdds({ items: [] }), null);
});

test('a match still to come is priced from the current odds, as it has no closing ones yet', () => {
  const current = { over: { decimal: 1.86 }, under: { decimal: 1.9 }, total: { american: '214.5' } };
  const items = [{ provider: { name: 'Book' }, current, homeTeamOdds: { current: { moneyLine: { decimal: 2.45 } } }, awayTeamOdds: { current: { moneyLine: { decimal: 1.57 } } } }];
  assert.equal(espn.parseOdds({ items }), null);
  assert.deepEqual(espn.parseOdds({ items }, { coming: true }),
    { provider: 'Book', home: 2.45, draw: null, away: 1.57, line: 214.5, over: 1.86, under: 1.9 });
});

test('before iddaa opens a match its picks come from the standard lines, without the trivial ones', () => {
  freshDb();
  for (let i = 0; i < 8; i += 1) {
    match('Alpha', `X${i}`, 40 - i, 3, 1, { htH: 1 });
    match('Beta', `Y${i}`, 30 - i, 2, 2, { htH: 1 });
  }
  const coming = store.matchById(store.upsertMatch({ sport: 1, start: Math.floor(Date.now() / 1000) + 3600, home: { name: 'Alpha' }, away: { name: 'Beta' }, status: 'scheduled' }));
  const picks = stats.highlightsFor(coming, [], { minRate: 0.75 });
  assert.ok(picks.some((p) => p.key === '2_101' && p.sov === '2.5' && p.name === 'Üst' && p.odd === null));
  assert.ok(picks.every((p) => p.key !== '2_92' && p.sov !== '0.5'));
  const priced = stats.highlightsFor(coming, [{ key: '2_101', sov: '2.5', outcomes: [{ name: 'Üst', odd: 1.5 }, { name: 'Alt', odd: 2.4 }] }], {});
  assert.deepEqual(priced.map((p) => [p.name, p.odd]), [['Üst', 1.5]]);
});

test("iddaa's spelling is shown for the Turkish league and where it only adds the accents", () => {
  freshDb();
  const goz = store.resolveTeam(1, { name: 'Goztepe', espnId: '10' });
  const bayern = store.resolveTeam(1, { name: 'Bayern Munich', espnId: '11' });
  store.preferName(goz.id, 'Göztepe');
  store.preferName(bayern.id, 'Bayern Münih');
  assert.equal(store.teamById(goz.id).name, 'Göztepe');
  assert.equal(store.teamById(bayern.id).name, 'Bayern Munich');
});
