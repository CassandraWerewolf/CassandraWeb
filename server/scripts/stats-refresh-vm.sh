#!/usr/bin/env bash
# Works out every Fun Statistic on the dev VM's database (npm run stats:refresh -- --vm),
# inside the database container, so the root password never leaves the VM. Prints each
# stat's number, row count and time; no data.
# Set CASSY_TEST_VM for another host (default todd@172.16.69.50) and
# CASSY_VM_DB_CONTAINER for another container (default cassandraweb-db-1).
set -euo pipefail
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
container="${CASSY_VM_DB_CONTAINER:-cassandraweb-db-1}"
case "$container" in
  cassy-old-*) echo "refusing $container: the old-site copy has no rebuild procedures" >&2; exit 2 ;;
esac
start=$(date +%s)
echo "CALL stats_refresh();" | ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm" \
  "docker exec -i $(printf '%q' "$container") sh -c 'MYSQL_PWD=\"\$MARIADB_ROOT_PASSWORD\" exec mariadb -uroot -N -B werewolf'" \
  | awk -F'\t' '{ printf "stat %2s  %6s rows  %s ms\n", $1, $3, $4; n++ } END { print "done: " n " stats" }'
echo "in $(( $(date +%s) - start )) s"
