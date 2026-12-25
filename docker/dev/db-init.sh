#!/bin/bash
# The development stack's database, on its first start only (docker-compose.yml
# mounts this in /docker-entrypoint-initdb.d). Not executable on purpose: the
# MariaDB image then sources it, so its docker_process_sql is at hand, and its
# own `set -eo pipefail` stops the start at the first failure. The same steps as a new production
# server (deploy/new-server.sh), with development data:
#
#   1. the rebuilt site's accounts: first, since the views, functions and
#      triggers name cassy_owner as their definer (rebuild migration 45)
#   2. the schema
#   3. data: sql/werewolf_data.sql when you have a dump there (git-ignored),
#      else the test fixtures (server/test/fixtures/fixtures.sql, after the
#      routines, as the database tests load them)
#   4. the routines and triggers
#   5. each account's password from its secret file, and unlocked
#   6. rebuild migration 44: the accounts accept only the app network
#      (10.251.0.0/24), root@localhost also by socket
#
# The stored procedures come next, from the "procedures" service (as
# cassy-deploy does in production). Start again from nothing with
#   docker compose down -v

load() {
  echo "cassy dev db: loading $1"
  docker_process_sql --database=werewolf < "$1"
}

load /sql/werewolf_accounts.sql
load /sql/werewolf_schema.sql
if [ -s /sql/werewolf_data.sql ]; then
  load /sql/werewolf_data.sql
  load /sql/werewolf_routines.sql
else
  load /sql/werewolf_routines.sql
  load /fixtures/fixtures.sql
fi

for account in guest player staff admin jobs live; do
  password=$(cat "/run/secrets/cassy_db_$account")
  echo "cassy dev db: cassy_$account gets its password"
  docker_process_sql --database=mysql <<<"ALTER USER cassy_$account@'%' IDENTIFIED BY '$(docker_sql_escape_string_literal "$password")' ACCOUNT UNLOCK;"
done

load /sql/migrations/2026-12-rebuild-44-stack-account-hosts.sql
