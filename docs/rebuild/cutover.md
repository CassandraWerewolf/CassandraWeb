# Cutover checklist

How the rebuilt site replaces the old PHP site on production: one planned outage, whose length
doesn't matter. Steps marked **To confirm** still need an answer before the day; the
rehearsal runbook is `docs/rebuild/rehearsal.md`.

**There is no rollback to the old site** (Todd, 2026-12-25): once the cutover starts, the way is
forward. If something breaks, it is fixed in the new site. The one exception is the emergency
below.

**Server commands** run as root on production. From the Mac, open the shell with:

```bash
cd ~/Projects/CassandraWeb && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 cassy
```

Steps that copy files from the Mac use a checkout of `main` after the merge (step B6).

**From:** the Swarm stack `cassandraweb`, with `web` ×3 (Apache and PHP), `scripts` ×1 (Perl,
Python and shell), `db` (MariaDB) and `cloudflared`.

**To:** the same stack name with `api` ×3 (Node and Fastify, also serving the `web/` and
`mobile/` builds and avatars), `valkey` ×1, `jobs` ×1 (never more than one copy), and the same
`db` and `cloudflared`. See the plan's "Architecture" and "Serving without nginx".

**Who does what (Todd, 2026-12-27: "My only contribution should be managing secrets"):**
- **Todd:** every secret (typed at `cassy-stack secrets`' prompts and into the stack's
  environment), creating Claude's temporary account (A10) and deleting it afterwards (C1),
  GitHub's settings and the AWS console. Claude never sees a secret.
- **Claude:** the steps on the server through its temporary account (A10), Better Stack
  through its API, Cloudflare with the `cf` CLI (each change after Todd's OK), and the checks.

**Each step has two parts:** what to do, and the check that it worked.

**Sources:** the plan's phases 9 and 10, "Serving without nginx", the database-account and
`dbuser` notes, and "No PHP in the repo at go-live"; `deploy/README.md`; `sql/migrations/`; the
inventory's database section.

## Emergency only

B4 takes a snapshot of the database just before the first migration. If the new site can't be
made to work, redeploy an earlier commit from GitHub and restore that snapshot
(`/root/cutover-dump.sql.gz` on the server, or its copy in S3), as `deploy/README.md`,
"Restoring", describes. The migrations can't be undone on live data, so a revert loses
everything written since the cutover. No games are running and none start before the new year,
so in the first days that is next to nothing; once games start on the new site, it would be
what players posted since the cutover.

## A. Before the day

### A1. Everything is built and merged into `rebuild/classic`
- **Who:** Claude; Todd approves each merge.
- **Do:** finish phases 6 to 9.
  - Done: `rebuild/automod` (93e3ace, migration 39), the infra agent's phase 9 part B
    (`af75a1f`: `docker/Dockerfile`, both compose files, `cassy-deploy`, `cassy-stack`,
    `deploy.yml`, `new-server.sh`, the CI checks and migration 44) and the mobile app
    (phase 8).
- **Check:**
  - every inventory row was `built`, `tested` or `dropped` (settled 2026-12-27, 9d49e45; the
    inventory and its check went with A8);
  - `npm test`, `npm run test:db` and `npm run e2e` pass;
  - CI is green on the draft PR.

### A2. Secrets
- **Who:** Todd makes and stores them, with `cassy-stack secrets` on the day (B6c). Claude lists
  the names only.
- **Do now:** nothing on the server. Have ready the two values Todd types: BGG's XML API token
  and Cassandra's BGG password.
- **What `cassy-stack secrets` makes** (values in `/root/.secrets/stack/`, root only; Swarm
  secrets named `cassy_<name>`; the list is at the top of `docker-compose.prod.yml`):
  - `db_root_password`: B6c first copies today's root password into it, so root's password
    doesn't change;
  - one database password per account: `db_guest`, `db_player`, `db_staff`, `db_admin`,
    `db_live`, `db_jobs`. Migration 19 makes these accounts locked; `cassy-stack accounts`
    (B6d) sets the passwords and unlocks them. `cassy_owner` stays locked forever;
  - `valkey_api`, `valkey_jobs`: Valkey's two ACL users;
  - `cookie_key`: a **new** random key. Settled: the old v1 cookies are dropped anyway;
  - `vapid_private_key`: a new Web Push pair, made with the jobs image; the public half is
    printed for `CASSY_VAPID_PUBLIC_KEY`;
  - `bgg_api_token`, `bgg_password`: typed by Todd (never echoed).
- **Decided (Todd, 2026-12-27): the jobs heartbeat reuses the old `cassy-scripts` heartbeat
  URL** (`CASSY_HEARTBEAT_URL`; jobs pings it after every round). Rename the heartbeat in Better
  Stack afterwards (Todd's OK); no new heartbeat on the free plan's 10.
- **Decided (Todd, 2026-12-26): `CASSY_BGG_WRITE=on` at go-live**, with no
  `CASSY_BGG_WRITE_THREADS` or `CASSY_BGG_MAIL_TO` limits. While it's off, nothing is posted
  to BGG (no tally posts, player lists or replacement replies, and no password GeekMails, so
  "Create an account" and "Forgot your password?" would wait too), and the API refuses the two
  writes people make as themselves (a player's "I signed up" reply, a moderator's GeekMail to
  the players; Todd, 2026-12-27). `CASSY_BGG_CREATE_THREADS`
  stays off until automod is switched on (C8); the BGG thread-creation test passed on
  2026-12-26.
- **Check:** `docker secret ls --format '{{.Name}}'` shows all 13 `cassy_*` names (names only).

### A3. The stack file, the deploy flow and Docker Hub
- **Who:** Todd (Docker Hub, GitHub, Portainer); Claude wrote the files (part B).
- **Do before the day:**
  - **Docker Hub:** create the repositories `cassandraproject/api` and `cassandraproject/jobs`
    (public, like `cassandraproject/web`), and check that the `DOCKER_USER` token can push to
    them.
  - **Portainer's environment variables** for the new stack, ready to paste (list:
    `deploy/stack.env.example`): `CASSY_API_IMAGE=cassandraproject/api:main`,
    `CASSY_JOBS_IMAGE=cassandraproject/jobs:main`, `CLOUDFLARE_TUNNEL_TOKEN` and `BGG_USERNAME`
    copied from the old stack's variables, `CASSY_BGG_USER_AGENT` (the value BGG's Cloudflare
    rule lets through; Todd types it), `CASSY_HEARTBEAT_URL` (A2),
    **`CASSY_BGG_WRITE=on`** (A2, Todd 2026-12-26), `CASSY_AUTOMOD=off`, **`CASSY_PHYSICS=on`**
    (Required: physics games are running, and with it off their move and item orders stall;
    Todd, 2026-12-26), `CASSY_BGG_CREATE_THREADS=off`, and `CASSY_VAPID_PUBLIC_KEY` (printed
    in B6c).
