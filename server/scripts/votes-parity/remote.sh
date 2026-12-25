#!/usr/bin/env bash
# The vote scanner's parity check, on the dev VM; run by votes-parity.sh, don't
# run it by hand. Copies the rebuild database (cassandraweb-db-1, read only)
# into a throwaway container with no network, readies it (prepare.sql), runs
# the real Perl scanner in the old site's image (cassandraweb:dev) and the
# TypeScript (parity.ts) in node:26-alpine against the copy, and prints counts
# and ids only. Removes the container, its volume and this folder at the end.
set -uo pipefail
dir="$HOME/cassy-votes-parity"
db=cassy-votes-parity-db
me="$(id -u):$(id -g)"
cleanup() { docker rm -f -v "$db" >/dev/null 2>&1; rm -rf "$dir"; }
trap cleanup EXIT

docker run -d --name "$db" --network none -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=werewolf \
  -e MARIADB_USER=dbuser -e MARIADB_PASSWORD=throwaway -e TZ=America/Chicago mariadb:12.3.4-noble \
  --innodb-buffer-pool-size=512M --innodb-flush-log-at-trx-commit=0 --innodb-doublewrite=0 >/dev/null || exit 1
for _ in $(seq 120); do docker exec "$db" mariadb -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break; sleep 1; done
echo "copy start $(date +%T)"
docker exec cassandraweb-db-1 sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --routines --triggers werewolf' \
  | docker exec -i "$db" mariadb -uroot werewolf || { echo "copy failed"; exit 1; }
docker exec -i "$db" mariadb -uroot werewolf < "$dir/server/scripts/votes-parity/prepare.sql" || { echo "prepare failed"; exit 1; }
echo "copy ready $(date +%T)"

docker run --rm --user "$me" -e HOME=/tmp -v "$dir:/app" -w /app node:26-alpine \
  npm ci --workspace server --workspace shared --no-audit --no-fund --loglevel=error >/dev/null 2>&1 || { echo "npm ci failed"; exit 1; }
node_run() {
  docker run --rm --network "container:$db" --user "$me" -e HOME=/tmp -e CASSY_DB_HOST=127.0.0.1 -e PARITY_GAMES \
    -v "$dir:/app" -w /app/server node:26-alpine /app/node_modules/.bin/tsx scripts/votes-parity/parity.ts "$@"
}
mkdir -p "$dir/out"
node_run plan /app/out || { echo "plan failed"; exit 1; }

echo "perl start $(date +%T)"
docker run --rm --network "container:$db" --user "$me" -e MYSQL_HOST=127.0.0.1 -e MYSQL_USER=root -e MYSQL_PASSWORD= \
  -e MYSQL_DATABASE=werewolf -v "$dir:/p" -w /p/bin --entrypoint sh cassandraweb:dev -c '
    while read -r g a; do
      perl scan_posts_for_votes.pl "$g" "$a" short.txt > "/p/out/perl/$g-$a.out" 2> "/p/out/perl/$g-$a.err"
      echo $? > "/p/out/perl/$g-$a.rc"
    done < /p/out/segments.txt' || { echo "perl failed"; exit 1; }
echo "perl done $(date +%T)"

node_run compare /app/out || { echo "compare failed"; exit 1; }
echo "== report"
cat "$dir/out/report.json"; echo
