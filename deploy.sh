#!/usr/bin/env bash
# Usage:
#   bash deploy.sh            pull, then rebuild the web app and the backend
#   bash deploy.sh frontend   rebuild the web app only
#   bash deploy.sh backend    rebuild the backend only

set -e
cd "$(dirname "$0")"

TARGET=${1:-all}

if [ ! -f .env ]; then
  if [ -f ../Quarc_Store/auth/.env ] && grep -q '^JWT_SECRET=' ../Quarc_Store/auth/.env; then
    # The shared login is on this server: take its secret, so nothing has to be typed.
    grep '^JWT_SECRET=' ../Quarc_Store/auth/.env > .env
    echo "Wrote .env with the JWT_SECRET of ../Quarc_Store/auth/.env"
  else
    echo "No .env file. Copy .env.example to .env and set JWT_SECRET (the same value as quarc-auth's)."
    exit 1
  fi
fi

docker network inspect quarcnet-shared >/dev/null 2>&1 || docker network create quarcnet-shared

echo "Pulling latest code..."
git pull --ff-only

case "$TARGET" in
  frontend) docker compose up -d --build --no-deps frontend ;;
  backend)  docker compose up -d --build --no-deps bet-backend ;;
  all)      docker compose up -d --build ;;
  *)        echo "Usage: bash deploy.sh [frontend|backend|all]"; exit 1 ;;
esac

echo "Done. Check with: bash check.sh"
