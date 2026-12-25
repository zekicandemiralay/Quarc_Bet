# Quarc Bet: notes for working on this code

See README.md for what the app does and how it is run. This file is what is easy to get wrong.

## Layout

- `backend/` Node (Express, better-sqlite3). `src/sources` talk to the outside, `src/jobs` keep data current,
  `src/core` is the logic (markets, stats, simulate, coupons, live), `src/routes/api.js` the whole API.
- `frontend/` Vite, React, Tailwind, zustand, i18next. Turkish is the default language.
- `mobile/` Capacitor 6 Android shell (the web build is bundled, `VITE_API_URL` points at the server).
- `desktop/` Tauri 2 Windows shell: a window showing the server's web app.
- `local/` The app installed on one PC (install.ps1): the same backend without sign-in on 127.0.0.1, and `betq`,
  its query command. A new API field or route that people would ask about should be shown by `betq` too.

## Rules

- Statistics must be right. A bet type is supported only if `core/markets.js` can decide it from a stored result,
  and it has a test. An unknown iddaa market is left out, never guessed.
- iddaa notation stays as iddaa writes it: outcomes `1`, `0` (draw), `2`, `Alt`, `Üst`, `Var`, `Yok`. Markets are
  keyed `${t}_${st}`.
- Football result bets are on 90 minutes; basketball ones include overtime unless the market says otherwise.
- The simulation must never use a match, or anything after it, to judge that match.
- A simulated line never comes from the two teams' own recent games: at their middle value no pick can ever qualify.
- A source's zero is not always a count: ESPN sends all-zero statistics for matches it does not track
  (`sources/espn.js`). Missing numbers stay null, so they are left out.
- iddaa's score feed fills a half-time score while the first half is still being played (it is the score so far):
  `core/live.js` takes it only once that half is over. Basketball half time arrives as "stopped", not as its own status.
- Its basketball quarter list leaves out overtime, and at a break can lose the quarter just played for minutes
  (`withOvertime` and `keepQuarters` in `sources/iddaa.js`). The score itself (`c`) stays right.
- Outside sources: keep the honest User-Agent and the per-host gaps in `sources/http.js`. A source that refuses
  automated access is not used.
- `matches.odds` is iddaa's last price before kick-off, `matches.market_odds` a foreign bookmaker's
  (`jobs/foreign.js`: the current one while the match is to come, the closing one afterwards; `more` in it holds
  DraftKings' other bet types, which keep the last price before the start). Wherever iddaa's
  price is shown, show the foreign one beside it, and only for the very same bet (`foreignPrice`; double chance is
  worked out from the three result prices).
- iddaa lists 1.00 for a side it is not taking bets on: that is no price.
- football-data.co.uk (`sources/footballdata.js`, European bookmakers) allows private use and two automated downloads
  a week: `jobs/books.js` keeps to that across restarts. Do not poll it more often or add files to the download. Its
  prices are days old: they are shown (`book_odds`, the match page), and judge a bet only when the person picks that
  bookmaker (the `judge` query parameter); DraftKings judges by default and fills in. It is blocked in Turkey, so
  the PC app has none; `/api/health` (`europeanOdds`) says what the server read and which names found no match.
- ESPN's `propBets` do not say over or under, yes or no. They come over (yes) first, and `parseProps` uses
  over/under pairs only where the lines prove it. Basketball's have one line each, so they are not read.
- Whether a bet is worth taking is judged from prices only (`worth` in `core/markets.js`: the foreign bookmaker's
  chance, else iddaa's own without its margin), never from hit rates. The odd a bet would need (`goodFrom`) is shown
  only against a foreign price. The screens say the bet in words
  (`core/words.js`): a new bet type needs its sentence there.
- No default for `JWT_SECRET`.
- `local/server.js` has no sign-in: it must keep listening on 127.0.0.1 only and refusing other Host names and origins.

## Gotchas

- The backend's compose service is `bet-backend`: other apps have a `backend` on the shared network.
- Do not `npm install` or build inside this synced folder; copy it elsewhere first. Never `git add -A` blindly:
  Proton Drive can leave conflict copies named `(# ... #)`.
- The look is a results page: ruled full-width sheets (`.sheet`, `.bar`, `.seg`, `.tabs` in `index.css`), square
  corners, one highlighter colour. No rounded cards, pill chips, emoji or gradients: the owner rejected that as
  looking AI-made.
- The page is `lang="tr"`, so CSS `uppercase` turns "Clippers" into "CLİPPERS": upper-case only the app's own words,
  never a team or competition name.
- `useEffect` bodies need braces. Newer browsers return a Promise from `scrollTo`, which React calls as cleanup.
- Not in Quarc Store: no sign-in kit, promo or required-update gate.
- The Android build needs Java 17 (CI); Gradle 8.2.1 does not run on Java 21.
- A new host name or port means editing nginx.conf, tauri.conf.json, capabilities/default.json and release.yml.
