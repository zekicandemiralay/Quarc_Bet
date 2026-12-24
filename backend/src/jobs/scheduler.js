// Runs everything that keeps the data current. Each job waits for itself: no run ever overlaps the previous one.
const config = require('../config');
const live = require('../core/live');
const coupons = require('../core/coupons');
const { connectScoreFeed } = require('../sources/iddaaSocket');
const follow = require('./follow');
const fixtures = require('./fixtures');
const bulletin = require('./bulletin');
const foreign = require('./foreign');
const books = require('./books');

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let feed = null;
// Set once the first round of tables, fixtures and bulletin is in (or has been given up on).
let primed = false;

/** `every` ms after each successful run; `retry` ms after a failed one. */
function loop(name, every, fn, { delay = 0, retry = Math.min(every, MINUTE) } = {}) {
  let lastLog = 0;
  const run = async () => {
    let ok = true;
    try {
      ok = (await fn()) !== false;
    } catch (err) {
      ok = false;
      // A source that is down would otherwise fill the log every few seconds.
      if (Date.now() - lastLog > 5 * MINUTE) {
        lastLog = Date.now();
        console.warn(`[${name}] ${err.message}`);
      }
    }
    setTimeout(run, ok ? every : retry).unref();
  };
  setTimeout(run, delay).unref();
}

/** First data, in the order that lets the two sources recognise each other's teams. */
async function prime() {
  for (let attempt = 1; ; attempt += 1) {
    await follow.refreshFootball();
    if (follow.trackedCount(config.FOOTBALL) > 0 || attempt >= 3) break;
    await sleep(10000);
  }
  await fixtures.refreshCurrent();
  await bulletin.refreshNames();
  await bulletin.refreshBulletin();
  try {
    // Now that the league's teams are known, their European matches are recognised on a second pass.
    if (await follow.refreshBasketball()) await bulletin.refreshBulletin();
  } catch (err) {
    console.warn(`[follow] basketball: ${err.message}`);
  }
  console.log(`[start] following ${follow.trackedCount(config.FOOTBALL)} football and ${follow.trackedCount(config.BASKETBALL)} basketball teams`);
}

async function start() {
  feed = connectScoreFeed({
    onScore: (score) => live.onSocketScore(score),
    onState: (connected) => console.log(`[live] score feed ${connected ? 'connected' : 'lost, reconnecting'}`),
  });
  try {
    await prime();
  } catch (err) {
    console.warn(`[start] ${err.message}`);
  }
  primed = true;

  loop('bulletin', MINUTE, bulletin.refreshBulletin, { delay: MINUTE });
  loop('markets', 20 * 1000, () => bulletin.refreshStaleMarkets(6), { delay: 5000 });
  loop('history', 10 * 1000, () => bulletin.refreshStaleHistory(4));
  loop('details', 3 * 1000, () => bulletin.drainDetails(10), { delay: 8000 });

  // Live: iddaa's changes every few seconds (the push feed is quicker still), ESPN a little less often.
  let tick = 0;
  loop('live', 4000, async () => {
    tick += 1;
    live.takePollRequest();
    await live.pollIddaa();
    if (tick % 3 === 0) await live.pollEspn();
  }, { retry: 8000 });
  loop('live-push', 1000, async () => {
    if (live.takePollRequest()) await live.pollIddaa();
  });
  loop('finalize', 90 * 1000, live.finalize, { delay: 20000 });
  loop('prune', 5 * MINUTE, async () => live.prune(), { delay: 5 * MINUTE });

  loop('fixtures', 10 * MINUTE, () => fixtures.refreshCurrent(), { delay: 10 * MINUTE });
  loop('backfill', 6 * HOUR, () => fixtures.backfill(), { delay: 3000, retry: 30 * MINUTE });
  loop('standings', 3 * HOUR, follow.refreshFootball, { delay: 3 * HOUR });
  loop('basketball-standings', 3 * HOUR, follow.refreshBasketball, { delay: 30 * MINUTE, retry: 10 * MINUTE });
  loop('names', 24 * HOUR, bulletin.refreshNames, { delay: 24 * HOUR, retry: 30 * MINUTE });
  // Foreign bookmakers' prices: today's for the matches to come, and the closing ones of old matches (a slow trickle
  // until there is nothing left to ask).
  foreign.askAgain();
  loop('odds', MINUTE, () => foreign.refreshComing(20), { delay: 30 * 1000, retry: 10 * MINUTE });
  loop('old-odds', 15 * 1000, () => foreign.fillClosing(60), { delay: MINUTE, retry: 10 * MINUTE });
  // European bookmakers: the file is downloaded twice a week at most, the job itself sees to that.
  loop('books', HOUR, () => books.refresh(), { delay: 2 * MINUTE, retry: HOUR });
  loop('coupons', 2 * MINUTE, async () => coupons.settle(), { delay: MINUTE });
}

const feedStatus = () => feed?.status || { connected: false };

module.exports = { start, feedStatus, isPrimed: () => primed };
