# Moving CassandraWeb to a new server

Written in December 2026 for the move from Vultr to an OVHcloud VPS (Seattle). It works
for any provider that gives you a fresh **Debian 13, x86_64** server.

**How the move works**

- **The new server is built fresh, not copied.** Run `new-server.sh` (this folder) on it.
  It gets what CassandraWeb needs and nothing left over from the old provider.
- **Data, secrets and logs go straight from server to server.** `cassy-migrate` (this
  folder) does the copying over a temporary SSH key. Nothing passes through the Mac, and
  secrets are never shown on screen. Each volume copy is checked file by file.
- **Visitors never reach a server directly.** Both the site and Portainer come in through
  Cloudflare Tunnels, which the server opens outward. The new server gets **its own two
  tunnels**, and the server's firewall only lets SSH in.
- **A rehearsal comes first.** The new server runs a full copy of the site while the old
  one stays live. You test it at two temporary addresses, `new.cassandrawerewolf.com` and
  `portainer-new.cassandrawerewolf.com`, which only admins can open (Cloudflare Access).
  Its `scripts` service is off, because that service sends geekmails.
- **Then the switch-over.** The site goes down for about 15 minutes while the database,
  pictures and logs are copied one last time. Then two DNS records move to the new
  server's tunnels. That takes effect within seconds and moves back just as fast.
- **The old server is kept as a fallback for a week,** stopped, and then deleted.

> **Never run the old server's tunnel tokens on the new server.** A tunnel with
> connections from two servers splits visitors between them, and the new server would
> answer with its own copy of the database.

**Placeholders.** `<old IP>` is the old server's address; `<new IPv4>` and `<new IPv6>`
are the new server's. They're needed only for SSH and GitHub's deploys. No addresses are
written in this repo, because it's public.

**Connecting** (from Ghostty):

```bash
cd ~/Projects/CassandraWeb && ssh cassy
cd ~/Projects/CassandraWeb && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 root@<new IPv4>
```

The old server is reached through the Cloudflare Tunnel (`ssh cassy`; it takes no direct
connections, see "Connecting to the server" in [README.md](README.md)). The new one is
reached directly on port 22 until F9 moves its SSH to the tunnel too.

**Who does what.** You run everything on the servers and in Portainer. Claude makes the
Cloudflare changes with the `cf` command, each one only after your OK, and never shows a
token.

**Time needed:** about 1 hour to set up (phases A–C), 1–2 hours for the rehearsal
(phase D), and 45 minutes for the switch-over (phase E).

---

## What moves, and how

This is everything on the old server as found on 2026-12-21, after the move to Cloudflare
Tunnels, with how each item gets to the new one. Each **Step** (A1, B3, …) is in the
phases below.

### Server settings

