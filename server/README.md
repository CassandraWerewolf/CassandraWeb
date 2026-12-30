# server/

The rebuilt site's server side, in TypeScript on Node: the API (`src/api/`),
the database layer (`src/db/`) and the jobs (`src/jobs/`). The procedure
rules: `docs/dev/database.md`; the rest of the developer guide: `docs/dev/`.

All commands run from the repo root.

## Running the API in development

The API runs on your machine against a development database: the real-data copy
(`npm run db:copy`, see the root README), the development stack's
(`docker compose up -d`), or another one you reach through an SSH tunnel.

1. Once: set passwords for the database's login accounts (on the real-data copy:
   `npm run db:copy -- password cassy_guest`, and the same for `cassy_player`,
   `cassy_staff`, `cassy_admin` and `cassy_live`), and put them and the
   database's address in `server/.env` (copy `server/env.example`; `.env` is git-ignored,
   never commit it).
2. If the database is on another machine, open a tunnel to it and leave it open, for example
   `ssh -N -L <local port>:127.0.0.1:3306 <user>@<host>`, with `CASSY_DB_PORT` set to the
   local port.
3. Then: `npm run dev:api`. It restarts on every change.
4. Check it: `curl http://127.0.0.1:3100/api/health`, or through the web dev
   server (`cd web && npm run dev`), which sends `/api` on to it:
   `curl http://localhost:5180/api/health` (the web dev server answers on
   `localhost` only, not `127.0.0.1`).

A missing or bad setting stops the API with a list of what to fix (names
only, never values).

## Logging in

| Request | Answer |
|---|---|
| `POST /api/login` `{"name", "password", "remember"}` | the user `{id, name, level}` and the login cookie; 401 `bad_credentials`, 403 `blocked`, 429 `throttled` (with `Retry-After`) |
| `POST /api/logout` | 204; also when already logged out |
| `GET /api/me` | the user, or 401 `logged_out` / `blocked` |

Every request but GET needs the header `X-Cassy-Request: 1` (the site's own
JavaScript sends it) and must not come from another site
(`src/api/csrf.ts`). Shapes: `shared/src/api/auth.ts`. Every `/api` request
goes through the auth hook first (`src/api/session.ts`): it works out who is
asking, picks the database account from their level, and applies the route's
`login` or `maxLevel` rule.

Trying it with `curl` (the cookie jar keeps the login cookie between commands):

```
read -rs "PW?Password: "; echo
curl -s -c /tmp/cassy-jar -H 'X-Cassy-Request: 1' -H 'Content-Type: application/json' \
  --data "$(jq -n --arg p "$PW" '{name: "YourName", password: $p, remember: false}')" \
  http://127.0.0.1:3100/api/login; unset PW; echo
curl -s -b /tmp/cassy-jar http://127.0.0.1:3100/api/me; echo
curl -s -b /tmp/cassy-jar -c /tmp/cassy-jar -X POST -H 'X-Cassy-Request: 1' -o /dev/null -w '%{http_code}\n' \
  http://127.0.0.1:3100/api/logout
rm -f /tmp/cassy-jar
```

## Tests

| Command | What |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm test` | unit tests, no database |
| `npm run test:db` | database tests on a throwaway database in Docker |
| `npm run test:db -- --real` | the read-only ones on the real-data copy (`npm run db:copy`) |

More in `docs/dev/database.md`, "Tests".
