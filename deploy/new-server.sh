#!/bin/bash
# new-server.sh: turns a fresh Debian 13 server into a CassandraWeb host.
#
# Run it once, as root, on the new server, from a copy of this folder (deploy/):
#
#   scp -r deploy debian@<new IP>:                                  (on the Mac)
#   sudo bash deploy/new-server.sh
#
# It is safe to run again: every step checks what is already there. The whole move,
# including what this script leaves to you, is in deploy/MIGRATION.md.
#
# Settings, given as variables on the command line:
#   SERVER_NAME      host name (default: cassy)
#   SWAP_SIZE        swap file size (default: 2G)
#   AUDIT_EXPIRY     last day the audit key works, YYYYMMDD (default: 20270301)
#
# Files it needs next to it: cassy-deploy, cassy-audit, cassy-backup, cassy-migrate,
# cassy-stack.
# Optional: cassy_audit_ed25519.pub (the Mac's audit key, a public key) to set up the
# read-only audit login.
#
# What it sets up, matching the old server as found on 2026-12-21:
#   1. UTC clock, host name, all updates, the packages below
#   2. a swap file
#   3. journal kept on disk: 90 days, at most 5G; quiet kernel console
#   4. SSH by key only, no X11 forwarding; root's keys copied from the user you logged in as
#   5. Docker (Docker's own apt repository) and a one-node Swarm
#   6. firewall: ufw allows SSH (22) only, until SSH moves to the Cloudflare Tunnel
#      (MIGRATION.md F9); then nothing is open. The site and Portainer need no open ports:
#      visitors and admins reach them through Cloudflare Tunnels, which connect out.
#      Also cloudflared (Cloudflare's apt repository) for that SSH tunnel; its token is
#      added in F9.
#   7. automatic security updates
#   8. cassy-deploy / cassy-audit / cassy-backup / cassy-stack, and the users "deploy"
#      and "audit"
# Root has no cron jobs (the certificate is a Cloudflare Origin CA certificate valid to
# 2041, so nothing renews it).
#
# It does NOT copy data, secrets, the certificate or Portainer, start the site, or turn
# on the nightly backup: those happen in MIGRATION.md, so that the old and new servers
# never both run the backup, the scripts loop or a tunnel.
set -euo pipefail
export LC_ALL=C DEBIAN_FRONTEND=noninteractive
umask 022

HERE=$(cd "$(dirname "$0")" && pwd)
SERVER_NAME=${SERVER_NAME:-cassy}
SWAP_SIZE=${SWAP_SIZE:-2G}
AUDIT_EXPIRY=${AUDIT_EXPIRY:-20270301}

say()  { printf '\n== %s\n' "$*"; }
note() { printf '   %s\n' "$*"; }
die()  { printf '\nnew-server.sh: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------------------------------
say "0. Checks"
[ "$(id -u)" -eq 0 ] || die "run it as root: sudo bash $0"
# shellcheck source=/dev/null
. /etc/os-release
[ "${ID:-}" = debian ] && [ "${VERSION_ID:-}" = 13 ] \
  || die "expected Debian 13, found ${PRETTY_NAME:-something else}"
[ "$(dpkg --print-architecture)" = amd64 ] \
  || die "expected an x86_64 (amd64) server: the site's image is built for x86_64"
for f in cassy-deploy cassy-audit cassy-backup cassy-migrate cassy-stack; do
  [ -f "$HERE/$f" ] || die "$HERE/$f is missing: copy the whole deploy folder"
done
case "$SERVER_NAME" in *[!a-z0-9-]*|"") die "SERVER_NAME: use lowercase letters, digits and -" ;; esac
case "$AUDIT_EXPIRY" in [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]) ;; *) die "AUDIT_EXPIRY: use YYYYMMDD" ;; esac

IFACE=$(ip -4 route show default | awk '{print $5; exit}')
[ -n "$IFACE" ] || die "no default IPv4 route: is the network up?"
IPV4=$(ip -4 -o addr show dev "$IFACE" scope global | awk '{split($4, a, "/"); print a[1]; exit}')
IPV6=$(ip -6 -o addr show dev "$IFACE" scope global | awk '!/temporary/ {split($4, a, "/"); print a[1]; exit}')
[ -n "$IPV4" ] || die "no public IPv4 address on $IFACE"
note "network: $IFACE, IPv4 $IPV4, IPv6 ${IPV6:-none (see MIGRATION.md, B8)}"

