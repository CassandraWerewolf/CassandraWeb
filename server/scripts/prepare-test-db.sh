#!/usr/bin/env bash
# Loads a fresh, empty MariaDB database "werewolf" for the database tests: the
# accounts, the schema, the old routines and the test data, in that order (the
# accounts first: the views name cassy_owner as their definer, and MariaDB
# refuses a view on another view whose definer doesn't exist yet).
# The procedures come next, from the deploy step (npm run db:procedures).
#
# Usage: prepare-test-db.sh <mariadb client command, as root>
#   VM:  prepare-test-db.sh docker exec -i cassy-db-test-<run> mariadb -uroot
#   CI:  prepare-test-db.sh docker run -i --rm --network host mariadb:12.3.4-noble mariadb -h127.0.0.1 -uroot
#
# The server must have been started with MARIADB_DATABASE=werewolf. No dbuser:
# the views, functions and triggers run as cassy_owner (rebuild migration 45).
set -euo pipefail
if [ $# -eq 0 ]; then
  echo "usage: $0 <mariadb client command>" >&2
  exit 2
fi
root="$(cd "$(dirname "$0")/../.." && pwd)"
for f in sql/werewolf_accounts.sql sql/werewolf_schema.sql sql/werewolf_routines.sql server/test/fixtures/fixtures.sql; do
  echo "loading $f"
  "$@" werewolf < "$root/$f"
done
