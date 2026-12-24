const test = require('node:test');
const assert = require('node:assert/strict');
const { freshDb, store, match } = require('./helpers');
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

test('closing odds are read from the bookmaker, never from the in-play list', () => {
  const close = { over: { decimal: 1.9 }, under: { decimal: 1.95 }, total: { american: '2.5' }, draw: { decimal: 3.4 } };
  const item = (name) => ({ provider: { name }, close, homeTeamOdds: { close: { moneyLine: { decimal: 2.1 } } }, awayTeamOdds: { close: { moneyLine: { decimal: 3.2 } } } });
  assert.deepEqual(espn.parseOdds({ items: [item('X - Live Odds'), item('Book')] }),
    { provider: 'Book', home: 2.1, draw: 3.4, away: 3.2, line: 2.5, over: 1.9, under: 1.95 });
  assert.equal(espn.parseOdds({ items: [] }), null);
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
