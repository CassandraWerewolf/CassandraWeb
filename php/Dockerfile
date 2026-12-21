# CassandraWeb image, used for both the `web` and `scripts` services.

# Stage 1: build the mobile app (mobile/). `npm run build` type-checks first, so a type
# error stops the image build, and with it the deploy. Only the built files are kept
# (copied into the site image below); Node itself is not in the site's image.
# Keep the tag pinned to an exact version, like the PHP image.
FROM node:26.15.0-trixie-slim AS mobile
WORKDIR /build
COPY mobile/package.json mobile/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY mobile/ ./
RUN npm run build

# Stage 2: the site.
# PHP 8.5.12 includes the fixes for CVE-2026-109618/109619 ("PHP2Shell").
# Keep the tag pinned to an exact version; never use a floating tag like php:8-apache.
FROM php:8.5.13-apache-trixie

# OS packages kept at runtime:
#  - mariadb-client(-compat): the `mariadb` and `mysql` command-line clients used by bin/*.sh
#  - Perl modules used by bin/*.pl (DBD::mysql from Debian is built against the MariaDB client library);
#    liblwp-protocol-https-perl lets LWP/WWW::Mechanize fetch https:// URLs (all BGG URLs are https)
#  - Python 3 libraries for bin/get_thread.py
#  - openssl, to create the self-signed dev certificate below
# Build-only packages, removed again at the end of this RUN:
#  - libfreetype-dev, libpng-dev, libjpeg62-turbo-dev, libwebp-dev: headers to compile the
#    GD extension (php/avatar.php saves avatars as WebP);
#    their runtime libraries are kept
#  - cpanminus, make: to install the String::Trigram Perl module (pure Perl)
#  - the base image's compilers ($PHPIZE_DEPS: gcc, g++, autoconf, make, ...)
# The running site never compiles anything. To add a PHP extension or a CPAN module later,
# install what it needs in the "build-only" step below, before the clean-up.
# The clean-up follows the official php image's pattern: mark everything "automatic", restore
# the packages that were wanted before the build step, keep every package that a shared
# library of PHP, its extensions or Apache's libphp.so links against, then purge the rest.
# OPcache is built into PHP 8.5, so it is not installed as a separate extension.
# `apt-get upgrade` applies Debian security fixes that are newer than the base image
# (the official image is only rebuilt every so often, e.g. Apache 2.4.71 in Nov 2026).
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends \
        mariadb-client mariadb-client-compat \
        libdbd-mysql-perl libwww-mechanize-perl liblwp-protocol-https-perl \
        libxml-libxml-perl libjson-perl libswitch-perl \
        python3 python3-sqlalchemy python3-pymysql python3-dateutil \
        openssl \
    && savedAptMark="$(apt-mark showmanual)" \
    && apt-get install -y --no-install-recommends \
        cpanminus make \
        libfreetype-dev libpng-dev libjpeg62-turbo-dev libwebp-dev \
    && docker-php-ext-configure gd --with-freetype --with-jpeg --with-webp \
    && docker-php-ext-install -j"$(nproc)" mysqli gd \
    && cpanm --notest String::Trigram \
    && apt-mark auto '.*' > /dev/null \
    && apt-mark manual $savedAptMark > /dev/null \
    && apt-mark auto autoconf dpkg-dev file g++ gcc libc6-dev make pkg-config re2c > /dev/null \
    && find /usr/local /usr/lib/apache2/modules -type f \( -executable -o -name '*.so' \) -exec ldd '{}' ';' 2>/dev/null \
        | awk '/=>/ { so = $(NF-1); if (index(so, "/usr/local/") == 1) { next }; gsub("^/(usr/)?", "", so); printf "*%s\n", so }' \
        | sort -u | xargs -r dpkg-query --search | grep -v '^diversion ' | cut -d: -f1 | sort -u \
        | xargs -r apt-mark manual > /dev/null \
    && apt-get purge -y --auto-remove -o APT::AutoRemove::RecommendsImportant=false \
    && rm -rf /var/lib/apt/lists/* /root/.cpanm

# Apache: URL rewriting (used by .htaccess files), TLS and response headers; hide version
# details. Security headers on every response:
#   X-Frame-Options / frame-ancestors: other sites can't show Cassy pages in a frame
#   Referrer-Policy: page addresses aren't sent to other sites (e.g. links to BGG)
#   X-Content-Type-Options: browsers trust the declared file type (no guessing)
# HSTS is sent by Cloudflare in production (not by Apache), so never for localhost.
RUN a2enmod rewrite ssl headers \
    && printf '%s\n' \
         'ServerTokens Prod' \
         'ServerSignature Off' \
         'Header always set X-Frame-Options "SAMEORIGIN"' \
         'Header always set Content-Security-Policy "frame-ancestors '"'"'self'"'"'"' \
         'Header always set Referrer-Policy "same-origin"' \
         'Header always set X-Content-Type-Options "nosniff"' \
       > /etc/apache2/conf-available/zz-hardening.conf \
    && a2enconf zz-hardening

# Access log with response times, host name and user id (php/logging.conf). Debian's
# other-vhosts-access-log is turned off, or every request would be logged twice.
COPY ./php/logging.conf /etc/apache2/conf-available/cassy-logging.conf
RUN a2disconf other-vhosts-access-log \
    && a2enconf cassy-logging

# Apache sizing: process counts and Timeout (php/performance.conf).
COPY ./php/performance.conf /etc/apache2/conf-available/cassy-performance.conf
RUN a2enconf cassy-performance

# Visitor addresses through Cloudflare's proxy (php/remoteip.conf).
COPY ./php/remoteip.conf /etc/apache2/conf-available/cassy-remoteip.conf
RUN a2enmod remoteip \
    && a2enconf cassy-remoteip

# PHP settings: production defaults plus a few overrides.
RUN mv "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && printf '%s\n' \
        '[PHP]' \
        'date.timezone = "America/Chicago"' \
        '; php/compat holds drop-in replacements for the old PEAR Cache_Lite and HTML_Table.' \
        'include_path = ".:/usr/local/lib/php:/var/www/html/php/compat"' \
        'expose_php = Off' \
        '; Not used by this app; disabling it removes PHP2Shell-related attack surface.' \
        'session.upload_progress.enabled = 0' \
        '; Session cookie: hidden from JavaScript, HTTPS only, not sent on cross-site' \
        '; requests; and only session ids the server created are accepted.' \
        'session.cookie_httponly = 1' \
        'session.cookie_secure = 1' \
        'session.cookie_samesite = Lax' \
        'session.use_strict_mode = 1' \
        > "$PHP_INI_DIR/conf.d/zz-cassandra.ini"

# Some scripts call /usr/bin/php; the official image installs PHP in /usr/local/bin.
RUN ln -s /usr/local/bin/php /usr/bin/php

# The page cache (init_cache() in php/common.php). In production a volume shared by
# all web replicas is mounted here, so a game change clears the cache for every one;
# the folder must exist (owned by www-data) before that volume is first mounted.
RUN mkdir -p /var/cache/cassy-pages && chown www-data:www-data /var/cache/cassy-pages

# Self-signed certificate for local development only. In production Apache uses the
# Cloudflare Origin CA certificate from Swarm secrets instead (php/sites/000-default.conf).
RUN mkdir -p /etc/letsencrypt/live/cassandrawerewolf.com \
    && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
        -subj "/CN=localhost" \
        -keyout /etc/letsencrypt/live/cassandrawerewolf.com/privkey.pem \
        -out /etc/letsencrypt/live/cassandrawerewolf.com/fullchain.pem

COPY ./php/sites /etc/apache2/sites-enabled
COPY ./bin /opt/werewolf
COPY ./werewolf /var/www/html

# The mobile app at /m/ (see php/mobile.conf): outside the web root, so the dev setup's
# werewolf/ mount doesn't hide it.
COPY --from=mobile /build/dist /opt/cassy-mobile
COPY ./php/mobile.conf /etc/apache2/conf-available/cassy-mobile.conf
RUN a2enconf cassy-mobile

# Players' BGG avatars (php/avatar.php), served at /avatars/ (php/avatars.conf). The web
# service writes them as Apache's user. A new, empty volume mounted here takes this
# owner, so the folder stays writable.
COPY ./php/avatars.conf /etc/apache2/conf-available/cassy-avatars.conf
RUN mkdir -p /var/lib/cassy-avatars \
    && chown www-data:www-data /var/lib/cassy-avatars \
    && a2enconf cassy-avatars

# The scripts service's state (the daily jobs' last-run stamps in bin/avatars.php and
# bin/stale_games.php). Prod mounts the scripts-state volume here so it survives
# deploys; elsewhere the folder in the image is enough.
RUN mkdir -p /var/lib/cassy-scripts

# Automod saves rulesets inside the web root, so Apache's user must be able to write there.
RUN chown -R www-data:www-data /var/www/html/automod/rulesets
