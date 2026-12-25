#!/usr/bin/env bash
# The post collector's comparison, on the dev VM; run by collector-compare.sh,
# don't run it by hand. Copies the rebuild database (cassandraweb-db-1, read
# only) into a throwaway container with no network, gives the copy migration
# 29, the accounts and the procedures, writes every stored thread as XML
# (compare.ts write), reads it with the old parser (old-parse.py in
# cassandraweb:dev, no network) and compares (compare.ts compare). No BGG
# traffic: nothing here has a network but the package install. Prints counts
# and ids only. Removes the container, its volume and this folder at the end.
set -uo pipefail
dir="$HOME/cassy-collector-compare"
db=cassy-collector-compare-db
me="$(id -u):$(id -g)"
cleanup() { docker rm -f -v "$db" >/dev/null 2>&1; rm -rf "$dir"; }
trap cleanup EXIT

docker run -d --name "$db" --network none -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=werewolf \
  -e MARIADB_USER=dbuser -e MARIADB_PASSWORD=throwaway -e TZ=America/Chicago mariadb:12.3.4-noble \
  --innodb-buffer-pool-size=512M --innodb-flush-log-at-trx-commit=0 --innodb-doublewrite=0 >/dev/null || exit 1
for _ in $(seq 120); do docker exec "$db" mariadb -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break; sleep 1; done
q() { docker exec -i "$db" mariadb -uroot -N -B werewolf; }
# The accounts before the copy: since rebuild migration 45 its views run as cassy_owner.
q < "$dir/sql/werewolf_accounts.sql" || { echo "accounts failed"; exit 1; }
echo "copy start $(date +%T)"
docker exec cassandraweb-db-1 sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --routines --triggers werewolf' \
  | docker exec -i "$db" mariadb -uroot werewolf || { echo "copy failed"; exit 1; }
echo "== migration 29 (on the copy)"
q < "$dir/sql/migrations/2026-12-rebuild-29-post-collector.sql" || { echo "migration failed"; exit 1; }
echo "copy ready $(date +%T)"

docker run --rm --user "$me" -e HOME=/tmp -v "$dir:/app" -w /app node:26-alpine \
  npm ci --workspace server --workspace shared --no-audit --no-fund --loglevel=error >/dev/null 2>&1 || { echo "npm ci failed"; exit 1; }
node_run() {
  docker run --rm --network "container:$db" --user "$me" -e HOME=/tmp -e CASSY_DB_HOST=127.0.0.1 -e CASSY_DB_PORT=3306 \
    -e CASSY_DB_PASSWORD= -v "$dir:/app" -w /app/server node:26-alpine /app/node_modules/.bin/tsx "$@"
}
node_run src/db/deploy-procedures.ts | tail -1 || { echo "procedures failed"; exit 1; }
echo "ALTER USER cassy_jobs@'%' IDENTIFIED BY 'throwaway' ACCOUNT UNLOCK;" | q || { echo "jobs account failed"; exit 1; }

echo "write start $(date +%T)"
node_run scripts/collector-compare/compare.ts write /app/out || { echo "write failed"; exit 1; }
echo "old parser start $(date +%T)"
docker run --rm --network none --user "$me" -v "$dir:/p" --entrypoint python3 cassandraweb:dev \
  /p/server/scripts/collector-compare/old-parse.py /p/bin /p/out || { echo "old parser failed"; exit 1; }
echo "compare start $(date +%T)"
node_run scripts/collector-compare/compare.ts compare /app/out || { echo "compare failed"; exit 1; }
echo "done $(date +%T)"
