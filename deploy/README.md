# Deploying CassandraWeb

**Every push to `main` is deployed to production automatically.** Other branches are never
built or deployed, so test changes first: the development stack (`docker-compose.yml`,
`docker compose up -d --build` on the Mac) runs the same images and wiring.

## How it works

1. GitHub Actions (`.github/workflows/deploy.yml`) builds two images from `docker/Dockerfile`
   (targets `api` and `jobs`; the web and mobile builds type-check first), checks that the
   server's code loads in each, and publishes `cassandraproject/api` and
   `cassandraproject/jobs`, each as `:<commit sha>` and `:main`, to Docker Hub.
2. It then connects over SSH, through the Cloudflare Tunnel (see "Connecting to the server"),
   as the **`deploy`** user. That user's key can only run
   `/usr/local/bin/cassy-deploy` (this folder's `cassy-deploy`), which accepts nothing but a
   40-character commit SHA.
3. `cassy-deploy` pulls both images, then deploys the stored procedures from the new jobs
   image: a one-off container, as root over the database's socket (the `db_socket` volume),
   with no network. Then it updates `cassandraweb_api` (three copies, one at a time, each new
   one healthy before an old one stops) and `cassandraweb_jobs` (stopped before its new copy
   starts: there is never more than one). Swarm rolls a service back by itself if its new
   containers fail. Last, inside an api container, `/api/health` and the front page must
   answer `200`. If anything after the procedures fails, the services it updated roll back
   and the previous jobs image deploys its procedures again.
4. After a good deploy, `cassy-deploy` removes stopped containers more than an hour old, then
   the site's own images (`cassandraproject/api` and `/jobs` builds, and
   untagged leftovers) that no container uses and that were built more than 3 days ago.
   Images in use and other images (database, Valkey, tunnels, Portainer, the backup's
   aws-cli) are never touched.

Deploy history is kept in `/home/deploy/deploys.log` on the server.

Database migrations are never run by a deploy: they run by hand, each after a backup.

## What a deploy doesn't change

A deploy only swaps the images of `api` and `jobs` (and the stored procedures). Everything
else in the stack changes only
when the stack is updated in Portainer (**Stacks → cassandraweb → Editor**). The stack file saved
there is what production runs; `docker-compose.prod.yml` is kept in step with it by hand.

That covers:

- the `db` (MariaDB), `valkey` and `cloudflared` images, **including Dependabot's bumps**. Merging one of those
  PRs changes only this repo, so make the same edit in Portainer afterwards (back up the database
  first for a `db` change);
- volumes, networks, secrets and environment variables (`deploy/stack.env.example` lists
  them; secrets are made with `cassy-stack secrets`, below);
