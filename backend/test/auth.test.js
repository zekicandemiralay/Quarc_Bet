const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = 'test-secret';
const { requireAuth } = require('../src/middleware/auth');

const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);

function call(headers = {}, cookies = {}) {
  const out = { status: 200, cookie: null, passed: false };
  const req = { cookies, get: (name) => headers[name.toLowerCase()] };
  const res = {
    status(code) {
      out.status = code;
      return this;
    },
    json() {},
    cookie(name, value, options) {
      out.cookie = { name, value, options };
    },
  };
  requireAuth(req, res, () => {
    out.passed = true;
  });
  return out;
}

const token = (age, life, secret = 'test-secret') =>
  jwt.sign({ id: 'u1', username: 'ali', sid: 's1', iat: now() - age, exp: now() - age + life }, secret);

test('a request without a valid login is refused', () => {
  assert.equal(call().status, 401);
  assert.equal(call({}, { token: token(0, DAY, 'another-secret') }).status, 401);
  assert.equal(call({}, { token: token(2 * DAY, DAY) }).status, 401);
});

test('a fresh login passes and is left alone', () => {
  const out = call({}, { token: token(DAY, 30 * DAY) });
  assert.ok(out.passed);
  assert.equal(out.cookie, null);
});

test('a login past the middle of its life is renewed with the same session', () => {
  const out = call({}, { token: token(20 * DAY, 30 * DAY) });
  assert.ok(out.passed);
  const claims = jwt.verify(out.cookie.value, 'test-secret');
  assert.equal(claims.sid, 's1');
  assert.ok(claims.exp - now() > 29 * DAY);
  assert.equal(out.cookie.options.sameSite, 'none');
});

test('a bearer token passes but gets no cookie', () => {
  const out = call({ authorization: `Bearer ${token(20 * DAY, 30 * DAY)}` });
  assert.ok(out.passed);
  assert.equal(out.cookie, null);
});
