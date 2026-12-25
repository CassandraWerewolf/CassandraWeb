#!/usr/bin/env bash
# The browser tests (npm run e2e): a throwaway MariaDB with the test data, the
# API against it, the web app's development server and the built site (served
# with production's headers), then Playwright. Everything listens on 127.0.0.1
# only, and everything is stopped and removed afterwards, whatever happens.
#
# Passwords (the database accounts' and the test users') are made fresh for the
# run and never printed. Needs Docker (OrbStack) and `npx playwright install
# chromium` once.
#
# Usage: npm run e2e [-- <playwright arguments>]
set -euo pipefail
command -v docker >/dev/null || { echo "docker not found: install OrbStack (brew install --cask orbstack)" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "Docker isn't running: open OrbStack" >&2; exit 2; }

repo="$(cd "$(dirname "$0")/.." && pwd)"
bin="$repo/node_modules/.bin"
run="$(date +%Y%m%d%H%M%S)-$RANDOM"
db="cassy-db-e2e-$run"
api_port=3199
web_port=5199
dist_port=5198
logs="$(mktemp -d)"
pids=()

cleanup() {
  status=$?
  for pid in ${pids[@]+"${pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
  # tsx and vite run their servers in child processes: stop whatever this run left on its ports
  # (they were free when it started).
  for port in $api_port $web_port $dist_port; do
    lsof -nP -iTCP:$port -sTCP:LISTEN -t 2>/dev/null | xargs kill 2>/dev/null || true
  done
  wait 2>/dev/null || true
  docker rm -f -v "$db" >/dev/null 2>&1 || true
  if [ "$status" -ne 0 ]; then echo "logs kept in $logs" >&2; else rm -rf "$logs"; fi
  exit "$status"
}
trap cleanup EXIT INT TERM

for port in $api_port $web_port $dist_port; do
  if lsof -nP -iTCP:$port -sTCP:LISTEN >/dev/null 2>&1; then echo "port $port is in use" >&2; exit 2; fi
done

secret() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

echo "starting a throwaway database ($db)"
docker run -d --name "$db" -p 127.0.0.1::3306 -e MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1 -e MARIADB_DATABASE=werewolf \
  -e MARIADB_USER=dbuser -e MARIADB_PASSWORD=test-only -e TZ=America/Chicago mariadb:12.3.4-noble >/dev/null
for _ in $(seq 90); do
  docker exec "$db" mariadb -h127.0.0.1 -uroot -e 'SELECT 1' >/dev/null 2>&1 && break
  sleep 1
done
db_port="$(docker port "$db" 3306/tcp | head -1 | sed 's/.*://')"
bash "$repo/server/scripts/prepare-test-db.sh" docker exec -i "$db" mariadb -uroot >"$logs/prepare.log"
(cd "$repo/server" && CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT="$db_port" CASSY_DB_PASSWORD='' TZ=UTC \
  "$bin/tsx" src/db/deploy-procedures.ts >"$logs/procedures.log")

# The API's four accounts, and the test users' password, for this run only.
export CASSY_DB_PASSWORD_GUEST="$(secret)" CASSY_DB_PASSWORD_PLAYER="$(secret)" \
  CASSY_DB_PASSWORD_STAFF="$(secret)" CASSY_DB_PASSWORD_ADMIN="$(secret)"
export E2E_PASSWORD="$(secret)"
hash="$(cd "$repo/server" && node -e "import('@node-rs/bcrypt').then((b) => process.stdout.write(b.hashSync(process.env.E2E_PASSWORD, { cost: 10, version: '2y' })))")"
{
  for a in guest player staff admin; do
    var="CASSY_DB_PASSWORD_$(echo "$a" | tr a-z A-Z)"
    echo "ALTER USER 'cassy_$a'@'%' IDENTIFIED BY '${!var}' ACCOUNT UNLOCK;"
  done
  # The step 7.0 users (fixtures.sql: 1140-1145).
  echo "UPDATE Users SET password = '$hash' WHERE id BETWEEN 1140 AND 1145;"
} | docker exec -i "$db" mariadb -uroot werewolf

echo "starting the API, the web app and the built site"
(cd "$repo/server" && CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT="$db_port" CASSY_API_PORT=$api_port CASSY_DISCORD_WIDGET=off TZ=UTC \
  "$bin/tsx" src/api/server.ts >"$logs/api.log" 2>&1) &
pids+=($!)
(cd "$repo/web" && "$bin/vite" build >"$logs/build.log" 2>&1)
# A second copy beside a running development server: its own port and cache, past Vite's one-copy lock.
(cd "$repo/web" && CASSY_WEB_PORT=$web_port CASSY_API_URL="http://127.0.0.1:$api_port" CASSY_VITE_CACHE="$logs/vite-cache" \
  "$bin/vite" --host 127.0.0.1 --bypass-lock >"$logs/vite.log" 2>&1) &
pids+=($!)
("$bin/tsx" "$repo/e2e/serve-dist.ts" $dist_port "http://127.0.0.1:$api_port" >"$logs/dist.log" 2>&1) &
pids+=($!)

ready() { for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return 0; sleep 1; done; echo "$1 didn't start" >&2; return 1; }
ready "http://127.0.0.1:$api_port/api/health"
ready "http://localhost:$web_port/"
ready "http://127.0.0.1:$dist_port/"

echo "running the browser tests"
cd "$repo"
E2E_WEB_URL="http://localhost:$web_port" E2E_DIST_URL="http://localhost:$dist_port" "$bin/playwright" test "$@"
