# server/

The rebuilt site's server side, in TypeScript on Node: the API (`src/api/`),
the database layer (`src/db/`) and, from phase 6, the jobs. The plan and the
procedure rules: `docs/rebuild/procedures.md`.

All commands run from the repo root.

## Running the API in development

The API runs on your Mac and uses the VM's database through an SSH tunnel.

1. Once: set passwords for the four web accounts on the VM's database, and put
   them in `server/.env` (copy `server/env.example`; `.env` is git-ignored).
2. In one terminal window, open the tunnel and leave it open:
   `ssh -N -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -L 3307:127.0.0.1:3306 todd@172.16.69.50`
3. In another: `npm run dev:api`. It restarts on every change.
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
  --data "$(jq -n --arg p "$PW" '{name: "Beowulf", password: $p, remember: false}')" \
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
| `npm run test:db` | database tests on a throwaway database on the VM |
| `npm run test:db -- --real` | read-only tests on the VM's real data |

More in `docs/rebuild/procedures.md`, "Tests".
