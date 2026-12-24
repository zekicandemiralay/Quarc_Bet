// A bet said in plain words: what has to happen for it to win, in both of the app's languages.
// The settlement rules are in markets.js; words.test.js holds these sentences to them.
const { plain } = require('./names');

const cap = (text, locale) => text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
const say = (tr, en) => ({ tr: cap(tr, 'tr-TR'), en: cap(en, 'en-GB') });

/** Handicap added to the home side: "-1", "1.5" or the "1:0" form. */
const handicapOf = (sov) => {
  const [x, y] = String(sov).split(':').map(Number);
  return y === undefined ? x : x - y;
};
const lineOf = (sov) => Number(String(sov).split('|').pop());
const quarterOf = (sov) => Number(String(sov).split('|')[0]);

const YES = new Set(['var', 'evet']);
const NO = new Set(['yok', 'hayir']);
const yesNo = (word, yes, no) => (YES.has(word) ? yes : NO.has(word) ? no : null);

/**
 * "at least 3 goals" / "at most 2 goals". `tr` / `en` wrap the number phrase into a sentence; `none` is said
 * when "at most" comes to nought. A result exactly on a whole-number line is a refund, and is said so.
 */
function count(word, line, { tr, en, unit, none }) {
  if (!Number.isFinite(line) || (word !== 'ust' && word !== 'alt')) return null;
  const over = word === 'ust';
  const n = over ? Math.floor(line) + 1 : Math.ceil(line) - 1;
  const refund = Number.isInteger(line) ? say(` (tam ${line} olursa iade)`, ` (stake back on exactly ${line})`) : { tr: '', en: '' };
  const tail = { tr: refund.tr.toLocaleLowerCase('tr-TR'), en: refund.en.toLowerCase() };
  if (!over && n === 0 && none) return { tr: none[0] + tail.tr, en: none[1] + tail.en };
  return {
    tr: tr(`${over ? 'en az' : 'en fazla'} ${n} ${unit[0]}`) + tail.tr,
    en: en(`${over ? 'at least' : 'at most'} ${n} ${n === 1 ? unit[1].replace(/s$/, '') : unit[1]}`) + tail.en,
  };
}

const GOALS = ['gol', 'goals'];
const CORNERS = ['korner', 'corners'];
const POINTS = ['sayı', 'points'];
const CARDS = ['kart', 'cards'];

const totalGoals = (word, line) => count(word, line, { unit: GOALS, tr: (x) => `maçta ${x} olur`, en: (x) => `${x} in the match`, none: ['maçta gol olmaz', 'no goals in the match'] });
const firstHalfGoals = (word, line) => count(word, line, { unit: GOALS, tr: (x) => `ilk yarıda ${x} olur`, en: (x) => `${x} in the first half`, none: ['ilk yarıda gol olmaz', 'no goals in the first half'] });
const teamGoals = (team, word, line) => count(word, line, { unit: GOALS, tr: (x) => `${team} ${x} atar`, en: (x) => `${team} scores ${x}`, none: [`${team} gol atamaz`, `${team} does not score`] });
const totalPoints = (word, line) => count(word, line, { unit: POINTS, tr: (x) => `iki takım toplam ${x} atar`, en: (x) => `${x} scored by the two together` });

// ---- winning margins (handicap bets) ----

