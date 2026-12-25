# Cutover checklist (first draft)

How the rebuilt site replaces the old PHP site on production: one planned outage, whose length
doesn't matter. This is a draft. Steps marked **To confirm** need an answer before the first
rehearsal.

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
  - Merge the infra agent's phase 9 part B: Dockerfiles, the stack file, `cassy-deploy`,
    `deploy.yml`, `new-server.sh` and the CI checks.
  - Merge the mobile app (phase 8).
- **Check:**
  - every inventory row is `built` or `dropped`, and `node bin/rebuild-inventory-check.mjs`
    passes;
  - `npm test`, `npm run test:db` and `npm run e2e` pass;
  - CI is green on the draft PR.
- **Way back:** none needed; nothing is live yet.

### A2. Secrets
- **Who:** Todd makes and stores them. Claude lists the names only.
- **Do:** make each value and store it as a Swarm secret for the new stack. The plan says "the
  passwords go into the stack's secrets", and the server reads `*_FILE` variables.
  - **Database passwords**, one per account: `cassy_guest`, `cassy_player`, `cassy_staff`,
    `cassy_admin`, `cassy_jobs`, `cassy_live`. Migration 19 makes these accounts locked with no
    usable password; they are unlocked on the day (step B5). `cassy_owner` stays locked forever.
  - **Valkey:** a password for each of its two users, `api` and `jobs`, as on the VM's dev
    Valkey (`CASSY_VALKEY_PASSWORD_FILE`).
  - **Web Push:** a VAPID key pair (`CASSY_VAPID_PUBLIC_KEY`, `CASSY_VAPID_PRIVATE_KEY_FILE`).
  - **BGG:** the XML API token (`BGG_API_TOKEN_FILE`), and Cassandra's BGG login
    (`BGG_USERNAME`, `BGG_PASSWORD_FILE`) for posting, editing and GeekMail.
  - **The cookie key** (`CASSY_COOKIE_KEY_FILE`).
  - **The Better Stack heartbeat URL** for the jobs service (`CASSY_HEARTBEAT_URL`).
- **To confirm:**
  - Reuse the old site's cookie key, or make a new one? The "remember my BGG password" cookie
    moves to AES-256-GCM (cookie v2), and old v1 cookies are dropped anyway, so a new key
    costs nothing extra.
  - Does the jobs heartbeat reuse the old `cassy-scripts` heartbeat, or get a new one?
  - When does `CASSY_BGG_WRITE` go `on`? While it's off, nothing is posted to BGG.
    `CASSY_BGG_CREATE_THREADS` stays off until the BGG thread-creation test is done.
- **Check:** `docker secret ls` on the server shows every name (names only, never values).
- **Way back:** none needed; the old stack doesn't use them.

