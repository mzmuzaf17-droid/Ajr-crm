#!/usr/bin/env bash
# Installs the CRM in Docker the way docs/deploy.md tells, with fake data, and checks that every command works:
# migrations, first user, health, dump, restore on a new server and after an update, moving a live database here.
#   bash scripts/check-image.sh
# Needs only Docker and git. Works in its own temporary folder, image and compose project and removes them.
# DOCKER_BUILD_ARGS: more words for "docker build", such as a proxy.
set -euo pipefail
cd "$(dirname "$0")/.."

dir=$(mktemp -d)
image="ajr-crm:check-$$"
export COMPOSE_PROJECT_NAME="ajr-check-$$"
trap 'code=$?; cd "$dir"; [ $code = 0 ] || docker compose logs --tail 20 app db 2> /dev/null || true; docker compose down -v --timeout 2 > /dev/null 2>&1; docker rmi "$image" "$image-build" > /dev/null 2>&1; rm -rf "$dir" 2> /dev/null || true; exit $code' EXIT
step() { echo "== $*"; }
fail() { echo "XATO: $*" >&2; exit 1; }
sql() { docker compose exec -T db psql -v ON_ERROR_STOP=1 -U ajr_owner -d "${2:-ajr}" -Atc "$1"; }
healthy() { curl -fsS "http://$(docker compose port app 3000)/api/health" | grep -q '"ok":true,"demo":false' || fail "health: $1"; }

step 'build, with the secrets of a server lying next to the code'
mkdir "$dir/code"
git ls-files -z | tar --null -T - -c | tar -x -C "$dir/code"
mkdir "$dir/code/backups" "$dir/code/old"
for f in app.secrets db_password.txt docker-compose.yml backups/a.txt old/a.dump; do echo ajr-fake-secret > "$dir/code/$f"; done
read -ra more <<< "${DOCKER_BUILD_ARGS:-}"
# The stage that sees the code is checked too: its layers stay on the server.
docker build -q ${more[@]+"${more[@]}"} --target build -t "$image-build" "$dir/code" > /dev/null
docker build -q ${more[@]+"${more[@]}"} -t "$image" "$dir/code" > /dev/null
for i in "$image-build" "$image"; do
  found=$(docker run --rm "$i" sh -c 'find /app -name node_modules -prune -o -type f -print0 | xargs -0 grep -lx ajr-fake-secret || true')
  [ -z "$found" ] || fail "a secret is in the image: $found"
done

cp docker-compose.example.yml "$dir/docker-compose.yml"
cat > "$dir/docker-compose.override.yml" <<YML
services:
  app:
    image: $image
    ports: !override ['127.0.0.1::3000']
YML
cd "$dir"

step 'secrets (deploy.md 2)'
(
  umask 077
  mkdir -m 700 backups
  openssl rand -hex 24 > db_password.txt
  cat > app.secrets <<TXT
DATABASE_URL=postgres://ajr_owner:$(cat db_password.txt)@db:5432/ajr
SESSION_SECRET=$(openssl rand -base64 48)
TXT
)
migrate() { docker compose run --rm -T app node scripts/db-migrate.mjs; }
up() { docker compose up -d --no-build --wait > /dev/null 2>&1 || fail 'the app does not start'; }
# deploy.md 4: into a new database first; the current one stays under another name. "$2": the time in the names.
restore() {
  docker compose exec -T db createdb -U ajr_owner "ajr_yangi_$2" &&
    docker compose exec -T db pg_restore -U ajr_owner -d "ajr_yangi_$2" --exit-on-error --single-transaction < "$1" &&
    docker compose stop app > /dev/null 2>&1 &&
    docker compose exec -T db psql -q -U ajr_owner -d postgres -v ON_ERROR_STOP=1 -1 -c "alter database ajr rename to ajr_eski_$2" -c "alter database ajr_yangi_$2 rename to ajr" &&
    migrate &&
    up
}

