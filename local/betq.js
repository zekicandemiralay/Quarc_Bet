// Ask the Quarc Bet installed on this PC. `node betq.js help` lists the questions. Starts the app if it is not running.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { createRequire } = require('module');
const paths = require('./paths');

const backend = createRequire(path.join(__dirname, '..', 'backend', 'package.json'));
const BASE = `http://127.0.0.1:${paths.port}`;

const HELP = `betq: Quarc Bet on this PC

  matches [live|day|upcoming|results] [--sport football|basketball] [--league <code or name>]
  match <id | team | "home - away"> [--last 10] [--venue split] [--all]
  team <name> [--last 10]
  picks [--hours 48] [--rate 0.75] [--last 10] [--minodd 1.2] [--sport football|basketball]
                                                  (matches, match and picks take --judge <bookmaker>, e.g. Bet365, Avg)
  table <league code or name>
  leagues
  bets [--sport basketball]                       bet types that can be simulated, with their keys
  simulate <key> <outcome> [--line 2.5] [--quarter 1] [--league code] [--team name] [--months 24] [--rate 0.7] [--odd 1.8]
  scan [--sport ...] [--league code] [--rate 0.7] [--minpicks 20]
  sql "<SELECT ...>"                              read-only look into the database (tables: teams, matches, events)
  get "<api path>"                                raw JSON, e.g. get "/api/matches/12?last=20"
  status | start | stop | open

Add --json to matches, match, team, picks, simulate or scan for the raw answer.`;

// ---- arguments ----

function parse(argv) {
  const words = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) words.push(a);
    // These two take no value, so a name may follow them.
    else if (a !== '--all' && a !== '--json' && i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[a.slice(2)] = argv[(i += 1)];
    else flags[a.slice(2)] = true;
  }
  return { words, flags };
}

const sportOf = (value) => (/^(2|b)/i.test(String(value || '')) ? 2 : value ? 1 : 0);

// ---- the server ----

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function ping() {
  try {
    const res = await fetch(`${BASE}/api/local/ping`, { signal: AbortSignal.timeout(2000) });
    const body = await res.json();
    return body.app === 'quarc-bet-local' ? body : null;
  } catch {
    return null;
  }
}

/** Starts the app in the background when needed. A fresh start is given time to fetch the day's data first. */
async function ensureServer({ wait = true } = {}) {
  let found = await ping();
  if (found?.primed || (found && !wait)) return found;
  if (!found) {
    fs.mkdirSync(path.dirname(paths.log), { recursive: true });
    const log = fs.openSync(paths.log, fs.existsSync(paths.log) && fs.statSync(paths.log).size > 5e6 ? 'w' : 'a');
    spawn(process.execPath, [path.join(__dirname, 'server.js')], { detached: true, stdio: ['ignore', log, log], windowsHide: true }).unref();
    process.stderr.write('Starting Quarc Bet and fetching the latest data…\n');
  }
  const until = Date.now() + 120000;
  while (Date.now() < until) {
    await sleep(500);
    found = await ping();
    if (found?.primed || (found && !wait)) return found;
  }
  if (found) {
    process.stderr.write('Still fetching: what follows may be older than usual.\n');
    return found;
  }
  throw new Error(`Quarc Bet did not start. See ${paths.log}`);
}

async function api(route) {
  await ensureServer();
  const res = await fetch(`${BASE}${route}`, { signal: AbortSignal.timeout(90000) });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || `HTTP ${res.status}`);
  return body;
}

const query = (params) => {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== true));
  return q.toString() ? `?${q}` : '';
};

const openDb = () => new (backend('better-sqlite3'))(paths.db, { readonly: true, fileMustExist: true });

// ---- finding things by name ----

function findTeam(name, sport) {
  const { similarity } = backend('./src/core/names');
  const db = openDb();
  const teams = db.prepare('SELECT id, sport, name, league, tracked FROM teams').all().filter((t) => !sport || t.sport === sport);
  const aliases = db.prepare('SELECT team_id, norm FROM aliases').all();
  db.close();
  const spellings = new Map(teams.map((t) => [t.id, [t.name]]));
  for (const a of aliases) spellings.get(a.team_id)?.push(a.norm);
  const scored = teams
    .map((t) => ({ t, score: Math.max(...spellings.get(t.id).map((s) => similarity(name, s))) }))
    .filter((c) => c.score >= 0.6)
    // Followed teams first among equals: "Barcelona" is the Spanish one.
    .sort((a, b) => b.score - a.score || b.t.tracked - a.t.tracked || a.t.sport - b.t.sport);
  if (!scored.length) throw new Error(`No team like "${name}".`);
  const [best] = scored;
  const others = scored.slice(1, 4).filter((c) => c.score > best.score - 0.1 && c.t.tracked);
  if (others.length) process.stderr.write(`Taking ${best.t.name}${best.t.sport === 2 ? ' (basketball)' : ''}; also like it: ${others.map((c) => `${c.t.name}${c.t.sport === 2 ? ' (basketball)' : ''}`).join(', ')}\n`);
  return best.t;
}