- **Settled: the order on the day** (part B). The images exist only after the merge, so:
  1. merge to `main` (B6a). GitHub builds and publishes both images. Its deploy step then
     fails harmlessly: the server still has the old `cassy-deploy`, which can't find a
     `cassandraproject/web:<sha>` image and changes nothing;
  2. secrets, accounts and procedures by hand from the new jobs image (B6b to B6e);
  3. the new stack file into Portainer (B7), then the new `cassy-deploy` installed and run
     once as the check.
  Until B7, a hotfix to `main` can't deploy; the old `cassy-deploy` is never replaced early.
- **Settled: what the api reaches outside** (step 7.3). At each login and password change the
  api containers ask `https://api.pwnedpasswords.com/range/<5 hex characters>` whether the
  password is in a known breach (3-second limit; the login works without an answer). Nothing
  to open: the host firewall allows all outgoing traffic (`deploy/new-server.sh`) and the
  api's networks (`tunnel`, `app`) are not internal. If outgoing traffic is ever limited,
  allow it as for BGG. `CASSY_PWNED_PASSWORDS=off` turns the check off, for tests only;
  never set it in Portainer.
- **Settled: the common-passwords list** (`server/src/auth/common-passwords.txt.gz`, read at
  run time next to `passwords.ts`) is in the image: `docker/Dockerfile` copies all of
  `server/src`, and `.dockerignore` doesn't leave out `.gz` files.
- **Check:** the stack runs on the VM from these exact files (`docs/rebuild/rehearsal.md`).

### A4. The Cloudflare tunnel change, prepared but not applied
- **Who:** Claude drafts the `cf` command; Todd OKs it.
- **Do:** the tunnel `cassandraweb-ovh`, managed in Cloudflare:
  - today its ingress sends the site's names to `https://web:443`;
  - the new ingress has one rule, `cassandrawerewolf.com` → `http://api:3100` (plain HTTP on
    the stack's `tunnel` network; no origin certificate any more), plus the catch-all
    `http_status:404`.
- **To confirm:**
  - Does `www` still need an ingress rule? Cloudflare's edge redirect already sends `www` to
    the apex.
  - The rate-limit rule (login, sign-up, POST) names the old paths. It needs the new `/api`
    paths.
  - The edge redirect for `show_games_missing_info.php` points at a page that won't exist (no
    old URLs are kept). Remove it after the cutover (C6)?
- **Check:** the new ingress is reviewed. Nothing is applied before step B8.