step 'an older version (9 migrations less), its first user and a dump'
docker compose run --rm -T app sh -c 'ls supabase/migrations/*.sql | tail -9 | xargs rm && node scripts/db-migrate.mjs' > old.log
up
docker compose exec -T app node scripts/create-user.mjs admin 'Sinov Admin' admin | grep -q 'Temporary password' || fail 'no first user'
docker compose exec -T backup sh -c 'pg_dump -Fc > /backups/ajr-old.dump'
docker compose exec -T backup cat /backups/ajr-old.dump > old.dump

step 'update (deploy.md 3); the second run changes nothing'
migrate > new.log
[ "$(cat old.log new.log | grep -c '^applied')" = "$(docker run --rm "$image" sh -c 'ls supabase/migrations/*.sql | wc -l')" ] || fail 'not every migration was applied'
[ "$(grep -c '^applied' new.log)" = 9 ] || fail 'the update applied something else'
[ -z "$(migrate)" ] || fail 'the second run applied something'
healthy 'after the update'
docker compose exec -T backup sh -c 'pg_dump -Fc > /backups/ajr-new.dump'
docker compose exec -T backup cat /backups/ajr-new.dump > new.dump

step 'a broken dump leaves the live database and the app alone (deploy.md 4)'
head -c $(($(wc -c < old.dump) / 2)) old.dump > broken.dump
if restore broken.dump 0 > restore.log 2>&1; then fail 'half a dump was restored'; fi
[ "$(sql 'select login from public.users')" = 'admin' ] || fail 'a broken dump changed the live database'
healthy 'after a broken dump'

step 'back to the dump of before the update (deploy.md 4)'
restore old.dump 1 > restore.log
[ "$(grep -c '^applied' restore.log)" = 9 ] || fail 'the old dump was not brought up to date'
[ "$(sql 'select login from public.users')" = 'admin' ] || fail 'the restored database has no admin'
[ "$(sql 'select login from public.users' ajr_eski_1)" = 'admin' ] || fail 'the database of before the restore is gone'
healthy 'after the restore'
docker compose stop app > /dev/null 2>&1
docker compose exec -T db psql -q -U ajr_owner -d postgres -v ON_ERROR_STOP=1 -1 -c 'alter database ajr rename to ajr_xato' -c 'alter database ajr_eski_1 rename to ajr'
up
[ -z "$(migrate)" ] || fail 'the database of before the restore did not come back'
healthy 'back on the database of before the restore'

step 'a dump on a new, empty server'
docker compose down -v --timeout 2 > /dev/null 2>&1
migrate > /dev/null
restore new.dump 2 > restore.log
[ ! -s restore.log ] || fail 'the new dump needed migrations'
[ "$(sql 'select login from public.users')" = 'admin' ] || fail 'the restored database has no admin'
healthy 'on the new server'

step 'move a live database to this server (deploy.md 9)'
docker compose stop app > /dev/null 2>&1
sql 'alter database ajr rename to old' postgres > /dev/null
sql 'create database ajr' postgres > /dev/null
OLD_DATABASE_URL="postgres://ajr_owner:$(cat db_password.txt)@db:5432/old"
export OLD_DATABASE_URL
docker compose run --rm -T -e OLD_DATABASE_URL app node scripts/db-move.mjs | tail -1
[ "$(sql 'select login from public.users')" = 'admin' ] || fail 'the moved database has no admin'
[ "$(sql 'show default_transaction_read_only' old)" = 'on' ] || fail 'the old database still accepts writes'
up
healthy 'after the move'
if docker compose run --rm -T -e OLD_DATABASE_URL app node scripts/db-move.mjs --reopen; then fail 'a finished move was undone without --force'; fi
docker compose run --rm -T -e OLD_DATABASE_URL app node scripts/db-move.mjs --reopen --force
[ "$(sql 'show default_transaction_read_only' old)" = 'off' ] || fail 'the old database was not opened again'
echo 'OK'