const MARGIN = {
  goals: {
    by: (t, n) => (n === 1 ? [`${t} kazanır`, `${t} wins`] : [`${t} en az ${n} farkla kazanır`, `${t} wins by ${n} or more`]),
    notBy: (t, n) => (n === 1 ? [`${t} kazanamaz`, `${t} does not win`] : [`${t} ${n} veya daha fazla farkla kazanamaz`, `${t} does not win by ${n} or more`]),
    exactly: (t, n) => [`${t} tam ${n} farkla kazanır`, `${t} wins by exactly ${n}`],
  },
  points: {
    by: (t, n) => (n === 1 ? [`${t} kazanır`, `${t} wins`] : [`${t} en az ${n} sayı farkla kazanır`, `${t} wins by ${n} points or more`]),
    notBy: (t, n) => (n === 1 ? [`${t} kazanamaz`, `${t} does not win`] : [`${t} ${n} sayı veya daha fazla farkla kazanamaz`, `${t} does not win by ${n} points or more`]),
    exactly: (t, n) => [`${t} tam ${n} sayı farkla kazanır`, `${t} wins by exactly ${n} points`],
  },
  corners: {
    by: (t, n) => (n === 1 ? [`${t} daha çok korner kullanır`, `${t} takes more corners`] : [`${t} rakibinden en az ${n} korner fazla kullanır`, `${t} takes ${n} or more corners more`]),
    notBy: (t, n) => (n === 1 ? [`${t} rakibinden çok korner kullanamaz`, `${t} does not take more corners`] : [`${t} rakibinden ${n} veya daha fazla korner fazla kullanamaz`, `${t} does not take ${n} or more corners more`]),
    exactly: (t, n) => [`${t} rakibinden tam ${n} korner fazla kullanır`, `${t} takes exactly ${n} corners more`],
  },
};

function handicap(word, sov, home, away, unit, [trWhen, enWhen] = ['', '']) {
  const h = handicapOf(sov);
  if (!Number.isFinite(h) || !['1', '0', '2'].includes(word)) return null;
  const m = MARGIN[unit];
  let pair;
  if (h === 0) pair = word === '0' ? (unit === 'corners' ? ['korner sayıları eşit olur', 'corners are level'] : ['berabere biter', 'it ends level']) : m.by(word === '1' ? home : away, 1);
  else {
    // With the home side behind on paper (h < 0) the bet is about its winning margin; otherwise about the away side's.
    const team = h < 0 ? home : away;
    const t = Math.abs(h);
    const ahead = h < 0 ? '1' : '2';
    pair = word === ahead ? m.by(team, Math.floor(t) + 1) : word === '0' ? m.exactly(team, t) : m.notBy(team, Math.ceil(t));
  }
  return say(trWhen + pair[0], enWhen + pair[1]);
}

// ---- the pieces several bets share ----

const result = (word, home, away) =>
  ({ 1: [`${home} kazanır`, `${home} wins`], 0: ['maç berabere biter', 'the match is drawn'], 2: [`${away} kazanır`, `${away} wins`] })[word] || null;
const firstHalf = (word, home, away) =>
  ({ 1: [`ilk yarıyı ${home} önde bitirir`, `${home} leads at half time`], 0: ['ilk yarı berabere biter', 'level at half time'], 2: [`ilk yarıyı ${away} önde bitirir`, `${away} leads at half time`] })[word] || null;
const bothScore = (word) => yesNo(word, ['iki takım da gol atar', 'both teams score'], ['en az bir takım gol atamaz', 'at least one team does not score']);
const join = (a, b) => (a && b ? say(`${a[0] ?? a.tr} ve ${b[0] ?? b.tr}`, `${a[1] ?? a.en} and ${b[1] ?? b.en}`) : null);
const of = (pair) => (pair ? say(pair[0], pair[1]) : null);
const sentence = (s) => (s ? say(s.tr, s.en) : null);
const split = (word) => word.split(' ve ');

/** "0-1 gol", "6+ gol", "< 150.5", "> 200.5". */
function range(word, [trUnit, enUnit], [trWhere, enWhere]) {
  let m = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/.exec(word);
  if (m) return say(`${trWhere} ${m[1]} ile ${m[2]} arası ${trUnit} olur`, `${m[1]} to ${m[2]} ${enUnit} ${enWhere}`);
  m = /^(\d+(?:\.\d+)?)\s*\+/.exec(word);
  const least = m && Math.ceil(Number(m[1]));
  if (m) return say(`${trWhere} en az ${least} ${trUnit} olur`, `${least} or more ${enUnit} ${enWhere}`);
  m = /^([<>])\s*(\d+(?:\.\d+)?)/.exec(word);
  if (!m) return null;
  return m[1] === '<'
    ? say(`${trWhere} ${trUnit} ${m[2]} altında kalır`, `under ${m[2]} ${enUnit} ${enWhere}`)
    : say(`${trWhere} ${trUnit} ${m[2]} üstüne çıkar`, `over ${m[2]} ${enUnit} ${enWhere}`);
}

