#!/usr/bin/env bash
# The VM half of test-db-vm.sh: runs on the VM, in ~/cassy-db-test. Don't run it by hand.
set -euo pipefail
mode="$1"
dir="$HOME/cassy-db-test"
db=cassy-db-test
node_image=node:26-alpine
mariadb_image=mariadb:12.3.4-noble
accounts="cassy_guest cassy_player cassy_staff cassy_admin cassy_jobs"

real_root_sql() {
  (cd "$HOME/cassy-test" && docker compose exec -T db sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf')
}

restore_sql=''
cleanup() {
  status=$?
  if [ "$mode" = real ] && [ -n "$restore_sql" ]; then
    # Backstop: the tests' teardown puts the accounts back; this does it even if they were stopped.
    printf '%s\n' "$restore_sql" | real_root_sql || true
  fi
  docker rm -f -v "$db" >/dev/null 2>&1 || true
  rm -rf "$dir"
  exit "$status"
}
trap cleanup EXIT

node_run() {
  docker run --rm --network "container:$net" --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -e CASSY_DB_PASSWORD -e CASSY_TEST_MODE="$mode" -v "$dir:/app" -w /app/server "$node_image" "$@"
}

echo "installing packages"
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$dir:/app" -w /app "$node_image" \
  npm ci --no-audit --no-fund --loglevel=error

if [ "$mode" = fixtures ]; then
  echo "starting a throwaway database"
  docker run -d --name "$db" -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=werewolf \
    -e MARIADB_USER=dbuser -e MARIADB_PASSWORD=test-only -e TZ=America/Chicago "$mariadb_image" >/dev/null
  # During its first start the server runs without networking; a TCP answer means it's ready.
  for _ in $(seq 90); do
    docker exec "$db" mariadb -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break
    sleep 2
  done
  bash "$dir/server/scripts/prepare-test-db.sh" docker exec -i "$db" mariadb -uroot
  net="$db"
  export CASSY_DB_PASSWORD=''
  echo "deploying the procedures"
  node_run /app/node_modules/.bin/tsx src/db/deploy-procedures.ts
else
  net="$(cd "$HOME/cassy-test" && docker compose ps -q db)"
  # The accounts' password hashes and locks as they are now, as ALTER USER statements
  # (hashes, not passwords; kept in this shell only, never printed).
  in_list="$(printf "'%s'," $accounts)"
  restore_sql="$(echo "SELECT CONCAT('ALTER USER ', QUOTE(User), '@', QUOTE(Host), ' IDENTIFIED VIA ', JSON_VALUE(Priv, '\$.plugin'), ' USING ', QUOTE(JSON_VALUE(Priv, '\$.authentication_string')), IF(JSON_VALUE(Priv, '\$.account_locked') = 1, ' ACCOUNT LOCK', ' ACCOUNT UNLOCK'), ';') FROM mysql.global_priv WHERE User IN (${in_list%,});" | (cd "$HOME/cassy-test" && docker compose exec -T db sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot -N -r'))"
  CASSY_DB_PASSWORD="$(cd "$HOME/cassy-test" && docker compose exec -T db printenv MARIADB_ROOT_PASSWORD)"
  export CASSY_DB_PASSWORD
  echo "checking the VM's procedures are deployed and up to date"
  node_run /app/node_modules/.bin/tsx src/db/deploy-procedures.ts --check
fi

echo "running the database tests ($mode)"
node_run /app/node_modules/.bin/vitest run --config vitest.db.config.ts
