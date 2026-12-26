#!/usr/bin/env bash
# The browser tests (npm run e2e): a throwaway MariaDB with the test data, the
# API against it (also serving the built site and the built mobile app at /m/, as
# production does: src/web/site.ts),
# the web app's development server, then Playwright. Everything listens on 127.0.0.1
# only, and everything is stopped and removed afterwards, whatever happens.
#
# Several runs can go at once (other sessions, other worktrees): each run asks the
# system for free ports, builds the site into its own folder, and at the end stops
# only what it started itself: its own process groups (by pid) and its own
# database container (by name). It never stops whatever listens on a port.
#
# Passwords (the database accounts' and the test users') are made fresh for the
# run and never printed. Needs Docker (OrbStack) and `npx playwright install
# chromium webkit` once.
#
# The mobile tests also run in WebKit (Safari's engine), through an https front
# (e2e/https-front.mjs) with a throwaway certificate made here: WebKit keeps the
# __Host- login cookie only from https pages. Its key is deleted with the run.
#
# Usage: npm run e2e [-- <playwright arguments>]
set -euo pipefail
command -v docker >/dev/null || { echo "docker not found: install OrbStack (brew install --cask orbstack)" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "Docker isn't running: open OrbStack" >&2; exit 2; }

repo="$(cd "$(dirname "$0")/.." && pwd)"
bin="$repo/node_modules/.bin"
run="$(date +%Y%m%d%H%M%S)-$RANDOM"
db="cassy-db-e2e-$run"
logs="$(mktemp -d)"
pids=()

# A port nobody is using now: the system picks it (listen on port 0), and it is let go at once.
free_port() {
  node -e "const s = require('node:net').createServer(); s.listen(0, '127.0.0.1', () => { process.stdout.write(String(s.address().port)); s.close(); });"
}
api_port="$(free_port)"
web_port="$(free_port)"
while [ "$web_port" = "$api_port" ]; do web_port="$(free_port)"; done
tls_port="$(free_port)"
while [ "$tls_port" = "$api_port" ] || [ "$tls_port" = "$web_port" ]; do tls_port="$(free_port)"; done

# Each server runs in its own process group (job control on), so stopping the group stops
# tsx's and vite's child processes too, and nothing else.
set -m

cleanup() {
  status=$?
  trap - EXIT INT TERM
  for pid in ${pids[@]+"${pids[@]}"}; do kill -TERM -- "-$pid" 2>/dev/null || true; done
  for pid in ${pids[@]+"${pids[@]}"}; do wait "$pid" 2>/dev/null || true; done
  docker rm -f -v "$db" >/dev/null 2>&1 || true
  rm -f "$logs/tls-key.pem"
  if [ "$status" -ne 0 ]; then echo "logs kept in $logs" >&2; else rm -rf "$logs"; fi
  exit "$status"
}
trap cleanup EXIT INT TERM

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

# The API's four accounts and the live stream's, and the test users' password, for this run only.
export CASSY_DB_PASSWORD_GUEST="$(secret)" CASSY_DB_PASSWORD_PLAYER="$(secret)" \
  CASSY_DB_PASSWORD_STAFF="$(secret)" CASSY_DB_PASSWORD_ADMIN="$(secret)" CASSY_DB_PASSWORD_LIVE="$(secret)"
export E2E_PASSWORD="$(secret)"
hash="$(cd "$repo/server" && node -e "import('@node-rs/bcrypt').then((b) => process.stdout.write(b.hashSync(process.env.E2E_PASSWORD, { cost: 10, version: '2y' })))")"
{
  for a in guest player staff admin live; do
    var="CASSY_DB_PASSWORD_$(echo "$a" | tr a-z A-Z)"
    echo "ALTER USER 'cassy_$a'@'%' IDENTIFIED BY '${!var}' ACCOUNT UNLOCK;"
  done
  # The step 7.0 users (fixtures.sql: 1140-1145); the mobile tests' Mb Ann (4001) and OrderWolfA (985).
  echo "UPDATE Users SET password = '$hash' WHERE id BETWEEN 1140 AND 1145 OR id IN (4001, 985);"
} | docker exec -i "$db" mariadb -uroot werewolf

echo "building the site, then starting the API (serving the build, port $api_port) and the web app (port $web_port)"
# This run's own build folder, so a run beside it (or web/dist) is never overwritten.
(cd "$repo/web" && "$bin/vite" build --outDir "$logs/dist" --emptyOutDir >"$logs/build.log" 2>&1)
(cd "$repo/mobile" && "$bin/vite" build --outDir "$logs/mdist" --emptyOutDir >"$logs/build-mobile.log" 2>&1)
mkdir "$logs/avatars"
(cd "$repo/server" && CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT="$db_port" CASSY_API_PORT=$api_port CASSY_DISCORD_WIDGET=off CASSY_PWNED_PASSWORDS=off CASSY_BGG_USER_AGENT="CassandraTest/0 (made up)" TZ=UTC \
  CASSY_ALLOWED_HOSTS='*' CASSY_WEB_DIST="$logs/dist" CASSY_MOBILE_DIST="$logs/mdist" CASSY_AVATAR_DIR="$logs/avatars" \
  exec "$bin/tsx" src/api/server.ts >"$logs/api.log" 2>&1) &
pids+=($!)
# A second copy beside a running development server: its own port and cache, past Vite's one-copy lock.
(cd "$repo/web" && CASSY_WEB_PORT=$web_port CASSY_API_URL="http://127.0.0.1:$api_port" CASSY_VITE_CACHE="$logs/vite-cache" \
  exec "$bin/vite" --host 127.0.0.1 --bypass-lock >"$logs/vite.log" 2>&1) &
pids+=($!)

# The https front for WebKit, with a certificate for this run only (one day, localhost).
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 1 -subj /CN=localhost \
  -addext subjectAltName=DNS:localhost,IP:127.0.0.1 -keyout "$logs/tls-key.pem" -out "$logs/tls-cert.pem" 2>/dev/null
(exec node "$repo/e2e/https-front.mjs" "$tls_port" "$api_port" "$logs/tls-cert.pem" "$logs/tls-key.pem" >"$logs/https-front.log" 2>&1) &
pids+=($!)

ready() { for _ in $(seq 60); do curl -fsS -o /dev/null "$1" 2>/dev/null && return 0; sleep 1; done; echo "$1 didn't start" >&2; return 1; }
ready "http://127.0.0.1:$api_port/api/health"
ready "http://localhost:$web_port/"
ready_tls() { for _ in $(seq 30); do curl -fsSk -o /dev/null "$1" 2>/dev/null && return 0; sleep 1; done; echo "$1 didn't start" >&2; return 1; }
ready_tls "https://localhost:$tls_port/api/health"

echo "running the browser tests"
cd "$repo"
E2E_WEB_URL="http://localhost:$web_port" E2E_DIST_URL="http://localhost:$api_port" E2E_DIST_TLS_URL="https://localhost:$tls_port" \
  "$bin/playwright" test "$@"
