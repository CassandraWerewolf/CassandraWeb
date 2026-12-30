#!/usr/bin/env bash
# Runs the database tests on this Mac with Docker (OrbStack): npm run test:db
#
#   npm run test:db            a throwaway database with the test data: every test
#   npm run test:db -- --real  the real-data copy (npm run db:copy): read-only tests only
#
# Fixtures: a throwaway MariaDB with the test data and a throwaway Valkey with
# production's ACL users, in containers of their own (names end in this run's id,
# so runs from two worktrees can overlap), reachable on 127.0.0.1 only. Both are
# removed afterwards, whatever happens. Real: the tests give the cassy_ accounts a
# password for the run and put back exactly what they had (test/db/setup.ts);
# --real runs take turns, since they share the copy's accounts. Either way the
# tests run with this Mac's Node and the packages already installed, so nothing is
# copied. (--local, the old name for the default, still works.)
set -euo pipefail
command -v docker >/dev/null || { echo "docker not found: install OrbStack (brew install --cask orbstack)" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "Docker isn't running: open OrbStack" >&2; exit 2; }

mode=fixtures
case "${1:-}" in
  ""|--local) ;;
  --real) mode=real ;;
  *) echo "usage: $0 [--real]" >&2; exit 2 ;;
esac
here="$(cd "$(dirname "$0")" && pwd)"
server="$(cd "$here/.." && pwd)"
node_modules_bin="$(cd "$server/.." && pwd)/node_modules/.bin"
# The same clock as the containers in production and CI (UTC), whatever this Mac's time zone.
export TZ=UTC

if [ "$mode" = real ]; then
  copy=cassy-copy
  docker container inspect "$copy" >/dev/null 2>&1 || { echo "no real-data copy: make it with npm run db:copy" >&2; exit 2; }
  # One --real run at a time (waits up to 30 minutes).
  lock="${TMPDIR:-/tmp}/cassy-db-test-real.lock"
  got=''
  for _ in $(seq 1800); do mkdir "$lock" 2>/dev/null && { got=1; break; }; sleep 1; done
  [ -n "$got" ] || { echo "another --real run has held $lock for 30 minutes (if none is running, rmdir it)" >&2; exit 1; }
  trap 'rmdir "$lock"' EXIT INT TERM
  # Root's password from the copy's settings, in this shell only (never printed).
  CASSY_DB_PASSWORD="$(docker exec "$copy" printenv MARIADB_ROOT_PASSWORD)"
  CASSY_DB_PORT="$(docker port "$copy" 3306/tcp | head -1 | sed 's/.*://')"
  export CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT CASSY_DB_PASSWORD CASSY_TEST_MODE=real
  cd "$server"
  echo "checking the copy's procedures are deployed and up to date"
  "$node_modules_bin/tsx" src/db/deploy-procedures.ts --check
  echo "running the database tests (real data)"
  "$node_modules_bin/vitest" run --config vitest.db.config.ts
  exit
fi
run="$(date +%Y%m%d%H%M%S)-$RANDOM"
db="cassy-db-test-$run"
valkey="cassy-valkey-test-$run"
mariadb_image=mariadb:12.3.4-noble
valkey_image=valkey/valkey:9.2.2-alpine
acl_dir="$(mktemp -d)"

cleanup() {
  status=$?
  docker rm -f -v "$valkey" "$db" >/dev/null 2>&1 || true
  rm -rf "$acl_dir"
  exit "$status"
}
trap cleanup EXIT INT TERM

echo "starting a throwaway database ($db)"
docker run -d --name "$db" -p 127.0.0.1::3306 -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=werewolf \
  -e TZ=America/Chicago "$mariadb_image" >/dev/null
# During its first start the server runs without networking; a TCP answer means it's ready.
for _ in $(seq 90); do
  docker exec "$db" mariadb -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done
db_port="$(docker port "$db" 3306/tcp | head -1 | sed 's/.*://')"
bash "$here/prepare-test-db.sh" docker exec -i "$db" mariadb -uroot

export CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT="$db_port" CASSY_DB_PASSWORD='' CASSY_TEST_MODE=fixtures
cd "$server"
echo "deploying the procedures"
"$node_modules_bin/tsx" src/db/deploy-procedures.ts

echo "starting a throwaway Valkey ($valkey)"
# Production's ACL users with fresh throwaway passwords (stored hashed; the file
# is removed with the run).
CASSY_TEST_VALKEY_API_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
CASSY_TEST_VALKEY_JOBS_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')"
hash() { printf '%s' "$1" | shasum -a 256 | cut -d' ' -f1; }
cat > "$acl_dir/users.acl" <<ACL
user default off
user api on #$(hash "$CASSY_TEST_VALKEY_API_PASSWORD") resetchannels &live:* resetkeys -@all +subscribe +unsubscribe +publish +ping
user jobs on #$(hash "$CASSY_TEST_VALKEY_JOBS_PASSWORD") resetchannels &live:* resetkeys -@all +publish +ping
ACL
chmod 644 "$acl_dir/users.acl"
docker run -d --name "$valkey" -p 127.0.0.1::6379 -v "$acl_dir:/etc/valkey:ro" "$valkey_image" \
  valkey-server --port 6379 --aclfile /etc/valkey/users.acl --save '' --appendonly no >/dev/null
for _ in $(seq 30); do
  docker exec "$valkey" valkey-cli --user api --pass "$CASSY_TEST_VALKEY_API_PASSWORD" --no-auth-warning ping 2>/dev/null | grep -q PONG && break
  sleep 1
done
valkey_port="$(docker port "$valkey" 6379/tcp | head -1 | sed 's/.*://')"
export CASSY_TEST_VALKEY_URL="redis://127.0.0.1:$valkey_port" CASSY_TEST_VALKEY_API_PASSWORD CASSY_TEST_VALKEY_JOBS_PASSWORD

echo "running the database tests (fixtures)"
"$node_modules_bin/vitest" run --config vitest.db.config.ts