# ---------------------------------------------------------------------------------------
say "1. Clock, name and packages"
timedatectl set-timezone Etc/UTC
[ "$(hostname)" = "$SERVER_NAME" ] || hostnamectl set-hostname "$SERVER_NAME"
if grep -q '^127\.0\.1\.1[[:space:]]' /etc/hosts; then
  sed -i "s/^127\.0\.1\.1[[:space:]].*/127.0.1.1 $SERVER_NAME/" /etc/hosts
else
  echo "127.0.1.1 $SERVER_NAME" >> /etc/hosts
fi
# Cloud images run cloud-init at every boot. Stop it from undoing the name and the SSH
# settings made here (it only matters if the provider's image uses cloud-init).
if [ -d /etc/cloud/cloud.cfg.d ]; then
  cat > /etc/cloud/cloud.cfg.d/99-cassy.cfg <<'EOF'
# CassandraWeb (deploy/new-server.sh): keep the host name, /etc/hosts, root's SSH keys
# and the keys-only SSH setting as set by hand.
preserve_hostname: true
manage_etc_hosts: false
disable_root: false
ssh_pwauth: false
EOF
fi
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold full-upgrade
# ncurses-term: terminal descriptions, so nano works from Ghostty.
# logrotate: trims the plain log files in /var/log (apt, dpkg); some images leave it out.
# jq: cassy-audit reads the api's JSON log lines with it.
apt-get -y -q install ca-certificates curl gnupg cron sudo nano ufw unattended-upgrades ncurses-term logrotate jq
# No mail server: nothing here sends mail (OVH's image came with exim4).
# shellcheck disable=SC2016  # ${Status} is dpkg-query's field, not a shell variable
if [ "$(dpkg-query -W -f='${Status}' exim4-base 2>/dev/null || true)" = "install ok installed" ]; then
  apt-get -y -q purge 'exim4-*' bsd-mailx >/dev/null 2>&1 || apt-get -y -q purge exim4-base exim4-config exim4-daemon-light
  apt-get -y -q autoremove >/dev/null
  note "removed exim4 (mail server)"
fi
# No LLMNR (Windows-style name lookups on port 5355): nothing here needs it.
if [ -d /etc/systemd/resolved.conf.d ] || systemctl is-enabled --quiet systemd-resolved 2>/dev/null; then
  install -d /etc/systemd/resolved.conf.d
  printf '[Resolve]\nLLMNR=no\n' > /etc/systemd/resolved.conf.d/cassy-no-llmnr.conf
  systemctl try-restart systemd-resolved
fi
if ! systemctl is-active --quiet chrony systemd-timesyncd; then
  apt-get -y -q install systemd-timesyncd
fi
note "clock: $(timedatectl show -p Timezone --value), synchronized: $(timedatectl show -p NTPSynchronized --value)"

# ---------------------------------------------------------------------------------------
say "2. Swap file ($SWAP_SIZE)"
if [ -n "$(swapon --show=NAME --noheadings)" ]; then
  note "swap already on: $(swapon --show=NAME,SIZE --noheadings | tr -s ' ' | paste -sd, -)"
else
  fallocate -l "$SWAP_SIZE" /swapfile
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  note "swap on: /swapfile $SWAP_SIZE"
fi
grep -q '^/swapfile[[:space:]]' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

# ---------------------------------------------------------------------------------------
say "3. Journal and kernel console"
# The same settings as the old server (same file contents, so cassy-migrate compare
# reports them as "same").
install -d /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/cassy-retention.conf <<'EOF'
[Journal]
Storage=persistent
SystemMaxUse=5G
MaxRetentionSec=90day
EOF
systemctl restart systemd-journald
# Only critical kernel messages on the provider's web console (hides Docker Swarm's
# IPVS "no destination available" errors there; they still go to the journal).
cat > /etc/sysctl.d/90-quiet-console.conf <<'EOF'
kernel.printk = 3 4 1 3
EOF
sysctl -q --system
note "journal: persistent, 90 days, at most 5G; console level: $(sysctl -n kernel.printk | tr -s '\t ' ' ')"

# ---------------------------------------------------------------------------------------
say "4. SSH: keys only"
install -d -m 700 /root/.ssh
ak=/root/.ssh/authorized_keys
# Copy the keys of the user you logged in as (the key you gave the provider). Cloud
# images often put that key in root's file too, behind a "Please login as the user ..."
# command that blocks root logins; those lines are dropped.
if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
  src_ak="$(getent passwd "$SUDO_USER" | cut -d: -f6)/.ssh/authorized_keys"
  if [ -s "$src_ak" ]; then
    tmp=$(mktemp)
    { if [ -f "$ak" ]; then grep -v 'Please login as' "$ak" || true; fi; cat "$src_ak"; } \
      | awk 'NF && !seen[$0]++' > "$tmp"
    install -m 600 "$tmp" "$ak"
    rm -f "$tmp"
    note "root's keys: copied from $SUDO_USER"
  fi
