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

## Tests

| Command | What |
|---|---|
| `npm run typecheck` | TypeScript |
| `npm test` | unit tests, no database |
| `npm run test:db` | database tests on a throwaway database on the VM |
| `npm run test:db -- --real` | read-only tests on the VM's real data |

More in `docs/rebuild/procedures.md`, "Tests".
