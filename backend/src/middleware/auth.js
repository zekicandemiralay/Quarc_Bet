// Sign-in is the shared Quarc login: quarc-auth (in Quarc_Store) issues the `token` cookie, nginx proxies
// /api/auth/* to it, and here only its signature is checked. JWT_SECRET must be the same as quarc-auth's —
// there is deliberately no default: a published fallback key would let anyone forge a login.
const jwt = require('jsonwebtoken');

// Browsers cap a cookie's Max-Age at 400 days and silently shorten anything longer.
const MAX_COOKIE_SECONDS = 400 * 86400;

/**
 * The sliding session every Quarc app does: a login past the middle of its life is issued again with a full one,
 * carrying the same claims (so it stays revocable by its `sid`). The length is read from the token itself, so
 * quarc-auth's SESSION_LIFETIME_DAYS stays the only place it is set.
 */
function renewIfStale(res, user) {
  if (!user.iat || !user.exp) return;
  const lifetime = user.exp - user.iat;
  if (lifetime <= 0 || Math.floor(Date.now() / 1000) - user.iat < lifetime / 2) return;

  const fresh = Math.min(lifetime, MAX_COOKIE_SECONDS);
  const { iat, exp, ...claims } = user;
  // Must match quarc-auth's cookie, or the Android app (another origin) stops receiving it.
  const secure = process.env.SECURE_COOKIE !== 'false';
  res.cookie('token', jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: fresh }), {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    maxAge: fresh * 1000,
  });
}

function requireAuth(req, res, next) {
  const bearer = /^Bearer\s+(.+)$/i.exec(req.get('authorization') || '')?.[1];
  const cookie = req.cookies?.token;
  const token = cookie || bearer;
  if (!token) return res.status(401).json({ error: 'Not authenticated' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch {
    return res.status(401).json({ error: 'Session expired' });
  }
  if (cookie) renewIfStale(res, req.user);
  return next();
}

module.exports = { requireAuth };
