// Polite fetching (JSON, and one text file): one queue per host with a minimum gap between requests, a timeout and a retry.
// Every outside request the server makes goes through here (the live socket aside).
const config = require('../config');

// Milliseconds between two requests to the same host.
const GAPS = {
  'statisticsv2.iddaa.com': 220,
  'sportsbookv2.iddaa.com': 120,
  'site.api.espn.com': 150,
  // Old closing odds, one request a match, a few thousand once: slowly.
  'sports.core.api.espn.com': 500,
};

const queues = new Map(); // host -> { high: [], low: [], running: bool, last: ms }
const health = new Map(); // host -> { ok, at, error, requests, failures }

function note(host, ok, error) {
  const h = health.get(host) || { requests: 0, failures: 0 };
  h.requests += 1;
  if (!ok) h.failures += 1;
  h.ok = ok;
  h.at = Date.now();
  h.error = ok ? null : String(error).slice(0, 200);
  health.set(host, h);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchOnce(url, timeout, text) {
  const res = await fetch(url, {
    headers: { 'User-Agent': config.userAgent, Accept: text ? 'text/csv, text/plain' : 'application/json' },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return text ? res.text() : res.json();
}

async function drain(host) {
  const q = queues.get(host);
  if (q.running) return;
  q.running = true;
  while (q.high.length || q.low.length) {
    const job = q.high.shift() || q.low.shift();
    const wait = q.last + (GAPS[host] || 100) - Date.now();
    if (wait > 0) await sleep(wait);
    q.last = Date.now();
    try {
      let data;
      try {
        data = await fetchOnce(job.url, job.timeout, job.text);
      } catch (err) {
        // A client error will not get better by asking again.
        if (err.status && err.status < 500 && err.status !== 429) throw err;
        await sleep(err.status === 429 ? 5000 : 800);
        data = await fetchOnce(job.url, job.timeout, job.text);
      }
      note(host, true);
      job.resolve(data);
    } catch (err) {
      note(host, false, err.message);
      job.reject(err);
    }
  }
  q.running = false;
}

function get(url, { timeout = 20000, priority = 'high', text = false } = {}) {
  if (config.offline) return Promise.reject(new Error('offline'));
  const host = new URL(url).host;
  if (!queues.has(host)) queues.set(host, { high: [], low: [], running: false, last: 0 });
  return new Promise((resolve, reject) => {
    queues.get(host)[priority === 'low' ? 'low' : 'high'].push({ url, timeout, text, resolve, reject });
    drain(host);
  });
}

/** GET a JSON document. `priority: 'low'` waits behind everything a person or the live feed is waiting for. */
const getJson = (url, options) => get(url, options);
/** GET a text document. */
const getText = (url, options) => get(url, { ...options, text: true });

const sourceHealth = () => Object.fromEntries(health);
const backlog = () => Object.fromEntries([...queues].map(([h, q]) => [h, q.high.length + q.low.length]));

module.exports = { getJson, getText, sourceHealth, backlog };
