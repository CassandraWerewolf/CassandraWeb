# Cutover checklist (first draft)

How the rebuilt site replaces the old PHP site on production: one planned outage, whose length
doesn't matter. This is a draft. Steps marked **To confirm** need an answer before the first
rehearsal; the rehearsal runbook is `docs/rebuild/rehearsal.md`.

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

**Who does what:**
- **Todd:** everything on the server, in Portainer, in Better Stack, in GitHub's settings and
  in the AWS console, and every secret. Claude never sees a secret.
- **Claude, with Todd's OK:** Cloudflare changes (the `cf` CLI, one step at a time), commands
  and files for Todd to run, and checks from outside (curl, and the read-only `cassy-audit`
  reports).

**Each step has three parts:** what to do, the check that it worked, and the way back.

**Sources:** the plan's phases 9 and 10, "Serving without nginx", the database-account and
`dbuser` notes, and "No PHP in the repo at go-live"; `deploy/README.md`; `sql/migrations/`; the
inventory's database section.

## A. Before the day

### A1. Everything is built and merged into `rebuild/classic`
- **Who:** Claude; Todd approves each merge.
- **Do:** finish phases 6 to 9.
  - Merge `rebuild/automod`, which brings migration 39 (Web Push, migration 42, is already on
    `rebuild/classic`).
  - ~~Merge the infra agent's phase 9 part B~~: done 2026-12-25 (`af75a1f`):
    `docker/Dockerfile`, both compose files, `cassy-deploy`, `cassy-stack`, `deploy.yml`,
    `new-server.sh`, the CI checks and migration 44.
  - Merge the mobile app (phase 8).
- **Check:**
  - every inventory row is `built` or `dropped`, and `node bin/rebuild-inventory-check.mjs`
    passes;
  - `npm test`, `npm run test:db` and `npm run e2e` pass;
  - CI is green on the draft PR.
- **Way back:** none needed; nothing is live yet.

### A2. Secrets
- **Who:** Todd makes and stores them, with `cassy-stack secrets` on the day (B6c). Claude lists
  the names only.
- **Do now:** nothing on the server. Have ready the two values Todd types: BGG's XML API token
  and Cassandra's BGG password.
- **What `cassy-stack secrets` makes** (values in `/root/.secrets/stack/`, root only; Swarm
  secrets named `cassy_<name>`; the list is at the top of `docker-compose.prod.yml`):
  - `db_root_password`: B6c first copies today's root password into it, so root's password
    doesn't change and a rollback finds it as it was;
  - one database password per account: `db_guest`, `db_player`, `db_staff`, `db_admin`,
    `db_live`, `db_jobs`. Migration 19 makes these accounts locked; `cassy-stack accounts`
    (B6d) sets the passwords and unlocks them. `cassy_owner` stays locked forever;
  - `valkey_api`, `valkey_jobs`: Valkey's two ACL users;
  - `cookie_key`: a **new** random key. Settled: the old v1 cookies are dropped anyway;
  - `vapid_private_key`: a new Web Push pair, made with the jobs image; the public half is
    printed for `CASSY_VAPID_PUBLIC_KEY`;
  - `bgg_api_token`, `bgg_password`: typed by Todd (never echoed).
- **To confirm:**
  - Does the jobs heartbeat reuse the old `cassy-scripts` heartbeat URL (`CASSY_HEARTBEAT_URL`),
    or get a new one?
  - When does `CASSY_BGG_WRITE` go `on`? The stack file defaults it to off; while it's off,
    nothing is posted to BGG. `CASSY_BGG_CREATE_THREADS` stays off until the BGG
    thread-creation test is done.
- **Check:** `docker secret ls --format '{{.Name}}'` shows all 13 `cassy_*` names (names only).
- **Way back:** none needed; the old stack doesn't use them.