const parity = (word, tr, en) => (word === 'tek' ? say(`${tr} tek sayı olur`, `${en} is odd`) : word === 'cift' ? say(`${tr} çift sayı olur`, `${en} is even`) : null);
function mostOf(word, home, away, [trThing, trVerb], enThing, enVerb, [trWhen, enWhen] = ['', '']) {
  const pair = { 1: [`${home} daha çok ${trThing} ${trVerb}`, `${home} ${enVerb} more ${enThing}`], 0: [`${trThing} sayıları eşit olur`, `${enThing} are level`], 2: [`${away} daha çok ${trThing} ${trVerb}`, `${away} ${enVerb} more ${enThing}`] }[word];
  return pair ? say(trWhen + pair[0], enWhen + pair[1]) : null;
}
const whichHalf = (word, tr, verb, en) =>
  word.startsWith('1') ? say(`${tr} ilk yarıda ${verb}`, `${en} in the first half`) : word.startsWith('2') ? say(`${tr} ikinci yarıda ${verb}`, `${en} in the second half`) : null;

const quarterWinner = (n, word, home, away) =>
  of({ 1: [`${n}. çeyreği ${home} kazanır`, `${home} wins quarter ${n}`], 0: [`${n}. çeyrek berabere biter`, `quarter ${n} is level`], 2: [`${n}. çeyreği ${away} kazanır`, `${away} wins quarter ${n}`] }[word]);
const quarterPoints = (n, word, line) => sentence(count(word, line, { unit: POINTS, tr: (x) => `${n}. çeyrekte toplam ${x} atılır`, en: (x) => `${x} in quarter ${n}` }));

// ---- one builder per bet type: (word, sov, home, away, outcome as written) ----