/** An id, a team (its running or next match), or "home - away". */
async function findMatch(text, sport) {
  if (/^\d+$/.test(text)) return Number(text);
  const [first, second] = text.split(/\s+(?:-|–|vs\.?|v)\s+/i);
  const team = findTeam(first, sport);
  const other = second ? findTeam(second, team.sport) : null;
  const data = await api(`/api/teams/${team.id}`);
  const match = data.coming.find((m) => !other || m.home.id === other.id || m.away.id === other.id);
  if (!match) throw new Error(`No coming match of ${team.name}${other ? ` against ${other.name}` : ''} is listed. "team ${team.name}" shows its past ones.`);
  return match.id;
}

async function findLeague(text) {
  const { plain } = backend('./src/core/names');
  const list = await api('/api/competitions');
  const want = plain(text);
  const found = list.find((l) => l.code === text) || list.find((l) => plain(l.name) === want) || list.find((l) => plain(l.name).includes(want));
  if (!found) throw new Error(`No league like "${text}". "leagues" lists them.`);
  return found;
}

// ---- writing ----

const when = (t) => new Date(t * 1000).toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const day = (t) => new Date(t * 1000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
const pct = (v) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)}%`);
const pair = (p) => (p && p[0] !== null && p[1] !== null ? `${p[0]}-${p[1]}` : '–');

function matchLine(m) {
  const live = m.live;
  const score = live?.home?.score !== null && live?.home?.score !== undefined ? [live.home.score, live.away.score] : m.score;
  const state = m.status === 'live' ? `LIVE ${live?.period || ''}${live?.minute ? ` ${live.minute}'` : ''}`
    : m.status === 'scheduled' ? when(m.start) : `${m.status === 'finished' ? 'FT' : m.status} ${when(m.start)}`;
  const odds = m.status === 'scheduled' && m.odds ? `  [${m.odds.map((o) => `${o.name} ${o.odd ?? '–'}`).join(' · ')}]` : '';
  return `#${m.id}  ${state.padEnd(22)} ${m.sport === 2 ? 'B' : 'F'} ${m.comp || ''}: ${m.home.name} ${m.status === 'scheduled' ? '-' : pair(score)} ${m.away.name}${odds}${m.status === 'scheduled' ? foreignLine(m.foreign) : ''}`;
}

/** A foreign bookmaker's prices, shown wherever iddaa's are. */
function foreignLine(f) {
  if (!f) return '';
  const num = (v) => (v ? v.toFixed(2) : '–');
  const result = f.home && f.away ? `1 ${num(f.home)}${f.draw ? ` · 0 ${num(f.draw)}` : ''} · 2 ${num(f.away)}` : null;
  const total = f.over && f.under ? `${f.line}: Alt ${num(f.under)} / Üst ${num(f.over)}` : null;
  return `  {${f.provider}: ${[result, total].filter(Boolean).join(' · ')}}`;
}

function numbersTable(columns, places = 2) {
  const ids = [...new Set(columns.flatMap((c) => c.numbers.rows.map((r) => r.id)))];
  if (!ids.length) return 'No past matches.';
  const cell = (c, id) => {
    const r = c.numbers.rows.find((x) => x.id === id);
    if (!r) return '–';
    return `${r.share ? pct(r.v) : r.v.toFixed(places)}${r.n < c.numbers.matches ? ` (of ${r.n})` : ''}`;
  };
  const head = `${'per match'.padEnd(18)}${columns.map((c) => `${c.title} (${c.numbers.matches})`.padEnd(26)).join('')}`;
  return [head, ...ids.map((id) => `${id.padEnd(18)}${columns.map((c) => cell(c, id).padEnd(26)).join('')}`)].join('\n');
}

const formLine = (r, basket) => `  ${day(r.start)} ${r.venue === 'H' ? 'H' : 'A'} ${pair(r.ft).padEnd(8)}${r.opponent} (${r.comp || '?'})${
  basket && r.periods ? `  q ${r.periods.map(pair).join(' ')}` : ''}${!basket && r.ht[0] !== null ? `  ht ${pair(r.ht)}` : ''}${
  !basket && r.corners[0] !== null ? `  corners ${pair(r.corners)}` : ''}${!basket && r.cards[0] !== null ? `  cards ${pair(r.cards)}` : ''}`;

