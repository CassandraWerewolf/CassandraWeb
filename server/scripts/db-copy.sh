#!/usr/bin/env bash
# The real-data copy: production's database from its newest nightly backup, in a
# MariaDB container on this Mac (OrbStack), for reading real data, the real-data
# tests and trying procedures (npm run db:copy). One copy, shared by every checkout.
#
#   npm run db:copy                        make it, or refresh it from the newest backup
#   npm run db:copy -- sql                 a SQL prompt as root (or pipe SQL in)
#   npm run db:copy -- password <account>  set an account's password: reader (read-only,
#                                          for DBeaver) or a cassy_ account (the
#                                          development API); you type it, it's never printed
#   npm run db:copy -- procedures [--check | --drop-orphans]
#                                          deploy sql/procedures/ and their grants
#   npm run db:copy -- stats               work out every Fun Statistic
#   npm run db:copy -- remove              delete the container and its data
#
# The container is cassy-copy (data in the volume cassy-copy-data) and answers on
# 127.0.0.1:3306 only. Its settings are production's (docker-compose.prod.yml):
# MariaDB 12.3.4, the Chicago clock, strict mode. Root's password is random, made
# when the container is created and kept only in the container's settings; these
# commands read it from there and never print it. The accounts are production's
# (sql/werewolf_accounts.sql), locked until given a password, plus "reader".
#
# Loading needs the AWS CLI with read access to the backups bucket (AWS_PROFILE).
# The backup streams from S3 straight into the database: nothing is saved on disk.
# A migration run on production after the backup (09:30 UTC) isn't in it: run it
# here too (npm run db:copy -- sql < sql/migrations/<file>.sql).
set -euo pipefail
name=cassy-copy
volume=cassy-copy-data
port=3306
image=mariadb:12.3.4-noble
bucket=cassandrawerewolf-db-backups
region=us-west-2
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"

die() { echo "db-copy: $*" >&2; exit 2; }
command -v docker >/dev/null || die "docker not found: install OrbStack (brew install --cask orbstack)"
docker info >/dev/null 2>&1 || die "Docker isn't running: open OrbStack"

exists() { docker container inspect "$name" >/dev/null 2>&1; }
need() { exists || die "no copy yet: make it with npm run db:copy"; }
# The mariadb client as root inside the container; arguments go to the client.
root_sql() { docker exec -i "$name" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot "$@"' sh "$@"; }

# Starts a new container with a random root password (passed by name, so it never
# appears on a command line) and production's accounts.
create() {
  echo "creating $name (MariaDB on 127.0.0.1:$port)"
  MARIADB_ROOT_PASSWORD="$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')" \
    docker run -d --name "$name" --restart unless-stopped -p "127.0.0.1:$port:3306" \
      -v "$volume:/var/lib/mysql" -e MARIADB_ROOT_PASSWORD -e MARIADB_DATABASE=werewolf \
      -e TZ=America/Chicago "$image" >/dev/null
  # During its first start the server runs without networking; a TCP answer means it's ready.
  for _ in $(seq 90); do
    docker exec "$name" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" mariadb -h127.0.0.1 -uroot -e "SELECT 1"' >/dev/null 2>&1 && break
    sleep 1
  done
  root_sql werewolf < "$root/sql/werewolf_accounts.sql"
  # reader: SELECT only, for DBeaver; locked until `password reader`. Grants on the
  # database survive a refresh (DROP DATABASE keeps them).
  root_sql -e "CREATE USER reader@'%' IDENTIFIED VIA mysql_native_password USING 'invalid' ACCOUNT LOCK;
               GRANT SELECT, SHOW VIEW ON werewolf.* TO reader@'%';"
}

# Loads the newest backup over the werewolf database, then deploys the procedures:
# a dump has no grants (a new copy has none yet) and its routines are production's,
# which may be older than this checkout's.
load() {
  command -v aws >/dev/null || die "aws not found: brew install awscli"
  local key started
  key="$(aws s3api list-objects-v2 --region "$region" --bucket "$bucket" --prefix werewolf/ \
    --query 'sort_by(Contents, &LastModified)[-1].Key' --output text)" \
    || die "can't list s3://$bucket: set AWS_PROFILE to a profile that can read it"
  exists || create
  docker start "$name" >/dev/null
  started=$(date +%s)
  echo "loading $key (about 2 minutes)"
  root_sql -e "DROP DATABASE IF EXISTS werewolf;
               CREATE DATABASE werewolf DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;"
  aws s3 cp --region "$region" --only-show-errors "s3://$bucket/$key" - | gunzip | root_sql werewolf
  echo "loaded in $(( $(date +%s) - started )) s"
  procedures
  echo "ready: 127.0.0.1:$port, database werewolf (production as of $(basename "$key" .sql.gz | sed "s/^werewolf-//") UTC)"
}

# Runs the procedure deploy (server/src/db/deploy-procedures.ts) from this checkout as root.
procedures() {
  need
  CASSY_DB_PASSWORD="$(docker exec "$name" printenv MARIADB_ROOT_PASSWORD)" \
  CASSY_DB_HOST=127.0.0.1 CASSY_DB_PORT="$port" CASSY_DB_USER=root CASSY_DB_NAME=werewolf \
    "$root/node_modules/.bin/tsx" "$root/server/src/db/deploy-procedures.ts" "$@"
}

# Asks for a password twice (not shown) and gives it to the account, unlocked.
password() {
  local account="${1:-}" first second
  case "$account" in
    reader|cassy_guest|cassy_player|cassy_staff|cassy_admin|cassy_jobs|cassy_live) ;;
    *) die "usage: npm run db:copy -- password <reader | cassy_guest | cassy_player | cassy_staff | cassy_admin | cassy_jobs | cassy_live>" ;;
  esac
  need
  read -rsp "new password for $account: " first; echo
  read -rsp "again: " second; echo
  [ -n "$first" ] || die "empty password; nothing changed"
  [ "$first" = "$second" ] || die "the two didn't match; nothing changed"
  # Sent on stdin, never on a command line; quotes and backslashes escaped for SQL.
  first="$(printf '%s' "$first" | sed -e 's/\\/\\\\/g' -e "s/'/''/g")"
  printf "ALTER USER %s@'%%' IDENTIFIED BY '%s' ACCOUNT UNLOCK;\n" "$account" "$first" | root_sql
  echo "$account: password set"
}

cmd="${1:-load}"
[ $# -gt 0 ] && shift
case "$cmd" in
  load) [ $# -eq 0 ] || die "usage: npm run db:copy"; load ;;
  sql)
    need
    if [ -t 0 ]; then docker exec -it "$name" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf "$@"' sh "$@"
    else root_sql werewolf "$@"; fi ;;
  password) password "$@" ;;
  procedures) procedures "$@" ;;
  stats)
    need
    start=$(date +%s)
    echo "CALL stats_refresh();" | root_sql -N -B werewolf \
      | awk -F'\t' '{ printf "stat %2s  %6s rows  %s ms\n", $1, $3, $4; n++ } END { print "done: " n " stats" }'
    echo "in $(( $(date +%s) - start )) s" ;;
  remove)
    exists && docker rm -f "$name" >/dev/null
    docker volume rm "$volume" >/dev/null 2>&1 || true
    echo "removed $name and its data" ;;
  *) die "unknown command $cmd (see the top of server/scripts/db-copy.sh)" ;;
esac
