const test = require('node:test');
const assert = require('node:assert');
const { MARKETS, evaluate, foreignChance, ownChance, worth } = require('../src/core/markets');
const { describe } = require('../src/core/words');

const tr = (key, sov, outcome) => describe(key, sov, outcome, 'Ev', 'Dep').tr;

test('the handicap that was hard to read', () => {
  assert.strictEqual(describe('2_100', '-4', '2', 'Beşiktaş', 'Eskişehirspor').tr, 'Beşiktaş 4 veya daha fazla farkla kazanamaz');
  assert.strictEqual(describe('2_100', '-4', '2', 'Beşiktaş', 'Eskişehirspor').en, 'Beşiktaş does not win by 4 or more');
});

/** Reads a margin sentence back into a rule on the score, so that it can be held against the settlement. */
function ruleOf(sentence) {
  const patterns = [
    [/^(Ev|Dep) kazanır$/, (d) => d >= 1],
    [/^(Ev|Dep) en az (\d+) farkla kazanır$/, (d, n) => d >= n],
    [/^(Ev|Dep) kazanamaz$/, (d) => d < 1],
    [/^(Ev|Dep) (\d+) veya daha fazla farkla kazanamaz$/, (d, n) => d < n],
    [/^(Ev|Dep) tam (\d+) farkla kazanır$/, (d, n) => d === n],
    [/^Berabere biter$/, (d) => d === 0],
  ];
  for (const [pattern, rule] of patterns) {
    const m = pattern.exec(sentence);
    if (m) return (h, a) => rule(m[1] === 'Dep' ? a - h : h - a, Number(m[2]));
  }
  throw new Error(`not understood: ${sentence}`);
}

test('handicap sentences say what the settlement decides', () => {
  for (const sov of ['-4', '-1', '0', '1', '3', '-4.5', '-0.5', '1.5', '0:2', '1:0']) {
    for (const outcome of ['1', '0', '2']) {
      // Nobody can be exactly half a goal ahead.
      if (outcome === '0' && sov.includes('.')) continue;
      const rule = ruleOf(tr('2_100', sov, outcome));
      for (let h = 0; h <= 9; h += 1) for (let a = 0; a <= 9; a += 1) {
        assert.strictEqual(rule(h, a), evaluate('2_100', sov, outcome, { h, a }), `${sov} ${outcome} at ${h}-${a}: ${tr('2_100', sov, outcome)}`);
      }
    }
  }
});

test('over and under sentences say what the settlement decides', () => {
  for (const sov of ['0.5', '1.5', '2.5', '3', '5.5']) {
    for (const outcome of ['Alt', 'Üst']) {
      const sentence = tr('2_101', sov, outcome);
      const m = /(en az|en fazla) (\d+) gol/.exec(sentence);
      const rule = !m ? (t) => t === 0 : m[1] === 'en az' ? (t) => t >= Number(m[2]) : (t) => t <= Number(m[2]);
      for (let t = 0; t <= 9; t += 1) {
        const settled = evaluate('2_101', sov, outcome, { h: t, a: 0 });
        if (settled === null) assert.match(sentence, /iade/, `${sov}: a refund is mentioned`);
        else assert.strictEqual(rule(t), settled, `${sov} ${outcome} at ${t} goals: ${sentence}`);
      }
    }
  }
});

test('every bet type the app judges can be said in words', () => {
  const outcomes = ['1', '0', '2', 'Alt', 'Üst', 'Var', 'Yok', 'Tek', 'Çift', 'Eşit', '1.', '2.', '1 ve 0', '1 ve 2', '0 ve 2', '1 ve Alt', 'Alt ve Var', '1 ve Var', '1/2', 'Var / Yok', '0-1 gol', '6+ gol', '< 150.5', 'Ev 11+', 'Dep 1-5'];
  for (const key of Object.keys(MARKETS)) {
    const sovs = ['2.5', '-1', '1', '1|20.5'];
    const said = outcomes.flatMap((o) => sovs.map((s) => describe(key, s, o, 'Ev', 'Dep'))).filter(Boolean);
    assert.ok(said.length, `${key} has no words`);
    for (const s of said) {
      assert.doesNotMatch(`${s.tr} ${s.en}`, /undefined|NaN|null|\[object/, key);
    }
  }
});

test('the less regular sentences', () => {
  assert.strictEqual(tr('2_769', null, '250.5+'), 'Normal sürede toplam en az 251 sayı olur');
  assert.strictEqual(tr('2_769', null, '< 150.5'), 'Normal sürede toplam sayı 150.5 altında kalır');
  assert.strictEqual(tr('2_6', null, '1.'), 'Daha çok gol ilk yarıda olur');
  assert.strictEqual(tr('2_53', null, '0'), 'İlk yarıda korner sayıları eşit olur');
  assert.strictEqual(tr('2_658', '5.5', 'Üst'), 'Maçta en az 6 kart çıkar (kırmızı 2 sayılır)');
});

test('a price is weighed against prices, not against past counts', () => {
  const offer = [{ name: '1', odd: 1.87 }, { name: '0', odd: 4.45 }, { name: '2', odd: 1.94 }];
  const chance = ownChance('2_100', offer, '2');
  assert.ok(Math.abs(chance - 0.404) < 0.002, String(chance));
  assert.deepStrictEqual({ ...worth(1.94, null, chance), chance: 0, needed: 0 }, { verdict: 'bad', chance: 0, from: 'iddaa', needed: 0, per100: -22 });
  // A side iddaa takes no bets on leaves the others unweighable.
  assert.strictEqual(ownChance('1_1', [{ name: '1', odd: 1 }, { name: '0', odd: 13.4 }, { name: '2', odd: 17.6 }], '0'), null);
  assert.strictEqual(worth(13.4, null, null).verdict, 'unknown');
  assert.strictEqual(worth(1, 0.9, 0.9), null);
  // Two of a double chance's three come true at once.
  const double = ownChance('2_92', [{ name: '1 ve 0', odd: 1.2 }, { name: '1 ve 2', odd: 1.25 }, { name: '0 ve 2', odd: 2 }], '1 ve 0');
  assert.ok(double > 0.77 && double < 0.8, String(double));
});

test('the foreign bookmaker decides where it has the bet', () => {
  const foreign = { home: 2, draw: 3.6, away: 3.6, over: 1.9, under: 1.9, line: 2.5 };
  assert.ok(Math.abs(foreignChance(foreign, '1_1', null, '1') - 0.4737) < 0.001);
  assert.ok(Math.abs(foreignChance(foreign, '2_101', '2.5', 'Üst') - 0.5) < 1e-9);
  assert.strictEqual(foreignChance(foreign, '2_101', '3.5', 'Üst'), null);
  assert.strictEqual(foreignChance(foreign, '2_100', '-1', '1'), null);
  const paysWell = worth(2.3, foreignChance(foreign, '1_1', null, '1'), 0.4);
  assert.strictEqual(paysWell.verdict, 'good');
  assert.strictEqual(paysWell.from, 'foreign');
});