fi
grep -q '^[^#[:space:]]' "$ak" 2>/dev/null \
  || die "root has no SSH key in $ak, so turning off passwords would lock you out. Log in as the provider's user with your key and run this with sudo."
cat > /etc/ssh/sshd_config.d/00-keys-only.conf <<'EOF'
PasswordAuthentication no
PermitRootLogin prohibit-password
X11Forwarding no
EOF
# sshd keeps the first value it reads. A provider's line in the main file (Vultr had
# "PermitRootLogin yes" above the Include) would beat the file above, so turn those off.
if grep -Eqi '^[[:space:]]*(PermitRootLogin|PasswordAuthentication)[[:space:]]' /etc/ssh/sshd_config; then
  [ -f /etc/ssh/sshd_config.before-cassy ] || cp -p /etc/ssh/sshd_config /etc/ssh/sshd_config.before-cassy
  sed -i -E 's/^[[:space:]]*(PermitRootLogin|PasswordAuthentication)[[:space:]]/# (new-server.sh) &/I' /etc/ssh/sshd_config
fi
sshd -t
effective=$(sshd -T)
grep -qx 'passwordauthentication no' <<<"$effective" || die "sshd still allows passwords: check /etc/ssh/sshd_config.d"
grep -qx 'permitrootlogin without-password' <<<"$effective" || die "sshd root login is not keys-only: check /etc/ssh/sshd_config.d"
systemctl reload ssh
note "passwords off; root may log in with a key ($(grep -c '^[^#[:space:]]' "$ak") key(s))"

# ---------------------------------------------------------------------------------------
say "5. Docker and Swarm"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  cat > /etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/debian
Suites: $VERSION_CODENAME
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt-get update -q
  apt-get -y -q install docker-ce docker-ce-cli containerd.io
fi
systemctl enable --now docker >/dev/null 2>&1
# No /etc/docker/daemon.json, as on the old server: the stack's services set their own
# logging (journald).
if [ "$(docker info --format '{{.Swarm.LocalNodeState}}')" != active ]; then
  docker swarm init --advertise-addr "$IPV4" >/dev/null
fi
note "$(docker version --format 'Docker {{.Server.Version}}'), Swarm: $(docker info --format '{{.Swarm.LocalNodeState}}')"

# ---------------------------------------------------------------------------------------
say "6. Firewall: SSH only, until SSH goes through the tunnel"
# Everything else is refused, IPv4 and IPv6, including Docker Swarm's own ports
# (2377, 7946, 4789), which listen on every address but are used only inside this
# one-node Swarm. No service publishes a port: the site and Portainer are reached
# through their Cloudflare Tunnels. (A port published later, for emergency direct
# access, would skip these rules for IPv4: Docker forwards it before ufw sees it.)
# Port 22 is for setting the server up. Once SSH works through the Cloudflare Tunnel
# (MIGRATION.md F9, which closes 22), running this script again leaves 22 closed:
# the tunnel reaches SSH over the loopback interface, which ufw always allows.
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
if systemctl is-enabled cloudflared >/dev/null 2>&1; then
  note "cloudflared runs here (SSH through the tunnel): port 22 stays closed"
else
  ufw allow 22/tcp comment 'ssh' >/dev/null
  note "open: 22 (SSH) only, IPv4 and IPv6, until F9 moves SSH to the tunnel"
fi
ufw --force enable >/dev/null
ufw reload >/dev/null

# ---------------------------------------------------------------------------------------
say "6b. cloudflared (for SSH through the Cloudflare Tunnel)"
# Installed now; MIGRATION.md F9 gives it its tunnel token (cloudflared service install).
# A host service, not a container, so SSH keeps working when Docker doesn't.
install -d -m 755 /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg -o /usr/share/keyrings/cloudflare-main.gpg
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main" \
  > /etc/apt/sources.list.d/cloudflared.list
apt-get -q update >/dev/null
apt-get -y -q install cloudflared >/dev/null
note "$(cloudflared --version 2>&1 | head -1)"

# ---------------------------------------------------------------------------------------
say "7. Automatic security updates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable --now unattended-upgrades >/dev/null 2>&1
note "unattended-upgrades: $(systemctl is-active unattended-upgrades) (Debian's defaults: security updates, no automatic reboot)"

