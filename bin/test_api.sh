#!/usr/bin/env bash
# test_api.sh: checks the mobile app's JSON API (werewolf/api/) against a running site.
# Run it in the dev VM, never against production: it logs in and out, and with DB_CMD
# it briefly blocks the test user.
#
#   API_USER=pr-smoke-test API_PASS='...' bin/test_api.sh
#
# Settings (environment):
#   BASE      site URL (default https://localhost:8443; the login cookie needs HTTPS)
#   API_USER  a normal (not blocked) user, and API_PASS its password
#   DB_CMD    optional: a command that reads SQL on stdin, for the blocked-user checks, e.g.
#             DB_CMD='docker compose exec -T db mariadb -uroot -prootpassword werewolf'
#
# Each later API step adds its endpoints' checks here (see docs/mobile-phase-2-plan.md).

set -u
BASE=${BASE:-https://localhost:8443}
: "${API_USER:?set API_USER}" "${API_PASS:?set API_PASS}"
DB_CMD=${DB_CMD:-}

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
JAR=$WORK/jar
pass=0
fail=0

ok()  { pass=$((pass + 1)); printf '  ok    %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf '  FAIL  %s\n' "$1"; [ -n "${2:-}" ] && printf '        %s\n' "$2"; }

# req METHOD PATH [curl args...]: runs the request with the cookie jar and sets
# STATUS, BODY and HEADERS (the response headers, lower-cased names).
req() {
  local method=$1 path=$2
  shift 2
  STATUS=$(curl -sk -o "$WORK/body" -D "$WORK/headers" -w '%{http_code}' \
    -b "$JAR" -c "$JAR" -X "$method" "$@" "$BASE$path")
  BODY=$(cat "$WORK/body")
  HEADERS=$(tr 'A-Z' 'a-z' < "$WORK/headers")
}
# api METHOD PATH [JSON]: an API request as the app sends it (with X-Cassy-Request).
api() {
  local method=$1 path=$2 json=${3:-}
  if [ -n "$json" ]; then
    req "$method" "$path" -H 'X-Cassy-Request: 1' -H 'Content-Type: application/json' --data "$json"
  else
    req "$method" "$path" -H 'X-Cassy-Request: 1'
  fi
}
# expect LABEL STATUS [TEXT]: the last response had STATUS and its body contains TEXT.
expect() {
  local label=$1 status=$2 text=${3:-}
  if [ "$STATUS" = "$status" ] && { [ -z "$text" ] || [[ "$BODY" == *"$text"* ]]; }; then
    ok "$label"
  else
    bad "$label" "got $STATUS: ${BODY:0:200}"
  fi
}
json_str() {  # json_str TEXT: TEXT as a JSON string (enough for user names and passwords)
  local s=${1//\\/\\\\}
  s=${s//\"/\\\"}
  printf '"%s"' "$s"
}
login_json() {  # login_json NAME PASSWORD REMEMBER
  printf '{"name":%s,"password":%s,"remember":%s}' "$(json_str "$1")" "$(json_str "$2")" "$3"
}
# shape LABEL "key1 key2 ...": the last body is a JSON list whose items have exactly these
# keys, tally rows exactly votee/votes and votes exactly voter/vote_count/unvoted/nightfall.
shape() {
  local label=$1 keys=$2 out
  out=$(php -r '
    $want = explode(" ", $argv[1]); sort($want);
    $list = json_decode(file_get_contents($argv[2]), true);
    if (!is_array($list) || !array_is_list($list)) { echo "not a JSON list"; exit(1); }
    $same = function (array $a, array $w): bool { $k = array_keys($a); sort($k); sort($w); return $k === $w; };
    foreach ($list as $i => $item) {
      if (!$same($item, $want)) { echo "item $i keys: " . implode(",", array_keys($item)); exit(1); }
      foreach ($item["tally"] ?? [] as $row) {
        if (!$same($row, ["votee", "votes"])) { echo "tally row keys: " . implode(",", array_keys($row)); exit(1); }
        foreach ($row["votes"] as $v) {
          if (!$same($v, ["voter", "vote_count", "unvoted", "nightfall"])) { echo "vote keys: " . implode(",", array_keys($v)); exit(1); }
        }
      }
    }
    echo count($list);
  ' "$keys" "$WORK/body")
  if [ $? -eq 0 ]; then ok "$label: only the agreed fields ($out items)"; else bad "$label: fields" "$out"; fi
}
fresh() { rm -f "$JAR"; touch "$JAR"; }
auth_cookie_line() { grep '^set-cookie: __host-cassy_auth=' <<<"$HEADERS" | tail -1; }

echo "== API checks against $BASE as $API_USER"

echo "-- logged out"
fresh
api GET /api/me.php;                 expect 'me: 401 logged_out' 401 '"logged_out"'
grep -q '^content-type: application/json' <<<"$HEADERS" && ok 'me: JSON, not the HTML login page' || bad 'me: JSON content type'
grep -q '^cache-control: no-store' <<<"$HEADERS" && ok 'me: Cache-Control no-store' || bad 'me: Cache-Control no-store'
api POST /api/me.php;                expect 'me: POST is 405' 405 '"method_not_allowed"'
api GET /api/login.php;              expect 'login: GET is 405' 405 '"method_not_allowed"'
req GET /api/_bootstrap.php;         expect 'bootstrap file is not served' 403
for ep in games signups; do
  api GET /api/$ep.php;              expect "$ep: 401 logged_out" 401 '"logged_out"'
  api POST /api/$ep.php;             expect "$ep: POST is 405" 405 '"method_not_allowed"'
done

echo "-- login refusals"
api POST /api/login.php "$(login_json "$API_USER" 'wrong-password-x' false)"
expect 'wrong password: 401 bad_credentials' 401 '"bad_credentials"'
WRONG=$BODY
api POST /api/login.php "$(login_json 'no-such-user-zz9' 'wrong-password-x' false)"
expect 'unknown user: 401 bad_credentials' 401 '"bad_credentials"'
[ "$BODY" = "$WRONG" ] && ok 'unknown user and wrong password: same answer' || bad 'same answer' "$BODY vs $WRONG"
api POST /api/login.php '{"name":"x"}';          expect 'missing fields: 400' 400 '"bad_request"'
api POST /api/login.php 'not json';              expect 'not JSON: 400' 400 '"bad_request"'
req POST /api/login.php -H 'Content-Type: application/json' --data "$(login_json "$API_USER" "$API_PASS" false)"
expect 'login without X-Cassy-Request: 403' 403 '"forbidden"'
api GET /api/me.php;                 expect '... and not logged in' 401
req POST /api/login.php -H 'X-Cassy-Request: 1' -H 'Sec-Fetch-Site: cross-site' \
  -H 'Content-Type: application/json' --data "$(login_json "$API_USER" "$API_PASS" false)"
expect 'login labelled cross-site: 403' 403 '"forbidden"'
req POST /api/login.php -H 'X-Cassy-Request: 1' -H 'Origin: https://evil.example' \
  -H 'Content-Type: application/json' --data "$(login_json "$API_USER" "$API_PASS" false)"
expect 'login from another Origin: 403' 403 '"forbidden"'
api GET /api/me.php;                 expect '... and not logged in' 401

echo "-- login without Keep me logged in"
fresh
api POST /api/login.php "$(login_json "$API_USER" "$API_PASS" false)"
expect 'login: 200 with the user' 200 "\"name\":$(json_str "$API_USER")"
grep -q '"avatar":' <<<"$BODY" && ok 'login: has the avatar field' || bad 'login: has the avatar field' "${BODY:0:200}"
LINE=$(auth_cookie_line)
[ -n "$LINE" ] && ok 'sets __Host-cassy_auth' || bad 'sets __Host-cassy_auth' "$HEADERS"
grep -q 'expires=' <<<"$LINE" && bad 'browser-session cookie (no expiry)' "$LINE" || ok 'browser-session cookie (no expiry)'
for attr in secure httponly 'samesite=lax' 'path=/'; do
  grep -q "$attr" <<<"$LINE" && ok "cookie has $attr" || bad "cookie has $attr" "$LINE"
done
api GET /api/me.php;                 expect 'me: 200 with the user' 200 '"id":'
# The user's BGG avatar URL, or null (php/avatar.php); login.php sends the same.
api GET /api/me.php;                 expect 'me: has the avatar field' 200 '"avatar":'
req GET /mystuff.php
[[ "$BODY" != *'Login Required'* ]] && ok 'the site is logged in too' || bad 'the site is logged in too'
api POST /api/logout.php;            expect 'logout: 200' 200 '"ok":true'
api GET /api/me.php;                 expect 'me after logout: 401' 401 '"logged_out"'
req GET /mystuff.php
[[ "$BODY" == *'Login Required'* ]] && ok 'app logout logs out the site' || bad 'app logout logs out the site'
api POST /api/logout.php;            expect 'logout when logged out: 200' 200 '"ok":true'

echo "-- login with Keep me logged in"
fresh
api POST /api/login.php "$(login_json "$API_USER" "$API_PASS" true)"
expect 'login (remember): 200' 200 '"id":'
LINE=$(auth_cookie_line)
EXP=$(sed -n 's/.*expires=\([^;]*\).*/\1/p' <<<"$LINE")
DAYS=$(( ( $(date -d "$EXP" +%s 2>/dev/null || echo 0) - $(date +%s) ) / 86400 ))
[ "$DAYS" -ge 364 ] && [ "$DAYS" -le 366 ] && ok "cookie lasts a year ($DAYS days)" || bad 'cookie lasts a year' "$LINE"
req GET /logout.php
api GET /api/me.php;                 expect 'site logout logs out the app' 401

echo "-- site login works for the app"
fresh
req POST /mystuff.php --data-urlencode "uname=$API_USER" --data-urlencode "pwd=$API_PASS" --data 'login=Log+In'
api GET /api/me.php;                 expect 'me after the site login: 200' 200 '"id":'
req POST /api/logout.php;            expect 'logout without X-Cassy-Request: 403' 403 '"forbidden"'
api GET /api/me.php;                 expect '... and still logged in' 200
api POST /api/logout.php;            expect 'logout' 200

echo "-- games and sign-ups (only the fields in mobile/src/api/types.ts)"
fresh
api POST /api/login.php "$(login_json "$API_USER" "$API_PASS" false)"
api GET /api/games.php;              expect 'games: 200' 200
shape games 'id number title parent_title thread_id moderators phase day next_deadline auto_vt tally action_status'
api GET /api/signups.php;            expect 'signups: 200' 200
shape signups 'id thread_id title moderators signed max_players start_date swf full_since complex i_am_in automod deadline_speed dusk dawn day_minutes night_minutes'
api POST /api/logout.php

if [ -n "$DB_CMD" ]; then
  echo "-- blocked user (DB_CMD set)"
  NAME_SQL=$(printf '%s' "$API_USER" | sed "s/'/''/g")
  OLD_LEVEL=$(echo "select level from Users where name='$NAME_SQL'" | $DB_CMD -N)
  fresh
  api POST /api/login.php "$(login_json "$API_USER" "$API_PASS" false)"
  expect 'login before blocking' 200
  echo "update Users set level='0' where name='$NAME_SQL'" | $DB_CMD
  api GET /api/me.php;               expect 'blocked after login: 401 blocked' 401 '"blocked"'
  api GET /api/me.php;               expect '... and logged out' 401 '"logged_out"'
  fresh
  api POST /api/login.php "$(login_json "$API_USER" 'wrong-password-x' false)"
  expect 'blocked, wrong password: 401 bad_credentials' 401 '"bad_credentials"'
  api POST /api/login.php "$(login_json "$API_USER" "$API_PASS" false)"
  expect 'blocked, right password: 403 blocked' 403 '"blocked"'
  api GET /api/me.php;               expect '... and not logged in' 401
  echo "update Users set level='$OLD_LEVEL' where name='$NAME_SQL'" | $DB_CMD
  [ "$(echo "select level from Users where name='$NAME_SQL'" | $DB_CMD -N)" = "$OLD_LEVEL" ] \
    && ok "level restored to '$OLD_LEVEL'" || bad "level restored to '$OLD_LEVEL'"
else
  echo "-- blocked user: skipped (set DB_CMD)"
fi

echo "== $pass passed, $fail failed"
[ "$fail" -eq 0 ]
