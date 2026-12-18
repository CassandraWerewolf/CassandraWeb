# Deploying CassandraWeb

**Every push to `main` is deployed to production automatically.** Other branches are never
built or deployed, so test changes in a dev VM (`docker compose up -d --build`) before merging.

## How it works

1. GitHub Actions (`.github/workflows/deploy.yml`) builds the image from `php/Dockerfile`,
   syntax-checks every PHP file, and publishes `cassandraproject/web:<commit sha>` and
   `cassandraproject/web:main` to Docker Hub.
2. It then connects over SSH as the **`deploy`** user. That user's key can only run
   `/usr/local/bin/cassy-deploy` (this folder's `cassy-deploy`), which accepts nothing but a
   40-character commit SHA.
3. `cassy-deploy` pulls that image and updates `cassandraweb_web` and `cassandraweb_scripts`
   one at a time. Swarm rolls a service back by itself if its new container fails. The script
   then checks the site answers `200`; if not, it rolls both services back.

Deploy history is kept in `/home/deploy/deploys.log` on the server.

The new `scripts` container starts with an empty `/tmp`, so its daily jobs (stale games, avatars)
run once right after each deploy. That's harmless: they only act on what has changed.

## What a deploy doesn't change

A deploy only swaps the image of `web` and `scripts`. Everything else in the stack changes only
when the stack is updated in Portainer (**Stacks → cassandraweb → Editor**). The stack file saved
there is what production runs; `docker-compose.prod.yml` is kept in step with it by hand.

That covers:

- the `db` (MariaDB) and `certbot` images, **including Dependabot's bumps**. Merging one of those
  PRs changes only this repo, so make the same edit in Portainer afterwards (back up the database
  first for a `db` change);
- volumes, environment variables, ports and the `scripts` loop's jobs;
- database migrations, which are run by hand (see the main README's "Database changes").

When you click **Update the stack**:

- **Re-pull image and redeploy: on.** After deploys, `web` and `scripts` run commit tags, while the
  stack file says `cassandraproject/web:main`. The server's cached `:main` can be older than what's
  running; without a re-pull the services would go back to it.
- **Prune services: off,** unless you removed a service on purpose.
- A change that adds a volume for a folder the image creates (such as `avatars`) goes in **after**
  the code that creates the folder is deployed. A volume first mounted from an image without the
  folder is owned by root, and the site can't write to it.
- Every service whose settings changed restarts, so the site may be unreachable for a few seconds.

Afterwards, check what you changed, for example the certbot version and a test renewal:

```bash
C=$(docker ps -q -f name=cassandraweb_certbot | head -1)
docker exec $C certbot --version
docker exec $C certbot renew --dry-run
```

## Manual deploy or rollback

On the server as root, deploy any published commit, for example the previous one:

```bash
sudo -u deploy /usr/local/bin/cassy-deploy <40-character commit sha>
```

## One-time setup (already done once; repeat on a new server)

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
  - `DEPLOY_HOST`: the server IP
  - `DEPLOY_SSH_KEY`: the whole contents of `/root/github_deploy_key` (the private key)
  - `DEPLOY_KNOWN_HOSTS`: the line printed by step 4

**Settings → Secrets and variables → Actions → Repository secrets**:
- `DOCKER_USER` and `DOCKER_PASSWORD` (a Docker Hub **access token** with Read & Write).

Then delete the private key from the server: `rm /root/github_deploy_key`.

In Portainer, set the stack variable `CASSY_IMAGE` to `cassandraproject/web:main`, so
"Update the stack" uses the newest `main` build.

## Audit reports (read-only access for Claude)

`cassy-audit` (this folder) prints read-only performance reports: memory, disk, containers,
host services, Apache/PHP settings, MariaDB settings and counters, slow queries, traffic
totals, error messages and the scripts loop. Run it with no arguments for the list. It is
the forced command of the **`audit`** user's single SSH key, which Claude (Claude Code on
Todd's Mac) uses for performance work. That key can run these reports and nothing else: no
shell, no file copying, no port forwarding, and it expires by itself.

The reports' output leaves the server, so the script never prints passwords, tokens,
environment variables, visitors' IP addresses, login cookie ids, player names or game data
(see the comments at the top of `cassy-audit`). Review any change to it with that in mind.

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
