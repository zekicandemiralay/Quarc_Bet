# Quarc Bet

Live scores in the style of Maçkolik, with statistics for the bets iddaa offers: for each match, in how many of
the teams' recent games each pick came true. A private app of the Quarc suite: it signs in with the shared Quarc
account, and it is not listed in Quarc Store.

It never takes a bet and never touches money. Coupons in the app are virtual.

## What it does

- **Matches**: live, the next 24 hours, upcoming and results, with scores pushed to the screen as they change
  (quarter by quarter in basketball).
- **Match page**: every supported iddaa bet with its odds and hit counts for the home team, the away team and
  their meetings (last 5/10/15/20, all matches or home/away only), an over/under explorer for any line, recent
  matches, the table, and live events. Team numbers: goals or points per match, over/under and both-teams-score
  shares, clean sheets, half times, corners, cards, quarter by quarter.
- **Picks**: the choices of the coming matches that came true most often. Each is said in plain words, with iddaa's odd, a foreign
  bookmaker's where it has that bet, and whether the prices make it worth taking (never the past record).
- **Simulation**: "what if I had played this on every past match?", judging each match only on what was known
  before it. It can try all bets at once, and lists only what did better than betting blindly. A basketball line
  left empty is what was usual in the league before each match; iddaa prices every match's own line, so money counted
  that way flatters.
- **Coupons**: virtual coupons, settled by themselves when the matches end.
- Turkish and English, light and dark.

**Followed**, every team of:

- football: Süper Lig, Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Eredivisie, Portugal, Belgium,
  Scotland, Austria and Greece (with their Champions, Europa and Conference League matches);
- basketball: Basketbol Süper Ligi, NBA, EuroLeague, Spain ACB, France Pro A, Germany BBL, Italy Serie A and
  Greece A1. A basketball team appears once iddaa lists one of its league matches.

`backend/src/config.js` is the list.

## Where the data comes from

| Source | Used for |
|---|---|
| iddaa's public sportsbook and statistics services | offered bets and odds, team histories (with basketball quarter scores), live scores |
| ESPN's public endpoints | football tables, fixtures, results, match events; a foreign bookmaker’s odds for football and the NBA (not iddaa’s) |
| [football-data.co.uk](https://www.football-data.co.uk)'s free fixtures file | European bookmakers' result and 2.5 goal odds, twice a week (private use; blocked in Turkey) |

Both are free and undocumented, so either can change without notice. `bash check.sh` shows which source last
failed. The Turkish Basketball Federation's site and Sofascore refuse automated access, and the app does not
work around that.

Limits worth knowing:

- iddaa opens odds only some time before a match. Until then the match shows statistics for standard lines.
- Basketball history comes from what iddaa lists for upcoming games, so it is thin at first and grows as rounds
  are played.
- Beside iddaa's odds the app shows a foreign bookmaker's (from ESPN), and keeps the last price of both before
  kick-off on every match. For football it covers the result, double chance (worked out from the result), one total
  and, where DraftKings lists them, team goals, corners, first-half bets and both teams to score. For the NBA: the
  winner, one total, the handicap, the first-half handicap and overtime. Other leagues and cups often have none.
- A football match page also lists European bookmakers (Bet365, bwin, Paddy Power and others) for the result and 2.5 goals,
  for the followed domestic leagues except Austria's. They are up to some days old. The verdict on a bet
  comes from the current DraftKings price unless you choose one of them ("Hangi büroya göre"); each bet also shows
  the iddaa odd it would need to be worth taking. None of this covers basketball.
- The simulation counts money at those foreign closing odds, and at iddaa's for matches played since the app has
  been running. Other bets are counted at the price you type in.
- A pick that often came true in the past is not likely to make money. The simulation is there to show that
  honestly.

## Run it on the server

It needs Docker, the shared login (`quarc-auth`, in Quarc_Store/auth) running on the same server, and the
server's Tailscale certificate in `/var/lib/tailscale/certs`.

```bash
git clone https://github.com/zekicandemiralay/Quarc_Bet.git
cd Quarc_Bet
bash deploy.sh      # takes JWT_SECRET from ../Quarc_Store/auth/.env if there is no .env yet
bash check.sh
```

The web app is then at **https://quarcnet0.tail84500c.ts.net:4013**.

The first start loads about a season and a half of football history and takes some minutes. Old closing odds are
then filled in slowly over a few hours. Nothing needs to be done for either.

If `quarcnet0` is not the server's name, change it in `frontend/nginx.conf`, `desktop/src-tauri/tauri.conf.json`,
`desktop/src-tauri/capabilities/default.json` and `.github/workflows/release.yml`.

| Command | What it does |
|---|---|
| `bash deploy.sh [frontend\|backend]` | pull and rebuild |
| `bash check.sh` | health check |
| `bash backup.sh` | copy the database and `.env` into `./backup_<time>/` |
| `bash restore.sh <dir>` | put a backup back |

## On one PC, without the server

The same app for the person at a Windows PC, with Node.js 22 or newer:

```powershell
powershell -ExecutionPolicy Bypass -File local\install.ps1
```

It installs under `%LOCALAPPDATA%\QuarcBet` and adds **Quarc Bet** to the Start menu and the desktop. There is no
sign-in: it listens on `127.0.0.1` only. It fetches its own data while it runs. `%LOCALAPPDATA%\QuarcBet\betq.cmd help`
asks it things from a terminal; `-ClaudeSkill` also tells Claude Code on this PC how to use that command,
`-Autostart` starts it at sign-in to Windows, and `-Uninstall` removes it (the data stays).

## Install the apps

Download from [the latest release](https://github.com/zekicandemiralay/Quarc_Bet/releases/latest):

- **Android**: `Quarc-Bet-Android.apk`. Allow "install unknown apps" for the browser or file manager, then open it.
- **Windows**: `..._x64-setup.exe`.

Tailscale must be connected on the device. The apps check GitHub for newer versions and offer them.

## Release a new version

Push a tag: `git tag v1.0.1 && git push origin v1.0.1`. GitHub Actions runs the tests, builds the Windows
installer and the signed APK, and publishes the release. The server is updated separately with `bash deploy.sh`.

Signing uses the repository secrets `KEYSTORE_BASE64` and `KEYSTORE_PASSWORD` (key alias `quarc-bet`). The same
keystore and its password are kept in `mobile/`, outside git. **Keep that file**: Android accepts an update only
if it is signed with the same key.

## Development

```bash
cd backend && npm ci && npm test     # JWT_SECRET=... npm run dev   (port 3013)
cd frontend && npm ci && npm test    # npm run dev proxies /api to 3013 and /api/auth to 3002
```

This folder is synced by Proton Drive. Install and build in a copy outside it: a synced `node_modules` or
`target` folder causes conflict copies.
