---
name: quarc-bet
description: Football and basketball statistics, live scores, iddaa odds and bet picks from the Quarc Bet app installed on this PC. Use when the user asks about a match, a team, a league table, how often something happened (goals, corners, cards, quarter points), which bets the statistics favour, or how a bet would have done in the past.
---

# Quarc Bet on this PC

Ask it with its command (it starts the app by itself when needed; a cold start takes up to a minute or two):

```
node "{{BETQ}}" help
node "{{BETQ}}" matches day              # also: live, upcoming, results; --sport basketball; --league "premier"
node "{{BETQ}}" match "Galatasaray - Fenerbahçe"   # or a team name (its next match) or the #id; --all, --last 20, --venue split
node "{{BETQ}}" team "Arsenal" --last 15
node "{{BETQ}}" picks --hours 48 --rate 0.8
node "{{BETQ}}" table "süper lig"
node "{{BETQ}}" bets                      # bet types and keys for simulate / scan
node "{{BETQ}}" simulate 2_101 Üst --line 2.5 --league tur.1
node "{{BETQ}}" scan --sport basketball
node "{{BETQ}}" sql "select ..."          # anything the commands above do not answer
```

For `sql`: `teams(id, sport 1|2, name, league, rank, tracked)`, `matches(id, sport, start unix, comp_code, comp_name,
home_id, away_id, status 'finished'|'scheduled'|'live', home_score, away_score, ht_home, ht_away, periods JSON of
[home,away] per quarter, stats JSON {ch,ca corners; ch1,ca1 first half; yh,ya yellows; rh,ra reds}, timeline JSON,
odds, market_odds)`, `events(iddaa_id, match_id, markets)`. It is read-only. `odds` is iddaa's last price before
kick-off, `market_odds` a foreign bookmaker's (football and NBA: `home`, `draw`, `away`, `line`, `over`, `under`).

When answering from it:
- Whenever odds or bets come up (a test, a ranking, a recommendation), give the foreign bookmaker's price beside
  iddaa's, and say when there is none. An iddaa price of 1.00 means it is not taking that side.
- Say how many matches a number rests on, and where the data is thin.
- These are counts of what happened, not predictions, and a bet picked out of many tries looks better than it is.
  Say so when the answer is about what to bet on.
- A simulation marked `league line` had no line given: it used what was usual in the league. Real bookmakers price
  each match, so never present its money figures as profit that could have been made.
- `picks` lists outcomes that came true often in recent games. That rate is not a chance: in a test on past matches
  (December 2026) it averaged 85% and those bets came true 76%. Whether a bet is worth taking is the verdict after
  the odds (`GOOD PRICE`, `break even`, `not worth it`, `unclear`), judged from the prices alone. Say the bet in
  plain words, give both prices and the verdict, and never call a bet good on its recent games.
- For "the strongest bets of the coming days": if `%LOCALAPPDATA%\QuarcBet\analysis\run.js` exists, run it with node.
  It writes a ranked list that allows for the opponents each team played.
- iddaa writes outcomes as `1`, `0` (draw), `2`, `Alt` (under), `Üst` (over), `Var` (yes), `Yok` (no).
- Only the followed leagues are there (`node "{{BETQ}}" leagues`). Do not fill gaps from memory: say it is not covered.
