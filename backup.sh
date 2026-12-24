#!/usr/bin/env bash
# ============================================================
#  Quarc Bet — data backup. Run from the project directory:
#    bash backup.sh
#
#  Creates ./backup_YYYYMMDD_HHMMSS/
#    bet.db   the SQLite database: match history, iddaa bets and everyone's virtual coupons
#    .env     the secrets
# ============================================================
set -e
cd "$(dirname "$0")"

BACKUP_DIR="./backup_$(date +%Y%m%d_%H%M%S)"
mkdir -p "$BACKUP_DIR"
echo "Backing up to $BACKUP_DIR ..."

[ -n "$(docker compose ps -q --status running bet-backend)" ] || {
  echo "ERROR: the backend is not running. Start it first: docker compose up -d bet-backend"
  exit 1
}

# SQLite's own backup, taken while the app keeps running: a plain copy could miss what is still in the WAL file.
echo "  · Exporting bet.db ..."
docker compose exec -T bet-backend node -e "require('/app/src/db').initDb().backup('/tmp/bet-backup.db').catch((e) => { console.error(e.message); process.exit(1); })"
docker compose cp bet-backend:/tmp/bet-backup.db "$BACKUP_DIR/bet.db"
docker compose exec -T bet-backend rm -f /tmp/bet-backup.db

echo "  · Copying .env ..."
cp .env "$BACKUP_DIR/.env"
chmod 600 "$BACKUP_DIR/.env"

echo
echo "Backup complete: $BACKUP_DIR ($(du -sh "$BACKUP_DIR/bet.db" | awk '{print $1}'))"