- database migrations, which are run by hand (see the main README's "Database changes").

When you click **Update the stack**:

- **Re-pull image and redeploy: on.** After deploys, `api` and `jobs` run commit tags, while the
  stack file says `cassandraproject/api:main` and `cassandraproject/jobs:main`. The server's cached `:main` can be older than what's
  running; without a re-pull the services would go back to it.
- **Prune services: off,** unless you removed a service on purpose.
- A change that adds a volume for a folder the image creates (such as `avatars`) goes in **after**
  the code that creates the folder is deployed. A volume first mounted from an image without the
  folder is owned by root, and the site can't write to it.
- Every service whose settings changed restarts, so the site may be unreachable for a few seconds.

Afterwards, check what you changed, for example the services' images and that each one is
running:

```bash
docker stack services cassandraweb
```

## Manual deploy or rollback

On the server as root, deploy any published commit, for example the previous one:

```bash
sudo -u deploy /usr/local/bin/cassy-deploy <40-character commit sha>
```

An older build that was cleaned up downloads again from Docker Hub first, which adds a minute
or two.

**After changing `cassy-deploy` in the repo,** install the new copy on the server by hand.
Deploys don't update it. From the Mac:

```bash
cd ~/Projects/CassandraWeb && scp deploy/cassy-deploy cassy:/root/ && ssh cassy 'install -o root -g root -m 755 /root/cassy-deploy /usr/local/bin/cassy-deploy && rm /root/cassy-deploy'
```

## The stack's secrets and database accounts (cassy-stack)

The rebuilt site's passwords, keys and tokens are Swarm secrets, each seen only by the
services that need it (the list is at the top of `docker-compose.prod.yml`). Their values
live in `/root/.secrets/stack/` (root only, 0600), which `cassy-migrate files` copies with
the rest of `/root/.secrets` when the site moves servers. `new-server.sh` installs the
script as `/usr/local/sbin/cassy-stack`. As root:

```bash
cassy-stack secrets    # random passwords and keys; asks for BGG's API token, Cassandra's
                       # BGG password, the site's tunnel token and Better Stack's
                       # heartbeat URL; makes the Web Push key pair and prints its public
                       # half for CASSY_VAPID_PUBLIC_KEY; then the Swarm secrets
cassy-stack accounts   # with the stack's db running: the accounts, rebuild migration 44,
                       # and every account's password from its file
```

Order on a new server: `cassy-stack secrets`, deploy the stack in Portainer (its
environment variables from `deploy/stack.env.example`), `cassy-stack accounts`, restore the
database dump, then `sudo -u deploy cassy-deploy <sha>`. Both commands keep what's already
there, so running them again is safe.

**The rule: secrets are files, settings are variables.** Anything that would let someone in
or act as the site (passwords, keys, tokens, the heartbeat URL) is a Swarm secret, which
the containers read as a file under `/run/secrets/`. Portainer's environment variables hold
only settings: images, switches, names, the Web Push public key.

**Changing a secret:** Swarm secrets can't be edited, so the new value goes in under a new
name. All of it can be done in Portainer:

1. **Secrets → Add secret**: a new name (for example `cassy_bgg_api_token_2`; next time
   switch back to the original name) and the new value.
2. **Stacks → cassandraweb → Editor**: at the bottom of the file, give the secret the new
   name, then **Update the stack**. The services still read the same file path, and the api
   and cloudflared copies restart one at a time:

   ```yaml
   cassy_bgg_api_token:
     external: true
     name: cassy_bgg_api_token_2
   ```
3. **Secrets**: delete the old one (Portainer refuses while a service still uses it).
4. On the server, put the new value in `/root/.secrets/stack/<name>` (without `cassy_`),
   so a new server gets it from `cassy-stack secrets`.

Then make the same `name:` change in the repo's `docker-compose.prod.yml`, so the repo
matches Portainer. A database password also needs `ALTER USER` (or put the new value
in `/root/.secrets/stack/` and run `cassy-stack accounts` again).

## Connecting to the server (SSH through the Cloudflare Tunnel)

The server takes **no direct connections**: ufw has no open ports, so port 22 times out
from the internet. SSH goes through Cloudflare instead:

- `ssh.cassandrawerewolf.com` is a Cloudflare Tunnel (`ssh-ovh`) to the server's own SSH.
  Its connector is **cloudflared, installed as a host service** (`systemctl status
  cloudflared`), not a container, so SSH keeps working when Docker doesn't. The tunnel
  reaches SSH over the loopback interface, which ufw always allows.
- The Access app **"Server SSH"** guards it, like Portainer: people log in as one of the
  Cassy admins (GitHub, Google or an email code; once a day), machines use a **service
  token**. The tunnel itself also rejects anything Access didn't approve.
- SSH keys work exactly as before: Access only decides who may reach the login prompt.

**On a Mac or PC**, install cloudflared (`brew install cloudflared`; on Windows `winget
install --id Cloudflare.cloudflared`) and add to `~/.ssh/config`:

```
Host cassy
  HostName ssh.cassandrawerewolf.com
  User root
  HostKeyAlias <server IP>
  ProxyCommand /opt/homebrew/bin/cloudflared access ssh --hostname %h
  ServerAliveInterval 30
  ServerAliveCountMax 4
```

Then `ssh cassy`, and `scp <file> cassy:/root/` for copies. `HostKeyAlias` checks the
server's key under the name you already trust it by; without it, SSH asks once (compare
the fingerprint with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the server).

