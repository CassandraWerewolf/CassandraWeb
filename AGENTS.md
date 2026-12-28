# AGENTS.md

Cassandra Web runs cassandrawerewolf.com: tools for games of Werewolf played in BoardGameGeek
(BGG) forum threads. TypeScript on Node (Fastify API + a jobs service), MariaDB reached only
through stored procedures, and two Vue 3 + Vuetify 4 front ends (desktop `web/`, mobile `mobile/`).

This file is short on purpose: it is read on every request. Read a topic file below only when
the task needs it.

## Hard rules

1. **The database is reached only through stored procedures.** No SQL text and no `mysql2`
   outside `server/src/db/` (ESLint fails the build). One routine per file in `sql/procedures/`.
2. **The procedure's `Access:` header decides who may call it.** Rules about a game (moderator,
   player, alive, phase) are checked inside the procedure too, not only in Node.
3. **Never trust an id from the browser for "who is asking".** Routes pass `req.auth`.
4. **Every answer goes through its zod shape** (`shared/src/api/`), so a new column can't leak.
5. **Changes are POST, PUT or DELETE with a JSON body**, never a GET link or data in the URL.
6. **Secrecy:** never show a role, alias owner, hidden text or someone's activity that the page
   wouldn't show that viewer. No avatars under aliases. Something you may not see answers 404.
7. **Player-facing words:** "Cassandra" (never "Cassy"), "day kill" (never "lynch"), "dusk".
   US English everywhere.
8. **Docs in the code:** TSDoc on every export; every SQL routine has the full header and a
   `COMMENT`. `npm test` enforces both.
9. **Vuetify components first.** Look a component up before hand-building UI.
10. **No secrets in the repo:** no `.env` files, keys, tokens, real user data or the BGG
    User-Agent value. Settings come from the environment.
11. **Keep it small:** the simplest design that works, the fewest options, the least code.

## Everyday commands (from the repo root)

| Command | What |
|---|---|
| `npm install` | Install every workspace |
| `npm test` | Lint + unit tests (server, web, mobile). No database |
| `npm run typecheck` | TypeScript in every workspace |
| `npm run test:db -- --local` | Database tests in Docker on your machine |
| `npm run e2e` | Browser tests (Playwright) |

## Read this when…

| You are… | Read |
|---|---|
| New here, or need the big picture | [docs/dev/architecture.md](docs/dev/architecture.md) |
| Writing or changing a stored procedure, migration or grant | [docs/dev/database.md](docs/dev/database.md) |
| Adding or changing an API endpoint | [docs/dev/api.md](docs/dev/api.md) |
| Building a page or component (desktop or mobile) | [docs/dev/ui.md](docs/dev/ui.md) |
| Touching the collector, vote scanner, BGG writes, push or daily jobs | [docs/dev/jobs.md](docs/dev/jobs.md) |
| Choosing or writing tests | [docs/dev/testing.md](docs/dev/testing.md) |
| Writing doc comments, or regenerating the API spec or diagrams | [docs/dev/documentation.md](docs/dev/documentation.md) |
| Looking at the data model | [docs/dev/erd/README.md](docs/dev/erd/README.md) |
| Doing a common task (endpoint, migration, page, bug, review…) | [docs/prompts/README.md](docs/prompts/README.md) |
| Running the site locally | [README.md](README.md), "Running it locally" |
| Deploying or working on the server | [deploy/README.md](deploy/README.md) |
| Reporting a security problem | [SECURITY.md](SECURITY.md) |

## Where things go

| What | Where |
|---|---|
| API routes | `server/src/api/routes/<group>.ts` |
| Rules a route calls | `server/src/<area>/` |
| Request and answer shapes, client calls, shared queries | `shared/src/{api,client,queries}/` |
| Stored procedures | `sql/procedures/<group>/<name>.sql` |
| Schema changes | `sql/migrations/` (with a rollback) + `sql/werewolf_schema.sql` |
| Desktop pages / mobile screens | `web/src/views/`, `mobile/src/views/` |
| Jobs | `server/src/jobs/` |
