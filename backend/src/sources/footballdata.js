// European bookmakers' prices for the football matches to come, from football-data.co.uk's free fixtures file.
// The site allows private use with light automated downloads, two a week at most: jobs/books.js keeps to that.
const { getText } = require('./http');

const FIXTURES = 'https://www.football-data.co.uk/fixtures.csv';

// The file's divisions among the followed leagues. Austria is not in this file.
const DIVISIONS = {
  E0: 'eng.1', SC0: 'sco.1', D1: 'ger.1', I1: 'ita.1', SP1: 'esp.1', F1: 'fra.1',
  N1: 'ned.1', B1: 'bel.1', P1: 'por.1', T1: 'tur.1', G1: 'gre.1',
};

// The bookmakers by their column prefix, in the order shown: id, name, and the prefix of their goal columns where it
// differs. A file that lacks one simply does not give it.
const BOOKS = [
  ['PS', 'Pinnacle', 'P'],
  ['B365', 'Bet365'],
  ['BFE', 'Betfair Exchange'],
  ['BF', 'Betfair'],
  ['BW', 'bwin'],
  ['WH', 'William Hill'],
  ['BFD', 'Betfred'],
  ['BMGM', 'BetMGM'],
  ['BV', 'BetVictor'],
  ['CL', 'Coral'],
  ['LB', 'Ladbrokes'],
  ['PP', 'Paddy Power'],
  ['SKB', 'Sky Bet'],
  ['1XB', '1xBet'],
  // Over all the bookmakers the site collects: named by the screens in their own language.
  ['Avg', 'average'],
  ['Max', 'best'],
];

const cells = (line) => line.split(',').map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
const price = (v) => (Number(v) > 1 ? Number(v) : null);

/** Noon UTC of a "dd/mm/yyyy" (or "dd/mm/yy") date, in seconds; null when it is not one. */
function noonOf(date) {
  const found = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(date || '');
  if (!found) return null;
  const [, d, m, y] = found.map(Number);
  return Date.UTC(y < 100 ? 2000 + y : y, m - 1, d, 12) / 1000;
}

function booksOf(row) {
  const list = [];
  for (const [id, name, goals = id] of BOOKS) {
    const [home, draw, away] = ['H', 'D', 'A'].map((side) => price(row[`${id}${side}`]));
    const [over, under] = ['>', '<'].map((side) => price(row[`${goals}${side}2.5`] ?? row[`${id}${side}2.5`]));
    const entry = {
      id,
      name,
      ...(home && draw && away && { home, draw, away }),
      ...(over && under && { over, under }),
    };
    if (entry.home || entry.over) list.push(entry);
  }
  return list;
}

/** The file as `{ columns, rows }`: a row per priced match of a followed league. */
function parseFixtures(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.replace(/,/g, '').trim());
  const columns = lines.length ? cells(lines[0]) : [];
  if (!['Div', 'Date', 'HomeTeam', 'AwayTeam'].every((c) => columns.includes(c))) throw new Error('not a fixtures file');
  const rows = [];
  for (const line of lines.slice(1)) {
    const values = cells(line);
    const row = Object.fromEntries(columns.map((c, i) => [c, values[i] ?? '']));
    const comp = DIVISIONS[row.Div];
    const day = noonOf(row.Date);
    const books = comp && day ? booksOf(row) : [];
    if (books.length) rows.push({ comp, day, home: row.HomeTeam, away: row.AwayTeam, books });
  }
  return { columns, rows };
}

const fixtures = async () => parseFixtures(await getText(FIXTURES));

module.exports = { fixtures, parseFixtures };
