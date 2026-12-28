# Cutover rehearsal on the dev VM (run 1 December 27, run 2 December 28)

The runbook for `docs/rebuild/cutover.md`, step A5: on the dev VM, a fresh production dump goes
through the cutover's steps B3 to B9, timed. It is run twice, the second time with the next
night's dump, and the VM's copy is reset in between. There is no rollback test: the cutover
has no rollback (`cutover.md`, "Emergency only"). The times and answers go back into `cutover.md`
(A5's "Times", and each "To confirm" the rehearsal settles).

Run 1 was on 2026-12-27 (its results are under "What to time and record"); run 2 follows the
same steps.

**Who does what (run 2 rehearses the day's split, `cutover.md` A10: Todd types only the
secrets):**
- **Todd:** the secrets (`cassy-stack secrets`' two prompts, the `CASSY_BGG_USER_AGENT` line in
  `new.env`) and B6's `sudo` lines, which need his password on the VM (on the day, Claude's
  account has passwordless `sudo`).
- **Claude**, with Todd's OK for each session: everything else: the setup (copying code,
  building images, the rehearsal copies of the tools), the dump from S3, the timed steps, the
  read-only checks (A6's schema comparison, the older-migrations check, reading logs), and
  filling in the times afterwards.

**The VM shell.** From the Mac:

```bash
cd ~/Projects/CassandraWeb && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 todd@172.16.69.50
```

## Ground rules on the VM

- **Leave the other copies alone.** `~/cassy-test` (Compose project `cassandraweb`: the rebuild's
  working database, which other sessions use) and `~/cassy-old` (frozen for comparisons) are
  never changed, with one planned exception: R4 runs migration 47 on `~/cassy-test`'s
  database (Todd, 2026-12-25). Otherwise the rehearsal never touches their containers,
  volumes or files. Migration 44
  (the accounts only from the app network, root only by socket) runs on the rehearsal's own
  database only, so the VM's other databases keep their accounts as they are; resetting the
  VM (R3) removes the rehearsal's database with its accounts.
- **The stack is called `cassyreh`, not `cassandraweb`.** Both stack files name a volume
  `avatars`, and a Swarm stack called `cassandraweb` would share `cassandraweb_avatars` with
  `~/cassy-test`. So every cutover command is run with `cassyreh` in place of `cassandraweb`,
  and the tools are copies with that one name changed (R0e).
- **Never production's tunnel token.** Two connectors on the production tunnel would send real
  visitors to the VM. The rehearsal's `CLOUDFLARE_TUNNEL_TOKEN` is a placeholder (`rehearsal-no-tunnel`: the stack files refuse an empty one) and `cloudflared` is
  scaled to 0 after every stack deploy.
- **Nothing written to BGG, no heartbeats, no S3.** `CASSY_BGG_WRITE=off`, no BGG password (a
  placeholder), `CASSY_HEARTBEAT_URL` empty, the old `scripts` service kept at 0, and
  `cassy-backup` never run on the VM (it would upload to the production bucket).
- **The dumps are real player data.** They stay in `~/cassy-rehearsal/` on the VM and are
  deleted at the teardown, with the copy on the Mac.
- **Nothing is merged, pushed or deployed.** The images are built on the VM and never pushed.

## How the VM differs from production

| On the day | On the VM | Why |
| --- | --- | --- |
| Images built by GitHub (amd64) and pulled from Docker Hub | Built on the VM from the same commits, tagged the same way | The VM is ARM (aarch64), and the new images exist on Docker Hub only after the merge |
| `cassy-deploy` from `deploy/` | A copy with the stack name changed, the two `docker pull` lines removed, and the cleanup step removed | No pull (local images); the cleanup prunes every stopped container on the host, which could include the other projects' |
| `cassy-stack` in `/usr/local/sbin`, values in `/root/.secrets/stack` | A copy run with `sudo`, values in `/root/.secrets/cassyreh` | The stack name; keeps nothing in production's paths |
| Portainer updates the stack | `docker stack deploy` with an environment file | No Portainer on the VM |
| `cloudflared`, then the tunnel switch (B8) | No tunnel. A small "peek" service forwards port 8090 to `web:443` (the starting point) or `api:3100`, reached from the Mac through SSH | B8 is a Cloudflare change and is not rehearsed (option B below can) |
| `cassy-backup` to S3, then a local dump (B4) | The local dump only | No S3 from the VM |
| The old site running in production | The old stack file (`main`'s `docker-compose.prod.yml`, or Todd's export from Portainer), with throwaway passwords | The cutover starts from the old site, so the VM needs it running first |

**Option B (Recommended for run 2 if time allows):** the temporary Cloudflare tunnel name
already approved for Web Push testing, with its own tunnel token, in place of the peek service.
It rehearses the real way in (HTTPS, `CF-Connecting-IP`) and lets the iPhone test an installed
app updating itself. It needs Todd's OK for the Cloudflare change at the time.

## R0. Setup, before the first run (about 1.5 to 2 hours, mostly image builds)

**a. Room on the VM.** The new stack's limits add up to about 3.4 GB (api 3 × 384 MB, jobs
512 MB, db 1.5 GB, Valkey, cloudflared), but run 1 used 2.2 GB of the VM's 3.9 GB during B7
(1.7 GB available, swap unchanged) with `~/cassy-test`, `~/cassy-old` and `cassy-valkey`
running, so nothing needs stopping.
- **Recommended:** a VM snapshot before starting (one snapshot only: delete the old one first).
- Check: `free -m`, and `df -h /` shows at least 25 GB free (the database is about 4.6 GB,
  migration 16 rebuilds `Posts`, and the images take about 2 GB).

