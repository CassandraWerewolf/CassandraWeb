#!/usr/bin/env bash
# Runs the database tests on the dev VM, from a Mac (npm run test:db).
#
#   npm run test:db              a throwaway database with the test data: every test
#   npm run test:db -- --real    the VM's real-data database: read-only tests only
#
# Copies this working tree's server/, sql/ and package files to ~/cassy-db-test
# on the VM, runs the tests there in a node:26-alpine container (the image is
# kept between runs), and removes the copy and any test database afterwards.
# web/package.json only so the npm workspaces resolve; only server and shared install.
# The fixtures run also starts a throwaway Valkey (live layer tests). The real-data
# run gives the cassy_ accounts back exactly the passwords and locks they had. No .env file is ever copied. Set CASSY_TEST_VM to use another host (default todd@172.16.69.50).
set -euo pipefail
mode=fixtures
case "${1:-}" in
  "") ;;
  --real) mode=real ;;
  *) echo "usage: $0 [--real]" >&2; exit 2 ;;
esac
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
ssh_cmd=(ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm")
root="$(cd "$(dirname "$0")/../.." && pwd)"

echo "copying the working tree to $vm:~/cassy-db-test"
COPYFILE_DISABLE=1 tar -C "$root" -czf - --no-mac-metadata --no-xattrs --exclude node_modules --exclude .DS_Store --exclude '.env' --exclude '.env.*' \
  package.json package-lock.json web/package.json shared server sql/werewolf_schema.sql sql/werewolf_routines.sql sql/werewolf_accounts.sql sql/procedures \
  | "${ssh_cmd[@]}" 'rm -rf ~/cassy-db-test && mkdir ~/cassy-db-test && tar -C ~/cassy-db-test -xzf -'

# Run the copied script (not piped in: a command on the VM could read the rest of it from stdin).
"${ssh_cmd[@]}" "bash ~/cassy-db-test/server/scripts/test-db-vm-remote.sh $mode" < /dev/null
