// Only our own pages may read answers with the user's cookie: the web app and the Windows app (same origin as the
// server) and the Android app, whose pages live at https://localhost.
const APP_ORIGINS = new Set(['https://localhost', 'capacitor://localhost', 'http://tauri.localhost', 'tauri://localhost']);

function sameHost(origin, req) {
  try {
    return new URL(origin).host === req.get('host');
  } catch {
    return false;
  }
}

function cors(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return next();
  const extra = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const allowed = sameHost(origin, req) || APP_ORIGINS.has(origin) || extra.includes(origin);
  if (allowed) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Vary', 'Origin');
  }
  if (req.method === 'OPTIONS') {
    if (!allowed) return res.sendStatus(403);
    res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type');
    res.set('Access-Control-Max-Age', '600');
    return res.sendStatus(204);
  }
  if (!allowed && req.method !== 'GET' && req.method !== 'HEAD') return res.status(403).json({ error: 'Origin not allowed' });
  return next();
}

module.exports = { cors };