**b. The code.** From the Mac: the commit to rehearse from `rebuild/classic`, and `main` for
the old site:

```bash
cd ~/Projects/CassandraWeb-rebuild && git rev-parse rebuild/classic && git archive rebuild/classic | ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 todd@172.16.69.50 'rm -rf ~/cassy-rehearsal/new && mkdir -p ~/cassy-rehearsal/new && tar -x -C ~/cassy-rehearsal/new'
cd ~/Projects/CassandraWeb && git rev-parse main && git archive main | ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 todd@172.16.69.50 'rm -rf ~/cassy-rehearsal/old && mkdir -p ~/cassy-rehearsal/old && tar -x -C ~/cassy-rehearsal/old'
```

On the VM, keep the two commits (the first `git rev-parse` prints `sha`, the second `old_sha`):

```bash
cd ~/cassy-rehearsal && printf 'sha=%s\nold_sha=%s\n' '<rebuild/classic sha>' '<main sha>' > shas && . ./shas
```

**c. The images** (time each build):

```bash
# A name Docker Hub doesn't have: Swarm pulls any tag it finds there, and production's
# cassandraproject/web:<sha> is the same tag built for Intel (exec format error on the VM).
cd ~/cassy-rehearsal/old && time docker build --platform linux/arm64 -f php/Dockerfile -t cassyreh/web:$old_sha .
cd ~/cassy-rehearsal/new && time docker build -f docker/Dockerfile --target api -t cassandraproject/api:$sha . \
  && time docker build -f docker/Dockerfile --target jobs -t cassandraproject/jobs:$sha .
docker tag cassandraproject/api:$sha cassandraproject/api:main && docker tag cassandraproject/jobs:$sha cassandraproject/jobs:main
```

**d. Swarm**, single node:

```bash
docker swarm init --advertise-addr 172.16.69.50
```

**e. The rehearsal copies of the tools and stack files:**

