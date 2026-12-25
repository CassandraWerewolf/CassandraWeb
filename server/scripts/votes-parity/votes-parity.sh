#!/usr/bin/env bash
# The vote scanner's parity check: the real Perl (bin/scan_posts_for_votes.pl)
# against the TypeScript scanner over every stored thread of a game with the
# vote counter, on the dev VM, against a throwaway copy of the rebuild
# database. Prints counts and ids only; writes the ids of every game and
# article that differs, and that each fix changes, to <report.json>.
#
#   bash server/scripts/votes-parity/votes-parity.sh [report.json]
#   PARITY_GAMES=123,456 bash …/votes-parity.sh     only those games (a quick run)
#
# Copies this worktree's server/ and shared/ (tracked and new files, never
# ignored ones such as .env), the Perl scanner and short.txt to
# ~/cassy-votes-parity on the VM and runs remote.sh there (about fifteen
# minutes), which removes everything it made. Set CASSY_TEST_VM to use another
# host (default todd@172.16.69.50).
set -euo pipefail
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
ssh_cmd=(ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm")
root="$(cd "$(dirname "$0")/../../.." && pwd)"
report="${1:-votes-parity-report.json}"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
(cd "$root" && git ls-files -co --exclude-standard -z server shared web/package.json package.json package-lock.json \
  | tar --null -T - -cf - | tar -C "$stage" -xf -)
mkdir -p "$stage/bin"
cp "$root/bin/scan_posts_for_votes.pl" "$root/bin/short.txt" "$stage/bin/"
echo "running on $vm"
COPYFILE_DISABLE=1 tar -C "$stage" -czf - --no-mac-metadata --no-xattrs . \
  | "${ssh_cmd[@]}" 'rm -rf ~/cassy-votes-parity && mkdir ~/cassy-votes-parity && tar -C ~/cassy-votes-parity -xzf - &&
      chmod -R a+rwX ~/cassy-votes-parity && PARITY_GAMES="'"${PARITY_GAMES:-}"'" bash ~/cassy-votes-parity/server/scripts/votes-parity/remote.sh' \
  | tee "$stage/log"
sed -n '/^== report$/,$p' "$stage/log" | sed 1d > "$report"
[ -s "$report" ] || { echo "no report"; exit 1; }
echo "wrote $report"