**Service tokens** (Zero Trust → Access controls → Service credentials). Each one is listed
in the "Server SSH" app's "Service tokens" rule. **Both expire 2027-12-22**; renew them
before then (Refresh, or create a new one and update where it is kept):

| Token | Used by | Kept in |
|---|---|---|
| GitHub deploy | the deploy job | `production` secrets `CF_ACCESS_CLIENT_ID`, `CF_ACCESS_CLIENT_SECRET` |
| Claude audit (Todd's Mac) | the audit reports | `Host cassy-audit` in Todd's `~/.ssh/config` |

**Adding a person:** add their email to the Cassy admins list (Access controls → Policies →
Rule groups) and their SSH key to root's `authorized_keys`, then send them the block above.

**If the tunnel or Cloudflare is down:** log in on OVH's web console (KVM, root password
in LastPass) and reopen SSH with `ufw allow 22/tcp comment ssh`; connect to the IP directly,
and remove the rule again (`ufw delete allow 22/tcp`) when the tunnel is back.

## One-time setup (already done once; repeat on a new server)

**Moving to a new server?** Follow [MIGRATION.md](MIGRATION.md). Its `new-server.sh` does
steps 1–3 below for you, along with the rest of the server setup.

On the server, as root:

```bash
# 1. Install the script (from a checkout of this repo).
install -m 755 deploy/cassy-deploy /usr/local/bin/cassy-deploy

# 2. A user that can run Docker but has no password (key login only).
adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy

# 3. A key for GitHub Actions, allowed to run only cassy-deploy.
ssh-keygen -t ed25519 -N "" -C github-actions-deploy -f /root/github_deploy_key
install -o deploy -g deploy -m 700 -d /home/deploy/.ssh
printf 'restrict,command="/usr/local/bin/cassy-deploy" %s\n' "$(cat /root/github_deploy_key.pub)" \
  > /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

# 4. The server's SSH identity, for GitHub to pin (prints one line).
printf '%s %s\n' "<server IP>" "$(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
```

In GitHub, **Settings → Environments → New environment `production`**:
- *Deployment branches and tags*: **Selected branches** → add `main`.
- *Environment secrets*:
  - `DEPLOY_HOST`: the server IP. The job connects through the Cloudflare Tunnel at
    `ssh.cassandrawerewolf.com`, not to this address; it only names the host key below.
  - `DEPLOY_SSH_KEY`: the whole contents of `/root/github_deploy_key` (the private key)
  - `DEPLOY_KNOWN_HOSTS`: the line printed by step 4
  - `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`: a Cloudflare Access service token
    ("GitHub deploy") that the "Server SSH" Access app's "Service tokens" rule lets in.
    The job installs a pinned cloudflared (version and SHA-256 at the top of the deploy job)
    and uses it as SSH's ProxyCommand.

**Settings → Secrets and variables → Actions → Repository secrets**:
- `DOCKER_USER` and `DOCKER_PASSWORD` (a Docker Hub **access token** with Read & Write).

Then delete the private key from the server: `rm /root/github_deploy_key`.

## Database backups

