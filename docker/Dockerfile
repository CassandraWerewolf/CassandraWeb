# The new site's two images (phase 9), from one file so they share their layers:
#
#   docker build -f docker/Dockerfile --target api  -t cassandraproject/api:<sha>  .
#   docker build -f docker/Dockerfile --target jobs -t cassandraproject/jobs:<sha> .
#
#   api   Fastify: the API, the desktop site (web/dist), the mobile app at /m/
#         (mobile/dist) and the avatars. Three copies in production.
#   jobs  the jobs service (server/src/jobs/cli.ts run): collector, vote scanner,
#         physics, BGG outbox, Web Push, daily jobs. Exactly ONE copy, ever: two
#         would post tallies and GeekMails twice. Its image also carries
#         sql/procedures, for the procedure deploy (deploy/cassy-deploy), and
#         the account setup's SQL (deploy/cassy-stack).
#
# Both run TypeScript through tsx: Node 26 only strips types, and the server uses
# constructor parameter properties, which need a transform (tsx's esbuild).
#
# Every base image is pinned to an exact tag (Required: a floating tag changes the
# image under us between two builds). Dependabot (docker, /docker) proposes bumps.
# Both web builds type-check first, so a type error stops the image build, and with
# it the deploy.

# ---- 1. Every workspace's packages, development tools included (for the builds).
FROM node:26.15.1-trixie-slim AS deps
WORKDIR /src
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
COPY mobile/package.json mobile/
RUN npm ci --no-audit --no-fund

# ---- 2. The desktop site: web/dist.
FROM deps AS web
COPY shared/ shared/
COPY web/ web/
# Guides the site shows as Help pages (web/markdown.ts).
COPY docs/guides/ docs/guides/
RUN npm run build --workspace web

# ---- 3. The mobile app: mobile/dist. A workspace of the root package lock, like web.
FROM deps AS mobile
COPY shared/ shared/
COPY mobile/ mobile/
# The desktop push worker, which the app's own worker loads (fingerprinted in mobile/vite.config.ts).
COPY web/public/push/ web/public/push/
# The commit, shown as the version in the app's Settings drawer (deploy.yml passes it).
ARG CASSY_VERSION=dev
RUN npm run build --workspace mobile

# ---- 4. The server's run-time packages (tsx included; no vitest). The lock file
# also brings the shared workspace's optional peers (vue, pinia, typescript for
# the web app's data layer); the server never loads them.
FROM node:26.15.1-trixie-slim AS server-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev --workspace server --no-audit --no-fund \
    && npm cache clean --force

# ---- 5. What both images run on.
FROM node:26.15.1-trixie-slim AS runtime
# `apt-get upgrade` applies Debian security fixes newer than the base image (the
# official image is rebuilt only every so often). npm, npx and corepack go: nothing
# installs packages at run time, and the npm bundled with Node brings its own
# dependencies' advisories (Trivy).
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
# BGG's clock: every time in the database is America/Chicago by design.
ENV NODE_ENV=production \
    TZ=America/Chicago \
    CASSY_AVATAR_DIR=/var/lib/cassy-avatars \
    CASSY_WEB_ASSETS_DIR=/var/lib/cassy-web-assets
WORKDIR /app
COPY --from=server-deps /app/node_modules node_modules
COPY package.json ./
COPY shared/package.json shared/
COPY shared/src shared/src
COPY server/package.json server/tsconfig.json server/
COPY server/src server/src
# The volumes' mount points, owned by the run-time user, so a new named volume
# starts with that owner (Docker copies it from the image).
RUN mkdir -p /var/lib/cassy-avatars /var/lib/cassy-web-assets \
    && chown node:node /var/lib/cassy-avatars /var/lib/cassy-web-assets
WORKDIR /app/server
# The node image's own unprivileged user (uid 1000). Never root at run time.
USER node

# ---- 6a. The jobs image.
FROM runtime AS jobs
COPY sql/procedures /app/sql/procedures
# For deploy/cassy-stack's account setup on a server (read with `docker run ... cat`).
COPY sql/werewolf_accounts.sql sql/migrations/2026-12-rebuild-44-stack-account-hosts.sql /app/sql/setup/
# No HTTP server to ask; Swarm restarts it when it exits.
HEALTHCHECK NONE
# node itself is PID 1, so TERM reaches the service, which finishes its round first.
CMD ["node", "--import", "tsx", "src/jobs/cli.ts", "run"]

# ---- 6b. The api image (the last stage, so a plain `docker build` makes it).
FROM runtime AS api
COPY --from=web /src/web/dist /app/web/dist
COPY --from=mobile /src/mobile/dist /app/mobile/dist
ENV CASSY_API_HOST=0.0.0.0 \
    CASSY_API_PORT=3100 \
    CASSY_WEB_DIST=/app/web/dist \
    CASSY_MOBILE_DIST=/app/mobile/dist
EXPOSE 3100
# GET /api/health by the container's own address (the Host guard lets it through).
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3100/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--import", "tsx", "src/api/server.ts"]