```bash
cd ~/cassy-rehearsal && mkdir -p bin
sed -e 's/^STACK="cassandraweb"$/STACK="cassyreh"/' -e '/docker pull/d' \
    -e '/^if result=\$(cleanup 2>&1); then$/,/^fi$/d' new/deploy/cassy-deploy > bin/cassy-deploy
sed -e 's/^STACK=cassandraweb$/STACK=cassyreh/' -e 's#^DIR=/root/.secrets/stack$#DIR=/root/.secrets/cassyreh#' \
    new/deploy/cassy-stack > bin/cassy-stack
chmod 755 bin/cassy-deploy bin/cassy-stack
diff new/deploy/cassy-deploy bin/cassy-deploy; diff new/deploy/cassy-stack bin/cassy-stack
# The new stack file: the api also answers for the peek service's name.
sed 's/CASSY_ALLOWED_HOSTS: cassandrawerewolf.com$/CASSY_ALLOWED_HOSTS: cassandrawerewolf.com,localhost:8090/' \
    new/docker-compose.prod.yml > new-stack.yml && diff new/docker-compose.prod.yml new-stack.yml
```

Check: the `diff`s show only those changes (the stack name, the two pulls, the cleanup call, the
secrets folder, the allowed hosts).

**f. The old stack file,** the starting point: `main`'s `docker-compose.prod.yml`
(`cp ~/cassy-rehearsal/old/docker-compose.prod.yml ~/cassy-rehearsal/old-stack.yml`), or
Todd's export of the live stack from Portainer (**Stacks → cassandraweb → Editor**, copy all)
if he wants the exact live copy.

**g. The environment files**, made on the VM with throwaway values (never printed):

```bash
cd ~/cassy-rehearsal && (umask 077
{ echo "CASSY_IMAGE=cassyreh/web:$old_sha"
  echo "MYSQL_PASSWORD=$(openssl rand -hex 24)"
  echo "MYSQL_ROOT_PASSWORD=$(openssl rand -hex 24)"
  echo "CASSY_COOKIE_KEY=$(openssl rand -base64 32)"
  echo "BGG_USERNAME="; echo "BGG_PASSWORD="; echo "BGG_API_TOKEN="
  echo "CASSY_HEARTBEAT_URL="; echo "CLOUDFLARE_TUNNEL_TOKEN=rehearsal-no-tunnel"; } > old.env
{ echo "CASSY_API_IMAGE=cassandraproject/api:main"
  echo "CASSY_JOBS_IMAGE=cassandraproject/jobs:main"
  echo "CLOUDFLARE_TUNNEL_TOKEN=rehearsal-no-tunnel"; echo "BGG_USERNAME="
  echo "CASSY_VAPID_PUBLIC_KEY="; echo "CASSY_HEARTBEAT_URL="
  echo "CASSY_BGG_WRITE=off"; echo "CASSY_BGG_CREATE_THREADS=off"; echo "CASSY_AUTOMOD=off"
  echo "CASSY_PHYSICS=on"   # as on the day: physics writes only the database and chat
  echo "CASSY_DAILY_AT_UTC=10:00"; } > new.env)
```

**h. The old site's origin certificate secrets** (the old stack file names them): a throwaway
self-signed pair, a week long:

```bash
cd ~/cassy-rehearsal && (umask 077; openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj /CN=cassandrawerewolf.com -keyout origin.key -out origin.crt 2>/dev/null) \
  && docker secret create cassy_origin_cert origin.crt && docker secret create cassy_origin_key origin.key && rm origin.key origin.crt
```

**i. Helpers** for each run's shell (paste at the start of every VM session):

```bash
cd ~/cassy-rehearsal && . ./shas
mark() { echo "$(date +%T) $*" | tee -a ~/cassy-rehearsal/times-$RUN.txt; }
run() { echo "== $1"; time docker exec -i "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf' < "$1"; }
stack_deploy() { (set -a; . ~/cassy-rehearsal/$1.env; set +a; docker stack deploy --prune --resolve-image never -c ~/cassy-rehearsal/$1-stack.yml cassyreh) && docker service scale -d cassyreh_cloudflared=0; }
peek() { docker service rm cassyreh_peek >/dev/null 2>&1; docker service create -d --name cassyreh_peek --network cassyreh_tunnel --publish published=8090,target=8090,mode=host -e TO_HOST=$1 -e TO_PORT=$2 cassandraproject/jobs:$sha node -e "const n=require('node:net');n.createServer((c)=>{const u=n.connect(Number(process.env.TO_PORT),process.env.TO_HOST);c.pipe(u).pipe(c);u.on('error',()=>c.destroy());c.on('error',()=>u.destroy());}).listen(8090)"; }
RUN=run1   # run2 on the second day
```

