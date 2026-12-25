// Virtual coupons: bets on paper at iddaa's real prices, settled by the app when the matches end.
const { getDb } = require('../db');
const store = require('./store');
const query = require('./query');
const { sampleOf } = require('./stats');
const { MARKETS, evaluate } = require('./markets');
const { describe } = require('./words');

const HOUR = 3600;
const MAX_LEGS = 20;
const MAX_OPEN = 200;
const now = () => Math.floor(Date.now() / 1000);
const bad = (message) => Object.assign(new Error(message), { status: 400 });
const round = (v) => Math.round(v * 100) / 100;

/** The price is always read here, never taken from the client. */
function legOf(input) {
  const match = store.matchById(Number(input?.matchId));
  if (!match) throw bad('Unknown match');
  if (match.status !== 'scheduled' || match.start <= now()) throw bad('The match has already started');
  const market = query.offeredOf(query.eventOf(match))
    .find((m) => m.key === input.key && String(m.sov ?? '') === String(input.sov ?? ''));
  const outcome = market?.outcomes.find((o) => o.name === input.outcome);
  if (!outcome?.odd || outcome.odd <= 1 || !MARKETS[market.key]) throw bad('This bet is not offered at the moment');
  return { matchId: match.id, key: market.key, sov: market.sov, outcome: outcome.name, odd: outcome.odd };
}

function create(userId, body) {
  const stake = Number(body?.stake);
  if (!Number.isFinite(stake) || stake < 1 || stake > 100000) throw bad('The stake must be between 1 and 100000');
  const legs = body?.legs;
  if (!Array.isArray(legs) || !legs.length || legs.length > MAX_LEGS) throw bad(`A coupon holds 1 to ${MAX_LEGS} bets`);
  const db = getDb();
  const open = db.prepare(`SELECT COUNT(*) n FROM coupons WHERE user_id = ? AND status = 'open'`).get(userId).n;
  if (open >= MAX_OPEN) throw bad('Too many open coupons');
  const resolved = legs.map(legOf);
  if (new Set(resolved.map((l) => l.matchId)).size !== resolved.length) throw bad('One bet per match');

  return db.transaction(() => {
    const id = Number(db.prepare('INSERT INTO coupons (user_id, created, stake) VALUES (?, ?, ?)').run(userId, now(), stake).lastInsertRowid);
    const add = db.prepare('INSERT INTO coupon_legs (coupon_id, match_id, market_key, sov, outcome, odd) VALUES (?, ?, ?, ?, ?, ?)');
    for (const l of resolved) add.run(id, l.matchId, l.key, l.sov, l.outcome, l.odd);
    return id;
  })();
}

/** 'won', 'lost', 'void', or 'open' while it cannot be told yet. */
function judgeLeg(leg, match, at = now()) {
  if (!match) return 'void';
  if (match.status === 'cancelled') return 'void';
  if (match.status === 'postponed') return at - match.start > 48 * HOUR ? 'void' : 'open';
  if (match.status !== 'finished') return at - match.start > 72 * HOUR ? 'void' : 'open';
  // Corner and card counts are still being corrected just after the final whistle.
  const group = MARKETS[leg.market_key]?.group;
  if ((group === 'corners' || group === 'cards') && at - match.start < 3 * HOUR) return 'open';
  const won = evaluate(leg.market_key, leg.sov, leg.outcome, sampleOf(match));
  if (won !== null) return won ? 'won' : 'lost';
  // No answer: a refund (result on a whole-number line), or a number that never arrived.
  return at - match.start > 36 * HOUR ? 'void' : 'open';
}

/** Decides every bet whose match allows it, then the coupons those belong to. */
function settle(at = now()) {
  const db = getDb();
  const open = db.prepare(`SELECT * FROM coupon_legs WHERE status = 'open'`).all();
  const touched = new Set();
  const set = db.prepare('UPDATE coupon_legs SET status = ? WHERE id = ?');
  db.transaction(() => {
    for (const leg of open) {
      const status = judgeLeg(leg, store.matchById(leg.match_id), at);
      if (status === 'open') continue;
      set.run(status, leg.id);
      touched.add(leg.coupon_id);
    }
    for (const id of touched) {
      const coupon = db.prepare('SELECT * FROM coupons WHERE id = ?').get(id);
      if (!coupon || coupon.status !== 'open') continue;
      const legs = db.prepare('SELECT * FROM coupon_legs WHERE coupon_id = ?').all(id);
      let status = 'open';
      let payout = null;
      if (legs.some((l) => l.status === 'lost')) {
        status = 'lost';
        payout = 0;
      } else if (legs.every((l) => l.status !== 'open')) {
        status = legs.every((l) => l.status === 'void') ? 'void' : 'won';
        // A void bet counts at 1.00.
        payout = round(legs.reduce((sum, l) => (l.status === 'won' ? sum * l.odd : sum), coupon.stake));
      }
      if (status !== 'open') db.prepare('UPDATE coupons SET status = ?, payout = ?, settled_at = ? WHERE id = ?').run(status, payout, at, id);
    }
  })();
  return true;
}

function list(userId, judge = '') {
  settle();
  const db = getDb();
  const coupons = db.prepare('SELECT * FROM coupons WHERE user_id = ? ORDER BY created DESC, id DESC LIMIT 200').all(userId);
  const legsOf = db.prepare('SELECT * FROM coupon_legs WHERE coupon_id = ? ORDER BY id');
  const view = coupons.map((c) => {
    const legs = legsOf.all(c.id).map((l) => {
      const match = store.matchById(l.match_id);
      const view = match ? query.summary(match, judge) : null;
      return {
        say: view ? describe(l.market_key, l.sov, l.outcome, view.home.name, view.away.name) : null,
        foreign: match ? query.compared(query.sourcesOf(match, judge), l.market_key, l.sov, l.outcome).foreign : null,
        key: l.market_key,
        sov: l.sov,
        outcome: l.outcome,
        odd: l.odd,
        status: l.status,
        name: query.named({ key: l.market_key, sov: l.sov }).name,
        match: view,
      };
    });
    const totalOdd = round(legs.reduce((product, l) => product * l.odd, 1));
    return { id: c.id, created: c.created, stake: c.stake, status: c.status, payout: c.payout, totalOdd, legs };
  });
  const totals = db
    .prepare(
      `SELECT COUNT(*) coupons, SUM(status = 'won') won, SUM(status = 'lost') lost, SUM(status = 'open') open,
         SUM(CASE WHEN status IN ('won','lost') THEN stake ELSE 0 END) staked,
         SUM(CASE WHEN status IN ('won','lost') THEN payout ELSE 0 END) returned
       FROM coupons WHERE user_id = ?`,
    )
    .get(userId);
  return {
    coupons: view,
    totals: {
      coupons: totals.coupons,
      won: totals.won || 0,
      lost: totals.lost || 0,
      open: totals.open || 0,
      staked: round(totals.staked || 0),
      returned: round(totals.returned || 0),
    },
  };
}

const remove = (userId, id) => getDb().prepare('DELETE FROM coupons WHERE id = ? AND user_id = ?').run(id, userId).changes > 0;

module.exports = { create, list, remove, settle, judgeLeg };
