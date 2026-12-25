#!/usr/bin/env bash
# The post collector's comparison with the old one, on the dev VM, with no BGG
# traffic (Todd, 2026-12-24): every stored thread written out as BGG-style
# XML, read by the new parser and by get_thread.py's, and a sample of games
# collected into a throwaway copy of the rebuild database again. Prints counts
# and ids only.
#
#   bash server/scripts/collector-compare/collector-compare.sh
#
# Copies this worktree's server/, shared/ and sql/ (tracked and new files,
# never ignored ones such as .env) and bin/get_thread.py to
# ~/cassy-collector-compare on the VM and runs remote.sh there, which removes
# everything it made. Set CASSY_TEST_VM to use another host (default
# todd@172.16.69.50).
set -euo pipefail
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
ssh_cmd=(ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm")
root="$(cd "$(dirname "$0")/../../.." && pwd)"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
(cd "$root" && git ls-files -co --exclude-standard -z server shared sql web/package.json package.json package-lock.json \
  | tar --null -T - -cf - | tar -C "$stage" -xf -)
mkdir -p "$stage/bin"
cp "$root/bin/get_thread.py" "$stage/bin/"
echo "running on $vm"
COPYFILE_DISABLE=1 tar -C "$stage" -czf - --no-mac-metadata --no-xattrs . \
  | "${ssh_cmd[@]}" 'rm -rf ~/cassy-collector-compare && mkdir ~/cassy-collector-compare && tar -C ~/cassy-collector-compare -xzf - &&
      chmod -R a+rwX ~/cassy-collector-compare && bash ~/cassy-collector-compare/server/scripts/collector-compare/remote.sh'