`mark` writes each step's time to `times-run1.txt`; `run <file>` is B5's migration runner
(it uses `$db`, the database container); `stack_deploy old|new` is the Portainer update; `peek web 443` or `peek api 3100` points port 8090 at the old or the new site. Port
8090 answers on the VM's network address too, for the length of the rehearsal.

**From the Mac**, the browser and `curl` reach the peek service through a tunnel left open in
its own window:

```bash
cd ~/Projects/CassandraWeb && ssh -N -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -L 8090:127.0.0.1:8090 todd@172.16.69.50
```

Use Chrome or Firefox: they accept the login cookie (marked `Secure`) on `http://localhost`.

## R1. The starting point: the old site on a fresh production dump

1. **The dump.** Claude streams the newest nightly dump from S3 to the VM (bucket
   `cassandrawerewolf-db-backups`, folder `werewolf/`; the `claude-cassy-admin` profile's
   read-only policy `read-db-dumps`), never keeping a copy on the Mac:

   ```bash
   cd ~/Projects/CassandraWeb && aws --profile claude-cassy-admin s3 ls s3://cassandrawerewolf-db-backups/werewolf/ | tail -n 1
   aws --profile claude-cassy-admin s3 cp s3://cassandrawerewolf-db-backups/werewolf/werewolf-<time>.sql.gz - | ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 todd@172.16.69.50 'umask 077; cat > cassy-rehearsal/prod.sql.gz'
   ```
   On the VM: `ls -l prod.sql.gz && zcat prod.sql.gz | tail -n 1` (about 590 MB, ending
   "-- Dump completed").
2. **The old stack, then the data** (time the load):

   ```bash
   stack_deploy old && docker service scale -d cassyreh_web=0 cassyreh_scripts=0
   db=$(docker ps -q -f name=cassyreh_db); echo "$db"   # wait until the db container is listed and healthy
   mark "R1 load start"; zcat prod.sql.gz | docker exec -i "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf'; mark "R1 load end"
   docker exec "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot -N -e "SHOW FULL TABLES" werewolf' > tables-before-$RUN.txt
   docker exec "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --no-data --skip-comments werewolf' > schema-before-$RUN.sql
   docker service scale -d cassyreh_web=3 && peek web 443
   ```
3. **Check:** from the Mac, `curl -sk -o /dev/null -w '%{http_code}\n' -H 'Host: cassandrawerewolf.com' https://localhost:8090/`
   prints 200. The browser can't show the old site here: its Apache answers only the name
   `cassandrawerewolf.com` and refuses `localhost` (403 Forbidden). The new site allows
   `localhost:8090` (R0e), so R2's browser check works.
4. **Claude (read-only):** compares `schema-before-run1.sql` with `main`'s
   `sql/werewolf_schema.sql`. That answers B5's "To confirm": does production already have
   every older migration (those without `rebuild` in the name)?

## R2. The cutover, timed (B3 to B9)

Each step names its `cutover.md` step; the commands are the same with `cassyreh` for
`cassandraweb`. Run `mark` at each start and end.

**B3. Stop the old site** (`mark "B3"`: the outage starts here):

```bash
docker service scale cassyreh_web=0 cassyreh_scripts=0
```

**B4. The snapshot**, before any migration (the S3 upload is left out on the VM; time the
local dump and note its size):

