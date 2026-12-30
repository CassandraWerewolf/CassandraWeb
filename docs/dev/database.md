# Stored procedures: layout and conventions

The site reaches the database only through stored procedures. Node
never builds SQL: `server/src/db/callProc.ts` sends one prepared `CALL name(?, …)`
per request, and the database accounts may run procedures but can't read or
write any table directly.

## Where they live

- One routine per file: `sql/procedures/<group>/<name>.sql`, file name = routine name.
- The groups: `admin`, `auth`, `automod`, `avatars`, `bgg` (`bgg_action_add`:
  what BGG should be told, recorded for the jobs service), `chat`, `chatsetup`
  (moderators' room setup), `collector`, `game` (one game: page, settings,
  moderator tools), `games` (lists across games), `live` (the live-update
  outbox), `notes`, `orders`, `perm` (the permission rules: helper functions
  that every procedure applying a rule calls, and `perm_game`, `perm_chat_room`,
  `perm_record` for Node), `physics`, `players` (profiles, stats, ranks),
  `prefs`, `push` (Web Push: your devices, switches and mutes for the API; who
  to notify, and what was sent, for the jobs service's sender), `search`,
  `signups`, `stats` (the Fun Statistics: `stat_<id>` per stat, worked out by
  `stats_refresh`), `system` (the API's and the jobs service's own needs, such
  as `health_ping` and `job_daily_claim`), `timezones`, `votes` (votes and
  tally).
- A helper function or procedure that several procedures share lives in the
  group that owns the rule (for example `games/game_stale_reason.sql`).

## Each file

```sql
-- games_signups: the front page's sign-up lists.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/front
-- Parameters: none
-- Returns: one row per game; see the column list below.
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_signups`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The front page''s sign-up lists.'
BEGIN
  …
END
```

- **`CREATE OR REPLACE`**, so the deploy step can re-run a file safely.
- **`DEFINER = cassy_owner@localhost`, `SQL SECURITY DEFINER`.** `cassy_owner`
  holds the table rights and can't log in; the caller only needs `EXECUTE`.
  `cassy_owner` has `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE TEMPORARY
  TABLES`, `EXECUTE` (so procedures can call helpers and functions) and
  `TRIGGER` (the triggers run as it too, since rebuild migration 45).
- **`READS SQL DATA` or `MODIFIES SQL DATA`**, whichever is true (`CONTAINS SQL`
  for one that touches no table, such as `health_ping`).
- **The header's `Access:` line decides the grants.** The deploy step grants
  `EXECUTE` to exactly the accounts listed:

  | Account | Who |
  |---|---|
  | `guest` | logged out, and level 0 (blocked) |
  | `player` | level 3 |
  | `staff` | level 2 |
  | `admin` | level 1 |
  | `jobs` | the jobs service |
  | `none` | a helper: only other procedures call it |

  A higher level isn't implied: list every account that may call it.
- **`COMMENT '…'`**: the header's summary, so DBeaver and
  `information_schema.ROUTINES` show it (double any `'`). The header rules,
  `Called by:` included, are in [documentation.md](documentation.md).
- The file holds nothing but the header and the one `CREATE` statement (no
  `DELIMITER`; the deploy step sends the statement as it is).

## Names

- `snake_case`; the subject first, then the action: `game_delete`,
  `game_set_status`, `chat_post`. A list across many rows uses the plural:
  `games_signups`, `games_moderated_by`.
- Parameters start with `p_`, local variables with `v_`.
- Result columns are named as the API sends them (`snake_case`).

## Who is asking

- A procedure that depends on who is asking takes `p_user_id`: the logged-in
  user's id, as the auth hook resolved it from the session. Never an id the
  browser sent.
- **Procedures that change a game check the game's rules themselves** (moderator
  of this game, player in it, its status and phase, alive or dead), even though
  Node checked them first. The database accounts separate levels; they can't
  separate "moderator of game 5040" from "moderator of game 4899", so these
  checks are the database's second line for those rules.
- A level check reads `Users.level` for `p_user_id`: a number, 0 Blocked,
  1 Admin, 2 Staff, 3 Player (table `User_levels`, rebuild migration 17).
- **The `auth` group is the exception.** It works out who is asking, before
  any level is known, so logging in, looking up a login cookie and logging
  out run as `guest`. `auth_user_by_id` takes the id from the old
  `cassy_uid` cookie, which the password then proves. Stored hashes compare
  byte for byte (`CAST(… AS BINARY)`): the column's collation ignores case.

## Errors

- An expected refusal is `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '<code>'`,
  where the code is short `snake_case` (`game_not_found`, `not_allowed`,
  `game_started`). Node turns each code into an HTTP status and a message;
  the header's `Errors:` line lists the codes the procedure raises itself.
