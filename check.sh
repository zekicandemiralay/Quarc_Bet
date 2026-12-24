#!/usr/bin/env bash
# ============================================================
#  Quarc Bet — health check. Run from the project root:
#    bash check.sh
# ============================================================
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; BOLD='\033[1m'; NC='\033[0m'
FAIL=0
ok()   { printf "  ${GREEN}✓${NC} %s\n" "$1"; }
warn() { printf "  ${YELLOW}⚠${NC} %s\n" "$1"; }
fail() { printf "  ${RED}✗${NC} %s\n" "$1"; FAIL=$((FAIL+1)); }

cd "$(dirname "$0")" || exit 1
[ -f .env ] && { set -a; source .env 2>/dev/null; set +a; } || warn "No .env file found"
HTTPS_PORT=${HTTPS_PORT:-4013}
BASE="https://localhost:${HTTPS_PORT}"

printf "\n${BOLD}Quarc Bet — diagnostic${NC}  $(date '+%Y-%m-%d %H:%M:%S')\n\n"
docker info &>/dev/null || { printf "  ${RED}✗ Docker not accessible (try sudo)${NC}\n"; exit 1; }

for svc in bet-backend frontend; do
  [ -n "$(docker compose ps -q --status running "$svc" 2>/dev/null)" ] && ok "$svc: running" || fail "$svc: not running"
done
docker ps -q --filter "name=quarc-auth" | grep -q . && ok "quarc-auth: running" || fail "quarc-auth: not running (see Quarc_Store/auth/README.md)"

code() { curl -sk -o /dev/null -w "%{http_code}" --max-time 5 "${BASE}$1" || echo 0; }

CODE=$(code /)
[ "$CODE" = "200" ] && ok "HTTPS :${HTTPS_PORT} serves the app" || fail "HTTPS :${HTTPS_PORT} returned ${CODE}"

CODE=$(code /api/matches)
[ "$CODE" = "401" ] && ok "matches require login (401 when anonymous)" || fail "/api/matches anonymous returned ${CODE} (expected 401)"

CODE=$(code /api/auth/me)
[ "$CODE" = "401" ] && ok "shared login reachable (/api/auth/me → 401 when anonymous)" || fail "/api/auth/me returned ${CODE} (expected 401)"

HEALTH=$(curl -sk --max-time 5 "${BASE}/api/health")
if [ -z "$HEALTH" ]; then
  fail "/api/health did not answer"
else
  ok "/api/health reachable through nginx"
  # Read the report inside the backend container, which has Node; the server itself needs nothing extra.
  printf '%s' "$HEALTH" | docker compose exec -T bet-backend node -e '
    let text = "";
    process.stdin.on("data", (d) => (text += d));
    process.stdin.on("end", () => {
      const h = JSON.parse(text);
      const mins = (s) => (s === null ? "never" : `${Math.round(s / 60)} min ago`);
      console.log(`      followed teams: ${h.followedTeams}, matches: ${h.matches}, iddaa events: ${h.events}`);
      console.log(`      iddaa bulletin: ${mins(h.bulletinAgeSeconds)}, fixtures: ${mins(h.fixturesAgeSeconds)}`);
      console.log(`      history loaded: ${h.historyComplete ? "yes" : "still loading"}, score feed: ${h.scoreFeed ? "connected" : "NOT connected"}`);
      for (const [host, s] of Object.entries(h.sources)) if (!s.ok) console.log(`      last request to ${host} failed: ${s.error}`);
    });
  ' || warn "could not read the health report"
fi

echo
[ "$FAIL" -eq 0 ] && printf "${GREEN}${BOLD}All checks passed.${NC}\n" || { printf "${RED}${BOLD}${FAIL} check(s) failed.${NC}\n"; exit 1; }