// Whether the prices make iddaa's odd worth taking (`worth` in core/markets.js). Past counts play no part.
const VERDICT = { good: 'GOOD PRICE', even: 'break even', bad: 'not worth it', unknown: 'unclear' };
// Bet types whose "1" and "2" do not mean what they usually do.
const SPELT = new Set(['2_100', '2_113', '2_115', '2_863', '2_864', '2_92', '2_77']);

function verdictText(w) {
  if (!w) return 'no iddaa odd';
  const chance = w.chance === null ? '' : `, chance by the ${w.from} odds ${pct(w.chance)}`;
  const money = w.per100 === null ? '' : `, ${w.per100 > 0 ? '+' : ''}${w.per100} per 100 staked in the long run`;
  return `${VERDICT[w.verdict]}${chance} (break even needs ${pct(w.needed)}${money})`;
}

function marketLines(market) {
  const head = market.name.en;
  return market.outcomes.map((o) => {
    const tally = (t) => (t ? `${t.hit}/${t.n}` : '–');
    return `  ${head.padEnd(52)} ${String(o.name).padEnd(9)} ${o.odd ? o.odd.toFixed(2).padStart(6) : '     –'}  home ${tally(o.home).padEnd(6)} away ${tally(o.away).padEnd(6)} h2h ${tally(o.h2h).padEnd(6)} ${pct(o.rate).padStart(4)}${o.foreign ? `   ${o.by || 'foreign'} ${o.foreign.toFixed(2)}` : ''}${o.worth?.verdict === 'good' ? '   GOOD PRICE' : o.goodFrom ? `   good from ${o.goodFrom.toFixed(2)}` : ''}${
      SPELT.has(market.key) && o.say ? `   = ${o.say.en}` : ''}`;
  });
}

// ---- the questions ----

const LEAGUE_LINE = '[league line] is what was usual in the league before each match. iddaa prices each match’s own line, so money counted against a league line flatters the picks.';