# ---------------------------------------------------------------------------------------
say "8. CassandraWeb scripts and users"
install -o root -g root -m 755 "$HERE/cassy-deploy" /usr/local/bin/cassy-deploy
install -o root -g root -m 755 "$HERE/cassy-audit"  /usr/local/bin/cassy-audit
install -o root -g root -m 755 "$HERE/cassy-backup" /usr/local/bin/cassy-backup
install -o root -g root -m 700 "$HERE/cassy-migrate" /usr/local/sbin/cassy-migrate
install -o root -g root -m 700 "$HERE/cassy-stack" /usr/local/sbin/cassy-stack
install -d -m 700 /root/.secrets
note "installed cassy-deploy, cassy-audit, cassy-backup (/usr/local/bin), cassy-migrate, cassy-stack (/usr/local/sbin)"
note "the rebuilt site's secrets and database accounts: cassy-stack secrets, then accounts (deploy/README.md)"

# deploy: GitHub Actions logs in as this user; its key can only run cassy-deploy.
id deploy >/dev/null 2>&1 || adduser --disabled-password --comment "" deploy >/dev/null
usermod -aG docker deploy
install -o deploy -g deploy -m 700 -d /home/deploy/.ssh
if [ -s /home/deploy/.ssh/authorized_keys ]; then
  note "deploy user: key already set up"
else
  rm -f /root/github_deploy_key /root/github_deploy_key.pub
  ssh-keygen -q -t ed25519 -N "" -C github-actions-deploy -f /root/github_deploy_key
  printf 'restrict,command="/usr/local/bin/cassy-deploy" %s\n' "$(cat /root/github_deploy_key.pub)" \
    > /home/deploy/.ssh/authorized_keys
  chown deploy:deploy /home/deploy/.ssh/authorized_keys
  chmod 600 /home/deploy/.ssh/authorized_keys
  rm -f /root/github_deploy_key.pub
  note "deploy user: NEW GitHub key made. The private half, /root/github_deploy_key, goes into"
  note "GitHub at the switch-over (MIGRATION.md, E10) and is deleted from here then."
fi

# audit: Claude's read-only reports; its key can only run cassy-audit, until AUDIT_EXPIRY.
id audit >/dev/null 2>&1 || adduser --disabled-password --comment "" audit >/dev/null
echo 'audit ALL=(root) NOPASSWD: /usr/local/bin/cassy-audit' > /etc/sudoers.d/cassy-audit
chmod 440 /etc/sudoers.d/cassy-audit
visudo -cqf /etc/sudoers.d/cassy-audit || die "sudoers rule for audit is invalid"
install -o audit -g audit -m 700 -d /home/audit/.ssh
if [ -f "$HERE/cassy_audit_ed25519.pub" ]; then
  key=$(head -n 1 "$HERE/cassy_audit_ed25519.pub")
  case "$key" in ssh-ed25519\ *) ;; *) die "cassy_audit_ed25519.pub is not an ed25519 public key" ;; esac
  printf 'restrict,command="/usr/local/bin/cassy-audit",expiry-time="%s" %s\n' "$AUDIT_EXPIRY" "$key" \
    > /home/audit/.ssh/authorized_keys
  chown audit:audit /home/audit/.ssh/authorized_keys
  chmod 600 /home/audit/.ssh/authorized_keys
  note "audit user: key installed, works until $AUDIT_EXPIRY"
elif [ -s /home/audit/.ssh/authorized_keys ]; then
  note "audit user: key already set up"
else
  note "audit user: no key yet (copy cassy_audit_ed25519.pub next to this script and run again)"
fi
note "the nightly backup (/etc/cron.d/cassy-backup) is turned on at the switch-over, not now"

# ---------------------------------------------------------------------------------------
say "Done"
note "name $(hostname), IPv4 $IPV4, IPv6 ${IPV6:-none}"
note "swap: $(swapon --show=NAME,SIZE --noheadings | tr -s ' ' | paste -sd, -)"
note "ssh: $(sshd -T | grep -E '^(passwordauthentication|permitrootlogin) ' | paste -sd, -)"
if infocmp xterm-ghostty >/dev/null 2>&1; then
  note "Ghostty terminal: known"
else
  note "Ghostty terminal: unknown here. From the Mac: infocmp -x xterm-ghostty | ssh root@$IPV4 -- tic -x -"
fi
echo
ufw status verbose | sed 's/^/   /'
if [ -f /run/reboot-required ]; then
  echo
  note "A REBOOT IS NEEDED (new kernel). Run: reboot   then log in again as root."
fi
echo
note "Next: deploy/MIGRATION.md, step B5."
