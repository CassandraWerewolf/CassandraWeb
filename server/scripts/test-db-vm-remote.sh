#!/usr/bin/env bash
# The VM half of test-db-vm.sh: runs on the VM, in ~/cassy-db-test-<run>. Don't run it by hand.
set -euo pipefail
mode="$1"
run="$2"
dir="$HOME/cassy-db-test-$run"
db="cassy-db-test-$run"
node_image=node:26-alpine
mariadb_image=mariadb:12.3.4-noble
valkey="cassy-valkey-test-$run"
valkey_image=valkey/valkey:9.2.2-alpine
accounts="cassy_guest cassy_player cassy_staff cassy_admin cassy_jobs cassy_live"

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
  docker rm -f -v "$valkey" "$db" >/dev/null 2>&1 || true
  rm -rf "$dir"
  exit "$status"
}
trap cleanup EXIT

if [ "$mode" = real ]; then
  # Real-data runs change the shared cassy_ accounts: one at a time (waits up to 30 minutes).
  exec 9>"$HOME/.cassy-db-test-real.lock"
  flock -w 1800 9 || { echo "another --real run has held the lock for 30 minutes" >&2; exit 1; }
fi

node_run() {
  docker run --rm --network "container:$net" --user "$(id -u):$(id -g)" -e HOME=/tmp \
    -e CASSY_DB_PASSWORD -e CASSY_TEST_MODE="$mode" \
    -e CASSY_TEST_VALKEY_URL -e CASSY_TEST_VALKEY_API_PASSWORD -e CASSY_TEST_VALKEY_JOBS_PASSWORD -v "$dir:/app" -w /app/server "$node_image" "$@"
}

echo "installing packages"
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$dir:/app" -w /app "$node_image" \
  npm ci --workspace server --workspace shared --no-audit --no-fund --loglevel=error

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

  echo "starting a throwaway Valkey"
  # Production's ACL users with fresh throwaway passwords (stored hashed; the file
  # is removed with the copy), reached on 127.0.0.1 inside the database's network.
  CASSY_TEST_VALKEY_API_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  CASSY_TEST_VALKEY_JOBS_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  hash() { printf '%s' "$1" | sha256sum | cut -d' ' -f1; }
  mkdir -p "$dir/valkey"
  cat > "$dir/valkey/users.acl" <<ACL
user default off
user api on #$(hash "$CASSY_TEST_VALKEY_API_PASSWORD") resetchannels &live:* resetkeys -@all +subscribe +unsubscribe +publish +ping
user jobs on #$(hash "$CASSY_TEST_VALKEY_JOBS_PASSWORD") resetchannels &live:* resetkeys -@all +publish +ping
ACL
  chmod 644 "$dir/valkey/users.acl"
  docker run -d --name "$valkey" --network "container:$db" -v "$dir/valkey:/etc/valkey:ro" "$valkey_image" \
    valkey-server --bind 127.0.0.1 --port 6379 --aclfile /etc/valkey/users.acl --save '' --appendonly no >/dev/null
  for _ in $(seq 30); do
    docker exec "$valkey" valkey-cli --user api --pass "$CASSY_TEST_VALKEY_API_PASSWORD" --no-auth-warning ping 2>/dev/null | grep -q PONG && break
    sleep 1
  done
  export CASSY_TEST_VALKEY_URL=redis://127.0.0.1:6379 CASSY_TEST_VALKEY_API_PASSWORD CASSY_TEST_VALKEY_JOBS_PASSWORD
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
