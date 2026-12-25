const express = require('express');
const { getDb, getMeta } = require('../db');
const query = require('../core/query');
const live = require('../core/live');
const simulate = require('../core/simulate');
const coupons = require('../core/coupons');
const bulletin = require('../jobs/bulletin');

const router = express.Router();
const now = () => Math.floor(Date.now() / 1000);
const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** The bookmaker the viewer judges by (its id or name); nothing means DraftKings. */
const judgeOf = (req) => String(req.query.judge || '').slice(0, 30);

router.get('/matches', (req, res) => {
  res.json(query.list(String(req.query.scope || 'day'), judgeOf(req)));
});

/** Fetches what is missing or old before answering, but never keeps the viewer waiting long. */
async function freshen(match) {
  const event = query.eventOf({ id: match });
  if (!event || event.start <= now()) return;
  const jobs = [];
  if (!event.history_at) jobs.push(bulletin.loadHistory(event));
  if (!event.markets_at || event.markets_at < now() - 90) jobs.push(bulletin.refreshMarkets(event.iddaa_id));
  if (!jobs.length) return;
  await Promise.race([Promise.allSettled(jobs), new Promise((resolve) => setTimeout(resolve, 6000))]);
}

router.get('/matches/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'Bad id' });
    await freshen(id);
    const data = query.detail(id, {
      last: clamp(req.query.last, 3, 40, 10),
      venue: req.query.venue === 'split' ? 'split' : 'all',
      judge: judgeOf(req),
    });
    if (!data) return res.status(404).json({ error: 'No such match' });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
});

router.get('/highlights', (req, res) => {
  res.json(
    query.highlights({
      hours: clamp(req.query.hours, 1, 96, 36),
      minRate: clamp(req.query.minRate, 0.5, 1, 0.75),
      last: clamp(req.query.last, 5, 30, 10),
      minOdd: clamp(req.query.minOdd, 1, 20, 1.2),
      sport: req.query.sport ? Number(req.query.sport) : null,
      judge: judgeOf(req),
    }),
  );
});

router.get('/competitions', (_req, res) => res.json(query.competitions()));

router.get('/standings/:code', (req, res) => {
  const table = query.standingsFor(String(req.params.code));
  if (!table) return res.status(404).json({ error: 'No table' });
  return res.json(table);
});

router.get('/teams/:id', (req, res) => {
  const data = query.team(Number(req.params.id), { last: clamp(req.query.last, 3, 30, 10), judge: judgeOf(req) });
  if (!data) return res.status(404).json({ error: 'No such team' });
  return res.json(data);
});

router.get('/status', (_req, res) => {
  const db = getDb();
  res.json({
    bulletinAt: getMeta('iddaa:bulletin')?.at || null,
    fixturesAt: getMeta('espn:current'),
    historyComplete: !!getMeta('espn:backfill'),
    matches: db.prepare('SELECT COUNT(*) n FROM matches').get().n,
    followedTeams: db.prepare('SELECT COUNT(*) n FROM teams WHERE tracked = 1').get().n,
  });
});

// ---- simulations on past matches ----

/** Answers with the value, or with the reason a request was refused. */
const answer = (fn) => async (req, res, next) => {
  try {
    res.json(await fn(req));
  } catch (err) {
    if (err.status === 400) res.status(400).json({ error: err.message });
    else next(err);
  }
};

router.get('/simulate/options', answer((req) => {
  const data = simulate.options(req.query.sport);
  return { ...data, bets: data.bets.map((b) => ({ ...b, name: query.titled(b.key) })) };
}));
router.get('/simulate/scan', answer(async (req) => {
  const data = await simulate.scanGently(req.query);
  return { ...data, rows: data.rows.map((r) => ({ ...r, name: query.named({ key: r.key, sov: r.sov ?? (r.quarter ? `${r.quarter}|…` : '…') }).name })) };
}));
router.get('/simulate', answer((req) => {
  const data = simulate.simulate(req.query);
  const { key, quarter } = data.bet;
  return { ...data, name: query.named({ key, sov: data.bet.sov ?? (quarter ? `${quarter}|…` : '…') }).name };
}));

// ---- virtual coupons (one's own only) ----

const userOf = (req) => String(req.user.id ?? req.user.username);

router.get('/coupons', answer((req) => coupons.list(userOf(req), judgeOf(req))));
router.post('/coupons', answer((req) => ({ id: coupons.create(userOf(req), req.body) })));
router.delete('/coupons/:id', (req, res) => {
  if (!coupons.remove(userOf(req), Number(req.params.id))) return res.status(404).json({ error: 'No such coupon' });
  return res.json({ ok: true });
});

router.get('/me', (req, res) => res.json({ id: req.user.id, username: req.user.username, role: req.user.role }));

/** Score changes as they happen (server-sent events). */
router.get('/live/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  res.write('retry: 3000\n\n');
  send('snapshot', live.all());
  const unsubscribe = live.subscribe((state) => send('match', state));
  const heartbeat = setInterval(() => send('ping', Date.now()), 15000);
  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

module.exports = router;
