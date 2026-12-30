# Cassandra Web

Cassandra Web is the website behind [cassandrawerewolf.com](https://cassandrawerewolf.com).
It supports games of **Werewolf** (a social-deduction game, also known as Mafia) that are played
in forum threads on [BoardGameGeek](https://boardgamegeek.com) (BGG).

Players and moderators use it to:

- find games, sign up, and schedule new ones
- see vote tallies, built automatically by reading posts from the BGG game threads
- run game chat, game actions, moderator tools, and automated moderation ("automod")
- browse player stats, rankings, awards, and profiles (with each player's BGG avatar)
- get notifications on their phone (Web Push), and use the mobile app at `/m/`

The site is TypeScript on Node: one API serves the desktop site, the mobile app and the
avatars, and a separate jobs service collects BGG posts and runs the daily work. The old PHP
site it replaces lives on in git history (the `main` branch before the rebuild was merged).

**Working on the code?** Start with [AGENTS.md](AGENTS.md): the hard rules on one page, and which
file in [docs/dev/](docs/dev/) covers each topic. How to send a change: [CONTRIBUTING.md](CONTRIBUTING.md).

## What's in this repo

| Path | What it is |
| --- | --- |
| `server/` | The server side: the API (`src/api/`, Fastify), the database layer (`src/db/`, the only code that talks to MariaDB), the jobs (`src/jobs/`), and one folder per area (games, votes, chat, physics, push, stats …). See [server/README.md](server/README.md). |
| `web/` | The desktop site: Vue 3, Vuetify 4, Pinia and Vue Router, in the classic look. See [web/README.md](web/README.md). |
| `mobile/` | The mobile app (Vue 3 + Vuetify), served at `/m/`. See [mobile/README.md](mobile/README.md). |
| `shared/` | Code both sides use: the API's request and answer shapes (zod), the API client, chat logic and queries. |
| `sql/` | The schema (`werewolf_schema.sql`), the old triggers and functions (`werewolf_routines.sql`), the database accounts (`werewolf_accounts.sql`), the stored procedures (`procedures/`, one file each), and the migrations (`migrations/`). |
| `e2e/` | Browser tests (Playwright). |
| `docker/` | The images (`Dockerfile`, targets `api` and `jobs`) and the development stack's database setup and secrets script (`dev/`). |
| `deploy/` | The production scripts (`cassy-deploy`, `cassy-stack`, `cassy-backup`, `cassy-audit`, `cassy-migrate`, `new-server.sh`) and how deploys work. |
| `docs/` | Every document, listed by audience in [docs/README.md](docs/README.md). The developer guide (`dev/`: architecture, database, API, UI, jobs, testing, doc comments, data model diagrams), the API reference (`api/`), guides, security notes, and the rebuild's working notes (`rebuild/`, removed after go-live). |
| `docker-compose.yml` | The development stack: the production stack's shape on your machine. |
| `docker-compose.prod.yml` | The production stack. Portainer holds the copy production runs (see [deploy/README.md](deploy/README.md)). |

## The stack

| Part | What |
| --- | --- |
| Language | TypeScript, run by Node 26 through `tsx` (no build step on the server) |
| API | Fastify 5, three copies behind Docker Swarm's load balancing |
| Jobs | One copy: the BGG post collector and vote counting, physics, automod, posts to BGG, Fun Statistics, Web Push, and the daily jobs (stale sign-ups, avatars) |
| Database | MariaDB 12.3 in strict mode. The site calls only stored procedures. Each login account (`cassy_guest`, `cassy_player`, `cassy_staff`, `cassy_admin`, `cassy_jobs`, `cassy_live`) may run only the procedures its level needs, and has no table rights ([docs/dev/database.md](docs/dev/database.md)). |
| Cache and live updates | Valkey 9 |
| Front ends | Vue 3, Vuetify 4 and Pinia, built with Vite |
| Production | Docker Swarm on one server, managed in Portainer, reached only through a Cloudflare Tunnel |

## Running it locally

You need Node 26 and Docker (OrbStack or Docker Desktop). Install the packages once, from the
repo root:

```bash
npm install
```

**Day to day**, run the API and the desktop site's development server. Both restart on every
change.

1. The API (`npm run dev:api`) uses a database on your Mac: the real-data copy (below) or the
   development stack's. Its settings go in `server/.env` (copy `server/env.example`; `.env` is git-ignored, never commit it). The
   steps: [server/README.md](server/README.md), "Running the API in development".
2. The desktop site: `cd web && npm run dev`, then open <http://localhost:5180>. It sends `/api`
   on to the API.

**The real-data copy** is production's database from its newest nightly backup, in a MariaDB
container on your Mac that every checkout shares (127.0.0.1:3306), for reading real data and the
real-data tests. Make it, or refresh it, with `npm run db:copy` (needs the AWS CLI with read
access to the backups; about 2 minutes). `npm run db:copy -- sql` opens a SQL prompt. For
DBeaver: `npm run db:copy -- password reader`, then connect to 127.0.0.1, port 3306, user
`reader` (read-only), database `werewolf`. All its commands: the top of
[server/scripts/db-copy.sh](server/scripts/db-copy.sh).

**The development stack** runs the production images and wiring (api, jobs, Valkey, MariaDB)
on your machine, with no tunnel and no BGG traffic:

```bash
bash docker/dev/make-secrets.sh   # once: random development passwords and keys
docker compose up -d --build      # then open http://localhost:8080
docker compose logs -f api jobs
```

The database's first start loads the accounts, the schema, and either your data dump
(`sql/werewolf_data.sql`, git-ignored: it holds real user data, so never commit it) or the test
fixtures. To start again from nothing: `docker compose down -v`. More in the comments at the
top of `docker-compose.yml`.

## Database changes

- **Stored procedures** live in `sql/procedures/`, one file per routine, with a header that
  names the accounts allowed to run it. `npm run db:procedures` installs what changed and sets
  each routine's grants to match its header; production does this on every deploy. The rules:
  [docs/dev/database.md](docs/dev/database.md).
- **Tables, views and triggers** change through a migration in `sql/migrations/`, with a
  rollback file, and `sql/werewolf_schema.sql` (or `werewolf_routines.sql`) updated to match,
  so a fresh database gets the change too. Existing databases (the real-data copy, production) don't
  pick up migrations by themselves: each is run by hand, before the code that needs it is
  deployed.

## Tests

Run these from the repo root.

| Command | What it checks |
| --- | --- |
| `npm test` | ESLint (including the doc-comment rules and "no SQL outside `server/src/db/`"), then the server's and the web app's unit tests. No database. |
| `npm run typecheck` | TypeScript, in every workspace |
| `npm run test:db` | The database tests, on a throwaway database with the test data in Docker. `-- --real` runs the read-only ones on the real-data copy. |
| `npm run e2e` | The browser tests: a throwaway database, the API and the site, then Playwright. The mobile app's tests run in Chromium and in WebKit (Safari's engine) at an iPhone's size. Needs Docker, and `npx playwright install chromium webkit` once. |
| `npm run openapi` | Regenerates the API reference (`docs/api/openapi.json`) after a route changes |
| `npm run erd` | Regenerates the data model diagrams (`docs/dev/erd/`) after a schema change |

Every `.ts` file and every SQL routine carries documentation comments (TSDoc blocks; SQL
headers plus a `COMMENT`), so editors and DBeaver can show them. The rules:
[docs/dev/documentation.md](docs/dev/documentation.md). Write in US English.

## Contributing and deploying

1. Make your change on a branch and open a pull request against `main`. A code owner reviews
   every PR.
2. Every PR runs the `rebuild` workflow (typecheck, `npm test` and the database tests), the
   `security` workflow (dependency audit, Trivy on both images, gitleaks, and a check that
   no `.php` file comes back) and GitHub's CodeQL.
3. **Merging to `main` deploys to production automatically.** GitHub Actions builds the `api`
   and `jobs` images and publishes them to Docker Hub. Then `cassy-deploy` installs the stored
   procedures, rolls out both services and checks the site, rolling back if anything fails.
   Migrations are still run by hand (see "Database changes").

How deploys, rollbacks, backups and the server work: [deploy/README.md](deploy/README.md).

More in [CONTRIBUTING.md](CONTRIBUTING.md). Found a bug or have an idea? [Open an issue](../../issues/new/choose).
