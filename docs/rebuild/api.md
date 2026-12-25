# API conventions

How every endpoint of the rebuilt site works (rebuild phase 5). The desktop site and the mobile app use the same endpoints. Procedures have their own conventions in [procedures.md](procedures.md).

## Where things go

| What | Where |
|---|---|
| Routes, one file per group | `server/src/api/routes/<group>.ts` |
| Request and answer shapes (zod), with the group's endpoint list at the top | `shared/src/api/<group>.ts` |
| Typed calls for the apps (`chatPost(room, …)`, not raw paths) | `shared/src/client/<group>.ts` |
| The rules a route calls | `server/src/<group>/` (calls stored procedures through `callProc`, never SQL) |
| Each refusal code's status and message | `server/src/api/refusals.ts` |

## Each endpoint

1. **Says who may call it.** `config: { login: true }`, `{ maxLevel: 1 | 2 }` (admins; staff and admins) or `{ public: true }`. The server refuses to start if a route declares none of them. Logged out (or blocked) on a `login` route: 401 before the handler runs.
2. **Checks its request** against its shape before anything else (`server/src/api/shapes.ts`: `body`, `query`, `idParam`). A request that doesn't fit answers 400 `bad_request`.
3. **Calls the procedures as the logged-in user:** the auth hook chose the database account from the user's level; the route passes `req.auth`, never an id the browser sent. The game and room rules are in SQL.
4. **Sends its answer through its shape** (`answer(shape, value)`), which keeps only the fields the shape names. A column a procedure starts returning can't reach a browser until a shape names it, so roles and hidden text are guarded a second time, after SQL.
5. **A change rings the live doorbell.** Every non-GET request that succeeds rings it after the procedure has committed (`app.ts`, an `onResponse` hook), so the other API copies read the outbox at once and other tabs see the change within about a second.

## The API description (OpenAPI)

`npm run openapi` writes `docs/api/openapi.json` (OpenAPI 3.1) for every `/api` route, and `docs/api/index.html` shows it with Swagger UI (from the jsDelivr CDN, pinned). It is read from the code (`server/src/openapi/document.ts`): the routes and access rules from Fastify's route table; the shapes a handler passes to `body`, `query` and `answer` (turned into JSON Schema by zod's `z.toJSONSchema`); the summary from the TSDoc of the rules function the handler calls, else a `//` comment above the route; the refusals from the `-- Errors:` lines of the procedures behind it. Run it after adding or changing a route; a unit test fails while a route is missing from the file.

## Statuses and errors

Every error body is `{"error": "<code>", "message": "<a sentence for players>"}`.

| Status | Means |
|---|---|
| 400 | The request is badly shaped, or asks for something that can't be (a wrong action, target or emoji). |
| 401 | `logged_out`, or `blocked` (the request logged a blocked user out). |
| 403 | You can see it but may not do this: you can't post in the room (the code is the reason: `room_locked`, `window_closed`, …), it isn't yours, you hold no seat. |
| 404 | It doesn't exist, **or you may not see it: the same answer** (Todd, 2026-12-24). Ids can't be tried one by one to learn that a room, message, thread or order log exists. |
| 409 | The state refuses it now: too late to edit, locked, dead, hidden by the moderator; or a foreign key refused the change (`conflict`). |
| 429 | Too many: `wait` (with `Retry-After`, in seconds), `too_many` (searches, with `Retry-After`), `too_many_streams`, `throttled`. |
| 500 | A server bug; nothing about it is in the answer. A refusal code missing from `refusals.ts` ends up here and is logged. |
| 502 | BGG couldn't be asked (`bgg_error`): the avatar refresh, checking a thread id (step 5.5a; a thread BGG says isn't there is 400 `bad_thread`), and checking a new player's name (step 5.5b; a name BGG doesn't know is 400 `no_bgg_user`). |

**Procedure refusals** (`SIGNAL SQLSTATE '45000'`) answer as `refusals.ts` lists them; the code itself is the error code. A test reads every `SIGNAL` in `sql/procedures/` and fails if a code is missing from the table. A route may answer a code its own way where the thing is public anyway (`config.refusals`): a game's chat search and "mark all read" answer `not_allowed` with 403, since anyone may see that the game exists; hiding a message answers it with 403, since "no such message" and "not an editor" share that code, so 403 tells nothing either way.

Player-facing words say "Cassandra" (never "Cassy") and "day kill" (never "lynch"); a test checks the refusal messages.

## Shapes

- Ids are numbers; field names are camelCase.
- Times are UTC, ISO 8601 (`callProc` converts the database's Central times).
- A game is addressed by its id, never its BGG thread number (Todd, 2026-12-24): `Games.thread_id` can be empty and ids never change. The old `/game/N` address (a thread number) looks up the id once (step 5.3).
- Lists page by id: `before` (older than), `after` (newer than), `limit` (at most 100).
- Data goes in a JSON body, never in the address, for every change (POST, PUT, DELETE). A choice that would otherwise be a path segment with odd characters (an emoji) goes in the body too.

## Tests

- **Unit** (`server/test/unit/api-rules.test.ts`, no database): every endpoint answers 401 logged out and blocked; the refusal table covers every `SIGNAL` code; bad requests answer 400 before the database is asked; answers drop unknown fields; the doorbell rings after a change only.
- **Database** (`server/test/db/api-<group>.test.ts`, the VM): the real HTTP app, real logins (`POST /api/login`) and the real procedures. A **permission matrix** calls every endpoint as each kind of viewer (logged out, blocked, a player from outside, the seat's player, a replaced player, the replacement, a hidden member, a moderator, staff, an admin) and checks the status; then what each endpoint answers.