- A foreign-key refusal (MariaDB errors 1451 and 1452) means a procedure missed
  a related row; Node answers 409 and logs it as a bug.

## Writes

```sql
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT … FOR UPDATE;      -- lock the rows the checks read
  IF … THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed'; END IF;
  …                          -- the changes, children before parents
  COMMIT;
END
```

- One transaction per call: either everything happens or nothing does.
  The one exception is a batch job whose results don't depend on each other
  (`stats/stats_refresh`): one transaction per result, so a page reading
  during the run sees each result whole, old or new, and never waits for the
  whole run. Its header says so.
- The checks run inside the transaction, on rows locked with `FOR UPDATE`, so
  nothing can change between the check and the write.
- Deletes say what they remove: every child row is deleted (or its reference
  cleared) explicitly, children before parents. Nothing relies on the old
  delete triggers, which stay only for hand edits.
- A chat place removed while its messages stay (a member taken out of a room)
  goes through `chatsetup/chat_place_delete`, which keeps its alias and color in
  `Chat_former_places` so the old lines don't start showing who was behind the
  alias. The procedures that name a message's author fall back to it.
- Helpers (`Access: none`) never start or end a transaction; their caller does.
- A helper procedure that answers several values at once uses `OUT` parameters
  (`chat/chat_read_window`: readable, member, the read window), so every
  procedure that needs the rule asks the same helper. A procedure can't
  `RETURN`: end early with a labeled block and `LEAVE`.
- A helper that works on a set of rows (`game_delete_rows`: a game and its
  sub-threads) reads it from a temporary table its caller fills and drops; the
  header names the table. MariaDB can't open a temporary table twice in one
  statement, so each statement names it once.
