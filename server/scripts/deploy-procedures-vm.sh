#!/usr/bin/env bash
# Deploys sql/procedures/ to the dev VM's database from a Mac, with the root
# password never leaving the VM (npm run db:procedures -- --vm [--check|--drop-orphans]).
#
# Copies this working tree's server/, shared/, sql/procedures and package files
# to ~/cassy-proc-deploy-<run> on the VM (each run its own folder; two deploys at
# once: the second waits on the deploy's database lock, then stops), runs the deploy there in a node:26-alpine
# container on the database container's network (127.0.0.1:3306), and removes
# the copy afterwards. The password is read from the database container on the
# VM and passed to that one container; it is never printed or sent back.
# Set CASSY_TEST_VM for another host (default todd@172.16.69.50) and
# CASSY_VM_DB_CONTAINER for another container (default cassandraweb-db-1).
set -euo pipefail
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
container="${CASSY_VM_DB_CONTAINER:-cassandraweb-db-1}"
case "$container" in
  cassy-old-*) echo "refusing $container: the old-site copy never gets rebuild procedures" >&2; exit 2 ;;
esac
for a in "$@"; do
  case "$a" in --check|--drop-orphans) ;; *) echo "usage: $0 [--check] [--drop-orphans]" >&2; exit 2 ;; esac
done
ssh_cmd=(ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm")
root="$(cd "$(dirname "$0")/../.." && pwd)"
run="$(date +%Y%m%d%H%M%S)-$RANDOM"

echo "copying the procedures and the deploy tool to $vm:~/cassy-proc-deploy-$run"
COPYFILE_DISABLE=1 tar -C "$root" -czf - --no-mac-metadata --no-xattrs --exclude node_modules --exclude .DS_Store --exclude '.env' --exclude '.env.*' \
  package.json package-lock.json web/package.json shared server sql/procedures \
  | "${ssh_cmd[@]}" "mkdir ~/cassy-proc-deploy-$run && tar -C ~/cassy-proc-deploy-$run -xzf -"

# Run the copied script (not piped in: a command on the VM could read the rest of it from stdin).
"${ssh_cmd[@]}" "bash ~/cassy-proc-deploy-$run/server/scripts/deploy-procedures-vm-remote.sh $(printf '%q ' "$run" "$container" "$@")" < /dev/null
