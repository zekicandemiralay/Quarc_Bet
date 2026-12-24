#!/usr/bin/env bash
# ============================================================
#  Quarc Bet — data restore. Run from the project directory:
#    bash restore.sh ./backup_20261224_120000
# ============================================================
set -e
cd "$(dirname "$0")"

BACKUP_DIR="$1"
if [ -z "$BACKUP_DIR" ] || [ ! -f "$BACKUP_DIR/bet.db" ]; then
  echo "Usage: bash restore.sh <backup-dir>   (it must contain bet.db)"
  exit 1
fi
[ -f .env ] || cp "$BACKUP_DIR/.env" .env

echo "Restoring from $BACKUP_DIR ..."
docker compose up -d --build bet-backend
docker compose stop bet-backend

# The old WAL files belong to the old database and must not be replayed into the restored one.
docker compose run --rm --no-deps --user root -v "$(cd "$BACKUP_DIR" && pwd):/backup:ro" --entrypoint sh bet-backend \
  -c 'rm -f /app/data/bet.db-wal /app/data/bet.db-shm && cp /backup/bet.db /app/data/bet.db && chown node:node /app/data/bet.db'

docker compose up -d
echo
echo "Restore complete. Check with: bash check.sh"