- When rows of the set point at each other (a game's item template opening a
  sub-thread's chat room), delete the whole set table by table, not one parent
  at a time.

## Results

- One result set per procedure, unless the header says otherwise.
- Values come raw and typed: numbers, `datetime`, `time`, `enum` text. The UI
  formats them; no `DATE_FORMAT`.
- Times are stored in US Central ("BGG time", the database's time zone). The
  procedures return them as stored; `callProc` converts every `datetime` to a
  UTC ISO string in one place, so no endpoint does it on its own.
- A list inside a row (a game's moderators, say) is one JSON array column built
  with `JSON_ARRAYAGG(… ORDER BY …)`. MariaDB marks it as JSON, so it reaches
  Node already parsed; the procedure's zod schema checks its shape.
- Never `SELECT *`: name every column, so a new table column doesn't change an
  API response.
- No dynamic SQL (`PREPARE`/`EXECUTE`).

## Views and triggers

MariaDB keeps no description for a view or a trigger, so they are described here (a
unit test in `server/test/unit/erd.test.ts` fails when one in `sql/werewolf_schema.sql`
or `sql/werewolf_routines.sql` is missing from these tables). Every trigger does nothing
while its session has `SET @skip_triggers = 1` (migrations).

| View | What it gives | Read by |
|---|---|---|
| `Players_all` | Each person in each game they held a seat in: `player`, `replacement` or `replaced`, the seat's first player, its alias and color | `perm_is_player_of`, the player pages and several stats |
| `Players_r` | Each seat's current holder in each game, with the seat's death and alias | `player_game_lists` |
| `Users_game_totals` | Games played per person (In Progress and Finished games with a number; each game once, however many seats they held in it) | `Users_game_ranks`, stats 19 and 20 |
| `Users_game_ranks` | `Users_game_totals` with each person's rank | `ranks_played`, `player_summary`, stats 6 and 28 |
| `Users_modded_totals` | Games moderated per person (In Progress and Finished, Cassandra left out) | `Users_modded_ranks` |
| `Users_modded_ranks` | `Users_modded_totals` with each person's rank | `ranks_moderated`, `player_summary`, stat 7 |
| `Users_series_result` | Each player's side and the winner in Finished games of a series | nothing yet: kept for the planned game-series feature |

| Trigger | What it does | Relied on by |
|---|---|---|
| `Chat_rooms_bu` | A room's post limit changed: its remaining posts move by the same amount (or become the new limit when either is NULL). Its remaining posts changed: it locks (`On`) at 0 and unlocks above 0, unless it is `Secure` | the post countdown in `chat_post`, the limits and resets of chat setup, `Games_bu`'s dawn reset |
| `Chat_rooms_bd` | Before a room is deleted, deletes its thread pointers, earlier versions, reactions, mentions, read pointers, places and messages (not the aliases kept in `Chat_former_places`: delete those first by hand, or the foreign key refuses) | hand edits only: `chat_rooms_delete` deletes them itself |
| `Chat_users_bi` | A new place for user 0 (Cassandra) gets the color `#0000CC` | Cassandra's notices |
| `Chat_users_bu` | The same limit and lock rule as `Chat_rooms_bu`, for one place; keeps Cassandra's color | as `Chat_rooms_bu` |
| `Games_bu` | Sign-up to In Progress: the game gets the next number (if it has none) and its start date. In Progress to Finished: its end date. Night to day: every seat's order lock (`Seats.ga_lock`) is cleared, and with `dawn_chat_reset = 'Yes'` the game's rooms and places that aren't `Secure` get their posts back and unlock | `game_set_status`, `game_close`, `votes_scan_apply` (dusk and dawn), `am_step_apply` (an automod game's start and end) |
| `Games_bd` | Before a game is deleted, deletes its moderators, votes, tally, posts, chat rooms, holders and seats (not its `Guests` or `Former_moderators`: delete those first by hand, or the foreign keys refuse) | hand edits only: `game_delete_rows` deletes them itself |
| `Moderators_ai` | A new moderator gets a place in every room of the game they don't have one in, open from the room's creation | `game_set_moderators`, `game_create`, `game_subthread_add`, `am_game_create` |
| `Votes_bi` | A valid vote or unvote updates `Tally`: a vote opens the voter's tally line (closing their open one, unless it was marked nightfall), a `nightfall` vote marks the open line, an unvote closes it; then sets `Games.updated_tally` | `votes_scan_apply` |

## Accounts

Created by rebuild migration 19 (`cassy_live`: migration 24) (and `sql/werewolf_accounts.sql` in a fresh
container). Accounts aren't in a dump of `werewolf`: a new server restoring a
dump runs that file too.

| Account | Rights | Limits |
|---|---|---|
| `cassy_owner@localhost` | `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `CREATE TEMPORARY TABLES`, `EXECUTE`, `TRIGGER` on `werewolf` | can't log in (locked, password hash `invalid`) |
| `cassy_guest`, `cassy_player`, `cassy_staff`, `cassy_admin` `@%` | `EXECUTE` on the procedures whose header lists them, nothing else | 40 connections, 10-second statements |
| `cassy_jobs@%` | the same, for `jobs` | 10 connections, 120-second statements |
| `cassy_live@%` | the same, for `live`: only `live_events_after` (rebuild migration 24), which lists every room's activity unfiltered, so no request's account may run it | 40 connections, 10-second statements |

- No login account has a table right, so any SQL sent directly that touches
  data is refused. MariaDB can't refuse SQL outright: `SELECT 1+1` or
  `SELECT SLEEP(5)` still runs, which reads nothing and is cut off by the
  statement limit.
- The login accounts start locked. Setting each password unlocks it:
  `ALTER USER cassy_player@'%' IDENTIFIED BY '…' ACCOUNT UNLOCK;`
- `root` (everything) still runs any SQL. `cassy_owner` also has the `TRIGGER`
  right: the old triggers run as it since rebuild migration 45. In the
  production stack, rebuild migration 44 narrows the login accounts' `%` to
  the stack's app network (`10.251.0.0/255.255.255.0`, pinned
  in `docker-compose.prod.yml`), drops `root@'%'`, and lets `root@localhost`
  in by password or over the socket as the container's root user
  (`unix_socket`). Development and test databases keep `%`
  (`sql/werewolf_accounts.sql`): their APIs come through a published port.
- The accounts separate levels; they don't stop Node passing a wrong
  `p_user_id` to a procedure its account may call. The permission tests and the
  game-rule checks inside procedures cover that.

## Deploying

`npm run db:procedures` (from the repo root; the script is
`server/src/db/deploy-procedures.ts`) installs the files and sets the grants.
It runs as root for now, like the migrations.

1. **Checks every file first** and stops with nothing changed if any breaks a
   rule above: one `CREATE OR REPLACE`, `DEFINER = cassy_owner@localhost`,
   `SQL SECURITY DEFINER`, routine name = file name, a valid `Access:` line, no
   `DELIMITER`, no dynamic SQL, no executable comments (`/*! … */`), no name
   used twice. It also refuses to replace a routine of the same name that
   doesn't run as `cassy_owner` (the old site's routines are never touched).
2. **Re-creates only what changed:** a routine whose `CREATE` statement's
   SHA-256 differs from its row in `Schema_procedures` (rebuild migration 20),
   or that is missing from the database. The header isn't part of the
   checksum, so an `Access:` change alters grants without a re-create. A
   routine that changes kind (procedure ↔ function) is dropped and created.
3. **Makes every routine's grants match its `Access:` line:** `EXECUTE` for
   exactly the listed accounts, nothing else for anyone (grants added or
   removed by hand are put back). Re-creating a routine keeps its grants.
4. **Orphans:** a routine running as `cassy_owner` with no file is listed and
   kept; `--drop-orphans` drops it. Read the list first: a drop can't be
   undone.

Options: `--check` reports what would change and changes nothing (exit 1 if
anything would); `--dir <path>` reads another folder (tests). Exit codes:
0 done, 1 out of date (`--check`) or stopped part-way (running it again is
safe), 2 bad files or setup (nothing changed). Two runs at once: the second
stops (a `GET_LOCK`).

Connection, from the environment: `CASSY_DB_HOST` (127.0.0.1), `CASSY_DB_PORT`
(3306) or `CASSY_DB_SOCKET`, `CASSY_DB_USER` (root), `CASSY_DB_PASSWORD` or
`CASSY_DB_PASSWORD_FILE`, `CASSY_DB_NAME` (werewolf). The password is never
printed.

**The dev VM from a Mac: `npm run db:procedures -- --vm`** (with `--check` or
`--drop-orphans` too). It copies `server/`, `shared/`, `sql/procedures/` and the
package files to `~/cassy-proc-deploy-<run>` on the VM, runs the deploy there in a
`node:26-alpine` container on the database container's network, and removes
the copy. The root password is read from the database container on the VM and
handed only to that container: it never reaches the Mac, a tunnel or the
output (`server/scripts/deploy-procedures-vm.sh`). `CASSY_TEST_VM` picks
another host, `CASSY_VM_DB_CONTAINER` another container (default
`cassandraweb-db-1`); the old-site copy (`cassy-old-*`) is refused.

**Production:** `deploy/cassy-deploy` runs it at every deploy, before
the services update, in a one-off container of the new jobs image: as uid 0
(which `unix_socket` maps to `root@localhost`), over the database's socket on
the shared `db_socket` volume, with no network at all (`--network none`). No
deploy account with root-like rights exists. If the deploy fails later, the
previous jobs image deploys its own procedures again. The development stack's
`procedures` service does the same (`docker-compose.yml`).

## Tests

Run from the repo root:

| Command | Where | What |
|---|---|---|
| `npm test` | your Mac, no database | unit tests: the file rules of the deploy step |
| `npm run test:db` | the VM, a throwaway database with the test data | every database test |
| `npm run test:db -- --real` | the VM's real-data database | the access tests and read-only tests |
| `npm run test:db -- --local` | your Mac with Docker (OrbStack), a throwaway database with the test data | every database test |

`test:db` copies the working tree to `~/cassy-db-test-<run>` on the VM (its own name each run, so runs from two worktrees can overlap; `--real` runs take turns on a lock), runs the
tests in a `node:26-alpine` container (the image stays on the VM between runs)
and removes the copy and the throwaway database afterwards. The CI job
`server` in `.github/workflows/rebuild.yml` runs the same steps on every push.

`--local` (`server/scripts/test-db-local.sh`) runs the same test data on this
Mac: a throwaway MariaDB and a throwaway Valkey (production's ACL users, fresh
passwords), each published on a free `127.0.0.1` port and named after the run,
so two runs can overlap; the tests run with the Mac's Node and installed
packages under `TZ=UTC`, as on the VM. Both containers are removed afterwards.
Needs OrbStack running. About 40 seconds.

**Generated, nothing to write** (`server/test/db/access.test.ts`): for every
file in `sql/procedures/` and every login account, the account sees exactly
the routines its `Access:` lines grant, is refused the others, and (on the test
data) may call the granted ones; and no account can `SELECT` from or `INSERT`
into any table or view. A new procedure is covered as soon as its file exists.
The same test checks every file is deployed and up to date.

**Behavior tests** (`server/test/db/<routine>.test.ts`): one file per routine,
calling it through `callProc` as the API will. The test data is
`server/test/fixtures/fixtures.sql`: give each procedure's rows their own id
range (games 10–40 belong to `game_delete`, 101–131 to the sign-up lists), with
dates relative to `NOW()` so expected results don't age. Tests that need the
test data or change data use `it.runIf(withFixtures)` / `describe.runIf(...)`.

**Safety:** the setup (`server/test/db/setup.ts`) refuses the test-data mode on
a database without the `Test_fixture_marker` table, and the real-data mode on one
with it, so a test that changes data can't run on real data. The five login
accounts get random passwords for the run (never printed) and are locked again
with the `invalid` hash afterwards, as migration 19 left them.
