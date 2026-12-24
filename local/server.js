// Quarc Bet on one PC: the same backend and web app as on the server, for the person sitting at it.
// There is no sign-in, so it must never be reachable from outside: it listens on 127.0.0.1 only, answers only
// requests addressed to that name, and takes no writes from other web pages.
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');
const paths = require('./paths');

process.env.DB_PATH = paths.db;
const backend = createRequire(path.join(__dirname, '..', 'backend', 'package.json'));
const express = backend('express');
const { initDb, getDb } = backend('./src/db');
const scheduler = backend('./src/jobs/scheduler');
const apiRoutes = backend('./src/routes/api');

const USER = { id: 'local', username: 'local', role: 'user' };
const HOSTS = new Set([`127.0.0.1:${paths.port}`, `localhost:${paths.port}`]);

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    // Another name pointing at 127.0.0.1 (DNS rebinding) and another page posting here are both refused.
    if (!HOSTS.has(req.get('host'))) return res.status(403).json({ error: 'Local only' });
    const origin = req.get('origin');
    if (origin && !HOSTS.has(origin.replace(/^http:\/\//, ''))) return res.status(403).json({ error: 'Local only' });
    res.set('X-Content-Type-Options', 'nosniff');
    return next();
  });
  app.use(express.json({ limit: '32kb' }));

  app.get('/api/local/ping', (_req, res) => res.json({ app: 'quarc-bet-local', pid: process.pid, primed: scheduler.isPrimed() }));
  // What the web app asks of the shared login; here there is only the one person.
  app.all('/api/auth/:what', (_req, res) => res.json(USER));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.user = USER;
    next();
  }, apiRoutes);
  // Not one of the app's pages: without this an unknown address was answered with the web app itself.
  app.use('/api', (_req, res) => res.status(404).json({ error: 'No such route' }));

  app.use(express.static(paths.web));
  app.get('*', (_req, res) => res.sendFile(path.join(paths.web, 'index.html')));
  app.use((err, _req, res, _next) => {
    if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
    console.error('[quarc-bet]', err);
    return res.status(500).json({ error: 'Internal error' });
  });
  return app;
}

function main() {
  initDb();
  const server = createApp().listen(paths.port, '127.0.0.1', () => {
    fs.writeFileSync(paths.pid, String(process.pid));
    console.log(`${new Date().toISOString()} Quarc Bet on http://127.0.0.1:${paths.port}`);
    scheduler.start();
  });
  server.on('error', (err) => {
    // Already running: nothing to do.
    if (err.code === 'EADDRINUSE') process.exit(0);
    throw err;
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
}

if (require.main === module) main();

module.exports = { createApp };