```bash
mark "B4 start"; db=$(docker ps -q -f name=cassyreh_db)
time docker exec "$db" sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --quick --routines --triggers --events --hex-blob werewolf' | gzip -6 > ~/cassy-rehearsal/cutover-dump.sql.gz
ls -l ~/cassy-rehearsal/cutover-dump.sql.gz && zcat ~/cassy-rehearsal/cutover-dump.sql.gz | tail -n 1; mark "B4 end"
```

Check: the dump completed (its last line is "-- Dump completed"), and its size is noted in the
record. B5 doesn't start until this check passes.

**B5. The migrations** (each one is timed by `run`):

```bash
mark "B5 start"
for f in $(ls ~/cassy-rehearsal/new/sql/migrations/2026-12-rebuild-*.sql | grep -v -- '-rollback\.sql$' | sort); do
  n=$(basename "$f" | cut -d- -f4); [ "$n" -le 42 ] || continue
  run "$f" || break
done 2>&1 | tee ~/cassy-rehearsal/migrations-$RUN.log
mark "B5 01-42 end"
```

Then A6's check (Claude, read-only): `mariadb-dump --no-data --skip-comments` of the database
after 42, compared with `sql/werewolf_schema.sql` with comments left out; anything but comments
is a finding to fix before the day. Then:

```bash
M=~/cassy-rehearsal/new/sql/migrations
run $M/2026-12-rebuild-43-table-column-comments.sql && run $M/2026-12-rebuild-44-stack-account-hosts.sql && run $M/2026-12-rebuild-45-definer-cassy-owner.sql
run $M/2026-12-rebuild-46-password-breached.sql   # Users.password_breached_at (step 7.3)
run $M/2026-12-rebuild-47-cleanup.sql   # the cleanup (cutover.md B5 step 4)
run $M/2026-12-rebuild-48-tally-recount.sql && run $M/2026-12-rebuild-49-no-scheduled-games.sql
run $M/2026-12-rebuild-50-old-tally-functions.sql   # the old site's tally functions (after B3: the old Perl used them)
run $M/2026-12-rebuild-51-automod-starter.sql   # who started each automod game (the start limits)
run $M/2026-12-rebuild-52-users-bgg-deleted.sql   # Users.bgg_deleted_at's comment (main's PR #188)
run $M/2026-12-rebuild-53-more-comments.sql   # the descriptions migration 43 left out
docker exec "$db" mariadb -uroot -e "SELECT user, host FROM mysql.user ORDER BY 1"
docker exec "$db" mariadb -uroot -N -e "SHOW TABLES LIKE 'Rebuild%'" werewolf; mark "B5 end"
```

Check: no errors in `migrations-run1.log`; migration 45's last query lists nothing; the six
`cassy_` accounts at `10.251.0.0/255.255.255.0`, `root` only at `localhost`, and `dbuser`
still there; migration 47's last query lists nothing. The `-rollback.sql`
files are never run.

**B6. Secrets, accounts and avatars** (B6a, the merge, and B6b, installing the tools, are left
out on the VM):

```bash
mark "B6 start"
sudo install -d -m 700 /root/.secrets/cassyreh
docker exec "$db" sh -c 'printf %s "$MARIADB_ROOT_PASSWORD"' | sudo sh -c 'umask 077; cat > /root/.secrets/cassyreh/db_root_password'
sudo ~/cassy-rehearsal/bin/cassy-stack secrets
```

- For BGG's API token, **Recommended:** the real token (read-only use), so the `jobs` service's
  collector does a real round against BGG (`CASSY_BGG_WRITE=off`: nothing is posted or
  mailed). With a placeholder instead, the collector's requests fail with 401, and B9's
  "finished round" can't be checked.