`cassy-backup` (this folder) runs every night from cron. It dumps the `werewolf` database with
`--single-transaction` (all its tables are InnoDB, so the site keeps working), checks the dump
is complete, and uploads it to **`s3://cassandrawerewolf-db-backups/werewolf/`** (us-west-2, in
Todd's AWS account). Then it pings a Better Stack heartbeat, or its `/fail` URL if anything went
wrong. The comments at the top of the script describe each step.

- The bucket keeps **14 days** of dumps by itself (lifecycle rule `keep-14-days`). Versioning
  is on, so an overwritten or expired dump stays recoverable for 7 more days.
- The server's key belongs to the IAM user `cassy-backup-uploader`, which can only **add** files
  under `werewolf/`. It can't list, read or delete them, so a stolen key can't remove backups.
- The upload runs in the `amazon/aws-cli` image; nothing AWS-related is installed on the host.
  Update `AWS_IMAGE` in the script to move to a newer version.
- These dumps sit alongside the provider's weekly whole-server images; they don't replace them.

Logs go to the journal: `journalctl -t cassy-backup`.

### Setup (repeat on a new server)

On the server, as root:

```bash
# 1. The script, copied from the Mac with scp, then installed root-owned.
install -o root -g root -m 755 /root/cassy-backup /usr/local/bin/cassy-backup && rm /root/cassy-backup

# 2. The upload key, typed into an editor (keeps it out of shell history), three lines:
#      AWS_ACCESS_KEY_ID=...
#      AWS_SECRET_ACCESS_KEY=...
#      AWS_DEFAULT_REGION=us-west-2
install -m 600 /dev/null /root/.secrets/cassy-backup-aws.env && nano /root/.secrets/cassy-backup-aws.env

# 3. The Better Stack heartbeat URL (heartbeat "cassy-backup": period 1 day, grace 2 hours).
install -m 600 /dev/null /root/.secrets/cassy-backup-heartbeat && nano /root/.secrets/cassy-backup-heartbeat

# 4. One run by hand (takes a few minutes); it should end with "uploaded s3://...".
/usr/local/bin/cassy-backup

# 5. The nightly run. The time is the server's clock: check it with `date` (UTC expected).
cat > /etc/cron.d/cassy-backup <<'EOF'
# Nightly database dump to S3 (deploy/cassy-backup). 09:30 UTC = 3:30 AM US Central.
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
30 9 * * * root /usr/local/bin/cassy-backup 2>&1 | logger -t cassy-backup
EOF
```

### Restoring

1. Download the dump you want from the S3 console (bucket `cassandrawerewolf-db-backups`,
   folder `werewolf/`). The upload key can't read them; use your own AWS login.
2. Copy it to the server, stop the `jobs` service so the post collector doesn't write
   meanwhile, and load it into the db container (root signs in over the socket; on the old
   stack, before rebuild migration 44, add `MYSQL_PWD="$MARIADB_ROOT_PASSWORD"` inside the
   `sh -c` and use the old `scripts` service):

   ```bash
   docker service scale cassandraweb_jobs=0
   db=$(docker ps -q -f name=cassandraweb_db)
   gunzip -c werewolf-<time>.sql.gz | docker exec -i $db mariadb -uroot werewolf
   docker service scale cassandraweb_jobs=1
   ```

   The dump drops and recreates each table, so it replaces the current data. Loading took
   126 s on the dev VM; expect a few minutes on the server.

   Into an **empty** database (a new server with no copy of the old one), run
   `cassy-stack accounts` **before** loading the dump: a dump taken after rebuild migration 45
   names `cassy_owner` as its views' definer, and MariaDB refuses a view on another view
   whose definer doesn't exist yet.

To test a dump without touching live data, load it into a scratch database instead (for
example `werewolf_restore_test`) after `GRANT ALL PRIVILEGES ON werewolf_restore_test.* TO
cassy_owner@localhost`. The views run as that account, which otherwise only has rights on
`werewolf`, so without the grant the load stops at the first view. Revoke the grant and
drop the database afterwards.

## Audit reports (read-only access for Claude)

`cassy-audit` (this folder) prints read-only performance reports: memory, disk, containers,
host services, the firewall (ufw rules, SSH settings, published ports, blocked counts),
Apache/PHP settings (the old site), MariaDB settings and counters, slow queries, traffic
totals (the old Apache lines and the api's JSON lines, read with `jq`), error messages, and
the scripts loop and the jobs service. Run it with no arguments for the list. It is the forced
command of the **`audit`** user's single SSH key, which Claude (Claude Code on Todd's Mac)
uses for performance work. That key can run these reports and nothing else: no shell, no
file copying, no port forwarding, and it expires by itself.

The reports' output leaves the server, so the script never prints passwords, tokens,
environment variables, visitors' IP addresses (the firewall report masks addresses), user
ids, player names or game data (see the comments at the top of `cassy-audit`).
Review any change to it with that in mind.

Use from the Mac:

```bash
ssh -i ~/.ssh/cassy_audit_ed25519 -o IdentitiesOnly=yes audit@<server IP> system
ssh -i ~/.ssh/cassy_audit_ed25519 -o IdentitiesOnly=yes audit@<server IP> traffic 7
```

### Setup

On the Mac, a key just for this (no passphrase, so Claude can use it unattended; it can do
nothing but run the reports):

```bash
ssh-keygen -t ed25519 -N "" -C cassy-audit -f ~/.ssh/cassy_audit_ed25519
```

On the server, as root:

```bash
# 1. The script, copied from the Mac with scp, then installed root-owned.
install -o root -g root -m 755 /root/cassy-audit /usr/local/bin/cassy-audit && rm /root/cassy-audit

# 2. A user with no password and no groups (no docker group: it gets root only through
#    the sudo rule below, and only for cassy-audit).
adduser --disabled-password --gecos "" audit

# 3. Its one sudo rule.
echo 'audit ALL=(root) NOPASSWD: /usr/local/bin/cassy-audit' > /etc/sudoers.d/cassy-audit
chmod 440 /etc/sudoers.d/cassy-audit && visudo -cf /etc/sudoers.d/cassy-audit

# 4. The key, allowed to run only cassy-audit, and only until the expiry date.
#    Paste the one line of ~/.ssh/cassy_audit_ed25519.pub from the Mac in place of <key>.
install -o audit -g audit -m 700 -d /home/audit/.ssh
printf 'restrict,command="/usr/local/bin/cassy-audit",expiry-time="20270301" %s\n' '<key>' \
  > /home/audit/.ssh/authorized_keys
chown audit:audit /home/audit/.ssh/authorized_keys
chmod 600 /home/audit/.ssh/authorized_keys
```

To update the script later, repeat step 1. To extend access, change `expiry-time` in
`/home/audit/.ssh/authorized_keys`.

### Removing it

```bash
rm /home/audit/.ssh/authorized_keys /etc/sudoers.d/cassy-audit /usr/local/bin/cassy-audit
deluser --remove-home audit
```

## Cloudflare report (read-only, runs on the Mac)

`npm run cf-report` (`server/src/reports/`) is the Cloudflare half of the daily performance
report; `cassy-audit` is the server half. It runs on Todd's Mac, not on the server, from the
repo's top folder:

```bash
npm run cf-report         # the last 24 hours
npm run cf-report -- 3    # the last 3 days (1-7; security events go back about a week)
```

It prints traffic at Cloudflare's edge (requests, page views, data sent, cache share, status
codes, countries), security events (blocks and challenges by rule, path and country), who
the flood limit stopped, the Cloudflare Tunnels' status and connections, and Access sign-ins
by app, kind and outcome.

