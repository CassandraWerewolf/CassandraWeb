#!/usr/bin/env bash
# Makes the vote scanner's golden files (server/test/unit/votes-golden/*.expected.json)
# by running the real Perl on the dev VM, in a throwaway container of the old
# site's image (cassandraweb:dev: Perl 5.40, String::Trigram 0.12, XML::LibXML
# on libxml2 2.9.14), with no network and no database: the cases are invented,
# and DBI.pm stands in for the database.
#
#   bash server/scripts/votes-golden/votes-golden.sh
#
# Copies bin/scan_posts_for_votes.pl, bin/insert_votes_db.pl, this folder and
# the *.cases.json files to ~/cassy-votes-golden on the VM, runs run.pl there,
# copies the *.expected.json files back, and removes the copy. Set
# CASSY_TEST_VM to use another host (default todd@172.16.69.50).
set -euo pipefail
vm="${CASSY_TEST_VM:-todd@172.16.69.50}"
ssh_cmd=(ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 "$vm")
root="$(cd "$(dirname "$0")/../../.." && pwd)"
cases="$root/server/test/unit/votes-golden"
stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/bin" "$stage/golden" "$stage/cases"
cp "$root/bin/scan_posts_for_votes.pl" "$root/bin/insert_votes_db.pl" "$stage/bin/"
cp "$root/server/scripts/votes-golden/DBI.pm" "$root/server/scripts/votes-golden/run.pl" "$stage/golden/"
cp "$cases"/*.cases.json "$stage/cases/"
echo "running the Perl on $vm"
COPYFILE_DISABLE=1 tar -C "$stage" -czf - --no-mac-metadata --no-xattrs bin golden cases \
  | "${ssh_cmd[@]}" 'rm -rf ~/cassy-votes-golden && mkdir ~/cassy-votes-golden && tar -C ~/cassy-votes-golden -xzf - && chmod -R a+rwX ~/cassy-votes-golden &&
      docker run --rm --network none --user "$(id -u):$(id -g)" -v ~/cassy-votes-golden:/g --entrypoint perl cassandraweb:dev /g/golden/run.pl /g/cases;
      status=$?; [ $status -eq 0 ] && tar -C ~/cassy-votes-golden/cases -czf - trigram.expected.json html.expected.json scan.expected.json > ~/cassy-votes-golden.tgz;
      rm -rf ~/cassy-votes-golden; exit $status'
"${ssh_cmd[@]}" 'cat ~/cassy-votes-golden.tgz && rm -f ~/cassy-votes-golden.tgz' | tar -C "$cases" -xzf -
echo "wrote $cases/{trigram,html,scan}.expected.json"