### A3. The stack file, the deploy flow and Docker Hub
- **Who:** Todd (Docker Hub, GitHub, Portainer); Claude wrote the files (part B).
- **Do before the day:**
  - **Docker Hub:** create the repositories `cassandraproject/api` and `cassandraproject/jobs`
    (public, like `cassandraproject/web`), and check that the `DOCKER_USER` token can push to
    them.
  - **Portainer's environment variables** for the new stack, ready to paste (list:
    `deploy/stack.env.example`): `CASSY_API_IMAGE=cassandraproject/api:main`,
    `CASSY_JOBS_IMAGE=cassandraproject/jobs:main`, `CLOUDFLARE_TUNNEL_TOKEN` and `BGG_USERNAME`
    copied from the old stack's variables, `CASSY_HEARTBEAT_URL` (A2),
    `CASSY_BGG_WRITE=off` until A2 decides, `CASSY_AUTOMOD=off`,
    `CASSY_BGG_CREATE_THREADS=off`, and `CASSY_VAPID_PUBLIC_KEY` (printed in B6c).
- **Settled: the order on the day** (part B). The images exist only after the merge, so:
  1. merge to `main` (B6a). GitHub builds and publishes both images. Its deploy step then
     fails harmlessly: the server still has the old `cassy-deploy`, which can't find a
     `cassandraproject/web:<sha>` image and changes nothing;
  2. secrets, accounts and procedures by hand from the new jobs image (B6b to B6e);
  3. the new stack file into Portainer (B7), then the new `cassy-deploy` installed and run
     once as the check.
  Until B7, a hotfix to `main` can't deploy; the old `cassy-deploy` is never replaced early.
- **Check:** the stack runs on the VM from these exact files (`docs/rebuild/rehearsal.md`).
- **Way back:** keep a copy of today's Portainer stack file, the live one, saved before the
  change (step B3).

### A4. The Cloudflare tunnel change, prepared but not applied
- **Who:** Claude drafts the `cf` command and its undo; Todd OKs them.
- **Do:** the tunnel `cassandraweb-ovh`, managed in Cloudflare:
  - today its ingress sends the site's names to `https://web:443`;
  - the new ingress has one rule, `cassandrawerewolf.com` → `http://api:3100` (plain HTTP on
    the stack's `tunnel` network; no origin certificate any more), plus the catch-all
    `http_status:404`.
  - Save today's ingress as the undo body.
- **To confirm:**
  - Does `www` still need an ingress rule? Cloudflare's edge redirect already sends `www` to
    the apex.
  - The rate-limit rule (login, sign-up, POST) names the old paths. It needs the new `/api`
    paths.
  - The edge redirect for `show_games_missing_info.php` points at a page that won't exist (no
    old URLs are kept). Remove it after the cutover (C7)?
- **Check:** both bodies are reviewed. Nothing is applied before step B8.
- **Way back:** the saved ingress body.