| Item | On the old server | How it moves | Step |
|---|---|---|---|
| Debian 13, x86_64, clock on UTC | yes | new-server.sh | B3 |
| Host name | `vultr` | new-server.sh sets `cassy` | B3 |
| All updates; automatic security updates | unattended-upgrades | new-server.sh (Debian's defaults) | B3 |
| Swap | 5.4 GB file | new-server.sh: 2 GB file (enough: RAM use is about 1.3 of 4 GB) | B3 |
| Journal: on disk, 90 days, at most 5 GB | `/etc/systemd/journald.conf.d/cassy-retention.conf` | new-server.sh (same file) | B3 |
| Quiet kernel console | `/etc/sysctl.d/90-quiet-console.conf` | new-server.sh (same file) | B3 |
| `serial-getty@ttyS0` masked (it restarted every 10 s) | masked | Only if it loops on the new server too | B9 |
| SSH by key only, root by key only | `/etc/ssh/sshd_config.d/00-keys-only.conf` | new-server.sh (same file) | B3 |
| Root's SSH keys | yours plus any others | your key from the OVH order; others you choose with `cassy-migrate root-keys` | A4, C4 |
| Root password for the provider's web console | Vultr console | you set a new one and keep it in LastPass | B6 |
| Firewall: nothing open; SSH only through the Cloudflare Tunnel | ufw with no allow rules; cloudflared host service | ufw by new-server.sh, with 22 open for the move; F9 moves SSH to a tunnel and closes 22. It also closes Docker Swarm's ports (2377, 7946, 4789). OVH's Edge Network Firewall is optional (F8), and doesn't exist in Local Zone locations | B3, F9 |
| Docker and a one-node Swarm | Docker 29, no `daemon.json` | new-server.sh: Docker's own apt repository, new Swarm | B3 |
| Ghostty terminal support (for nano) | added with `tic` | new-server.sh installs `ncurses-term`; `tic` from the Mac if still missing | B10 |
| Vultr's own extras: cloud-init settings, `rdnssd`, `dhcpcd`, `watchdog`, user `linuxuser` | yes | **not moved**: they belong to Vultr's image. `cassy-migrate compare` lists them | C6 |

### Users, scripts and keys

| Item | On the old server | How it moves | Step |
|---|---|---|---|
| `cassy-deploy`, `cassy-audit`, `cassy-backup` | `/usr/local/bin` | new-server.sh, from the repo | B3 |
| User `deploy` and its key (GitHub can only run cassy-deploy) | yes | new-server.sh makes a **new** key; GitHub gets it at the switch-over | B3, E10 |
| User `audit` and its key (Claude's read-only reports, until 2027-03-01) | yes | new-server.sh, with the same public key from the Mac | B2, B3 |
| Deploy history (`/home/deploy/deploys.log`) | yes | `cassy-migrate logs` → `/home/deploy/deploys-old-server.log` | E4 |
| The SSH host keys (the server's own identity) | yes | **not moved**: the new server has its own; GitHub learns it at E10 | E10 |

### Scheduled jobs (times are UTC)

| Job | On the old server | How it moves | Step |
|---|---|---|---|
| Root's crontab | **empty** since certbot was retired (2026-12-21) | nothing to move | — |
| 09:30 nightly database backup to S3 | `/etc/cron.d/cassy-backup` | **at the switch-over only.** It must never run on both servers: two dumps started in the same minute get the same name in S3 | E2, E11 |
| Post collector, stale-games job, avatars job, `cassy-scripts` heartbeat | the `scripts` service in the stack | come with the stack; **off during the rehearsal** | D6, E5 |

### Secrets and certificate

| Item | How it moves | Also needed | Step |
|---|---|---|---|
| `/root/.secrets/cassy-backup-aws.env`: the S3 upload key (`cassy-backup-uploader`; region `us-west-2`) | `cassy-migrate files` | nothing: the key has no IP limit | C3 |
| `/root/.secrets/cassy-backup-heartbeat`: Better Stack ping URL | `cassy-migrate files` | nothing | C3 |
| `/root/origin-cert/origin.key` and `origin.pem`: the Cloudflare Origin CA certificate (valid to 2041) for Apache and Portainer | `cassy-migrate files`, which also makes the Swarm secrets `cassy_origin_cert` and `cassy_origin_key` from them | nothing: the certificate isn't tied to an address | C3 |
| Tunnel tokens: the site's (stack variable `CLOUDFLARE_TUNNEL_TOKEN`) and Portainer's (Swarm secret `portainer_tunnel_token`) | **not moved: the new tunnels have new tokens.** They go from `cf` on the Mac straight into the new server | the new tunnels (C5) | D5, D6 |
| Stack variables in Portainer: `MYSQL_PASSWORD`, `MYSQL_ROOT_PASSWORD`, `BGG_USERNAME`, `BGG_PASSWORD`, `BGG_API_TOKEN`, `CASSY_COOKIE_KEY`, `CASSY_HEARTBEAT_URL`, `CASSY_API_IMAGE`, `CASSY_JOBS_IMAGE` | you copy them from the old Portainer into the new one | They must be **identical**. The database files hold the same passwords. A different `CASSY_COOKIE_KEY` would break every "Remember BGG password" cookie. Only `CLOUDFLARE_TUNNEL_TOKEN` changes | D6 |

### Portainer

| Item | How it moves | Step |
|---|---|---|
| Its stack file `/root/portainer-stack-agent-ssl.yml` (2.45.6; its own `cloudflared` and the Origin certificate, both as Swarm secrets; no published ports) | `cassy-migrate files` | C3 |
| Portainer's own data: users, settings, saved stacks | **not copied: a fresh install.** A copy could leave the stacks orphaned in the new Swarm. You make the local admin (your break-glass login) | D5 |
| Single sign-on (Cloudflare Access → Portainer "OAuth" login) and the Portainer users | you repeat the settings from the old Portainer's Settings → Authentication page, and add the users | D9, E9 |
| The `cassandraweb` stack file | you paste it from the old Portainer's editor into the new one | D6 |

### Data (Docker volumes)

| Volume | What's in it | How it moves | Step |
|---|---|---|---|
| `cassandraweb_mariadb_data` (4.5 GB) | the whole database: tables, users and passwords, and the slow-query log (since 12-18) | `cassy-migrate volume`, an exact file copy made **while the old database is stopped** | D3, E4 |
| `cassandraweb_avatars` | players' BGG pictures | `cassy-migrate volume` | D3, E4 |
| `cassandraweb_web_assets` | the site's built scripts and styles, kept 30 days so pages from an earlier build still load during a deploy | **not copied**: the api fills it when it starts | — |
| `cassandraweb_db_socket` | the database's socket, shared with `cassy-deploy` | **not copied**: made when the db starts | — |
| `cassandraweb_certs_data` | the retired Let's Encrypt certificate | **not copied**: nothing uses it; it goes with the old server | — |
| `portainer_portainer_data` | Portainer's own data | **not copied** (fresh Portainer) | — |
| three unnamed volumes, 4 KB each | leftovers from old containers | **not copied** | — |

The old site's `automod_rulesets`, `scripts-state` and `page_cache` volumes are gone since the
rebuild (2026-12-28): the automod rule sets and the daily jobs' state live in the database.

### Logs

| Item | How it moves | Step |
|---|---|---|
| Journal since 2026-12-17: Apache access and error logs (for the January traffic analysis), scripts, MariaDB, tunnel, backups | `cassy-migrate logs` → `/var/log/journal-old`. Read it with `journalctl -D /var/log/journal-old -t cassy-web` | E4 |
| Journal before 2026-12-17 (mostly noise from the old serial console) | **not copied** | — |
| `/root/backups` (one manual dump from 12-17) | **not copied**: S3 has 14 nightly dumps | — |

### Already in the repo, nothing to move

The API, the desktop site and the mobile app are inside the `cassandraproject/api` image,
and the daily jobs inside `cassandraproject/jobs`. Both are public on Docker Hub, so the
new server needs no Docker Hub login.
`docker-compose.prod.yml` is the repo copy of the stack file.

### Outside the server

| Service | What changes | Step |
|---|---|---|
| Cloudflare Tunnels `cassandraweb` and `portainer` (the old server's) | the new server gets two new ones, `cassandraweb-ovh` and `portainer-ovh`, with the same routes; the old ones are deleted at the end | C5, G3 |
| Cloudflare DNS: apex CNAME → `cassandraweb` tunnel; `portainer` CNAME → `portainer` tunnel | both point at the new tunnels at the switch-over. `www` (a CNAME to the apex) stays as it is | E8 |
| Cloudflare test hostnames `new` and `portainer-new`, behind Access | added for the rehearsal, removed at the end | C5, G3 |
| Cloudflare Access: the `Portainer` app, the "Portainer SSO" login app, the "Cassy admins" group, Google/GitHub/email-code logins | nothing (they go by hostname, not server) | — |
| Cloudflare redirects, HSTS, WAF rules, flood limit, SSL "Full (strict)" | nothing | — |
| GitHub `production` secrets `DEPLOY_HOST`, `DEPLOY_KNOWN_HOSTS`, `DEPLOY_SSH_KEY` | new values | E10 |
| GitHub `DOCKER_USER` / `DOCKER_PASSWORD` | nothing | — |
| Better Stack: home-page monitor, heartbeats `cassy-scripts` and `cassy-backup` | nothing (same URLs). The old server's pings must stop, or they'd hide a problem on the new one | E1, E2, E12 |
| AWS: bucket `cassandrawerewolf-db-backups` (us-west-2), user `cassy-backup-uploader` | nothing | — |
| BGG: its allow rule matches our User-Agent, not our IP | nothing; check that the collector works after the move | E7 |
| OVH: weekly backup (included) | check it's on | B11 |
| Claude's audit access | same Mac key; Claude needs the new address | B12 |

---

## Phase A: before ordering

- [x] **A1. Data center.** A US data-center VPS, not "Local Zone" (Local Zone plans can't
      run Docker). Chosen: West (Seattle), near the S3 backup bucket in Oregon
      (us-west-2).
- [ ] **A2. Plan:** VPS-1 (2 vCores, 4 GB RAM, 40 GB disk) with **Debian 13**. Under
      options, skip Premium backup and extra storage. A snapshot ($0.40/month) is
      **Recommended** for the moving month only: you can roll the new server back to its
      state before the switch-over.
- [ ] **A3. SSH key at checkout:** paste your Mac's public key, the same key root uses
      on the old server:
      ```bash
      cat ~/.ssh/id_ed25519.pub
      ```
- [ ] **A4. Decide** who else, if anyone, gets a root SSH key and a Portainer account on
      the new server. Step C4 can copy any of the old server's root keys.
- [ ] **A5. Pick two quiet times.** The rehearsal copy stops the old database for about
      5 minutes. The switch-over takes the site down for about 15 minutes. Claude can
      find the quietest hour in the traffic report.
- [ ] **A6. Find the "Portainer SSO" client secret** (LastPass, if you saved it when it was
      made). If you can't, that's fine: Cloudflare shows it only once, and step E9 makes
      a new one.
- [ ] **A7. Recommended: check that the repo matches what's running.** In the old
      Portainer (Stacks → cassandraweb → Editor), copy the whole file into
      `~/Downloads/portainer-cassandraweb.yml`, then compare it with the repo:
      ```bash
      cd ~/Projects/CassandraWeb && diff docker-compose.prod.yml ~/Downloads/portainer-cassandraweb.yml
      ```
      Small comment differences are fine. Show Claude anything else, then delete the file.

## Phase B: set up the new server

- [ ] **B1. First login.** OVH's Debian images log you in as the user `debian`; the
      email from OVH names the user and the addresses.
      ```bash
      cd ~/Projects/CassandraWeb && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 debian@<new IPv4>
      ```
- [ ] **B2. Copy this folder and the audit key** (a public key) from the Mac:
      ```bash
      cd ~/Projects/CassandraWeb && scp -r deploy debian@<new IPv4>: && scp ~/.ssh/cassy_audit_ed25519.pub debian@<new IPv4>:deploy/
      ```
- [ ] **B3. Run the setup** on the new server. It takes 3–5 minutes and prints each step:
      ```bash
      sudo bash deploy/new-server.sh
      ```
      If anything fails, fix it and run the same line again. Every step checks what's
      already done.
- [ ] **B4. Read the summary at the end.** The firewall must show only `22/tcp` (twice:
      IPv4 and IPv6). If it says a reboot is needed, run `reboot` and wait a minute.
- [ ] **B5. Log in as root in a second Ghostty tab**, keeping the first one open:
      ```bash
      cd ~/Projects/CassandraWeb && ssh -o ServerAliveInterval=30 -o ServerAliveCountMax=4 root@<new IPv4>
      ```
      Over IPv6 too: the same command with `root@<new IPv6>`. A password login must be
      refused:
      ```bash
      ssh -o PubkeyAuthentication=no root@<new IPv4>      # expect: Permission denied (publickey)
      ```
- [ ] **B6. Root password, for the provider's web console only** (SSH never accepts it).
      This is your way back in if you lose your Mac or lock yourself out with the
      firewall. Run `passwd` as root, save the password in LastPass, then log in once
      with OVH's console (KVM) to check it works.
- [ ] **B7. Remove OVH's default user** once root works. First log out of the first
      tab (the `debian` login), then in the root tab:
      ```bash
      deluser --remove-home debian && grep -l '^debian ' /etc/sudoers.d/* | xargs -r rm -v
      ```
      This also deletes the copy of `deploy/` in its home folder, and the sudo rule
      that let `debian` become root.
- [ ] **B8. IPv6 works** (the tunnel can use it, and so can SSH):
      ```bash
      ip -6 addr show scope global && curl -6 -sI https://www.cloudflare.com | head -n 1
      ```
      If there's no global address or the curl fails, follow OVH's guide "Configuring
      IPv6 on a VPS". It isn't required for the site (the tunnel works over IPv4), so
      this can wait if it's fiddly.
- [ ] **B9. Serial console.**
      `systemctl status serial-getty@ttyS0 --no-pager | head -n 3`. If it says
      "activating (auto-restart)", it's looping as it did on Vultr: run
      `systemctl mask --now serial-getty@ttyS0`. If it's inactive or not found, leave it.
- [ ] **B10. Ghostty.** Run `nano /tmp/x`. If nano says "Error opening terminal", run this
      on the Mac:
      ```bash
      infocmp -x xterm-ghostty | ssh root@<new IPv4> -- tic -x -
      ```
- [ ] **B11. OVH control panel:** check that the included weekly backup is on. Order the
      snapshot now if you chose it in A2.
- [ ] **B12. Tell Claude the new address.** Claude runs the audit reports (`system`,
      `services`, `disk`) to check the setup from outside.

## Phase C: connect the servers and copy the settings

- [ ] **C1. The move key.** On the new server:
      ```bash
      cassy-migrate key <old IP>
      ```
      It prints one `echo '…' >> /root/.ssh/authorized_keys` line. Run that line on the
      **old** server. The key only works from the new server's addresses, and step G1
      removes it.
- [ ] **C2. Test it:** `cassy-migrate check` on the new server. It shows the old server's
      host key fingerprint. Check that it matches what this prints **on the old server**:
      ```bash
      ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
      ```
- [ ] **C3. Secrets, the certificate and the Portainer stack file:** `cassy-migrate files`.
      It lists the names, owners and sizes it copied, never the contents. Expect
      `.secrets/cassy-backup-aws.env`, `.secrets/cassy-backup-heartbeat`,
      `origin-cert/origin.key`, `origin-cert/origin.pem` and
      `portainer-stack-agent-ssl.yml`. Then it makes the Swarm secrets `cassy_origin_cert`
      and `cassy_origin_key` and shows the certificate's name and end date (2041).
- [ ] **C4. Other root keys** (your choice from A4): `cassy-migrate root-keys` lists the
      old server's keys by number. `cassy-migrate root-keys 2` copies key 2, for example.
- [ ] **C5. The new server's Cloudflare setup.** Tell Claude to go ahead. Claude, with `cf`:
      1. creates the tunnel `cassandraweb-ovh`, routing `cassandrawerewolf.com`,
         `www.cassandrawerewolf.com` and `new.cassandrawerewolf.com` to `https://web:443`
         (origin server name `cassandrawerewolf.com`), as the old tunnel does;
      2. creates the tunnel `portainer-ovh`, routing `portainer.cassandrawerewolf.com` and
         `portainer-new.cassandrawerewolf.com` to `https://portainer:9443` (origin server
         name `portainer.cassandrawerewolf.com`);
      3. adds the DNS records `new` and `portainer-new` (proxied CNAMEs to the new
         tunnels);
      4. puts both test names behind Access with one new app, "Rehearsal", for "Cassy
         admins" only. The live `Portainer` app isn't touched;
      5. adds `portainer-new` to the rule that lets Portainer skip the flood limit.

      Nothing about the live site changes. Claude gives you the two new tunnel IDs.

      **Also needed: Apache must answer to `new.cassandrawerewolf.com`.** It answers only
      the names it knows; any other name gets 403 Forbidden. Before phase D, merge a PR
      that adds this line under `ServerName cassandrawerewolf.com` in
      `php/sites/000-default.conf` (the 2026 move did it in PR #165), and remove it again
      in G3:
      ```apache
      ServerAlias new.cassandrawerewolf.com
      ```
      Don't rename the site with the tunnel's "HTTP Host Header" setting instead: logins
      would fail, because the login check compares the browser's address with the name
      Apache sees.
- [ ] **C6. Compare the two servers:** `cassy-migrate compare`. Each setting prints as
      `same` or `DIFFERENT`, with the lines that differ. Expected differences:
      - Swap size (5.4 GB vs 2 GB); maybe the Debian point release and the Docker version
        (the new one may be newer).
      - Services, packages, sudo files and users from each provider's image: Vultr's
        `rdnssd`, `dhcpcd`, `watchdog`, cloud-init files and `linuxuser`; OVH's own.
      - Masked units: `serial-getty@ttyS0`, unless you masked it in B9.
      - Listening ports: the old one shows `dhcpcd` (68, 546).
      - Root's keys (whichever you chose); `cassy-migrate` in `/usr/local/sbin`.
      - Files in `/root`: the old server's `backups`, `crontab.bak-…`, `*.bak-…` files,
        and so on.
      - Before phase D: stacks, services, overlay networks, volumes and the secret
        `portainer_tunnel_token` (none yet on the new server).

      Show Claude anything else, especially in "Firewall (ufw)", "Unattended-upgrades
      settings", "sysctl files" and "Root's crontab".

## Phase D: the rehearsal

The new server runs a copy of the site with the `scripts` service off. The old site stays
live, except for about 5 minutes while its database is copied. Everything on the new
server is reached through the test names, after an Access login.

- [ ] **D1. Optional:** pause the Better Stack home-page monitor, so the short database
      stop doesn't send an alert.
- [ ] **D2. Stop the old database** (on the **old** server). Meanwhile, pages answer with
      a "try again in a few minutes" message:
      ```bash
      docker service scale cassandraweb_scripts=0
      docker service scale cassandraweb_db=0
      journalctl -t cassy-db -n 30 --no-pager | grep -i 'shutdown complete'
      ```
      The last command must print a "Shutdown complete" line. If it prints nothing, tell
      Claude before going on.
- [ ] **D3. Copy the volumes** (on the **new** server). Note how long it takes: the
      switch-over takes about that long, plus 10 minutes.
      ```bash
      cassy-migrate volume cassandraweb_mariadb_data cassandraweb_avatars
      ```
      Each volume must end with "identical".
- [ ] **D4. Start the old database again** (on the **old** server), then check the site:
      ```bash
      docker service scale cassandraweb_db=1
      docker service scale cassandraweb_scripts=1
      curl -sI https://cassandrawerewolf.com/ | head -n 1
      ```
      Expect `HTTP/2 200`. Resume the Better Stack monitor if you paused it.
- [ ] **D5. Portainer on the new server.**
      1. The `portainer-ovh` tunnel's token becomes a Swarm secret on the new server. On
         the **Mac**, with the ID from C5 (the token goes straight across, never on
         screen):
         ```bash
         cf tunnels token get <portainer-ovh tunnel ID> | tr -d '"[:space:]' | ssh root@<new IPv4> 'docker secret create portainer_tunnel_token -'
         ```
         It prints the new secret's ID.
      2. Start Portainer on the **new** server:
         ```bash
         docker stack deploy -c /root/portainer-stack-agent-ssl.yml portainer
         ```
      3. **Within 5 minutes**, open `https://portainer-new.cassandrawerewolf.com`, sign in
         at the Access page, and create Portainer's local admin user. Use a new strong
         password and save it in LastPass: it's the break-glass login. Portainer refuses
         setup after 5 minutes. If that happens,
         `docker service update --force portainer_portainer` restarts the clock.

         Portainer (2.43 and later) also asks for a **setup token**. It prints one in its
         log when it starts. On the new server:
         ```bash
         docker service logs portainer_portainer 2>&1 | grep -o 'setup_token=[^ ]*'
         ```
- [ ] **D6. The `cassandraweb` stack** in the new Portainer: Stacks → Add stack, name
      `cassandraweb`, Web editor.
      1. Paste the old Portainer's editor text (Stacks → cassandraweb → Editor; the file
         from A7).
      2. Under `scripts:` → `deploy:`, change `replicas: 1` to `replicas: 0`. The post
         collector and the daily jobs then stay off; they would send real geekmails from
         the copy.
         ```yaml
             deploy:
               replicas: 0        # REHEARSAL ONLY: back to 1 at the switch-over (E5)
         ```
      3. Environment variables: in the old Portainer, open the stack's environment
         variables, switch to **Advanced mode**, and copy all the lines. Paste them in the
         new one's Advanced mode. Check that `CASSY_API_IMAGE` is
         `cassandraproject/api:main` and `CASSY_JOBS_IMAGE` is `cassandraproject/jobs:main`.
      4. **Replace `CLOUDFLARE_TUNNEL_TOKEN`** with the new tunnel's token. On the Mac,
         this puts it on the clipboard without showing it:
         ```bash
         cf tunnels token get <cassandraweb-ovh tunnel ID> | tr -d '"[:space:]' | pbcopy
         ```
         Paste it as the variable's value. **Required:** the old token here would send
         live visitors to the copy.
      5. Deploy the stack. After a minute, all services should be up: web 3/3, db 1/1,
         cloudflared 1/1, scripts 0/0.
      6. Tell Claude: Claude checks that the old tunnels still have connections only from
         the old server, and `cassandraweb-ovh` only from the new one.
- [ ] **D7. Run the same build as the old server.** On the Mac, get the newest commit on
      main:
      ```bash
      cd ~/Projects/CassandraWeb && git fetch -q && git rev-parse origin/main
      ```
      Then deploy it on the **new** server. It ends with "deployed …":
      ```bash
      sudo -u deploy /usr/local/bin/cassy-deploy <that 40-character sha>
      ```
- [ ] **D8. Test the copy.**
      - [ ] In the browser, at `https://new.cassandrawerewolf.com` (after the Access
            login): the home page, a game page, a player page with an avatar, log in,
            the mobile app at `https://new.cassandrawerewolf.com/m/`, and a game chat (read
            only). **Don't** sign up, post, vote or use moderator actions: they'd be
            lost, and some send geekmails. Links that name `cassandrawerewolf.com` in
            full take you to the live site.

            Log in at `https://new.cassandrawerewolf.com/index.php?login=true`. The login
            form on a game page doesn't keep you logged in, on any server; that's an old
            bug, not the move. A 403 on every page means the `ServerAlias` from C5 isn't
            deployed.
      - [ ] Only SSH answers from outside. From the Mac, each of these must say
            "timed out" or "refused", except the first:
            ```bash
            for p in 22 80 443 9443 2377 7946; do nc -vz -w 5 <new IPv4> $p; done
            ```
      - [ ] The backup works from the new server: `/usr/local/bin/cassy-backup` should end
            with "uploaded s3://…". This puts one extra dump in S3, labeled with today's
            time, that holds the data as of D3. It expires by itself in 14 days.
      - [ ] **A reboot:** run `reboot`, wait 2 minutes, then reload the test page. Then
            on the server: `ufw status | head -n 1` (active), `swapon --show` (on), and
            `docker service ls` (all as in D6).
      - [ ] `cassy-migrate compare` again. Stacks, services, networks, secrets and
            volumes should now match, except `scripts` (0 replicas), the image tags and
            `certs_data`.
      - [ ] Tell Claude: Claude runs the `containers`, `apache`, `db` and `errors` reports
            on the new server.
- [ ] **D9. Portainer's single sign-on**, set up now and tested after the switch-over. In
      the new Portainer: Settings → Authentication → OAuth → Custom. Copy every field
      from the same page in the old Portainer (`https://portainer.cassandrawerewolf.com`):
      client ID, the authorization, access token and resource URLs, redirect URL
      `https://portainer.cassandrawerewolf.com`, logout URL
      `https://portainer.cassandrawerewolf.com/cdn-cgi/access/logout`, user identifier
      `email`, scopes `openid email profile`, "Use SSO" on, automatic user provisioning
      **off**. The client secret: from A6; if you don't have it, leave it empty until E9.

      The three Cloudflare URLs are long and look alike. Check each by its ending:
      authorization URL `…/authorization`, access token URL `…/token`, resource URL
      `…/userinfo`.

      **Watch the password manager.** LastPass (or any other) may take User identifier
      for a username box and fill in the saved Portainer login (`admin`). Portainer then
      answers "unauthorized" after the Access sign-in. Check that the field says `email`
      just before you save. To stop it, turn off autofill for the Portainer entry in
      LastPass (Edit → Advanced settings → Disable autofill).

      Then Users → add your own email (the one in the "Cassy admins" Access group) as an
      administrator, and anyone else from A4 the same way. Keep using the local admin
      until E9.

Until the switch-over, the new server is reachable only through the test names, and
deploys still go to the old server only.

## Phase E: the switch-over (site down about 15 minutes)

Have three Ghostty tabs open: the old server, the new server and the Mac. Claude makes
the DNS change in E8, so have this conversation open too.

- [ ] **E0. Before you start:** don't merge anything to main until E10 is done. Optional:
      tell players on BGG, and pause the Better Stack home-page monitor.
- [ ] **E1. Stop the old site** (on the **old** server). The order matters: the scripts
      loop first (it finishes the round in progress), then the web, then the database.
      ```bash
      docker service scale cassandraweb_scripts=0
      docker service scale cassandraweb_web=0
      docker service scale cassandraweb_db=0
      journalctl -t cassy-db -n 30 --no-pager | grep -i 'shutdown complete'
      ```
      Visitors now see Cloudflare's error page. The old tunnels stay connected, so
      rolling back is just scaling up again.
- [ ] **E2. Turn off the old server's backup** (on the **old** server), so it never again
      runs one. Root's crontab should be empty; the second command shows it:
      ```bash
      mv /etc/cron.d/cassy-backup /root/cassy-backup.cron-before-move
      crontab -l
      ```
      Show Claude anything `crontab -l` prints other than "no crontab for root".
- [ ] **E3. Stop the rehearsal stack** in the **new** Portainer: Stacks → cassandraweb →
      Stop this stack. Wait until this prints nothing (on the **new** server):
      ```bash
      docker ps -a -f name=cassandraweb_ -q
      ```
- [ ] **E4. The final copy** (on the **new** server):
      ```bash
      cassy-migrate volume --replace cassandraweb_mariadb_data cassandraweb_avatars
      cassy-migrate logs
      ```
      Every volume must end with "identical". `logs` copies the journal and the deploy
      history.
- [ ] **E5. Start the new stack** in the new Portainer: Stacks → cassandraweb → Start this
      stack. Then open the Editor, set `scripts` back to **`replicas: 1`** (delete the
      REHEARSAL comment), and click Update the stack (Re-pull image and redeploy: on;
      Prune services: off).
- [ ] **E6. Deploy the newest build** on the **new** server, as in D7 (run `git fetch`
      again first in case main moved):
      ```bash
      sudo -u deploy /usr/local/bin/cassy-deploy <newest main sha>
      ```
- [ ] **E7. Check before switching.** `https://new.cassandrawerewolf.com` loads with
      today's games. Then check the scripts loop on the **new** server:
      ```bash
      journalctl -t cassy-scripts --since "5 min ago" --no-pager | tail -n 20
      ```
      It should show a collection round, with no "403" from BGG.
- [ ] **E8. The switch.** Tell Claude to go ahead. In one change, Claude points the apex
      (`cassandrawerewolf.com`) CNAME at the `cassandraweb-ovh` tunnel and the `portainer`
      CNAME at the `portainer-ovh` tunnel. Both are proxied, so it takes effect within
      seconds. `www` follows the apex by itself. Claude keeps the exact change that
      undoes it.
- [ ] **E9. Check from outside.** From the Mac:
      ```bash
      curl -sI https://cassandrawerewolf.com/ | head -n 1
      ```
      Then on the **new** server, watch visitors arrive (Ctrl-C to stop):
      ```bash
      journalctl -t cassy-web -f
      ```
      Open the site and the phone app as you normally would. Then Portainer: open
      `https://portainer.cassandrawerewolf.com` and click "Login with OAuth". If you had
      no client secret in D9, make a new one: in the Cloudflare dashboard, Zero Trust →
      Access → Applications → "Portainer SSO", use its **Reset secret** button (Cloudflare's
      API and `cf` can't do this). Paste the new secret in Portainer's Authentication
      settings, and try again.

      If Portainer says "unauthorized", look at its log on the new server:
      ```bash
      docker service logs --since 10m portainer_portainer 2>&1 | grep -i oauth
      ```
      "failed to extract username from oauth resource" means the resource URL (must end
      in `/userinfo`) or the user identifier (`email`) is wrong. Otherwise it's usually
      the client secret.
- [ ] **E10. Point GitHub's deploys at the new server** (on the **Mac**). The key goes
      from the server straight into GitHub, never on screen:
      ```bash
      cd ~/Projects/CassandraWeb && gh secret set DEPLOY_HOST --env production --body '<new IPv4>'
      ssh root@<new IPv4> 'printf "%s %s\n" "<new IPv4>" "$(cut -d" " -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"' | gh secret set DEPLOY_KNOWN_HOSTS --env production
      ssh root@<new IPv4> 'cat /root/github_deploy_key' | gh secret set DEPLOY_SSH_KEY --env production
      ssh root@<new IPv4> 'rm /root/github_deploy_key'
      ```
      Test it by re-running the newest deploy. It rebuilds the same commit and deploys it
      to the new server:
      ```bash
      gh run list --workflow deploy.yml --limit 1
      gh run rerun <run id> && gh run watch <run id>
      ```
      Then on the new server, `tail -n 2 /home/deploy/deploys.log` shows an `OK` line.
      Merges to main deploy here from now on.

      The deploy job connects through `ssh.cassandrawerewolf.com` with its service token
      (`CF_ACCESS_CLIENT_ID/SECRET`, unchanged by the move), not to `DEPLOY_HOST`:
      `DEPLOY_HOST` only names the host key. So until F9 points that name at the new
      server's tunnel, deploys still reach the **old** server. Do F9 before relying on
      deploys, or run this step's test after F9.

      The re-run builds a second image of the same commit and moves the tag to it. The
      running containers stay on the first build, which Portainer then calls "Dangling".
      That's harmless; the next deploy moves the containers to a new build, and
      `cassy-deploy` removes the old ones.
- [ ] **E11. Turn on the nightly backup** on the **new** server: step 5 of "Database
      backups → Setup" in [README.md](README.md). Then run one backup by hand:
      `/usr/local/bin/cassy-backup` (ends with "uploaded s3://…").
- [ ] **E12. Better Stack:** resume the home-page monitor. Within 10 minutes the
      `cassy-scripts` heartbeat should be up, now pinged by the new server. `cassy-backup`
      pings at 09:30 UTC.
- [ ] **E13. Tell Claude.** Claude runs the `errors`, `scripts` and `traffic` reports on
      the new server, checks that the old tunnels get no more traffic, and updates its
      notes with the new address.
- [ ] **E14. Optional:** tell players the move is done.

## Phase F: the first day

- [ ] **F1. The morning after:** Better Stack shows the monitor and both heartbeats green.
- [ ] **F2. The backup ran:**
      ```bash
      journalctl -t cassy-backup --since today --no-pager
      ```
- [ ] **F3. The daily jobs ran:**
      ```bash
      journalctl -t cassy-scripts --since today --no-pager | grep -i -e stale -e avatar
      ```
- [ ] **F4. The tunnels:** Claude checks that `cassandraweb-ovh` and `portainer-ovh` are
      healthy, and that real visitor addresses appear in the access log (not 10.250.x.x).
- [ ] **F5. Claude checks** the `errors` and `traffic` reports for the first day.
- [ ] **F6.** The next merge to main deploys to the new server (Actions → Build and
      deploy).
- [ ] **F7.** "Remember BGG password" still works after a fresh browser start. That shows
      `CASSY_COOKIE_KEY` was copied correctly.
- [ ] **F8. Optional: OVH's Edge Network Firewall** as a second layer in front of ufw
      (IPv4 only). **Local Zone locations don't have it**, so skip this step there; the
      2026-12 server (US West, Seattle Local Zone) has none, and ufw alone does the job.
      Where it exists, it doesn't track connections the way ufw does, so it needs rules for
      replies, not only for SSH. Ask Claude for the exact rules first, and keep the OVH
      console (B6) at hand in case SSH stops answering.
      Either way, `cassy-audit firewall` shows ufw's rules, the SSH settings, any published
      container ports (expect none: they skip ufw for IPv4) and what ufw blocked.

- [ ] **F9. SSH through the Cloudflare Tunnel, then close port 22** (see "Connecting to
      the server" in [README.md](README.md)). Claude does the Cloudflare parts with `cf`,
      each after your OK, and never shows the token:
      1. Claude makes a tunnel for the new server (route `ssh.cassandrawerewolf.com` →
         `ssh://localhost:22`, Access required with the "Server SSH" app's audience tag)
         and copies its token to your clipboard.
      2. On the new server (cloudflared is already installed by new-server.sh):
         `cloudflared service install <token>; history -c`, then
         `systemctl is-active cloudflared` → `active`.
      3. Claude points the `ssh` DNS record at the new tunnel. `ssh cassy` now reaches the
         new server: check with `hostname`, and set `HostKeyAlias` in `~/.ssh/config`
         to the new IP. Deploys follow (E10).
      4. Close 22 from a tunnel session (`ssh cassy`), with an automatic undo in case:
         ```bash
         systemd-run --unit=ufw-undo-22 --on-active=15m /usr/sbin/ufw allow 22/tcp comment ssh
         ufw delete allow 22/tcp && ufw status verbose
         ```
         Check from the Mac that `nc -z -G 6 <new IPv4> 22` fails, that a fresh `ssh cassy`
         works and that Claude's audit reports work, then `systemctl stop ufw-undo-22.timer`.
      5. Claude deletes the old server's SSH tunnel.

## Phase G: after a week, retire the old server

- [ ] **G1. Remove the move key**, on both servers. This can be done as soon as E13 is
      clean: going back to the old server doesn't need it.
      - On the new server: `cassy-migrate done`, then `rm /usr/local/sbin/cassy-migrate`.
      - On the old server: the `sed` line that `cassy-migrate done` printed.
- [ ] **G2. Delete the Vultr server** in the Vultr dashboard. Its automatic backups go
      with it, and that's what stops the $24/month. Before you do, check that nothing
      else on it is wanted.
- [ ] **G3. Cloudflare cleanup.** Tell Claude to go ahead. Claude deletes the old tunnels
      `cassandraweb` and `portainer`, the `new` and `portainer-new` DNS records, their
      tunnel routes, the "Rehearsal" Access app, and `portainer-new` from the flood-limit
      rule. Then a PR removes the `ServerAlias new.cassandrawerewolf.com` line (C5). The
      test names can go right after E13; only the old tunnels wait for the week.
- [ ] **G4. Mac:** forget the old server's host key:
      ```bash
      ssh-keygen -R <old IP>
      ```
- [ ] **G5. OVH:** delete the snapshot if you ordered one (A2).
- [ ] **G6. Repo:** Claude updates `docs/security/quarterly-review.md`, which still
      mentions the Vultr firewall, to describe the tunnels, Access and ufw (SSH only).
- [ ] **G7. Later,** after the January traffic analysis: `rm -r /var/log/journal-old`.

## If something goes wrong

- **During phases B–D:** the old server is untouched, apart from the short database stop
      in D2–D4. To start the new one over, reinstall Debian 13 from the OVH control panel
      and begin again at B1. The new tunnels (C5) stay as they are; D5 and D6 put their
      tokens on the fresh install.
- **During the switch-over, before E8:** nothing is lost and visitors still go to the
      old tunnels. On the old server:
      ```bash
      mv /root/cassy-backup.cron-before-move /etc/cron.d/cassy-backup
      docker service scale cassandraweb_db=1
      docker service scale cassandraweb_web=3 cassandraweb_scripts=1
      ```
      In the new Portainer, set `scripts` to `replicas: 0` again.
- **After E8:** ask Claude first. Going back means:
      - Claude points the two CNAMEs back at the old tunnels (seconds), and the same
        commands as above on the old server. Stop the new stack's `scripts` first.
      - Deploys → the old server again. GitHub can't give back the old deploy key, so
        make the old server a new one ("One-time setup", step 3, in README.md) and
        repeat E10 against it.
      - Data: anything written on the new server since E8 (sign-ups, chat, moderator
        actions) is missing on the old one. To keep it, copy the database back first,
        with `cassy-migrate` installed on the old server and pointed at the new one.