### A5. Rehearsals on the VM: two timed runs
- **Who:** Claude runs them on the VM with Todd's OK, streaming a fresh dump from the S3 bucket
  `cassandrawerewolf-db-backups` (the `claude-cassy-admin` profile's read-only policy
  `read-db-dumps`, 2026-12-27; the upload key can't read it).
- **Do:** load the dump into a throwaway copy on the VM. Never use `~/cassy-old`, which stays
  frozen for old-versus-new comparisons.
  - Run steps B3 to B9 against it.
  - Time each step and write the times here.
  - Do it twice, the second time with a newer dump, resetting the VM's copy in between.
  - Once, at the rehearsal: migration 47 on the VM's working database, the procedure reload
    right after (rehearsal.md, R4); `server/scripts/votes-parity/` was retired in bd113a7.
- **Check:** both runs end with every smoke test (B9) passing.
- **Times:**
  - from the VM so far: migration 16 took about 8 minutes (Posts rebuild); a dump took about
    3.5 minutes on prod (December 2026); loading one took about 2 minutes on the VM
    (`deploy/README.md`);
  - **Run 1 (2026-12-27, the VM; rehearsal.md, "What to time and record"):** the outage
    (B3 to the end of B9) took 76 minutes, about 55 without the rehearsal-only schema check
    (A6) and two fixes. B4 1.5, B5 27 (migration 02 15, 16 8, 21 2.5; 43 to 51 under a
    second), B6 5, B7 4 plus two `cassy-deploy` runs (2.3 and 1.0), B9 12.
  - **Run 2 (2026-12-27 evening, the same dump):** 48 minutes, about 33 without waiting for
    Todd before B6 and the failed first `cassy-deploy` (it ran during the db's restart: B7 now
    waits for the db). B4 1.0, B5 18.4 (migration 16 10.4, 02 5.5, 21 1.8), B6 1.9, B7 6.5
    plus `cassy-deploy` 1.4 and 1.0, B9 3.1. A6: no difference but comments.
  - **Production will be slower:** pages ran about 4 times faster in the VM than on the old
    server, and production's 2 vCores are likely in that class, not the VM's. Migrations 02
    and 16 rebuild the biggest tables, so expect B5 to take 1 to 2 hours there. For A9's
    notice: **up to 3 hours**.
  - **To confirm:** run 2's times.

### A6. The schema check before migration 43
- **Who:** Claude, on the rehearsal copy.
- **Why:** migration 43 restates each column's full definition to add its COMMENT, so any
  difference on the real database would be overwritten.
- **Do:** after migrations 01 to 42, compare `SHOW CREATE TABLE` for every table with
  `sql/werewolf_schema.sql`, leaving out comments.
- **Check:** the only differences are comments. Anything else is fixed in migration 43, or in a
  migration before it, before the day.

### A7. The README rewrite for the Node stack
- **Who:** Claude writes it; Todd reviews.
- **Done** (2026-12-25): `README.md` for the TypeScript/Node site; `deploy/README.md` (the
  deploy, `cassy-stack`, restore with `jobs`) came with part B. `deploy/MIGRATION.md`
  describes the 2026 server move and stays as history.
- **Check:** each command in them works on the VM (the rehearsal).

### A8. No PHP in the repo
- **Done (2026-12-27, Todd's OK):** the commit after 5e80223 on `rebuild/classic`. The comments
  naming old PHP or Perl files stay as history. Two test inputs moved to
  `server/test/fixtures/` (the automod rule sets and the old vote tally text); the vote
  scanner's golden files stay, frozen (the Perl that made them is gone). `no-php` now runs on
  every PR and push.
- **Who:** Claude; Todd approves.
- **Do:** this is the branch's last commit before the merge (plan: "No PHP in the repo at
  go-live"). It deletes:
  - `werewolf/` and `php/`;
  - the Perl, Python and shell in `bin/`, and the 12 `bin/test_*.php` (once ported to
    Vitest);
  - the Psalm config, `check_sql_taint.php` and the Composer files;
  - the inventory, its check and `rebuild.yml`'s `inventory` job;
  - the rebuild's working papers: `docs/rebuild/automod-plan.md`, `mobile-plan.md` and
    `automod-ruleset-review.md` (`cutover.md` and `rehearsal.md` go right after the cutover).
  Decide then: the comments that name old PHP or Perl files as their origin (69 in
  TypeScript and Vue, 243 SQL routine files) keep them as history or drop them.
  It also adds the CI step that fails if a `.php` file ever comes back. This is done only once
  A1's check passes.
- **Check:**
  - `git ls-files '*.php'` prints nothing;
  - CI is green, including the new step;
  - no workflow or Dockerfile names a deleted file.

### A9. The players' notice and the time
- **Who:** Todd.
- **Do:** pick a quiet time, with no games at a deadline, and stay clear of the nightly backup
  at 09:30 UTC.
  - Announce it ahead of time.
  - Things to tell players:
    - logins carry over;
    - "remember my BGG password" has to be typed in once more (old v1 cookies are dropped);
    - the installed mobile app updates itself when opened.
- **To confirm:**
  - where the notice goes (BGG, Discord, the site);
  - how running physics and automod games are handled during the outage.
- **Check:** the notice is posted.

### A10. Claude's temporary account on production (Todd, 2026-12-27)
- **Who:** Claude writes the commands; Todd runs them on the server and adds the public key.
- **Do:** a `claude` account, key only (a new key pair on Todd's Mac, made for the day), in
  the `docker` group with passwordless `sudo`, expiring by itself the day after the cutover
  (`usermod --expiredate`). Reached through the same Cloudflare tunnel route as `cassy-audit`
  (check whether that route needs any change: a Cloudflare change needs Todd's OK).
  - docker access alone amounts to root, so the expiry and the deletion (C1) are the limits.
- **Rehearsed:** run 2 on the VM uses the same split (Todd types only the secrets).
- **Check:** `ssh` as `claude` runs `docker stack services` and `sudo -n true`.

## B. The day

### B1. Post the notice
- **Who:** Todd.
- **Check:** it's visible where players will see it.

### B2. Scheduled maintenance on the status page (Todd, 2026-12-27: say it's down, don't hide it)
- **Who:** Claude, through Better Stack's API.
- **Do:** a status report of type `maintenance` on the status page for the site, starting now
  and ending 3 hours later (A5's estimate); the affected resources show "maintenance". If its
  monitor still alerts during maintenance, pause the home-page monitor ("BGG Werewolf Stats")
  and the `cassy-scripts` heartbeat as well (try on the day before, or check the docs).
  Better Stack keeps maintenance time apart from downtime; whether it counts toward the
  uptime percentage isn't stated.
- **Check:** the status page shows the maintenance.

### B3. Stop the old site
- **Who:** Todd.
- **Do first, tonight's cutover (Todd, 2026-12-27):** pause the nightly backup (09:30 UTC,
  01:30 PST), so it can't dump the database in the middle of the migrations. B4's snapshot is
  tonight's backup:

  ```bash
  mv /etc/cron.d/cassy-backup /root/cassy-backup.cron.paused
  ```
- **Do:** stop the old site; keep `db` and `cloudflared` running:

  ```bash
  docker service scale cassandraweb_web=0 cassandraweb_scripts=0
  ```
- **Check:** `docker stack services cassandraweb` shows `web` and `scripts` at 0/0. The site
  answers with Cloudflare's error page.

### B4. The snapshot: back up to S3 and locally, before any migration
- **Who:** Todd.
- **Do:** with the old site stopped (B3) and before B5's first migration, run the backup by
  hand (it uploads to S3, then deletes its own local file), then make the local copy with the
  same dump command. This snapshot is the emergency path (top of this file); B5 doesn't start
  until its check passes.

  ```bash
  /usr/local/bin/cassy-backup 2>&1 | tee /root/cutover-backup.log
  db=$(docker ps -q -f name=cassandraweb_db)
  time docker exec "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --quick --routines --triggers --events --hex-blob werewolf' | gzip -6 > /root/cutover-dump.sql.gz
  ls -l /root/cutover-dump.sql.gz && zcat /root/cutover-dump.sql.gz | tail -n 1
  ```
- **Check:**
  - the S3 copy: the run ends with "uploaded s3://...";
  - the local copy: `/root/cutover-dump.sql.gz` ends with "-- Dump completed";
  - its size is in line with recent dumps (about 590 MB in December 2026); note the size here.

### B5. Run the migrations, in order
- **Who:** Todd runs them on the server; the commands come from the rehearsal.
- **Only after B4's check passes** (the snapshot is in S3 and on the server).
- **Do:**
  1. From the Mac, copy the migrations (from the `rebuild/classic` checkout, before the merge,
     or `main` after it; the files are the same):

     ```bash
     cd ~/Projects/CassandraWeb-rebuild && scp -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -r sql/migrations cassy:/root/rebuild-migrations
     ```
  2. On the server, migrations 01 to 42 in number order (39 is automod's), each timed, stopping
     at the first error. The `-rollback.sql` files are development tools and are never run here:

     ```bash
     db=$(docker ps -q -f name=cassandraweb_db)
     run() { echo "== $1"; time docker exec -i "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf' < "$1"; }
     for f in $(ls /root/rebuild-migrations/2026-12-rebuild-*.sql | grep -v -- '-rollback\.sql$' | sort); do
       n=$(basename "$f" | cut -d- -f4); [ "$n" -le 42 ] || continue
       run "$f" || break
     done
     ```
  3. A6's check, then migrations 43 to 53 in number order, the same way (`run <file>` for each).
     **Migration 44** moves the six login accounts to the app network
     (`10.251.0.0/255.255.255.0`), lets root in over the socket, and drops `root@'%'`
     (see C3 and C4). **Migration 45** moves the 20 views, functions and triggers off
     `dbuser` and gives `cassy_owner` the `TRIGGER` right (under a second on a copy of the VM
     data). Its last query lists anything still running as `dbuser`: expect nothing.
     **Migration 46** adds `Users.password_breached_at` (step 7.3's breach check at login).
     **Migration 48** adds `Games.tally_recount_at` (step 7.4's vote tally recount).
     **Migration 49** takes 'Scheduled' out of `Games.status` and drops its three
     procedures; it refuses to run while any game is Scheduled (none ever was).
     **Migration 50** drops the old site's four tally functions (`Get_name`, `get_non_voters`,
     `get_non_voters_count`, `Get_tally`; Todd, 2026-12-25). The old Perl tally post used
     them, so only after the old stack has stopped (B3).
     **Migration 51** adds `Games.automod_started_by` and `automod_started_at` (the automod
     start limits). **Migration 52** gives `Users.bgg_deleted_at` its comment (main's PR #188
     added the column on production on 2026-12-26; the migration adds it only where it's
     missing). **Migration 53** finishes the descriptions migration 43 left out (`Games`,
     `Seats`, the automod, jobs and Web Push tables; under a second on the rehearsal copy,
     descriptions only).
  4. **Migration 47**, the cleanup (`2026-12-rebuild-47-cleanup.sql`; Todd OKed the list
     2026-12-25), drops what only the migrations' rollback files or the old site used, now
     that there is no rollback. Its last query lists anything left: expect nothing (the
     rebuild's procedures arrive in B6, already without `last_view`):
     - every `Rebuild*` table: 46 on the VM's copy, about 32 MB. Ten keep data from
       migrations 21 to 37 (`Rebuild21_replacements`, with its trigger `Replacements_ai`,
       `Rebuild21_chat_users`, `Rebuild25_names`, `Rebuild25_deleted_users`,
       `Rebuild25_moderators`, `Rebuild25_chat_users`, `Rebuild33_colors`,
       `Rebuild33_room_monitor`, `Rebuild36_items`, `Rebuild37_item_orders`); the other 36
       are the repair logs of migrations 02 to 15 (`Rebuild_text_repairs`,
       `Rebuild_zero_dates`, `Rebuild_gone_*` and so on);
     - `Chat_users.secret` and `Chat_users.last_view`. Three things still write `last_view`
       and change with it: the trigger `Moderators_ai` (recreated by the migration) and the
       procedures `chat_setup_place_insert` and `physics_room_open` (their files, loaded in
       B6);
     - the `Stats` table, the old Fun Statistics SQL, which nothing reads since migration 28.
     The `Rebuild*` tables exist only on migrated databases, not in `werewolf_schema.sql`.
  5. The account passwords are not set here: `cassy-stack accounts` does it in B6d, after
     the secrets exist. Until then the accounts stay locked, and nothing needs them.
- **Settled (part B):** six login accounts (`cassy_live` included), not five.
- **Settled (rehearsal run 1, 2026-12-27):** production already has all 14 older migrations in
  `sql/migrations/` (those without `rebuild` in the name, run by hand on `main`; the 14th,
  `2026-12-users-bgg-deleted.sql`, came with the main merge of 2026-12-27, and run 1's copy
  already had its column).
- **Check:**
  - each migration ends without an error;
  - at the end, `SHOW CREATE TABLE` matches `sql/werewolf_schema.sql`, using A6's check, and
    no `Rebuild*` table is left;
  - `docker exec "$db" mariadb -uroot -e "SELECT user, host FROM mysql.user ORDER BY 1"`
    (no password: the socket works now) shows the six accounts at `10.251.0.0/255.255.255.0`,
    `root` only at `localhost`.

### B6. Merge, secrets, accounts and procedures
- **Who:** Todd (GitHub, server).
- **Do:**
  - **a. GitHub, then the merge.** First branch protection's required checks on `main` (Claude
    with `gh`, Todd's OK of 2026-12-27): `php-taint` out; `deps`, `secrets` and `trivy` stay;
    in: `server` (rebuild.yml), `no-php` and `Analyze (javascript-typescript)` (GitHub's CodeQL
    default setup). The PR is Todd's own, so its 1 review can't come: Todd merges as admin. Then merge `rebuild/classic` into `main`. Wait for "Build and deploy" to publish
    both images; its deploy step fails as A3 explains. Note the merge commit:
    `sha=<40-character sha>`.
  - **b. The new tools** on the server (not `cassy-deploy` yet: B7), and `jq` for
    `cassy-audit`'s api reports. From the Mac:

    ```bash
    cd ~/Projects/CassandraWeb && git pull && scp -o ServerAliveInterval=30 -o ServerAliveCountMax=4 deploy/cassy-stack deploy/cassy-audit deploy/cassy-backup cassy:/root/ && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 cassy 'install -o root -g root -m 755 /root/cassy-audit /root/cassy-backup /usr/local/bin/ && install -o root -g root -m 700 /root/cassy-stack /usr/local/sbin/ && rm /root/cassy-stack /root/cassy-audit /root/cassy-backup && apt-get install -y -q jq'
    ```
  - **c. Secrets.** On the server: pull the new jobs image, keep today's root password as the
    stack's (never printed), then make the rest. Todd types the BGG token and password:

    ```bash
    sha=<40-character sha>
    docker pull cassandraproject/jobs:$sha && docker pull cassandraproject/api:$sha
    install -d -m 700 /root/.secrets/stack
    db=$(docker ps -q -f name=cassandraweb_db)
    (umask 077; docker exec "$db" sh -c 'printf %s "$MARIADB_ROOT_PASSWORD"' > /root/.secrets/stack/db_root_password)
    cassy-stack secrets
    ```
    Copy the printed `CASSY_VAPID_PUBLIC_KEY` into the Portainer variables (A3).
  - **d. Accounts:** `cassy-stack accounts`. It sets each account's password from its file and
    unlocks it.
  - **e. Procedures:** not here. Today's db container has no socket volume, and after
    migration 44 root can't come in over the network, so the procedures are deployed by
    `cassy-deploy` in B7, through the new stack's `db_socket` volume.
  - **f. Avatars:** the old site wrote them as `www-data` (33); api and jobs run as `node`
    (1000):

    ```bash
    docker run --rm --network none --user 0:0 -v cassandraweb_avatars:/v cassandraproject/jobs:$sha chown -R 1000:1000 /v
    ```
- **Settled (part B, was B6's "To confirm"):** the procedure deploy's way in is the socket, as
  root, from a one-off container with no network; no deploy account.
- **Check:**
  - `docker secret ls --format '{{.Name}}' | grep -c '^cassy_'` prints 13 (or 15 with the two
    old origin-certificate secrets);
  - `cassy-stack accounts` ends with "passwords: set";
  - `docker run --rm --network none --user 0:0 -v cassandraweb_avatars:/v cassandraproject/jobs:$sha ls -ln /v | head -3`
    shows owner 1000.

### B7. Deploy the new stack
- **Who:** Todd (Portainer, server).
- **Do:**
  1. In Portainer, replace the stack file with `main`'s `docker-compose.prod.yml` and the
     variables from A3. Turn **Prune services on** this one time (`web` and `scripts` are
     removed on purpose) and **Re-pull image on**. Update the stack. The db restarts once (new
     networks, secrets and socket volume).
     The new api copies start before the procedures exist, so their health check fails and
     Swarm restarts them until step 2; that's expected (the tunnel still points at the old
     address, so no visitor sees it).
     Before step 2, wait until the db is healthy again (`docker ps -f name=cassandraweb_db`
     shows `(healthy)`): run 2 of the rehearsal started `cassy-deploy` 2 seconds after the
     update, while the db was restarting, and it stopped with "can't connect to the database"
     (nothing changed; run again once the db is healthy).
  2. Install the new `cassy-deploy` and run it once: it deploys the procedures, then the
     services, then the smoke test. From the Mac:

     ```bash
     cd ~/Projects/CassandraWeb && scp -o ServerAliveInterval=30 -o ServerAliveCountMax=4 deploy/cassy-deploy cassy:/root/ && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 cassy 'install -o root -g root -m 755 /root/cassy-deploy /usr/local/bin/cassy-deploy && rm /root/cassy-deploy'
     ```
     then on the server: `sudo -u deploy /usr/local/bin/cassy-deploy $sha`. Run it a second
     time: the procedure step then reports `0 created, 0 granted, 0 revoked`.
  3. **The automod rule sets**, from the old site's volume into the templates (automod stays
     off; this only keeps the texts before C7 removes that volume). First `--check`, which
     changes nothing, then the load. A second load keeps every rule set already there:

     ```bash
     docker run --rm --network none --user 0:0 -v cassandraweb_db_socket:/run/mysqld -v cassandraweb_automod_rulesets:/rulesets:ro -e CASSY_DB_SOCKET=/run/mysqld/mysqld.sock -e CASSY_DB_USER=root -e CASSY_DB_NAME=werewolf cassandraproject/jobs:$sha node --import tsx src/db/automod-rulesets.ts --dir /rulesets --check
     docker run --rm --network none --user 0:0 -v cassandraweb_db_socket:/run/mysqld -v cassandraweb_automod_rulesets:/rulesets:ro -e CASSY_DB_SOCKET=/run/mysqld/mysqld.sock -e CASSY_DB_USER=root -e CASSY_DB_NAME=werewolf cassandraproject/jobs:$sha node --import tsx src/db/automod-rulesets.ts --dir /rulesets
     ```
- **Check:**
  - `docker stack services cassandraweb` shows `api` 3/3, `valkey` 1/1, `jobs` 1/1, `db` and
    `cloudflared`, and no `web` or `scripts`;
  - `cassy-deploy` ends with `deployed <sha>`;
  - `journalctl -t cassy-api --since -5min | tail` shows JSON request lines, and
    `journalctl -t cassy-jobs --since -5min` shows `[jobs] started` and a finished round;
  - the rule set load ends with `loaded: N` (the VM's seed copies loaded 88 of 91 files;
    4 files have no template and 3 are empty).

### B8. Switch the tunnel
- **Who:** Claude with `cf`, after Todd's OK.
- **Do:** apply A4's new ingress.
- **Check:**
  - `https://cassandrawerewolf.com/api/me` answers 401;
  - the front page loads;
  - a host name the tunnel doesn't serve answers 404.

### B9. Smoke tests
- **Who:** Claude from outside (curl, `cassy-audit`); Todd in a browser and on his phone.
- **Check** (the plan's "After rollout", plus the serving checks):
  - `/api/me` answers 401;
  - the front page and a game page load from Fastify;
  - a login works and lands back on the same page, without a pause (a login waits at most
    1.5 s for the breach check);
  - cache and security headers are right for each file type: pages `no-cache`, hashed assets
    `immutable`, API answers `no-store`, the CSP;
  - a missing `.php` path gets a real 404, not the app page;
  - `/m/` loads, and an installed copy of the app updates itself;
  - the live stream connects, and a chat message shows up in a second tab;
  - the `jobs` heartbeat arrives in Better Stack;
  - the Fun Statistics appear after `jobs`' first round (`[stats] N Fun Statistics worked out`
    in its log);
  - `cassy-audit containers` shows the new services.

### B10. End the maintenance and resume monitoring
- **Who:** Claude, through Better Stack's API.
- **Do:** end the maintenance report now (its `ends_at`), and resume anything paused in B2.
  On the server, turn the nightly backup back on (paused in B3); it runs from 12-29 09:30 UTC
  (the B6b copy of `cassy-backup` signs in over the socket):

  ```bash
  mv /root/cassy-backup.cron.paused /etc/cron.d/cassy-backup
  ```
- **Check:** everything shows green.

### B11. Tell the players
- **Who:** Todd.
- **Do:** post that the site is back.
- **Check:** posted.

## C. After

Every step here removes something, so each one needs Todd's OK, with the evidence listed
(standing rule). None of them blocks the site, and none needs to wait.

### C1. Watch the first days
- **Who:** Claude (reports), Todd (server).
- **Do:** watch the error and access logs, the `jobs` rounds, and the next nightly backup
  (09:30 UTC: size and heartbeat).
  - `cassy-audit traffic` and `errors` read the `cassy-api` log (part B; installed in B6b,
    with `jq`), and `scripts` shows the `jobs` service's messages.
- **Check:** clean reports; the backup heartbeat is green.

### C2. Drop `dbuser`
- **Who:** Claude wrote the migration; Todd runs the drop.
- **Do:**
  1. **First**, rebuild migration 45 (run in B5) recreates the 20 views, functions and
     triggers that still ran as `DEFINER = dbuser` with `DEFINER = cassy_owner`, and gives
     `cassy_owner` the `TRIGGER` right. The schema files and the test databases no longer
     use `dbuser`; only the development stack still makes it, for a data dump taken before
     migration 45.
  2. Drop it. Removing `MARIADB_USER` from the compose files doesn't remove an existing
     account; the new stack files no longer set it (part B).

     ```bash
     db=$(docker ps -q -f name=cassandraweb_db)
     docker exec "$db" mariadb -uroot -e "DROP USER dbuser@'%'"
     ```
- **Settled:** the migration is number 45 (written, part B follow-up; tested on a copy of the
  VM data). It drops nothing itself: migration 50 drops the old site's 4 tally functions
  (B5), and the view `Users_series_result` stays (game series are kept for a future
  feature).
- **Check:**
  - before the drop, `information_schema` VIEWS, ROUTINES and TRIGGERS list no `dbuser`
    definer:

    ```bash
    docker exec "$db" mariadb -uroot -e "SELECT 'view', TABLE_NAME FROM information_schema.VIEWS WHERE DEFINER LIKE 'dbuser@%' UNION ALL SELECT ROUTINE_TYPE, ROUTINE_NAME FROM information_schema.ROUTINES WHERE DEFINER LIKE 'dbuser@%' UNION ALL SELECT 'trigger', TRIGGER_NAME FROM information_schema.TRIGGERS WHERE DEFINER LIKE 'dbuser@%'"
    ```
  - after it, the site works and B9's smoke tests pass.

### C3. Narrow the database accounts
- **Done in B5** by rebuild migration 44 (part B): the six login accounts accept only the app
  network `10.251.0.0/255.255.255.0`, which `docker-compose.prod.yml` pins.
- **Check:** `SELECT user, host FROM mysql.user` shows the range. The site and `jobs` connect.

### C4. Root only from inside the database container
- **Done in B5 and B7** (part B): migration 44 drops `root@'%'` and lets `root@localhost` in by
  password or over the socket as the container's root user; the stack file sets
  `MARIADB_ROOT_HOST=localhost` for any new data folder.
- **Settled:** the procedure deploy's way in is the `db_socket` volume, from a one-off
  container with no network (`cassy-deploy`).
- **Check:**
  - root from another container is refused;
  - the next nightly `cassy-backup` works (it signs in over the socket when the container has
    no password in its environment);
  - the next deploy's procedure step works.

### C5. GitHub settings
- **Who:** Todd.
- **Do:**
  - required checks: done in B6a (`no-php` and `server` included);
  - a ruleset for code scanning merge protection on `main` (Settings → Rules → Rulesets →
    "Require code scanning results", tool CodeQL, alerts "Errors"). Without it, CodeQL reports
    findings but doesn't block a PR;
  - GitHub Pages (Todd, 2026-12-27): Settings → Pages → Source "Deploy from a branch" →
    branch `main`, folder `/docs` → Save. It publishes `docs/index.html` (the API reference
    and the data model diagrams) and updates on every push to `main` by itself.
- **Settled (part B):** Dependabot already has the root npm workspace (`/`), `/docker` for the
  new Dockerfile, and Valkey in the compose files; Composer is gone.
- **Check:** a test PR shows the right required checks; https://cassandrawerewolf.github.io/CassandraWeb/
  shows the front page, and its API reference and diagrams open.

### C6. Cloudflare cleanup
- **Who:** Claude with `cf`, after Todd's OK.
- **Do:** remove the edge redirect for `show_games_missing_info.php` (no old URLs are kept), if
  A4 decided so. Keep the `/m` → `/m/` redirect (harmless; Fastify does the same).
- **Check:** the rule list shows what's left.

### C7. Remove the old site's leftovers on the server
- **Who:** Todd. Each removal needs his OK.
- **Do:**
  - ~~the old site's volumes: `cassandraweb_automod_rulesets` (only after B7 step 3 loaded
    it), `cassandraweb_page_cache`,
    `cassandraweb_scripts-state`~~ done (checked 2026-12-30): Todd had already removed them.
    The rule sets are in the database: 88 templates have one, as the B7 load gave. The
    server's volumes are now `cassandraweb_avatars`, `_db_socket`, `_mariadb_data`,
    `_web_assets` and `portainer_portainer_data`, all in use;
  - ~~the old origin-certificate secrets `cassy_origin_cert` and `cassy_origin_key`~~
    **keep them** (checked 2026-12-29): Portainer's own service still uses them for its HTTPS
    (`docker service inspect` lists them on `portainer_portainer`). Only the site's tunnel
    speaks plain HTTP to the api;
  - ~~the old images: `docker image ls cassandraproject/web`, then `docker image rm` each;
    later the Docker Hub repository `cassandraproject/web`~~ done 2026-12-28: none left on
    the server; Docker Hub repositories `cassandraproject/web` and `/scripts` deleted;
  - ~~the `cassy-scripts` heartbeat, if B10 replaced it~~ **keep it** (checked 2026-12-30):
    the jobs service pings it (its URL is the `cassy_heartbeat_url` secret since PR #218);
    only its name in Better Stack is old.
- **Check:** `docker system df` shows the space back. Nothing running uses them.
  **C7 done 2026-12-30.**

### C8. Switching automod on
- **Who:** Todd decides when; Claude walks through it. Automod stays off until Todd says so
  (the VM trial passed on 2026-12-26: a Good win, an Evil win, a stuck post resumed, a
  replacement request).
- **Before:** the rule sets are loaded (B7 step 3), and `CASSY_BGG_WRITE=on` (A2), since
  automod's games live on Cassandra's posts and GeekMails.
- **Do:** in Portainer, set on the stack's variables and update the stack:
  - `CASSY_AUTOMOD=on` (both the api and jobs services read it: the api lets players start
    games, the jobs service runs them);
  - `CASSY_BGG_CREATE_THREADS=on` and `CASSY_BGG_FORUM_ID=<the forum's id>`, so Cassandra makes
    each new game's thread when the start form's thread box is left empty.
- **Check:**
  - `journalctl -t cassy-jobs --since -5min` shows the automod round running;
  - start one game from a Test template as an admin, see its thread made on BGG and the game
    on `/admin/automod`, then cancel it;
  - after the first real game starts, look at `/admin/automod` for a stopped game.
- **To switch it off again:** `CASSY_AUTOMOD=off` and update the stack. Games already
  running wait where they are; nothing is lost.

