// Team names differ between the sources ("Bayern Münih" / "Bayern Munich", "Beşiktaş" / "Besiktas").

// Words that only say "this is a sports club".
const NOISE = new Set([
  'fc', 'cf', 'sc', 'sk', 'ac', 'as', 'afc', 'cfc', 'cd', 'ud', 'sd', 'rc', 'rcd', 'ssc', 'ss', 'us', 'ogc', 'losc',
  'fk', 'bk', 'sv', 'vfb', 'vfl', 'tsg', 'fsv', 'spvgg', 'club', 'calcio', 'kulubu', 'de',
]);

// Known different spellings, after normalising. Others are learned when a match links the two names.
const SAME = {
  'bayern munih': 'bayern munich',
  inter: 'internazionale',
  'inter milan': 'internazionale',
  psg: 'paris saint germain',
  'paris st germain': 'paris saint germain',
  'paris sg': 'paris saint germain',
  marsilya: 'marseille',
  'olympique marseille': 'marseille',
  'olympique lyon': 'lyon',
  'olympique lyonnais': 'lyon',
  cologne: 'koln',
  leverkusen: 'bayer leverkusen',
  leipzig: 'rb leipzig',
  dortmund: 'borussia dortmund',
  'b dortmund': 'borussia dortmund',
  monchengladbach: 'borussia monchengladbach',
  'm gladbach': 'borussia monchengladbach',
  'b monchengladbach': 'borussia monchengladbach',
  frankfurt: 'eintracht frankfurt',
  'e frankfurt': 'eintracht frankfurt',
  'athletic bilbao': 'athletic',
  'atl madrid': 'atletico madrid',
  'a madrid': 'atletico madrid',
  betis: 'real betis',
  sociedad: 'real sociedad',
  celta: 'celta vigo',
  wolves: 'wolverhampton wanderers',
  wolverhampton: 'wolverhampton wanderers',
  tottenham: 'tottenham hotspur',
  nottingham: 'nottingham forest',
  brighton: 'brighton hove albion',
  newcastle: 'newcastle united',
  'west ham': 'west ham united',
  leeds: 'leeds united',
  'man city': 'manchester city',
  'm city': 'manchester city',
  'man utd': 'manchester united',
  'man united': 'manchester united',
  'm united': 'manchester united',
  verona: 'hellas verona',
  basaksehir: 'istanbul basaksehir',
  'rams basaksehir': 'istanbul basaksehir',
  'fatih karagumruk': 'karagumruk',
  'caykur rizespor': 'rizespor',
};

function plain(name) {
  return String(name || '')
    .replace(/İ/g, 'i')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/ł/g, 'l')
    .replace(/æ/g, 'ae')
    .replace(/đ/g, 'd');
}

function norm(name) {
  const words = plain(name).replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean);
  const kept = words.filter((w) => !NOISE.has(w) && !/^\d+$/.test(w));
  const out = (kept.length ? kept : words).join(' ');
  return SAME[out] || out;
}

function bigrams(s) {
  const out = new Map();
  const text = s.replace(/ /g, '');
  for (let i = 0; i < text.length - 1; i += 1) {
    const g = text.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

/** 1 = the same name, 0 = nothing in common. */
function similarity(a, b) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const xs = x.split(' ');
  const ys = y.split(' ');
  const [short, long] = xs.length <= ys.length ? [xs, ys] : [ys, xs];
  const contained = short.every((w) => long.includes(w)) && short.join('').length >= 4;
  const gx = bigrams(x);
  const gy = bigrams(y);
  let shared = 0;
  let total = 0;
  for (const [g, n] of gx) {
    shared += Math.min(n, gy.get(g) || 0);
    total += n;
  }
  for (const n of gy.values()) total += n;
  const dice = total ? (2 * shared) / total : 0;
  return contained ? Math.max(0.85, dice) : dice;
}

/** Youth, women's and reserve sides share the club's name and must never be taken for the first team. */
const isSideTeam = (name) => /\(k\)|\bu ?\d{2}\b|women|kad[ıi]n|\breserves?\b| (b|ii|iii)$|^jong /i.test(String(name || ''));

module.exports = { plain, norm, similarity, isSideTeam };