const commands = {
  async status() {
    const found = await ping();
    if (!found) return console.log(`Not running. Data is in ${paths.db}; any question starts it.`);
    const s = await api('/api/status');
    const ago = (ms) => (ms ? `${Math.round((Date.now() - ms) / 60000)} min ago` : 'not yet');
    console.log(`Running (pid ${found.pid}) at ${BASE}\nbulletin ${ago(s.bulletinAt)}, fixtures ${ago(s.fixturesAt)}\n${s.matches} matches, ${s.followedTeams} followed teams, history ${s.historyComplete ? 'complete' : 'still loading'}`);
  },

  async start() {
    const found = await ensureServer();
    console.log(`Running (pid ${found.pid}) at ${BASE}`);
  },

  async stop() {
    const found = await ping();
    if (!found) return console.log('Not running.');
    // The pid comes from the app itself, so nothing else can be hit.
    process.kill(found.pid);
    console.log('Stopped.');
  },

  /** For the shortcut: the app in its own window. */
  async open() {
    await ensureServer({ wait: false });
    if (process.platform !== 'win32') return console.log(BASE);
    const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles]
      .filter(Boolean)
      .map((dir) => path.join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
      .find((file) => fs.existsSync(file));
    const [file, args] = edge ? [edge, [`--app=${BASE}`]] : ['explorer.exe', [BASE]];
    spawn(file, args, { detached: true, stdio: 'ignore' }).unref();
  },

  async matches([scope = 'day'], flags) {
    const data = await api(`/api/matches?scope=${scope}`);
    const league = flags.league ? await findLeague(flags.league) : null;
    const keep = (m) => (!sportOf(flags.sport) || m.sport === sportOf(flags.sport)) && (!league || m.compCode === league.code)
      && (scope !== 'live' || m.status === 'live');
    const list = data.matches.filter(keep);
    const next = data.next.filter(keep);
    if (flags.json) return console.log(JSON.stringify({ matches: list, next }));
    console.log(list.length ? list.map(matchLine).join('\n') : 'No matches in this list.');
    if (next.length) console.log(`\nNext match day:\n${next.map(matchLine).join('\n')}`);
  },

  async match(words, flags) {
    const id = await findMatch(words.join(' '), sportOf(flags.sport));
    const d = await api(`/api/matches/${id}${query({ last: flags.last, venue: flags.venue, judge: flags.judge })}`);
    if (flags.json) return console.log(JSON.stringify(d));
    const basket = d.match.sport === 2;
    console.log(matchLine(d.match));
    if (d.books?.list.length) {
      console.log(`\nEuropean bookmakers, as of ${when(d.books.at)} (not live):`);
      const num = (v) => (v ? v.toFixed(2) : '–');
      for (const b of d.books.list) {
        console.log(`  ${b.name.padEnd(18)} 1 ${num(b.home)} · 0 ${num(b.draw)} · 2 ${num(b.away)}   2.5: Alt ${num(b.under)} / Üst ${num(b.over)}`);
      }
    }
    const supported = d.markets.filter((m) => m.supported);
    console.log(`\nBet types (${d.source === 'iddaa' ? `iddaa odds as of ${when(d.oddsAt)}` : 'iddaa has no odds yet: standard lines'}); hits in each team's last ${flags.last || 10}:`);
    // A full list runs to hundreds of lines; without --all the plain ones are shown.
    const plain = supported.filter((m) => ['result', 'goals', 'points'].includes(m.group) || ['2_88', '2_48', '2_658', '2_621', '2_777'].includes(m.key));
    for (const m of flags.all ? supported : plain.slice(0, 16)) console.log(marketLines(m).join('\n'));
    if (!flags.all) console.log(`  (${supported.length} bet types in all: --all shows every one)`);
    console.log(`\n${numbersTable([{ title: d.match.home.name, numbers: d.numbers.home }, { title: d.match.away.name, numbers: d.numbers.away }], basket ? 1 : 2)}`);
    for (const [title, rows] of [[d.match.home.name, d.history.home], [d.match.away.name, d.history.away], ['Head to head', d.history.h2h]]) {
      console.log(`\n${title}:\n${rows.slice(0, 6).map((r) => formLine(r, basket)).join('\n') || '  none recorded'}`);
    }
  },

  async team(words, flags) {
    const found = findTeam(words.join(' '), sportOf(flags.sport));
    const d = await api(`/api/teams/${found.id}${query({ last: flags.last })}`);
    if (flags.json) return console.log(JSON.stringify(d));
    console.log(`${d.team.name} (${d.team.sport === 2 ? 'basketball' : 'football'}, ${d.team.league || 'no followed league'}${d.team.rank ? `, ${d.team.rank}.` : ''})\n`);
    console.log(numbersTable([{ title: d.team.name, numbers: d.numbers }], d.team.sport === 2 ? 1 : 2));
    console.log(`\nRecent:\n${d.history.slice(0, Number(flags.last) || 10).map((r) => formLine(r, d.team.sport === 2)).join('\n') || '  none'}`);
    if (d.coming.length) console.log(`\nComing:\n${d.coming.map(matchLine).join('\n')}`);
  },

  async picks(_words, flags) {
    const d = await api(`/api/highlights${query({ hours: flags.hours, minRate: flags.rate, last: flags.last, minOdd: flags.minodd, sport: sportOf(flags.sport) || undefined, judge: flags.judge })}`);
    if (flags.json) return console.log(JSON.stringify(d));
    console.log(`${d.picks.length} picks from ${d.matches} matches in the next ${d.options.hours} h (came true in at least ${pct(d.options.minRate)} of both teams' last ${d.options.last}):`);
    const num = (v) => (v ? v.toFixed(2) : 'none');
    const priced = d.picks.filter((p) => p.odd);
    if (priced.length && !priced.some((p) => p.worth?.verdict === 'good')) console.log('No pick here has a price worth taking.');
    for (const p of d.picks.slice(0, 40)) {
      console.log(`\n#${p.match.id} ${p.match.home.name} - ${p.match.away.name}, ${when(p.match.start)}`);
      console.log(`  ${p.say?.en || `${p.name.en}: ${p.outcome}`}   [${p.name.en}: ${p.outcome}]`);
      console.log(`  iddaa ${num(p.odd)} · ${p.by || 'foreign'} ${num(p.foreignOdd)} · ${verdictText(p.worth)}${p.goodFrom ? ` · good from ${p.goodFrom.toFixed(2)}` : ''}`);
      console.log(`  recent games ${pct(p.rate)} (home ${p.home.hit}/${p.home.n}, away ${p.away.hit}/${p.away.n})${p.doubt ? ': far above what the odds say, those games were against other opponents' : ''}`);
    }
  },

  async table(words) {
    const league = await findLeague(words.join(' '));
    const d = await api(`/api/standings/${league.code}`);
    console.log(`${league.name}`);
    for (const r of d.rows) {
      console.log(`${String(r.rank).padStart(3)}. ${r.name.padEnd(28)} P${r.played} W${r.won}${r.drawn === undefined || r.drawn === null ? '' : ` D${r.drawn}`} L${r.lost}  ${r.for}-${r.against}${r.points === undefined || r.points === null ? '' : `  ${r.points} pts`}`);
    }
  },

  async leagues() {
    for (const l of await api('/api/competitions')) console.log(`${l.code.padEnd(20)} ${l.sport === 2 ? 'basketball' : 'football  '} ${l.name}`);
  },

  async bets(_words, flags) {
    const d = await api(`/api/simulate/options?sport=${sportOf(flags.sport) || 1}`);
    for (const b of d.bets) console.log(`${b.key.padEnd(8)} ${b.name.en.padEnd(52)} outcomes: ${b.outcomes.join(', ')}${b.lines ? `   lines: ${b.lines.join(', ')}` : ''}${b.auto ? '   line: the league’s usual one unless given' : ''}`);
    console.log(`\n${d.coverage.matches} past matches can be asked about.`);
  },

  async simulate([key, ...rest], flags) {
    if (!key) throw new Error('simulate <key> <outcome>; "bets" lists the keys.');
    const basket = sportOf(flags.sport) === 2 || /^(1_2|x_|2_1(04|14|16)|2_(619|62\d|74\d|77\d))/.test(key);
    const sport = basket ? 2 : 1;
    const league = flags.league ? (await findLeague(flags.league)).code : undefined;
    const team = flags.team ? findTeam(flags.team, sport).id : undefined;
    const d = await api(`/api/simulate${query({ sport, key, outcome: rest.join(' ') || undefined, line: flags.line, quarter: flags.quarter, comp: league, team, months: flags.months, last: flags.last, minRate: flags.rate, odd: flags.odd, venue: flags.venue })}`);
    if (flags.json) return console.log(JSON.stringify(d));
    console.log(`${d.name.en}: ${d.bet.outcome}, picked when both teams' last ${d.settings.last} had it at least ${pct(d.settings.minRate)} of the time`);
    console.log(`picked ${d.picks} of ${d.eligible} matches, won ${d.wins} (${pct(d.hitRate)}); betting it on every match wins ${pct(d.baseRate)}${d.ci ? `; 95% range ${pct(d.ci[0])}–${pct(d.ci[1])}` : ''}`);
    if (d.breakEvenOdd) console.log(`break-even odd ${d.breakEvenOdd}`);
    for (const [label, money] of [['at your odd', d.flat], ['at bookmaker closing odds', d.market], ['at iddaa odds seen', d.iddaa]]) {
      if (money) console.log(`${label}: ${money.profit > 0 ? '+' : ''}${money.profit} units (${pct(money.roi)} per bet${money.n ? `, on ${money.n} of ${d.picks} bets` : ''})`);
    }
    if (d.bet.auto) console.log(LEAGUE_LINE);
  },

  async scan(_words, flags) {
    const league = flags.league ? (await findLeague(flags.league)).code : undefined;
    const d = await api(`/api/simulate/scan${query({ sport: sportOf(flags.sport) || 1, comp: league, months: flags.months, last: flags.last, minRate: flags.rate, minPicks: flags.minpicks })}`);
    if (flags.json) return console.log(JSON.stringify(d));
    console.log(`${d.tried} bets tried on ${d.matches} matches. Best against blind betting:`);
    for (const r of d.rows.slice(0, 20)) {
      console.log(`${pct(r.hitRate).padStart(4)} vs ${pct(r.baseRate).padStart(4)}  ${String(r.picks).padStart(4)} picks  ${r.name.en}: ${r.outcome}${r.auto ? '  [league line]' : ''}${r.market ? `  (bookmaker odds: ${r.market.profit} units on ${r.market.n})` : ''}`);
    }
    if (!d.rows.length) console.log('  none did better than betting blindly');
    else if (d.rows.slice(0, 20).some((r) => r.auto)) console.log(LEAGUE_LINE);
    console.log('Many bets are tried at once, so the top of the list flatters: check a find on another period before trusting it.');
  },

  async sql(words) {
    const db = openDb();
    const rows = db.prepare(words.join(' ')).all();
    db.close();
    console.log(JSON.stringify(rows.slice(0, 500), null, rows.length > 20 ? 0 : 1));
    if (rows.length > 500) console.error(`(${rows.length} rows, first 500 shown)`);
  },

  async get([route]) {
    if (!route?.startsWith('/api/')) throw new Error('get "/api/..."');
    console.log(JSON.stringify(await api(route)));
  },
};

async function main() {
  const { words, flags } = parse(process.argv.slice(2));
  const [name = 'help', ...rest] = words;
  if (!commands[name]) return console.log(HELP);
  return commands[name](rest, flags);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
