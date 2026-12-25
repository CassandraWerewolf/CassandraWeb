#!/bin/bash
# Makes the development stack's secret files (docker-compose.yml) in
# docker/dev/secrets/, which git ignores: random passwords and keys made on this
# Mac, never production's. Files that already exist are kept, so the database's
# passwords keep matching it; after `docker compose down -v`, delete the folder
# too and run this again.
#
# BGG's token is a placeholder (the jobs service won't start without one) and
# there is no BGG password: the development stack never talks to BGG
# (the jobs service has no way out, docker-compose.yml). To
# try Web Push, put a VAPID key pair in vapid_private_key and the .env's
# CASSY_VAPID_PUBLIC_KEY (npx web-push generate-vapid-keys).
#
#   bash docker/dev/make-secrets.sh
set -euo pipefail
dir="$(cd "$(dirname "$0")" && pwd)/secrets"
mkdir -p "$dir"
chmod 700 "$dir"

# A file that exists is left alone.
put() {
  local file="$dir/$1"
  [ -e "$file" ] && return 0
  (umask 077; printf '%s' "$2" > "$file")
  echo "made $1"
}
random() { head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n'; }

put db_root_password "$(random)"
put db_dbuser "$(random)"
for account in guest player staff admin jobs live; do put "db_$account" "$(random)"; done
put valkey_api "$(random)"
put valkey_jobs "$(random)"
put cookie_key "$(head -c 32 /dev/urandom | base64)"
put bgg_api_token 'placeholder-the-dev-stack-never-calls-bgg'
put vapid_private_key ''
# Compose (without Swarm) mounts each secret file as it is, so the containers'
# own users (node, mysql, valkey) must be able to read it; the folder stays
# closed to other users of this Mac.
chmod 644 "$dir"/*
