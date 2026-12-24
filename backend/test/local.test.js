// The app installed on one PC has no sign-in, so what it refuses matters.
const os = require('os');
const path = require('path');
const fs = require('fs');

process.env.QUARCBET_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'quarcbet-test-'));

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { freshDb } = require('./helpers');
const { createApp } = require('../../local/server');
const paths = require('../../local/paths');

const ask = (port, route, { method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: route, method, headers: { host: `127.0.0.1:${paths.port}`, ...headers } }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });

test('the local app answers its own pages only, without a sign-in', async () => {
  freshDb();
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    assert.equal((await ask(port, '/api/status')).status, 200);
    assert.equal((await ask(port, '/api/no-such-thing')).status, 404);
    assert.equal(JSON.parse((await ask(port, '/api/auth/me')).body).username, 'local');
    // Another host name pointing here, and another page posting here.
    assert.equal((await ask(port, '/api/status', { headers: { host: 'evil.example' } })).status, 403);
    assert.equal((await ask(port, '/api/coupons', { method: 'POST', headers: { origin: 'https://evil.example' } })).status, 403);
    assert.equal((await ask(port, '/api/status', { headers: { origin: `http://127.0.0.1:${paths.port}` } })).status, 200);
  } finally {
    server.close();
  }
});