- Add the real `CASSY_BGG_USER_AGENT=` line to `new.env` by hand (the value BGG's Cloudflare
  rule lets through; the new stack won't deploy without it, and BGG refuses any other value).
- For Cassandra's BGG password: a placeholder such as `rehearsal-none`.
- Put the printed `CASSY_VAPID_PUBLIC_KEY` into `new.env`, replacing the line there (each run
  makes a new key pair).

```bash
sudo ~/cassy-rehearsal/bin/cassy-stack accounts
docker run --rm --network none --user 0:0 -v cassyreh_avatars:/v cassandraproject/jobs:$sha chown -R 1000:1000 /v
mark "B6 end"
```

Check: `docker secret ls --format '{{.Name}}' | grep -c '^cassy_'` prints 15 (13 and the two
origin-certificate ones); `cassy-stack accounts` ends with "passwords: set".

**B7. The new stack** (`mark` at the start, when all api copies are healthy, and after each
`cassy-deploy`):

```bash
mark "B7 start"; stack_deploy new && peek api 3100
watch -n 5 docker stack services cassyreh   # api restarts until the procedures exist; Ctrl-C to leave
until docker ps -f name=cassyreh_db --format '{{.Status}}' | grep -q '(healthy)'; do sleep 5; done   # run 2: a deploy during the db's restart can't connect
~/cassy-rehearsal/bin/cassy-deploy $sha; mark "B7 deploy 1 end"
~/cassy-rehearsal/bin/cassy-deploy $sha; mark "B7 deploy 2 end"
```

Check:
- `docker stack services cassyreh`: `api` 3/3, `valkey` 1/1, `jobs` 1/1, `db` 1/1,
  `cloudflared` 0/0, no `web` or `scripts`;
- each `cassy-deploy` ends with `deployed <sha>`; the second one's procedure step reports
  `0 created, 0 granted, 0 revoked` (no orphans: migration 50 dropped the 4 old functions);
- `sudo journalctl -t cassy-api --since -5min | tail` shows JSON request lines, and
  `sudo journalctl -t cassy-jobs --since -10min` shows `[jobs] started` and a finished round;
- note how many times the api copies restarted before the procedures existed.

**B8.** Not rehearsed with the peek service (no tunnel). With option B, apply the temporary
tunnel name's ingress here, and time it.

**B9. Smoke tests** (`mark "B9 start"`), from the Mac through the SSH tunnel:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8090/api/me             # 401
curl -sI http://localhost:8090/ | grep -i -E '^(cache-control|content-security-policy):'   # no-cache, the CSP
a=$(curl -s http://localhost:8090/ | grep -o '/assets/[^"]*\.js' | head -n 1); curl -sI "http://localhost:8090$a" | grep -i '^cache-control:'   # immutable
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8090/index.php           # 404
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:8090/m/                  # 200
```

In the browser at `http://localhost:8090`: the front page and a game page load; a login works
and lands back on the same page; a chat message shows up in a second tab (the live stream);
`/m/` loads. The installed-app update and the `jobs` heartbeat are left for option B and the
day. The Fun Statistics appear after `jobs`' first round (its log says `[stats] N Fun Statistics
worked out`). `mark "B9 end"`: the outage
ends here.

## R3. Resetting the VM between runs, and the teardown

**Resetting the VM** (end of day 1): remove the rehearsal's stack and its data, including its
database with the accounts migration 44 changed; keep Swarm, the images and the tools:

```bash
docker service rm cassyreh_peek; docker stack rm cassyreh; sleep 30
docker volume ls -q | grep '^cassyreh_' | xargs -r docker volume rm
docker secret ls -q --filter name=cassy_ | xargs -r docker secret rm
sudo rm -rf /root/.secrets/cassyreh
rm -f ~/cassy-rehearsal/prod.sql.gz ~/cassy-rehearsal/cutover-dump.sql.gz
```

Then repeat R0h (the origin secrets), and R1 to R2 with `RUN=run2` and the next night's dump.
If `rebuild/classic` moved, repeat R0b, R0c and R0e first.

**Teardown** (end of day 2): the same commands, then:

```bash
docker swarm leave --force && docker network rm docker_gwbridge
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^cassandraproject/(api|jobs|web):' | xargs -r docker image rm
rm -f ~/deploys.log   # written by the cassy-deploy copy
cd ~/cassy-old && docker compose start   # only if R0a stopped it
```

Before removing `~/cassy-rehearsal`, copy the results to the Mac (`times-*.txt`,
`migrations-*.log`, the `tables-*` lists; no dumps), then `rm -rf ~/cassy-rehearsal`. Delete
the downloaded dumps on the Mac too. Check: `docker ps -a` and `docker volume ls` show only the
other projects' containers and volumes.

## R4. Migration 47 on the VM's working database (once, at the rehearsal)

Todd's timing (2026-12-25): the cleanup migration runs on `~/cassy-test`'s database at the
rehearsal, not before, with Todd's OK at the time. Other sessions use that database, so the
three steps follow each other with no gap: from the moment 47 runs until the procedures are
loaded again, adding someone to a chat room or a physics room fails.

1. **The backup**, on the VM (it stays there until the cutover, then is deleted):

   ```bash
   docker exec cassandraweb-db-1 sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb-dump -uroot --single-transaction --quick --routines --triggers --events --hex-blob werewolf' | gzip -6 > ~/cassy-test-before-47.sql.gz
   ls -l ~/cassy-test-before-47.sql.gz && zcat ~/cassy-test-before-47.sql.gz | tail -n 1   # "-- Dump completed"
   ```
2. **Migration 47**, from the Mac, in the `rebuild/classic` checkout:

   ```bash
   cd ~/Projects/CassandraWeb-rebuild && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 todd@172.16.69.50 'docker exec -i cassandraweb-db-1 sh -c '"'"'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" exec mariadb -uroot werewolf'"'"'' < sql/migrations/2026-12-rebuild-47-cleanup.sql
   ```

   Its last query lists `chat_setup_place_insert` and `physics_room_open` (the database
   already has the procedures, in their old form).
3. **Right after, the procedures**, from the same checkout: `npm run db:procedures -- --vm`.
   It loads the two changed procedures. Check: running 47's last query again (or
   `npm run db:procedures -- --vm --check`) lists nothing.
4. ~~Retire the vote-scanner parity script~~: done in bd113a7 (2026-12-27). It read
   `Rebuild21_replacements`, which migration 47 drops.

## What to time and record

For each run, `times-run1.txt` and `times-run2.txt` hold the marks; from them, fill in:

| Step | Run 1 (minutes) | Run 2 (minutes) | Notes |
| --- | --- | --- | --- |
| R1 load of the dump (not part of the outage) | 3.8 | 3.1 | run 2: the same dump as run 1 (started early, before the next night's); the database is 4.9 GB after B5; run 1: S3 dump of 2026-12-27 09:30 UTC, 589 MB gzipped; the database is 4.5 GB after B5 |
| B3 stop the old site | 0.9 | 0.6 | |
| B4 local dump | 1.5 | 1.0 | 589 MB gzipped (production took about 3.5 minutes in December) |
| B5 migrations 01 to 42 | 26.6 | 18.4 | run 2: 16 10.4, 02 5.5, 21 1.8, 22 0.2, 13 0.2; run 1: 02 15.2, 16 7.9 (73 foreign keys, 44 indexes), 21 2.5, 10 0.4, 22 0.2; all others under 11 s |
| A6 check | about 15 | 0 | rehearsal only. Run 2: done on the Mac during B7 (the schema file loaded into a throwaway MariaDB 12.3.4, both dumped the same way): no difference but comments. Run 1: only the later migrations' columns, plus `Users.bgg_deleted_at` (main's #188, not yet in the rebuild) |
| B5 migrations 43 to 53 | under 0.1 | under 0.1 | run 1 ran 43 to 51 (52 and 53 came after); 47 left `Rebuild39_am_roles` and `Rebuild39_games` (fixed: added to 47) |
| B6 secrets, accounts, avatars | 5.1 | 1.9 | run 1 includes a fix: `cassy-stack secrets` stopped at the VAPID keys (fixed, then run again) |
| B7 stack update until api 3/3 | 3.8 | 6.5 | run 2: the first `cassy-deploy` started 2 s after the update, while the db restarted, and stopped ("can't connect to the database", nothing changed); about 5 minutes were lost before it ran again (fixed: wait for the db's health check first, here and in `cutover.md` B7); run 1: api 3/3 only after the first `cassy-deploy`; 0 restarts (the copies waited in "Starting", failing their health check) |
| B7 `cassy-deploy`, first and second run | 2.3, 1.0 | 1.4, 1.0 | run 2: 361 created, 622 granted; then 0, 0, 0; run 1: 358 created, 612 granted; then 0, 0, 0 |
| B9 smoke tests | 11.7 | 3.1 | run 2: the same curl checks; browser: front page, a game page, login back to the same page, live chat between two tabs, `/m/`; run 1: every curl check as wanted; browser: front page, login back to the same page, a game page, `/m/`. Live chat not checked (no room for Beowulf in a running game) |
| **Outage, B3 to the end of B9** | 76 | 48 | run 2: about 33 without the 11-minute wait for Todd before B6 and the 5 minutes lost in B7; run 1: about 55 without A6 and the two fixes, at the VM's speed |

Also record:
- the answers to `cutover.md`'s "To confirm" points the rehearsal settles: B5's older
  migrations (R1 step 4), A5's times and A6's differences;
- every error, every command that had to change, and every step that took much longer than
  expected, with the fix written into `cutover.md` before the day;
- the VM's peak memory (`free -m` during B7) and free disk after B5;
- whether `cassy-deploy`'s smoke test and its automatic service rollback (a failed update
  goes back to the previous image) behaved as `deploy/README.md` says.

**Run 1 (2026-12-27, Claude ran B7 and B9's curl checks over SSH, Todd the rest):**
- R1 step 4: production has all 13 older migrations (14 since the main merge of 2026-12-27).
- Errors and fixes: the old site's image from Docker Hub was built for Intel (`exec format
  error` on the VM: a local-only name `cassyreh/web`, R0c); both env files need a
  placeholder tunnel token (R0g); migration 47 missed migration 39's two rollback tables;
  `cassy-stack`'s jobs-image lookup broke before the new stack's first deploy (the fix in
  `deploy/cassy-stack` matters on the day too); migration 50 was missing from B5's list.
- Memory during B7: 2.2 GB used of 3.9 GB, 1.7 GB available, swap unchanged. Free disk after
  B9: 44 GB.
- `cassy-deploy` ended `deployed <sha>` both times; its rollback wasn't exercised.
- `jobs` worked against BGG with the real token (a collector round, the daily avatar
  refresh); writing to BGG stayed off.

**Run 2 (2026-12-27 evening, started early on run 1's dump; Claude ran R0, R1 to B5, B7 and
B9's curl checks over SSH, Todd B6 and the browser checks):**
- Code: `rebuild/classic` 0c4f35a; images rebuilt in under a minute (the build cache).
- A6: no difference from `sql/werewolf_schema.sql` but comments, after all 53 migrations.
- Errors and fixes: the first `cassy-deploy` ran while the db restarted (above; the wait is now
  in B7 here and in `cutover.md`). B6's second block stopped after its first line once; running
  `cassy-stack accounts` again finished it.
- Memory during B9: 2.1 GB used of 3.9 GB, 1.8 GB available. Free disk after B9: 44 GB.
- `cassy-deploy` ended `deployed <sha>` both times; its rollback wasn't exercised.
- `jobs` with the real token: collector rounds finished, 39 Fun Statistics in 12.9 s, the daily
  avatar refresh fetched 103 avatars from BGG; writing to BGG stayed off.

Claude then updates `cutover.md`: A5's times, the outage estimate for A9's notice, and each
settled "To confirm".