### A5. Rehearsals on the VM: two timed runs and a rollback
- **Who:** Claude runs them on the VM with Todd's OK. Todd downloads a fresh dump from the S3
  bucket `cassandrawerewolf-db-backups` (the upload key can't read it).
- **Do:** load the dump into a throwaway copy on the VM. Never use `~/cassy-old`, which stays
  frozen for old-versus-new comparisons.
  - Run steps B4 to B9 against it.
  - Time each step and write the times here.
  - Do it twice, the second time with a newer dump.
- **Rollback test:** restore the dump, then start the old image, and check that the old site
  answers and a login works.
- **Check:** both runs end with every smoke test (B9) passing. The rollback brings back the old
  site with the dump's data.
- **Times:**
  - from the VM so far: migration 16 took about 8 minutes (Posts rebuild); a dump took about
    3.5 minutes on prod (December 2026); loading one took about 2 minutes on the VM
    (`deploy/README.md`);
  - **To confirm:** the full run's times, from the rehearsals.

### A6. The schema check before migration 43
- **Who:** Claude, on the rehearsal copy.
- **Why:** migration 43 restates each column's full definition to add its COMMENT, so any
  difference on the real database would be overwritten.
- **Do:** after migrations 01 to 42, compare `SHOW CREATE TABLE` for every table with
  `sql/werewolf_schema.sql`, leaving out comments.
- **Check:** the only differences are comments. Anything else is fixed in migration 43, or in a
  migration before it, before the day.
- **Way back:** `2026-12-rebuild-43-table-column-comments-rollback.sql`.

### A7. The README rewrite for the Node stack
- **Who:** Claude writes it; Todd reviews.
- **Done on `rebuild/infra`** (2026-12-25): `README.md` for the TypeScript/Node site;
  `deploy/README.md` (the deploy, `cassy-stack`, restore with `jobs`) came with part B.
  `deploy/MIGRATION.md` describes the 2026 server move and stays as history.
- **Check:** each command in them works on the VM (the rehearsal).
- **Way back:** git history.

### A8. No PHP in the repo
- **Who:** Claude; Todd approves.
- **Do:** this is the branch's last commit before the merge (plan: "No PHP in the repo at
  go-live"). It deletes:
  - `werewolf/` and `php/`;
  - the Perl, Python and shell in `bin/`, and the 12 `bin/test_*.php` (once ported to
    Vitest);
  - the Psalm config, `check_sql_taint.php` and the Composer files;
  - the inventory and its check.
  It also adds the CI step that fails if a `.php` file ever comes back. This is done only once
  A1's check passes.
- **Check:**
  - `git ls-files '*.php'` prints nothing;
  - CI is green, including the new step;
  - no workflow or Dockerfile names a deleted file.
- **Way back:** a rollback doesn't need the repo: the old image is kept on the server (B4), plus
  the dump. The commit can be reverted.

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
- **Way back:** none.

## B. The day

### B1. Post the notice
- **Who:** Todd.
- **Check:** it's visible where players will see it.
- **Way back:** none.

### B2. Pause monitoring
- **Who:** Todd.
- **Do:** pause the Better Stack home-page monitor ("BGG Werewolf Stats", 3-minute checks).
  The `cassy-scripts` heartbeat (10-minute grace) goes quiet once `scripts` stops, so pause it
  too.
- **Check:** both show as paused. The status page stays green.
- **Way back:** resume them (B10).

### B3. Stop the old site
- **Who:** Todd.
- **Do:**
  1. Note the commit the old site runs (the rollback image) and save it on the server:

     ```bash
     docker service inspect --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}' cassandraweb_web | tee /root/cutover-old-image.txt
     ```
  2. Save a copy of the live stack file from Portainer (**Stacks → cassandraweb → Editor**,
     copy all) to the Mac, and a copy of its environment variables.
  3. Stop the old site; keep `db` and `cloudflared` running:

     ```bash
     docker service scale cassandraweb_web=0 cassandraweb_scripts=0
     ```
- **Check:** `docker stack services cassandraweb` shows `web` and `scripts` at 0/0. The site
  answers with Cloudflare's error page.
- **Way back:** `docker service scale cassandraweb_web=3 cassandraweb_scripts=1`.

### B4. Back up to S3 and locally
- **Who:** Todd.
- **Do:** run the backup by hand (it uploads to S3, then deletes its own local file), then
  make the local copy with the same dump command:

  ```bash
  /usr/local/bin/cassy-backup 2>&1 | tee /root/cutover-backup.log
  db=$(docker ps -q -f name=cassandraweb_db)
  time docker exec "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --quick --routines --triggers --events --hex-blob werewolf' | gzip -6 > /root/cutover-dump.sql.gz
  ls -l /root/cutover-dump.sql.gz && zcat /root/cutover-dump.sql.gz | tail -n 1
  ```
- **Check:**
  - the run ends with "uploaded s3://...";
  - the size is in line with recent dumps (about 590 MB in December 2026);
  - the dump ends with "-- Dump completed".
- **Old image:** after B7, `cassy-deploy`'s cleanup may remove the old image, since no container
  uses it. It downloads again from Docker Hub when needed, which adds a minute or two.
- **Way back:** this dump is the way back for every later step.

### B5. Run the migrations, in order
- **Who:** Todd runs them on the server; the commands come from the rehearsal.
- **Do:**
  1. From the Mac, copy the migrations (from the `rebuild/classic` checkout, before the merge,
     or `main` after it; the files are the same):

     ```bash
     cd ~/Projects/CassandraWeb-rebuild && scp -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -r sql/migrations cassy:/root/rebuild-migrations
     ```
  2. On the server, migrations 01 to 42 in number order (39 is automod's), each timed, stopping
     at the first error:

     ```bash
     db=$(docker ps -q -f name=cassandraweb_db)
     run() { echo "== $1"; time docker exec -i "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf' < "$1"; }
     for f in $(ls /root/rebuild-migrations/2026-12-rebuild-*.sql | grep -v -- '-rollback\.sql$' | sort); do
       n=$(basename "$f" | cut -d- -f4); [ "$n" -le 42 ] || continue
       run "$f" || break
     done
     ```
  3. A6's check, then migrations 43, 44 and 45 the same way (`run <file>` for each).
     **Migration 44** moves the six login accounts to the app network
     (`10.251.0.0/255.255.255.0`), lets root in over the socket, and drops `root@'%'`
     (formerly C4 and C5). **Migration 45** moves the 20 views, functions and triggers off
     `dbuser` and gives `cassy_owner` the `TRIGGER` right (C2's first half; under a second on
     a copy of the VM data). Its last query lists anything still running as `dbuser`: expect
     nothing.
  4. The account passwords are not set here: `cassy-stack accounts` does it in B6d, after
     the secrets exist. Until then the accounts stay locked, and nothing needs them.
- **Settled (C4, part B):** six login accounts (`cassy_live` included), not five.
- **To confirm:** that production already has every older migration in `sql/migrations/`
  (those without `rebuild` in the name, run by hand on `main`). The rehearsal dump shows it.
- **Check:**
  - each migration ends without an error;
  - at the end, `SHOW CREATE TABLE` matches `sql/werewolf_schema.sql`, using A6's check;
  - `docker exec "$db" mariadb -uroot -e "SELECT user, host FROM mysql.user ORDER BY 1"`
    (no password: the socket works now) shows the six accounts at `10.251.0.0/255.255.255.0`,
    `root` only at `localhost`.
- **Way back:** restore the B4 dump (`/root/cutover-dump.sql.gz`, as in `deploy/README.md`,
  "Restoring"). That's faster and safer than 45 rollback files. The
  restore doesn't touch accounts: also run migration 44's rollback file, so the old site's
  tools find root as they did.

### B6. Merge, secrets, accounts and procedures
- **Who:** Todd (GitHub, server).
- **Do:**
  - **a. GitHub, then the merge.** First rename branch protection's required checks on `main`:
    `php-taint` → `codeql` (the `deps`, `trivy` and `secrets` names stay; `deps` is now npm
    audit). Then merge `rebuild/classic` into `main`. Wait for "Build and deploy" to publish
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
- **Way back:** restore the B4 dump; `chown -R 33:33` the avatars volume the same way. The
  secrets and the new tools can stay.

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
  2. Install the new `cassy-deploy` and run it once: it deploys the procedures, then the
     services, then the smoke test. From the Mac:

     ```bash
     cd ~/Projects/CassandraWeb && scp -o ServerAliveInterval=30 -o ServerAliveCountMax=4 deploy/cassy-deploy cassy:/root/ && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 cassy 'cp -p /usr/local/bin/cassy-deploy /root/cassy-deploy.old && install -o root -g root -m 755 /root/cassy-deploy /usr/local/bin/cassy-deploy && rm /root/cassy-deploy'
     ```
     then on the server: `sudo -u deploy /usr/local/bin/cassy-deploy $sha`. Run it a second
     time: the procedure step then reports `0 created, 0 granted, 0 revoked`.
- **Check:**
  - `docker stack services cassandraweb` shows `api` 3/3, `valkey` 1/1, `jobs` 1/1, `db` and
    `cloudflared`, and no `web` or `scripts`;
  - `cassy-deploy` ends with `deployed <sha>`;
  - `journalctl -t cassy-api --since -5min | tail` shows JSON request lines, and
    `journalctl -t cassy-jobs --since -5min` shows `[jobs] started` and a finished round.
- **Way back:**
  1. the saved stack file and its variables back in Portainer (prune on: `api`, `jobs` and
     `valkey` go);
  2. migration 44's rollback file (root and the accounts back to `%`), then restore the B4
     dump;
  3. `chown -R 33:33` the avatars volume;
  4. put the old `cassy-deploy` back (`install -m 755 /root/cassy-deploy.old
     /usr/local/bin/cassy-deploy`), then deploy the old image:
     `sudo -u deploy /usr/local/bin/cassy-deploy $(cut -d: -f2 /root/cutover-old-image.txt | cut -d@ -f1)`.
  `dbuser` still exists at this point (it goes in C2), so the old site can run again.
- **To confirm (the rehearsal, R3):** the restore in step 2 leaves the rebuild's new tables,
  the `Rebuild*` parking tables and the procedures behind (the dump replaces only its own
  objects). The old site ignores them, but a second cutover attempt would fail on them. Restore
  into an emptied database instead (`DROP DATABASE werewolf; CREATE DATABASE werewolf;`, then
  the dump)?

### B8. Switch the tunnel
- **Who:** Claude with `cf`, after Todd's OK.
- **Do:** apply A4's new ingress.
- **Check:**
  - `https://cassandrawerewolf.com/api/me` answers 401;
  - the front page loads;
  - a host name the tunnel doesn't serve answers 404.
- **Way back:** apply the saved ingress body.

### B9. Smoke tests
- **Who:** Claude from outside (curl, `cassy-audit`); Todd in a browser and on his phone.
- **Check** (the plan's "After rollout", plus the serving checks):
  - `/api/me` answers 401;
  - the front page and a game page load from Fastify;
  - a login works and lands back on the same page;
  - cache and security headers are right for each file type: pages `no-cache`, hashed assets
    `immutable`, API answers `no-store`, the CSP;
  - a missing `.php` path gets a real 404, not the app page;
  - `/m/` loads, and an installed copy of the app updates itself;
  - the live stream connects, and a chat message shows up in a second tab;
  - the `jobs` heartbeat arrives in Better Stack;
  - the Fun Statistics appear after `jobs`' first hourly refresh;
  - `cassy-audit containers` shows the new services.
- **Way back:** B7's way back, then B8's.

### B10. Resume monitoring
- **Who:** Todd.
- **Do:** resume the home-page monitor, and the heartbeats paused in B2, plus the new `jobs`
  heartbeat if it is a new one.
- **Check:** everything shows green.
- **Way back:** none.

### B11. Tell the players
- **Who:** Todd.
- **Do:** post that the site is back. The change log page (`/changes`) gets its rebuild entry
  at go-live (plan, step 7.1).
- **Check:** posted.

## C. After

Every step here removes something, so each one needs Todd's OK, with the evidence listed
(standing rule). None of them blocks the site. Wait until a rollback is no longer wanted.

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
  2. Save its grants for the way back, then drop it. Removing `MARIADB_USER` from the compose
     files doesn't remove an existing account; the new stack files no longer set it (part B).

     ```bash
     db=$(docker ps -q -f name=cassandraweb_db)
     docker exec "$db" mariadb -uroot -N -e "SHOW GRANTS FOR dbuser@'%'" > /root/cutover-dbuser-grants.sql
     docker exec "$db" mariadb -uroot -e "DROP USER dbuser@'%'"
     ```
- **Settled:** the migration is number 45 (written, part B follow-up; tested on a copy of the
  VM data). It drops nothing: the old site's 4 functions, `Replacements_ai` and
  `Users_series_result` look unused, and each waits for Todd's OK (`docs/rebuild/inventory.md`,
  "Database objects").
- **Check:**
  - before the drop, `information_schema` VIEWS, ROUTINES and TRIGGERS list no `dbuser`
    definer:

    ```bash
    docker exec "$db" mariadb -uroot -e "SELECT 'view', TABLE_NAME FROM information_schema.VIEWS WHERE DEFINER LIKE 'dbuser@%' UNION ALL SELECT ROUTINE_TYPE, ROUTINE_NAME FROM information_schema.ROUTINES WHERE DEFINER LIKE 'dbuser@%' UNION ALL SELECT 'trigger', TRIGGER_NAME FROM information_schema.TRIGGERS WHERE DEFINER LIKE 'dbuser@%'"
    ```
  - after it, the site works and B9's smoke tests pass.
- **Way back:** create `dbuser` again with its old grants: `CREATE USER dbuser@'%'
  IDENTIFIED BY '…'` (a new password, which the old site's settings then need), then each
  line of `/root/cutover-dbuser-grants.sql` but the first. A dump restored into a scratch
  database also needs the grant `deploy/README.md` describes.

### C3. Drop the parking tables and the old columns
- **Who:** Claude writes one migration; Todd runs it.
- **Do:** drop:
  - the rollback-only tables `Rebuild21_replacements`, `Rebuild21_chat_users`,
    `Rebuild25_names`, `Rebuild25_deleted_users`, `Rebuild25_moderators`,
    `Rebuild25_chat_users`, `Rebuild33_colors`, `Rebuild33_room_monitor`, `Rebuild36_items`
    and `Rebuild37_item_orders`;
  - `Chat_users.secret` and `Chat_users.last_view`;
  - the `Stats` table, the old Fun Statistics SQL, which nothing reads since migration 28.
  The `Rebuild*` tables exist only on migrated databases, not in `werewolf_schema.sql`.
- **Check:**
  - the tables and columns are gone;
  - the schema file matches;
  - `npm run test:db` passes.
- **Way back:** the B4 dump holds them. After this, the earlier migrations' rollback files no
  longer work.

### C4. Narrow the database accounts
- **Done in B5** by rebuild migration 44 (part B): the six login accounts accept only the app
  network `10.251.0.0/255.255.255.0`, which `docker-compose.prod.yml` pins.
- **Check:** `SELECT user, host FROM mysql.user` shows the range. The site and `jobs` connect.
- **Way back:** migration 44's rollback file.

### C5. Root only from inside the database container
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
- **Way back:** migration 44's rollback file (it doesn't recreate `root@'%'`; see its
  header).

### C6. GitHub settings
- **Who:** Todd.
- **Do:**
  - required checks: done in B6a (`php-taint` → `codeql`);
  - a ruleset for code scanning merge protection on `main` (Settings → Rules → Rulesets →
    "Require code scanning results", tool CodeQL, alerts "Errors"). Without it, CodeQL reports
    findings but doesn't block a PR;
  - after A8's PHP removal: the repository variable `CASSY_NO_PHP_CHECK=on` (Settings →
    Secrets and variables → Actions → Variables), then make `no-php` a required check.
- **Settled (part B):** Dependabot already has the root npm workspace (`/`), `/docker` for the
  new Dockerfile, and Valkey in the compose files; Composer is gone.
- **Check:** a test PR shows the right required checks.
- **Way back:** the old settings.

### C7. Cloudflare cleanup
- **Who:** Claude with `cf`, after Todd's OK.
- **Do:** remove the edge redirect for `show_games_missing_info.php` (no old URLs are kept), if
  A4 decided so. Keep the `/m` → `/m/` redirect (harmless; Fastify does the same).
- **Check:** the rule list shows what's left.
- **Way back:** recreate the rule.

### C8. Remove the old site's leftovers on the server
- **Who:** Todd, once he no longer wants a rollback. Each removal needs his OK.
- **Do:**
  - the old site's volumes: `cassandraweb_automod_rulesets`, `cassandraweb_page_cache`,
    `cassandraweb_scripts-state` (names from the old stack file; check with
    `docker volume ls`);
  - the old origin-certificate secrets `cassy_origin_cert` and `cassy_origin_key` (the tunnel
    now speaks plain HTTP to the api inside the stack);
  - the old images: `docker image ls cassandraproject/web`, then `docker image rm` each;
    later the Docker Hub repository `cassandraproject/web`;
  - the `cassy-scripts` heartbeat, if B10 replaced it;
  - the saved `/root/cutover-old-image.txt` and the old `cassy-deploy` copy.
- **Check:** `docker system df` shows the space back. Nothing running uses them.
- **Way back:** none: this is the point of no return for the old image. The S3 dumps stay for
  14 days.