const S = {
  '1_1': (w, sov, h, a) => of(result(w, h, a)),
  '2_92': (w, sov, h, a) => of({ '1 ve 0': [`${h} kaybetmez`, `${h} does not lose`], '1 ve 2': ['maç berabere bitmez', 'no draw'], '0 ve 2': [`${a} kaybetmez`, `${a} does not lose`] }[w]),
  '2_100': (w, sov, h, a) => handicap(w, sov, h, a, 'goals'),
  '2_7': (w, sov, h, a) => { const [r, o] = split(w); return join(result(r, h, a), totalGoals(o, lineOf(sov))); },
  '2_698': (w, sov, h, a) => { const [r, o] = split(w); return join(result(r, h, a), bothScore(o)); },
  '2_101': (w, sov) => sentence(totalGoals(w, lineOf(sov))),
  '2_89': (w) => of(bothScore(w)),
  '2_700': (w, sov) => { const [o, b] = split(w); return join(totalGoals(o, lineOf(sov)), bothScore(b)); },
  '2_4': (w) => range(w, GOALS, ['maçta', 'in the match']),
  '2_91': (w) => parity(w, 'toplam gol', 'the number of goals'),
  '2_87': (w, sov, h, a) => of(w === '1' ? [`ilk golü ${h} atar`, `${h} scores first`] : w === '2' ? [`ilk golü ${a} atar`, `${a} scores first`] : ['maçta gol olmaz', 'no goal is scored']),
  '2_603': (w, sov, h) => sentence(teamGoals(h, w, lineOf(sov))),
  '2_604': (w, sov, h, a) => sentence(teamGoals(a, w, lineOf(sov))),
  '2_88': (w, sov, h, a) => of(firstHalf(w, h, a)),
  '2_36': (w, sov, h, a) => of({ 1: [`ikinci yarıda ${h} daha çok gol atar`, `${h} wins the second half`], 0: ['ikinci yarı berabere geçer', 'the second half is level'], 2: [`ikinci yarıda ${a} daha çok gol atar`, `${a} wins the second half`] }[w]),
  '2_77': (w, sov, h, a) => of({ '1 ve 0': [`${h} ilk yarıyı geride bitirmez`, `${h} is not behind at half time`], '1 ve 2': ['ilk yarı berabere bitmez', 'not level at half time'], '0 ve 2': [`${a} ilk yarıyı geride bitirmez`, `${a} is not behind at half time`] }[w]),
  '2_60': (w, sov) => sentence(firstHalfGoals(w, lineOf(sov))),
  '2_720': (w) => of(yesNo(w, ['ilk yarıda iki takım da gol atar', 'both teams score in the first half'], ['ilk yarıda en az bir takım gol atamaz', 'at least one team does not score in the first half'])),
  '2_821': (w) => of(yesNo(w, ['ikinci yarıda iki takım da gol atar', 'both teams score in the second half'], ['ikinci yarıda en az bir takım gol atamaz', 'at least one team does not score in the second half'])),
  '2_866': (w) => {
    const [x, y] = w.split('/').map((p) => p.trim());
    const one = yesNo(x, ['ilk yarıda iki takım da gol atar', 'both score in the first half'], ['ilk yarıda ikisi birden gol atmaz', 'not both score in the first half']);
    const two = yesNo(y, ['ikinci yarıda ikisi de atar', 'both score in the second'], ['ikinci yarıda ikisi birden atmaz', 'not both in the second']);
    return join(one, two);
  },
  '2_719': (w) => parity(w, 'ilk yarıdaki gol sayısı', 'the number of first-half goals'),
  '2_699': (w, sov, h, a) => { const [r, o] = split(w); return join(firstHalf(r, h, a), yesNo(o, ['ilk yarıda iki takım da gol atar', 'both teams score in that half'], ['ilk yarıda en az biri gol atamaz', 'at least one of them does not score in it'])); },
  '2_724': (w, sov, h, a) => { const [r, o] = split(w); return join(firstHalf(r, h, a), firstHalfGoals(o, lineOf(sov))); },
  '2_90': (w, sov, h, a) => {
    const [x, y] = w.split('/').map((p) => p.trim());
    const one = firstHalf(x, h, a);
    const two = result(y, h, a);
    return one && two ? say(`${one[0]}, ${two[0]}`, `${one[1]}, and ${two[1]} in the end`) : null;
  },
  '2_6': (w) => (w === 'esit' ? say('iki yarıda eşit sayıda gol olur', 'both halves have the same number of goals') : whichHalf(w, 'daha çok gol', 'olur', 'more goals come')),
  '2_729': (w) => of(yesNo(w, ['iki yarıda da en fazla 1 gol olur', 'neither half has more than 1 goal'], ['yarılardan en az birinde 2 veya daha fazla gol olur', 'at least one half has 2 or more goals'])),
  '2_730': (w) => of(yesNo(w, ['iki yarıda da en az 2 gol olur', 'both halves have at least 2 goals'], ['yarılardan en az birinde en fazla 1 gol olur', 'at least one half has 1 goal or none'])),
  '2_722': (w, sov, h) => sentence(count(w, lineOf(sov), { unit: GOALS, tr: (x) => `${h} ilk yarıda ${x} atar`, en: (x) => `${h} scores ${x} in the first half`, none: [`${h} ilk yarıda gol atamaz`, `${h} does not score in the first half`] })),
  '2_723': (w, sov, h, a) => sentence(count(w, lineOf(sov), { unit: GOALS, tr: (x) => `${a} ilk yarıda ${x} atar`, en: (x) => `${a} scores ${x} in the first half`, none: [`${a} ilk yarıda gol atamaz`, `${a} does not score in the first half`] })),
  '2_84': (w, sov, h) => (w === 'esit' ? say(`${h} iki yarıda eşit sayıda gol atar`, `${h} scores the same in both halves`) : whichHalf(w, `${h} daha çok golü`, 'atar', `${h} scores more`)),
  '2_85': (w, sov, h, a) => (w === 'esit' ? say(`${a} iki yarıda eşit sayıda gol atar`, `${a} scores the same in both halves`) : whichHalf(w, `${a} daha çok golü`, 'atar', `${a} scores more`)),
  '2_861': (w, sov, h) => of(yesNo(w, [`${h} iki yarıda da gol atar`, `${h} scores in both halves`], [`${h} iki yarının en az birinde gol atamaz`, `${h} fails to score in one half or both`])),
  '2_862': (w, sov, h, a) => of(yesNo(w, [`${a} iki yarıda da gol atar`, `${a} scores in both halves`], [`${a} iki yarının en az birinde gol atamaz`, `${a} fails to score in one half or both`])),

  '2_48': (w, sov) => sentence(count(w, lineOf(sov), { unit: CORNERS, tr: (x) => `maçta ${x} olur`, en: (x) => `${x} in the match` })),
  '2_49': (w, sov) => sentence(count(w, lineOf(sov), { unit: CORNERS, tr: (x) => `ilk yarıda ${x} olur`, en: (x) => `${x} in the first half`, none: ['ilk yarıda korner olmaz', 'no corners in the first half'] })),
  '2_52': (w, sov, h, a) => mostOf(w, h, a, ['korner', 'kullanır'], 'corners', 'takes'),
  '2_53': (w, sov, h, a) => mostOf(w, h, a, ['korner', 'kullanır'], 'corners', 'takes', ['ilk yarıda ', 'first half: ']),
  '2_67': (w) => range(w, CORNERS, ['maçta', 'in the match']),
  '2_68': (w) => range(w, CORNERS, ['ilk yarıda', 'in the first half']),
  '2_737': (w) => parity(w, 'toplam korner', 'the number of corners'),
  '2_863': (w, sov, h, a) => handicap(w, sov, h, a, 'corners'),
  '2_864': (w, sov, h, a) => handicap(w, sov, h, a, 'corners', ['ilk yarıda ', 'first half: ']),
  '2_822': (w, sov, h) => sentence(count(w, lineOf(sov), { unit: CORNERS, tr: (x) => `${h} ${x} kullanır`, en: (x) => `${h} takes ${x}`, none: [`${h} korner kullanamaz`, `${h} takes no corner`] })),
  '2_823': (w, sov, h, a) => sentence(count(w, lineOf(sov), { unit: CORNERS, tr: (x) => `${a} ${x} kullanır`, en: (x) => `${a} takes ${x}`, none: [`${a} korner kullanamaz`, `${a} takes no corner`] })),

  '2_658': (w, sov) => sentence(count(w, lineOf(sov), { unit: CARDS, tr: (x) => `maçta ${x} çıkar (kırmızı 2 sayılır)`, en: (x) => `${x} in the match (a red counts 2)` })),
  '2_865': (w, sov) => sentence(count(w, lineOf(sov), { unit: CARDS, tr: (x) => `ilk yarıda ${x} çıkar (kırmızı 2 sayılır)`, en: (x) => `${x} in the first half (a red counts 2)`, none: ['ilk yarıda kart çıkmaz', 'no card in the first half'] })),
  '2_824': (w, sov, h, a) => mostOf(w, h, a, ['kart', 'görür'], 'cards', 'gets'),
  '2_17': (w) => of(yesNo(w, ['maçta kırmızı kart çıkar', 'there is a red card'], ['maçta kırmızı kart çıkmaz', 'there is no red card'])),

  '1_2': (w, sov, h, a) => of({ 1: [`${h} kazanır (uzatma dahil)`, `${h} wins (overtime included)`], 2: [`${a} kazanır (uzatma dahil)`, `${a} wins (overtime included)`] }[w]),
  '2_113': (w, sov, h, a) => handicap(w, sov, h, a, 'points'),
  '2_105': (w, sov, h, a) => {
    const m = /^(ev|dep)\S*\s+(.*)$/.exec(w);
    if (!m) return null;
    const team = m[1] === 'ev' ? h : a;
    const band = /^(\d+)\s*-\s*(\d+)/.exec(m[2]);
    if (band) return say(`${team} ${band[1]} ile ${band[2]} sayı farkla kazanır`, `${team} wins by ${band[1]} to ${band[2]} points`);
    const open = /^(\d+)\s*\+/.exec(m[2]);
    return open ? of(MARGIN.points.by(team, Number(open[1]))) : null;
  },
  '2_104': (w) => of(yesNo(w, ['maç uzatmaya gider', 'the game goes to overtime'], ['maç uzatmaya gitmez', 'no overtime'])),
  '2_114': (w, sov) => sentence(totalPoints(w, lineOf(sov))),
  '2_622': (w, sov, h, a) => { const [r, o] = split(w); return join(result(r, h, a), totalPoints(o, lineOf(sov))); },
  '2_769': (w) => range(w, POINTS, ['normal sürede toplam', 'in regulation']),
  '2_619': (w, sov, h) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${h} ${x} atar`, en: (x) => `${h} scores ${x}` })),
  '2_620': (w, sov, h, a) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${a} ${x} atar`, en: (x) => `${a} scores ${x}` })),
  '2_621': (w, sov, h, a) => of(firstHalf(w, h, a)),
  '2_115': (w, sov, h, a) => handicap(w, sov, h, a, 'points', ['ilk yarıda ', 'first half: ']),
  '2_116': (w, sov) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `ilk yarıda toplam ${x} atılır`, en: (x) => `${x} in the first half` })),
  '2_746': (w, sov, h) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${h} ilk yarıda ${x} atar`, en: (x) => `${h} scores ${x} in the first half` })),
  '2_747': (w, sov, h, a) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${a} ilk yarıda ${x} atar`, en: (x) => `${a} scores ${x} in the first half` })),
  '2_776': (w, sov, h, a) => quarterWinner(quarterOf(sov), w, h, a),
  '2_777': (w, sov) => quarterPoints(quarterOf(sov), w, lineOf(sov)),
  '2_107': (w) =>
    w === 'esit' ? say('en yüksek skor birden fazla çeyrekte olur', 'two or more quarters share the highest score')
      : /^[1-4]/.test(w) ? say(`en çok sayı ${w[0]}. çeyrekte atılır`, `quarter ${w[0]} is the highest scoring`) : null,
  '2_869': (w, sov) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `en çok sayı atılan çeyrekte ${x} atılır`, en: (x) => `${x} in the highest scoring quarter` })),
  '2_870': (w, sov) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `en az sayı atılan çeyrekte ${x} atılır`, en: (x) => `${x} in the lowest scoring quarter` })),
  '2_867': (w, sov, h) => of(yesNo(w, [`${h} dört çeyreği de kazanır`, `${h} wins all four quarters`], [`${h} dört çeyreğin hepsini kazanamaz`, `${h} does not win all four quarters`])),
  '2_868': (w, sov, h, a) => of(yesNo(w, [`${a} dört çeyreği de kazanır`, `${a} wins all four quarters`], [`${a} dört çeyreğin hepsini kazanamaz`, `${a} does not win all four quarters`])),
  x_tqh: (w, sov, h) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${h} ${quarterOf(sov)}. çeyrekte ${x} atar`, en: (x) => `${h} scores ${x} in quarter ${quarterOf(sov)}` })),
  x_tqa: (w, sov, h, a) => sentence(count(w, lineOf(sov), { unit: POINTS, tr: (x) => `${a} ${quarterOf(sov)}. çeyrekte ${x} atar`, en: (x) => `${a} scores ${x} in quarter ${quarterOf(sov)}` })),
};
S['2_880'] = S['2_90'];
S['2_111'] = S['2_90'];
[['2_739', 1], ['2_755', 2], ['2_756', 3], ['2_757', 4]].forEach(([k, n]) => { S[k] = (w, sov, h, a) => quarterWinner(n, w, h, a); });
[['2_749', 1], ['2_758', 2], ['2_759', 3], ['2_760', 4]].forEach(([k, n]) => { S[k] = (w, sov) => quarterPoints(n, w, lineOf(sov)); });

/** { tr, en } for one outcome of a bet between `home` and `away`, or null when it cannot be said. */
function describe(key, sov, outcomeName, home, away) {
  return S[key]?.(plain(outcomeName).trim(), sov, home, away) || null;
}

module.exports = { describe };