### A3. The stack file and the deploy flow
- **Who:** Claude (the infra agent's part B); Todd reviews.
- **Do:** the new `docker-compose.prod.yml` (api ×3, valkey ×1, jobs ×1, the `tunnel` network,
  the `web_assets` volume, the secrets), plus the new `cassy-deploy` and `deploy.yml`.
- **To confirm:** the order on the day. Merging to `main` deploys by itself, and today's
  `cassy-deploy` only swaps the `web` and `scripts` images. Does the new stack file go into
  Portainer first and the merge come second (B7), or the other way round?
- **Check:** the stack runs on the VM from these exact files, and a deploy during a live stream
  works (the plan's phase 9 tests).
- **Way back:** keep a copy of today's Portainer stack file, the live one, saved before the
  change (step B3).

### A4. The Cloudflare tunnel change, prepared but not applied
- **Who:** Claude drafts the `cf` command and its undo; Todd OKs them.
- **Do:** the tunnel `cassandraweb-ovh`, managed in Cloudflare:
  - today its ingress sends the site's names to `https://web:443`;
  - the new ingress has one rule, `cassandrawerewolf.com` → `http://api:3100`, plus the
    catch-all `http_status:404`.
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
- **Do:** `README.md` and `deploy/README.md` describe the Node stack:
  - services, the deploy, manual deploy and rollback;
  - the restore steps (stop `jobs`, not `scripts`);
  - Valkey;
  - the procedure deploy and the tests (Vitest instead of `bin/test_*.php`).
  Also `deploy/MIGRATION.md` and `new-server.sh` for a new server.
- **Check:** each command in them works on the VM.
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
  1. Note the commit tag `cassandraweb_web` runs; this is the rollback image.
  2. Save a copy of the live stack file from Portainer.
  3. Scale `cassandraweb_web` and `cassandraweb_scripts` to 0. Keep `db` and `cloudflared`
     running.
- **Check:** `docker stack services cassandraweb` shows `web` and `scripts` at 0/0. The site
  answers with Cloudflare's error page.
- **Way back:** scale `web` back to 3 and `scripts` to 1.

### B4. Back up to S3 and locally
- **Who:** Todd.
- **Do:** run `cassy-backup` by hand. Also keep a local copy of the same dump on the server.
- **Check:**
  - the run ends with "uploaded s3://...";
  - the size is in line with recent dumps (about 590 MB in December 2026);
  - the dump ends with "-- Dump completed".
- **Old image:** after B7, `cassy-deploy`'s cleanup may remove the old image, since no container
  uses it. It downloads again from Docker Hub when needed, which adds a minute or two.
- **Way back:** this dump is the way back for every later step.

### B5. Run the migrations, in order
- **Who:** Todd runs them on the server; Claude gives the exact commands, from the rehearsal.
- **Do:**
  1. Run `sql/migrations/2026-12-rebuild-01-*.sql` to `2026-12-rebuild-43-*.sql`, in number
     order, including 39 from automod.
  2. Right after migration 19, set each account's password, which also unlocks it:
     `ALTER USER … IDENTIFIED BY … ACCOUNT UNLOCK`. Todd types the passwords; they never go in
     chat.
  3. Do A6's check before migration 43.
- **To confirm:** that production already has every older migration in `sql/migrations/`
  (those without `rebuild` in the name, run by hand on `main`). The rehearsal dump shows it.
- **Check:**
  - each migration ends without an error;
  - at the end, `SHOW CREATE TABLE` matches `sql/werewolf_schema.sql`, using A6's check;
  - `SHOW CREATE USER` shows the six login accounts unlocked and `cassy_owner` locked.
- **Way back:** restore the B4 dump. That's faster and safer than 43 rollback files.

### B6. Deploy the procedures
- **Who:** Todd, or Claude with his OK, depending on how it reaches the database.
- **Do:** `npm run db:procedures` against production.
- **To confirm:** how it connects. It runs as root today; the plan recommends the database's
  local socket once root is `localhost` only (C5).
- **Check:**
  - it reports each routine created and grants given;
  - a second run changes nothing;
  - the routine count matches the repo's `sql/procedures/`.
- **Way back:** restore the B4 dump. The old site doesn't need the new routines, but the dump
  is the clean state.

### B7. Deploy the new stack
- **Who:** Todd (Portainer, and the merge on GitHub).
- **Do:** merge `rebuild/classic` into `main`, and put the new stack file into Portainer, in the
  order A3 settles.
  - Turn **Prune services on** this one time: `web` and `scripts` are removed on purpose.
  - Rename branch protection's required checks at merge time (the plan's phase 9 CI item):
    otherwise the old checks, such as Psalm, block the merge.
- **Check:**
  - `docker stack services cassandraweb` shows `api` 3/3, `valkey` 1/1 and `jobs` 1/1, and no
    `web` or `scripts`;
  - `journalctl` shows `cassy-api` request lines and a finished `jobs` round.
- **Way back:**
  1. the saved stack file back in Portainer;
  2. restore the B4 dump;
  3. deploy the old image with `cassy-deploy <old commit sha>`.
  `dbuser` still exists at this point (it goes in C2), so the old site can run again.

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
  - The plan moves `cassy-audit`'s traffic and error reports to the `cassy-api` log. Claude
    updates the script; Todd installs it.
- **Check:** clean reports; the backup heartbeat is green.

### C2. Drop `dbuser`
- **Who:** Claude writes the migration; Todd runs it.
- **Do:**
  1. **First**, a migration recreates every view, routine and trigger that still runs as
     `DEFINER = dbuser` with `DEFINER = cassy_owner`: 7 views (`Players_all` first, which the
     `perm_*` rules read) and 16 routines and triggers (inventory, "Database objects"). Routines
     the old site alone used, and that are dropped anyway, need nothing.
  2. Then `DROP USER dbuser`: removing `MARIADB_USER` from the compose files doesn't remove an
     existing account.
  3. Then remove `MARIADB_USER` and `MARIADB_PASSWORD` from both compose files and the
     Portainer stack.
- **To confirm:** the migration's number (not written yet).
- **Check:**
  - before the drop, `information_schema` VIEWS, ROUTINES and TRIGGERS list no `dbuser`
    definer;
  - after it, the site works and B9's smoke tests pass.
- **Way back:** create `dbuser` again with its old grants. A dump restored into a scratch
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
- **Who:** Claude (migration and stack file); Todd runs it.
- **Do:** pin the address range of the network between the app and the database, as the
  `tunnel` network is. Then change the login accounts' host from `%` to that range.
- **To confirm:** the plan says "the five login accounts"; that probably means six, counting
  `cassy_live`.
- **Check:** `SELECT user, host FROM mysql.user` shows the range. The site and `jobs` still
  connect.
- **Way back:** rename each account's host back to `%`.

### C5. Root only from inside the database container
- **Who:** Todd (approved 2026-12-23).
- **Do:** set `MARIADB_ROOT_HOST=localhost` and drop `root@%`. Root SQL then works only inside
  the db container, which needs SSH to the host.
- **To confirm:** the procedure deploy's new way in (the plan recommends the local socket on a
  shared volume, not a root-like account).
- **Check:**
  - root from another container is refused;
  - the next nightly `cassy-backup` still works, since it runs inside the db container;
  - `npm run db:procedures` still works its new way.
- **Way back:** create `root@'%'` again from inside the container.

### C6. GitHub settings
- **Who:** Todd.
- **Do:**
  - branch protection's required checks match the new CI job names, if not done in B7;
  - Dependabot gets the root npm workspace (`/`) next to `/mobile`.
- **To confirm:** Dependabot entries for the new Dockerfiles, which the plan doesn't mention.
- **Check:** a test PR shows the right required checks, and Dependabot's next run opens PRs for
  the root workspace.
- **Way back:** the old settings.

### C7. Cloudflare cleanup
- **Who:** Claude with `cf`, after Todd's OK.
- **Do:** remove the edge redirect for `show_games_missing_info.php` (no old URLs are kept), if
  A4 decided so. Keep the `/m` → `/m/` redirect (harmless; Fastify does the same).
- **Check:** the rule list shows what's left.
- **Way back:** recreate the rule.

### C8. Remove the old site's leftovers on the server
- **Who:** Todd, once he no longer wants a rollback.
- **Do:** remove the old site's images and its volumes, such as the page cache. Remove the
  `cassy-scripts` heartbeat if B10 replaced it.
- **To confirm:** the exact volume names, from `docker volume ls`.
- **Check:** `docker system df` shows the space back. Nothing running uses them.
- **Way back:** none: this is the point of no return for the old image. The S3 dumps stay for
  14 days.
