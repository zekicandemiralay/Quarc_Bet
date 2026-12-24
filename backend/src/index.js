const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { initDb, getDb, getMeta } = require('./db');
const { requireAuth } = require('./middleware/auth');
const { cors } = require('./middleware/cors');
const { sourceHealth, backlog } = require('./sources/http');
const apiRoutes = require('./routes/api');
const scheduler = require('./jobs/scheduler');
const books = require('./jobs/books');

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is not set. It must be the same value as quarc-auth’s (see .env.example).');
  process.exit(1);
}

initDb();

const app = express();
app.disable('x-powered-by');
app.use(cors);
app.use(cookieParser());
app.use(express.json({ limit: '32kb' }));
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'no-store');
  next();
});

// Open on purpose (check.sh and Docker use it): the state of the sources only, nothing about anyone.
app.get('/api/health', (_req, res) => {
  const age = (ms) => (ms ? Math.round((Date.now() - ms) / 1000) : null);
  const db = getDb();
  res.json({
    ok: true,
    service: 'quarc-bet-backend',
    bulletinAgeSeconds: age(getMeta('iddaa:bulletin')?.at),
    fixturesAgeSeconds: age(getMeta('espn:current')),
    historyComplete: !!getMeta('espn:backfill'),
    scoreFeed: scheduler.feedStatus().connected,
    followedTeams: db.prepare('SELECT COUNT(*) n FROM teams WHERE tracked = 1').get().n,
    matches: db.prepare('SELECT COUNT(*) n FROM matches').get().n,
    events: db.prepare('SELECT COUNT(*) n FROM events').get().n,
    sources: Object.fromEntries(
      Object.entries(sourceHealth()).map(([host, h]) => [host, { ok: h.ok, requests: h.requests, failures: h.failures, error: h.error }]),
    ),
    queued: backlog(),
    europeanOdds: books.status(),
  });
});

// Login, registration and sessions are served by the shared quarc-auth container: nginx sends /api/auth/* there.
app.use('/api', requireAuth, apiRoutes);

app.use((err, _req, res, _next) => {
  // A request that could not be read (bad JSON, too large) is the sender's mistake, not a server failure.
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
  console.error('[quarc-bet]', err);
  return res.status(500).json({ error: 'Internal error' });
});

const server = app.listen(config.port, () => {
  console.log(`Quarc Bet backend listening on :${config.port}`);
  if (!config.offline) scheduler.start();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close();
    try {
      getDb().close();
    } catch {
      /* already closed */
    }
    process.exit(0);
  });
}
