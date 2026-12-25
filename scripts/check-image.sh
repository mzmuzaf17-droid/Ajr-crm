#!/usr/bin/env bash
# Installs the CRM in Docker the way docs/deploy.md tells, with fake data, and checks that every command works:
# migrations, first user, health, nightly dump, restore on a new server, moving a live database here.
#   bash scripts/check-image.sh             builds the image first
#   bash scripts/check-image.sh --no-build  uses the image ajr-crm:latest that is already there
# Needs only Docker. Works in its own temporary folder and compose project and removes both.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "${1:-}" = '--no-build' ] || docker build -t ajr-crm:latest .

dir=$(mktemp -d)
export COMPOSE_PROJECT_NAME="ajr-check-$$"
cp docker-compose.example.yml "$dir/docker-compose.yml"
cat > "$dir/docker-compose.override.yml" <<'YML'
services:
  app:
    ports: !override ['127.0.0.1::3000']
YML
cd "$dir"
trap 'code=$?; [ $code = 0 ] || docker compose logs --tail 20 app db || true; docker compose down -v --timeout 2 > /dev/null 2>&1; rm -rf "$dir" 2> /dev/null || true; exit $code' EXIT
step() { echo "== $*"; }
fail() { echo "XATO: $*" >&2; exit 1; }
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U ajr_owner -d "${2:-ajr}" -Atc "$1"; }

step 'secrets (deploy.md 2)'
openssl rand -hex 24 > db_password.txt
cat > app.secrets <<TXT
DATABASE_URL=postgres://ajr_owner:$(cat db_password.txt)@db:5432/ajr
SESSION_SECRET=$(openssl rand -base64 48)
TXT

step 'migrations, before the app starts; the second run changes nothing'
docker compose run --rm -T app node scripts/db-migrate.mjs > first.log
[ "$(grep -c '^applied' first.log)" = "$(docker run --rm ajr-crm:latest sh -c 'ls supabase/migrations/*.sql | wc -l')" ] || fail 'not every migration was applied'
[ -z "$(docker compose run --rm -T app node scripts/db-migrate.mjs)" ] || fail 'the second run applied something'

step 'app and first user'
docker compose up -d --no-build --wait
docker compose exec -T app node scripts/create-user.mjs admin 'Sinov Admin' admin | grep -q 'Temporary password' || fail 'no first user'
curl -fsS "http://$(docker compose port app 3000)/api/health" | grep -q '"ok":true,"demo":false' || fail 'health'
docker run --rm ajr-crm:latest sh -c 'ls /app/app.secrets /app/db_password.txt /app/backups 2> /dev/null' && fail 'a secret is in the image'

step 'dump (deploy.md 4) and restore on a new, empty server'
docker compose exec -T backup sh -c 'pg_dump -Fc > /backups/ajr-check.dump'
docker compose exec -T backup cat /backups/ajr-check.dump > check.dump
docker compose down -v --timeout 2 > /dev/null 2>&1
docker compose run --rm -T app node scripts/db-migrate.mjs > /dev/null
docker compose exec -T db pg_restore -U ajr_owner -d ajr --clean --if-exists --exit-on-error --single-transaction < check.dump
[ "$(sql "select login from public.users")" = 'admin' ] || fail 'the restored database has no admin'
docker compose up -d --no-build --wait
curl -fsS "http://$(docker compose port app 3000)/api/health" | grep -q '"ok":true,"demo":false' || fail 'health after the restore'

step 'move a live database to this server (deploy.md 9)'
docker compose stop app > /dev/null 2>&1
sql 'alter database ajr rename to old' postgres > /dev/null
sql 'create database ajr' postgres > /dev/null
docker compose run --rm -T -e OLD_DATABASE_URL="postgres://ajr_owner:$(cat db_password.txt)@db:5432/old" app node scripts/db-move.mjs | tail -1
[ "$(sql "select login from public.users")" = 'admin' ] || fail 'the moved database has no admin'
[ "$(sql 'show default_transaction_read_only' old)" = 'on' ] || fail 'the old database still accepts writes'
docker compose up -d --no-build --wait
echo 'OK'