The flood-limit section counts scanners' bursts (paths such as `.env`, `.php`, `.git`) and
lists every burst on real site paths, in Pacific time, with its paths and browser. Use it to
decide whether the limit (60 requests in 10 s; `/assets/` is not counted) stops real
visitors. A visitor there is a network (ASN) and country, never an IP address.

Like `cassy-audit`, its output is meant to be shared. It never asks Cloudflare for visitors'
IP addresses, email addresses or user ids, and it never prints the token.

It needs the repo's packages (`npm ci`) and two credentials:

- **Traffic and security events:** an account-owned API token, **Cassy analytics read-only
  (Claude reports)**, with one permission, Zone · Analytics · Read, on cassandrawerewolf.com
  only. It can read statistics and nothing else. It is kept in the macOS Keychain, and the
  report reads it straight from there, so it is never on a command line or in a file.
  - **To create it:** Manage Account → Account API Tokens → Create Token → Create Custom
    Token, with that name and permission, then Continue to summary → Create Token.
  - **To store it:** run the command below, then paste the token at the hidden prompt
    (twice).

  ```bash
  security add-generic-password -a cassy -s cassy-cf-analytics -T /usr/bin/security -w
  ```

  To replace the token, add `-U` to that command. To remove it, run
  `security delete-generic-password -a cassy -s cassy-cf-analytics`, then delete the token
  in Cloudflare.
- **Tunnels and Access sign-ins:** the `cf` command line's own login (`cf login`).

If either is missing, the report skips those sections and says why.
