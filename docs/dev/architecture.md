# Architecture

How the pieces fit. The details of each part are in the other files of this folder.

```mermaid
flowchart LR
  browser["Browser<br/>desktop site and /m/ app"]
  cf["Cloudflare<br/>edge cache + Tunnel"]
  subgraph stack["Docker Swarm stack"]
    api["api ×3<br/>Fastify: /api, the two builds,<br/>avatars, /ext images, live stream"]
    jobs["jobs ×1<br/>collector, vote scanner, tally,<br/>BGG writes, push, daily jobs"]
    valkey[("valkey<br/>live doorbell, typing")]
    db[("MariaDB<br/>stored procedures only")]
  end
  bgg["BoardGameGeek"]
  pushsvc["Browser push services"]

  browser --> cf --> api
  api --> db
  jobs --> db
  api <--> valkey
  jobs --> valkey
  jobs <--> bgg
  jobs --> pushsvc --> browser
```

## The services

| Service | Copies | What it does |
|---|---|---|
| `api` | 3 | Logs people in, checks each request, calls stored procedures, answers JSON. Also serves the desktop build, the mobile build at `/m/`, avatars, and outside pictures at `/ext/` (fetched and rebuilt, never stored). One live stream per browser tab (`GET /api/live`, server-sent events). |
| `jobs` | exactly 1 | Everything that runs on a clock or talks to BGG: reading new posts, scanning votes, the tally post, physics and automod rounds, sending the BGG outbox, Web Push and the daily jobs (the Fun Statistics among them). A second copy would post twice. See [jobs.md](jobs.md). |
| `valkey` | 1 | A doorbell between copies: "event N exists", and typing. Holds nothing that needs keeping. |
| MariaDB | 1 | The data. Node can only run stored procedures; the login accounts have no table rights. See [database.md](database.md). |

Cloudflare's Tunnel is the only way in; no web port is published on the server.

## One request

1. The auth hook (`server/src/api/session.ts`) works out who is asking from the login cookie and
   picks the database account for their level (guest, player, staff, admin).
2. The route checks the request against its zod shape (`shared/src/api/`).
3. It calls a rules function in `server/src/<area>/`, which calls one or a few procedures through
   `callProc` (`server/src/db/callProc.ts`).
4. The procedure checks the game rules again, does the work in one transaction, and, for a change,
   writes a row to the `Live_events` outbox.
5. The answer goes out through its shape. After a change the API rings the Valkey doorbell, and
   every copy sends the event to the streams allowed to see it, fetched as each viewer.

The conventions for steps 2–5: [api.md](api.md).

## Live updates

- The outbox row is written in the same transaction as the change, so an event can't be lost.
  Rows hold ids only, never text.
- Each API copy reads new rows when Valkey rings, and every 2 seconds anyway, so a missed ring
  only slows things down.
- A tab that reconnects sends its last event id and gets what it missed.
- Typing goes only to tabs with that room open that may read it, and is never stored.

## The front ends

- `web/` (desktop, the classic look) and `mobile/` (the app at `/m/`) are static Vite builds.
  After the first load only JSON moves.
- Both use `shared/`: the API client, the request and answer shapes, Pinia Colada queries, and
  the chat and live stores. A screen reads stores; it never calls the API itself.
- Choices that follow a player between browsers (table layouts, panels) are saved on the
  server (`User_prefs`); logged out, they stay in the browser.
- How pages are built: [ui.md](ui.md).

## Where the rules live

| Rule | Where |
|---|---|
| Who may call a procedure at all | its `Access:` header (grants) |
| Game and room rules (moderator, seat holder, alive, phase, read windows) | SQL helpers in `sql/procedures/perm/`, called by the procedures |
| Request shapes, answer shapes | `shared/src/api/` |
| A route's login or level requirement | the route's `config` |
| Refusal codes → HTTP status and message | `server/src/api/refusals.ts` |

## Settings

Everything that differs between machines comes from the environment: `server/env.example` for
development, `deploy/stack.env.example` for production. Switches worth knowing:

| Setting | Off means |
|---|---|
| `CASSY_BGG_WRITE` | Nothing is posted or mailed to BGG; the outbox waits |
| `CASSY_PHYSICS` | Physics orders aren't processed (setup still works) |
| `CASSY_AUTOMOD` | New automod games are refused and automod rounds don't run |
