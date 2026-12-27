# Automod port: plan

Status: **approved by Todd, 2026-12-25**: A, B, D-J and L as recommended; C: fix all 21 old bugs; K: reveal on death as the template says; G: drop `Games.automod_running` and leave out rule set files 33, 89, 151 and 247. Migration numbers: 39 is automod's, 40 the jobs agent's (J2). The three classic-file changes are made on this branch, in their own commit.
Branch `rebuild/automod` (from `rebuild/classic` at 01fed0a), worktree `~/Projects/CassandraWeb-automod`.

Automod is Cassandra moderating a game by herself: she starts it, hands out roles, posts dawn and dusk, works out the night actions and the day kill, and declares the winner. Players build the games' rules as **templates** in the template editor.

Facts from the VM copy of production (2026-12-25):

- 113 templates (106 Edit, 4 Test, 3 Active), 47 owners, 1,253 template roles.
- 257 automod games, 2007-2022, all Finished. 43 templates were used. 36 templates now in Edit mode have past games.
- 1,911 seats point at a template role; 406 template roles are used by past seats.
- 95 rule set files in the repo, plus `template.txt` (the starter text). 4 files belong to no template (ids 33, 89, 151, 247). 22 templates have no file in the repo (prod's volume may have them).

---

## Step 1 findings: can Cassandra create a BGG thread? (research only, 2026-12-25)

- **Unknown, and it can't be settled without a real write.** BGG documents only its read-only XML API. Nothing public describes creating a forum thread through `api.geekdo.com`. Searches turned up no project that does it.
- The repo's code knows two write routes. `bin/bgg/create_thread.pl` filled in the old HTML form at `boardgamegeek.com/article/create/region/1/<forum>`, which is gone with BGG's 2020 redesign. The jobs agent's `server/src/bgg/write.ts` replies (`POST api.geekdo.com/api/article` with `threadid`) and edits (`PATCH …/article/<id>`). Neither makes a thread. **Found 2026-12-26 (Todd's browser test):** BGG's page makes one with `POST boardgamegeek.com/api/thread`, JSON `{subject, body, forumuid, rollsEnabled: false}`, the login as the `SessionID` cookie; the 201 answer gives the thread id only (`{"type":"thread","id":…}`). `createThread` now sends exactly that.
- The one way to learn the request is to make a thread: Todd by hand in a browser with its network tab open, or Cassandra once in a test forum. **Both need Todd's OK; nothing was sent.**
- **So the port builds the fallback first** (Decision B): the person starting the game gives a thread they made, and Cassandra posts the rule set as a reply (outbox kind `thread_text`). Starting a game leaves room for `thread_create` (J3): with no thread id, the game waits in Sign-up for Cassandra's thread. That path is switched on only once the request is known and Todd agrees.

---

## 1. What automod does today, rule by rule

Source: `bin/automod.pl`, `bin/automod_sub.pl`, `bin/game_function_sub.pl`. It ran every few minutes, over every automod game that wasn't Finished.

### Weekends
- A game set to "not over the weekend" isn't looked at all on Saturday and Sunday (US Central).
- A deadline that would land on a Saturday or Sunday moves 48 hours later.

### Sign-up
1. **Re-confirm.** A seat whose row hasn't changed for a week gets a GeekMail ("confirm within 24 hours") and is marked `need_to_confirm`. A marked seat that still hasn't confirmed 24 hours later is removed, and the player-list post is edited.
2. **Empty game.** A game with no sign-ups whose last automod time is over a week old is deleted.
3. **Start** when the game has exactly `max_players` confirmed seats and the start date has passed (by day for Standard games, by minute for Fast).

### Starting a game
1. **Roles.** The template's player sets (for example `7,1,1`) say how many roles come from each set. The roles are taken from each set, then shuffled onto the seats. Each seat gets the Cassandra role id, its side, and its template role.
2. **Actions.** Each seat gets its template role's target list (none, alive, dead, all), action (Kill, View, Guard, Protect, Block) and group.
3. The game moves to In Progress.
4. **Vote counter rules** are posted in the thread, with the tie-breaker.
5. **Chat rooms.** A moderator chat for each seat *that has an action*; a room per group (named after the group), a Dead Chat and a debug room (`zCassyDebug`). Each moderator chat gets "Please use the Order Command Form…".
6. **Attributes.** A role's attribute is written into the seat's moderator comment. If not hidden, the player is told "You have a Tough attribute." Brutal adds a "Brutal Kill" action on living players. Tough gives one extra life.
7. **Random Tinker / White Hat.** If the template says so, a random villager gets the attribute (hidden).
8. **Night 0 views.** If the template has random N0 views: each role with an N0 list gets a view of a random player, excluding the listed roles and any Tinker.
9. **N0 knows.** Each role with an "N0 knows" list is told who holds those roles ("Name is a Werewolf").
10. The missing-player warning is set to 24 hours.
11. **GeekMail** to every player: the game is starting.
12. **First phase.** With random N0 views the game opens straight into Day 1 (a `[Dawn]` post). Without, it opens at Night 0 ("If you have N0 orders please do that now. Dawn will be posted …").

### Deadlines
- **Standard games:** a day ends at the next dusk time (`lynch_time`), a night at the next dawn time (`na_deadline`). A night lasts at least the full gap between dusk and dawn. A day lasts at least the smaller of 18 hours and 24 hours less the night. If the next time comes too soon, a day is added.
- **Fast games:** the day or night length, from now.
- The deadline is stored in `Games.automod_nextdeadline` and shown in the post: "Dusk will be at Mon. Jan 5, 2027 at 4:01 PM".
- **Early dawn:** every living player has locked their actions.
- **Early dusk** (nightfall votes): every vote is a nightfall vote and everyone has voted; or, with LHLV, the leader's nightfall votes are at least the runner-up's plus all other votes and non-voters (and above 0); with LHV, strictly more.

### Dawn (night ends)
1. From Day 2 on: every living player who hasn't posted since the last dawn gets a replacement request in the thread.
2. **Views.** Every living player with a View action, and every Random Role Seer, gets the result of their view in their moderator chat, unless a witch blocked them ("A witch blocked your view.").
3. **Priest.** Priest type "day kill" or "all": the priest gets the view of the day kill victims. "All": also of the night kill victims.
4. **Night kill.** For each group, the newest Kill order of any member counts. For each target:
   - **Bodyguard:** a living, unblocked bodyguard who guards the target saves them, unless they guarded the same player the night before.
   - **Martyr:** a living, unblocked martyr who protects the target dies instead.
   - **Tough:** a target with a life left loses it and survives ("You were targeted for a Kill you have 0 left.").
   - Otherwise: `[Killed Name]` and, if reveals are on, the reveal line.
   - **Brutal:** a killed Brutal player takes their own Brutal Kill target with them (unless blocked), and that can chain.
5. Each dead player: promotion (below), then out of their group room (locked) and into Dead Chat (with its whole history).
6. The dawn post goes to the thread: `[Dawn]`, the next dusk time, and the kills.

### Dusk (day ends)
1. The `[Dusk]` post, with the next dawn time and "Please don't post until your moderator has posted the results of the day actions."
2. Once the vote scanner has read the dusk, the day kill: the first line of the tally (with the game's tie-breaker) that has votes. A vote for "No Kill" or nightfall kills no one ("No Lynch" today).
3. Tough and Brutal as at night. Witches who targeted the victim are locked.
4. Promotion and Dead Chat as at night.
5. Priest: day kill victims become tomorrow's priest views.
6. **Random Role Seer:** a random player who voted for the seer that day becomes the seer's view.
7. The result is posted.

### Blocks (witch)
- A living witch blocks her target's night action: views, bodyguard, martyr, Brutal Kill. Not the wolves' kill.
- She can't block the same player two nights running. A blocked witch blocks nothing. A witch whose block works is locked (old code; the port doesn't lock her at dawn: see old bug 12 in section 6, flagged for Todd to watch).

### Views
- A role's view says which roles are a hit (or "all") and what a hit shows: the role, the side, a named role ("X is a Werewolf" / "X is not a Werewolf"), or the owner's own words.
- Tinker: meant to turn a hit into a miss and back.

### Reveals
- Template reveal "yes": each death posts the role's reveal (role, side, both, nothing, or the owner's words).
- Reveal "no": only White Hats (attribute or role) are revealed, and everyone while a passive priest lives.

### Promotion
- When a player dies, one living player whose role promotes on that role's death takes it over: its actions, its group, and its room. They are told so. Their parity count follows the new role unless the template keeps it.

### Winning
- No parity-count players alive: Good wins ("Village has killed all the wolves.").
- Parity players equal the rest: Evil wins, unless as many hunters are alive as wolves (Good: "Hunter kills the final wolf.").

### Records
- Phases, days and deaths are not written by automod. Its posts carry `[Dawn]`, `[Dusk]` and `[Killed Name]`, and the post collector and vote scanner record them, as they do for a human moderator.

---

## 2. The engine

### Where it runs
- Inside the jobs service, one task in each 60-second round, after the collector. No lock file, no `automod_running` flag: there is only one jobs copy, and rounds never overlap.
- Each game moves **one step per round at most**. A step is: read the game, decide in TypeScript, save everything in **one procedure call, one transaction**.

### Modules
| File | What it holds |
|---|---|
| `shared/src/automod/catalog.ts` | **The role catalog, written once.** The 18 roles automod knows (Roles ids 2-8, 10, 13-15, 21-27), each with its name, help text, what the engine does with it, and the action it needs. Plus the option lists (priest types, reveal kinds, view kinds) with their words. The editor and the engine both read it. |
| `shared/src/automod/template.ts` | A template's shape and `templateProblems()`: the checks before a template leaves Edit mode. |
| `shared/src/api/automod.ts` | The endpoint list and request/answer shapes, and the JSON file shape. |
| `server/src/automod/rules/*.ts` | Pure functions, one file per rule group: `assign`, `schedule` (deadlines, weekends, early dawn and dusk), `signup`, `views`, `night` (blocks, kills, protection, Tough, Brutal), `daykill`, `promotion`, `reveal`, `win`. No database, no clock, no random numbers of their own (all passed in). |
| `server/src/automod/snapshot.ts` | The snapshot's shape (`am_game_snapshot`'s row, checked with zod): the game, its template, seats, orders, rooms and the post it waits for. |
| `server/src/automod/engine.ts` | `step({ snap, now, random, tally })`: the state machine. Returns the step's name and its list of changes (posts, mail and log lines included), or nothing to do. |
| `server/src/automod/texts.ts` | Every word Cassandra says: thread posts, chat lines, GeekMail. "Cassandra" and "day kill", never "Cassy" or "lynch" (a test checks). |
| `server/src/automod/templates.ts`, `games.ts` | The editor's and the new-game rules for the API. |
| `server/src/api/routes/automod.ts` | The endpoints. |
| `server/src/jobs/automod.ts` | The round: due games, then for each one, snapshot, `step`, apply. In the jobs service's rounds only when `CASSY_AUTOMOD=on` (off by default, so it stays off until Todd turns it on); `node src/jobs/cli.ts automod [<game>]` runs one round by hand. A game stopped on a failed post is logged once, not every round. |

### The state machine (`Games.automod_state`)
| State | Waits for | Then |
|---|---|---|
| `signup` | full and start date passed | start the game, then `night0` or `dawn_wait` |
| `night0`, `night` | the dawn deadline, or every living player locked | dawn: views, kills, the dawn post → `dawn_wait` |
| `dawn_wait` | the scanner has read the dawn post | win check → `day` or `finished` |
| `day` | the dusk deadline, or early dusk | the dusk post → `dusk_wait` |
| `dusk_wait` | the scanner has read the dusk post (the tally is final) | the day kill and its post → `daykill_wait` |
| `daykill_wait` | the scanner has read the result post | win check → `night` or `finished` |

**Waiting for a post** replaces the old "check on the next run". The step that queues a post stores its outbox row in `Games.automod_wait_action_id`. The wait ends when that row is sent and `Games.votes_scanned_to` has reached the post's id. A post whose result is unknown, or that BGG refused for good, stops the game until an admin looks (the admin page shows why).

### How it saves
- `am_games_due` (jobs): the automod games to look at this round.
- `am_game_snapshot(game)` (jobs): one row with JSON columns: the game, its template and roles, the seats with holders, roles, attributes, life and locks, today's and yesterday's orders, the group rooms.
- The day kill reads the tally through the jobs agent's `server/src/votes/tallyData.ts` and `tally.ts` (read only; no change).
- `am_step_apply(game, expected state, expected day, expected wait, changes)` (jobs): applies a JSON list of changes in order, as `votes_scan_apply` does. It refuses (`step_conflict`) if the game moved on since the snapshot (another state, day or awaited post), and `bad_automod_change` for a kind it doesn't know or a seat of another game; nothing is saved then. Change kinds (built in step 8; the procedure's header has each one's fields): `state`, `deadline`, `phase_at`, `made_at`, `start`, `finish` (the winner), `cancel`, `seat_setup` (the dealt role, actions, attributes), `seat_promote`, `tough`, `lock`, `need_replace` (with the thread's replacement request), `ask_confirm` (with the GeekMail), `seat_remove`, `mod_room`, `room`, `place`, `place_lock`, `notice` (a line from Cassandra in a room), `order` (the priest's and Random Role Seer's views), `post` (a thread post with stored text; `wait` makes it the post the game waits for), `mail_players`, `outbox` (`player_list`, `vote_counter_rules`), `wait_clear`, `collect_now`, `log`.
- Helper routines (Access none): `am_roles_json` (a template's roles, shared with `am_template_get`), `am_seat_holder`, `am_room_id` (a room by `mod:<seat>` or `name:<room>`), `am_room_moderators`.
- Chat changes use the existing helpers: `chat_setup_place_insert` (a place in a room) and `physics_notice` (a line from Cassandra). The room insert from `chat_room_create` is split out as a helper (`chat_room_insert`, a classic file: see section 10).

### How it posts
- **No BGG call inside a request or inside a step.** Every post and GeekMail is a row in the jobs agent's outbox (`Bgg_actions`), added in the same transaction as the step. The outbox sends it within 15 seconds.
- The outbox stores ids only and writes the text when it sends. Automod's posts must keep the text of the moment (who was killed), so they need **stored text**: see section 10, item J2.
- Kinds automod uses:
  - existing: `player_list` (sign-up list), `vote_counter_rules` (at start), `thread_replacement_wanted` (silent players at dawn);
  - new, from J2: a reply with stored text (dawn, dusk, results, Night 0, game over), a GeekMail to the game's players with stored text (game starting), a GeekMail to one player (confirm your sign-up), and a new thread (section 3).
- After a dawn or day-kill post, the step sets `posts_collected_at = NULL`, so the collector reads the thread in its next round (the old "retrieve now").

### Phases and deaths are recorded by the scanner (Decision A)
- As today, the scanner reads Cassandra's `[Dawn]`, `[Dusk]` and `[Killed Name]` and records the phase, the day, the deaths and `Game_day_log`. The scanner already counts Cassandra (user 306) as a moderator.
- So the game page, tally, vote log and day log work exactly as for a human-moderated game, and the scanner needs no change.

---

## 3. Template editor and starting a game

### Endpoints
All follow `docs/rebuild/api.md`: ids are numbers, fields camelCase, every change has a JSON body, and anything you may not see answers 404.

| Endpoint | Who | Procedure |
|---|---|---|
| `GET /api/automod/templates` | logged in | `am_templates_list` |
| `GET /api/automod/templates/:id` (info, roles, rule set, games played, what you may do) | logged in | `am_template_get` |
| `POST /api/automod/templates` → `{id}` | logged in | `am_template_create` |
| `PUT /api/automod/templates/:id/info` (name, description, players, sets, reveal, N0, priest, Tinker, White Hat) | owner or level 1, Edit mode | `am_template_set_info` |
| `PUT /api/automod/templates/:id/ruleset` | owner or level 1, Edit mode | `am_template_set_ruleset` |
| `POST /api/automod/templates/:id/roles` → `{id}` | owner or level 1, Edit mode | `am_role_save` |
| `PUT /api/automod/templates/:id/roles/:role` → `{id}` (replaces the whole role) | owner or level 1, Edit mode | `am_role_save` |
| `DELETE /api/automod/templates/:id/roles/:role` | owner or level 1, Edit mode; refused (409 `role_in_use`) if a past game's seat used it | `am_role_delete` |
| `POST /api/automod/templates/:id/roles/:role/copy` | owner only (as today), Edit mode | `am_role_copy` |
| `PUT /api/automod/templates/:id/mode` `{mode}` | owner or level 1, with the mode rules below | `am_template_set_mode` |
| `POST /api/automod/templates/:id/copy` → `{id}` | logged in, any template | `am_template_copy` |
| `DELETE /api/automod/templates/:id` | owner or level 1, Edit mode, no game uses it | `am_template_delete` |
| `GET /api/automod/templates/:id/export` → the JSON file | logged in | `am_template_get` (built in TS) |
| `POST /api/automod/templates/import` → `{id}` | logged in; a new template, yours, in Edit | `am_template_import` |
| `GET /api/automod/start` (templates you may start) | logged in | `am_templates_startable` |
| `POST /api/automod/games` → `{gameId}` | logged in, a template you may start | `am_game_create` |
| `GET /api/admin/automod-games` | level 1 | `am_admin_games` |
| `POST /api/admin/automod-games/:id/resume` `{postId}` (the post's article id, or null to send it again) → `{ok: true}` | level 1 | `am_admin_resume` |
| `POST /api/admin/automod-post` `{message}` → `{games}` | level 1 | `am_admin_notice` |

One edit per role (not the old whole-table form), so each role's editor opens next to its row.

Built in step 4: the procedures above plus helpers (`am_template_lock`, `am_template_info_write`, `am_role_write`, `am_role_list_write`, `am_template_problem`, `am_catalog_role`, `am_json_bool`, `am_json_text`); routes in `server/src/api/routes/automod.ts`, the logic in `server/src/automod/templates.ts`. Refusals: `am_template_not_found`, `am_role_not_found` (404); `am_not_owner`, `am_copy_owner_only`, `am_test_needs_admin` (403); `am_not_in_edit`, `role_in_use`, `am_template_in_use`, `am_bad_mode_move`, `am_template_not_ready`, `am_games_running` (409); `bad_automod_value` (400). Descriptions are cleaned like physics text (only links kept). A role is in use when a seat holds it or was promoted to it.

### Who may do what (the old rules, exactly)
- **See** the list and any template: anyone logged in.
- **Create**, **copy** any template, **import**: anyone logged in. The copy or import is yours, in Edit mode.
- **Change** a template (name, info, rule set, roles): its owner or a level 1 admin.
- **Copy a role:** the owner only (admins can't, today). Edit mode only.
- **Delete:** owner or level 1.
- **Mode:** owner or level 1. To Edit: only when no unfinished game uses it. Out of Edit: the sets add up to the player count, there are at least as many roles as players, and there is a rule set.
- **Start a game:** anyone logged in, from an Active template or a Test template you own. Level 1: any Test or Active template.
- **Admin pages:** level 1.

What the old pages showed but didn't check (old bugs; Decision I says whether to enforce):
- Saves and deletes worked in any mode (the page hid the buttons outside Edit).
- From Edit, the page offered Test only to level 1 and never Active; the server took any mode.
- Starting a game took any template id.

### Starting a game from a template
- The form: title, tie-breaker (LHV or LHLV), speed (Standard: dusk and dawn times; Fast: day and night lengths), start when full or a start date, run over weekends.
- `am_game_create`, one transaction:
  - the game: "Auto-mod: <title>", in Sign-up, max players from the template, the template's description, Low complexity, game orders on, the tie-breaker, the times (plus one minute, as today), Cassandra (user 306) as its only moderator, `automod_state = signup`;
  - the thread's first post: the rule set with its placeholders filled, the notice, the "Important Information" block (tie-breaker, times, weekend policy, start rule).
- The thread (Decision B):
  - **Recommended:** Cassandra makes the thread through the outbox (new kind; the jobs agent's writer gets `createThread`, section 10). When it is made, the game gets its thread id and the player-list post follows (existing `player_list` kind). Until then the game page says the thread is on its way.
  - Fallback, if BGG's thread API won't work for us: the starter makes the thread on BGG and gives its id (checked as the game editor already checks thread ids), and Cassandra posts the rule set as the first reply.
- **Built in step 9:** `am_templates_startable`, `am_game_create`, `am_admin_games`, `am_admin_resume`, `am_admin_notice`; the logic in `server/src/automod/games.ts`, the post's text in `server/src/automod/texts.ts` (`rulesPost`), the routes in `server/src/api/routes/automod.ts`. Both ways in: with a thread id (checked with a BGG read, as the game editor does) the rules post and then the player list go to that thread; with none, a `thread_create` is queued, which the jobs service holds until `CASSY_BGG_CREATE_THREADS` is on, and `bgg_action_thread_made` then gives the game its thread and queues the player list. Fast games keep their start time (bug 21). Every game gets a `created` line in `AM_game_log`. Refusals: `am_cannot_start` (403), `bad_automod_game` and `bad_automod_post` (400), `am_not_stuck` (409), plus `am_template_not_found`, `am_template_not_ready`, `bad_title`, `bad_thread`, `thread_in_use`. A game is **stuck** when the post it waits for was given up, or was sent with no answer (the result unknown); an admin resumes it with the post's article id (found by hand in the thread) or has it sent again.
- **Automod switched off (Todd, 2026-12-25):** `POST /api/automod/games` answers 409 `automod_off` ("Cassandra isn't running automod games right now, so a new one can't be started. Please try again later.") unless the API runs with `CASSY_AUTOMOD=on`, the same switch the jobs service reads to run the games. It refuses before the body is checked or anything is written, so no game waits for an engine that isn't running. Set the switch on the api and jobs services together.
- **The BGG thread test passed (2026-12-26):** Cassandra made thread 3817570. BGG's thread API wants every cookie its login sets (SessionID alone answers 403), so the writer keeps them all in memory for new threads. The thread number on the start form stays optional: left empty, Cassandra makes the thread (once `CASSY_BGG_CREATE_THREADS` is on).
- **Start limits (Todd, 2026-12-26; rebuild migration 51):** `am_game_create` records who started the game and when (`Games.automod_started_by`, `automod_started_at`) and, for everyone but admins, refuses a third automod game of yours in Sign-up (`am_limit_signup`), a sixth started in 30 days, canceled ones included (`am_limit_started`), and a 21st automod game in Sign-up on the site (`am_limit_site`), each 409. Every start first locks Cassandra's `Users` row, so two at once can't both pass.

### JSON shapes (in `shared/src/api/automod.ts`)
The export file follows the physics file's pattern:

```json
{
  "format": "cassandra-automod-template",
  "version": 1,
  "name": "Basic 9",
  "description": "<p>…</p>",
  "players": 9,
  "playerSets": [7, 1, 1],
  "roleReveal": true,
  "randomN0": true,
  "priest": "none | choose | daykill | all | passive",
  "randomTinker": false,
  "randomWhiteHat": false,
  "ruleset": "BBCode text with {{dusk}}, {{dawn}}, {{tiebreaker}}",
  "roles": [
    {
      "role": "seer",
      "side": "Good",
      "targets": "none | alive | dead | all",
      "action": "View",
      "group": null,
      "n0Knows": ["werewolf"],
      "n0View": { "kind": "random", "exclude": ["seer"] },
      "view": { "hits": ["werewolf"], "show": { "kind": "named", "role": "werewolf" } },
      "revealAs": { "kind": "both" },
      "attribute": null,
      "attributeHidden": false,
      "parity": false,
      "promoteOnDeathOf": [],
      "keepParityOnPromotion": false,
      "set": 1
    }
  ]
}
```

- Roles are named by catalog key (`"werewolf"`), not number (Decision F).
- `view.hits` is a list of keys or `"all"`; `view.show.kind` is `role`, `side`, `named` (with `role`, a key) or `text` (with `text`, the owner's words). `view` is null for no view. `revealAs.kind` is `none`, `role`, `side`, `both` or `text` (with `text`).
- Built in step 3: `shared/src/api/automod.ts` (the shapes), `shared/src/automod/` (the catalog, `templateProblems`, and the change between the database's and the API's form). `templateProblems` gives two levels: **block** (the template can't leave Edit: the sets add up, each set has enough roles, a rule set, a parity role, a Kill role has a group, no group called Dead Chat, a View action or N0 view has a view, an action has targets, N0 views match the template's random N0 setting, Brutal isn't hidden) and **warn** (the old editor's help notes: bodyguard Guard, martyr Protect, witch Block, vigilante Brutal, wolves and masons grouped, random role seer view, latent seer promotion, priest type). The 7 Test and Active templates pass every block check (VM counts, 2026-12-25).
- The API's template answer uses the same role shape plus ids and `usedByGames`.

---

## 4. The rule sets (96 text files)

Recommended:
- **Into the database.** A new column `AM_template.ruleset`, edited with the rest of the template, exported in the JSON file. No more files or writable volume.
- **Loaded once at rollout** from **production's** `automod_rulesets` volume (it holds the live copies; the repo's are seed copies). A small script, `npm run automod:rulesets -- --dir <path>`, reads `NN_ruleset.txt`, turns the two ISO-8859 files (50, 110) into UTF-8, and saves each into its template. It lists files with no template and templates with no file.
- **Not loaded:** the files for missing templates 33, 89, 151 and 247 (Decision G: drop them).
- `template.txt` becomes the starter text a new template begins with (kept in `server/src/automod/`).
- `notice.txt` (the "Beta Testing … Melsana or Jmilum" notice) gets new words (Decision H).
- **Placeholders (Todd, 2026-12-26):** `{{dusk}}`, `{{dawn}}` and `{{tiebreaker}}`, in double braces (the old `<lynch>`, `<night>`, `<tiebreaker>` looked like HTML, and single braces are BGG's `r{…}r`/`g{…}g`/`b{…}b` colors). A Standard game fills in "4:00 PM BGG time", a Fast one "1 hour 30 minutes after dawn"; the starter says "Dusk is at {{dusk}}. … Dawn is at {{dawn}}. Any night actions not set by dawn are forfeit." Any other `{{…}}` is a "must fix" problem (`unknown_placeholder`, in `templateProblems` and `am_template_problem`).
- **Old rule sets are converted as they load** (`convertOldRuleset`): the placeholders (a " BGG time" typed after one goes), "lynch" naming the deadline becomes "dusk" ("Lynch time is <lynch> BGG time" → "Dusk is at {{dusk}}"), every other "lynch" its day kill wording, and HTML (4 files) BBCode. Todd reviews every changed line in `docs/rebuild/automod-ruleset-review.md` (`npm run automod:rulesets -- --dir <folder> --review <file>`; 67 of 91 rule sets, 369 lines); at rollout the same review of production's folder, diffed against it, shows anything edited since.
- The old "you can't use double quotes" rule goes (it was a shell problem).
- Built in step 5: `server/src/automod/texts.ts` (`STARTER_RULESET`, `GAME_NOTICE`, `fillRuleset`), `server/src/automod/rulesets.ts` and `server/src/db/automod-rulesets.ts` (`npm run automod:rulesets`; in `db/`, the one folder that may open its own connection), procedures `am_rulesets_state` and `am_ruleset_load` (as the admin connection, `Access: none`). A trial on a throwaway database with the seed files loaded 86 templates, skipped the 4 orphans, and left out 3 empty files (40, 187, 204); a second run kept all 86. New templates start with the starter rule set.

---

## 5. The data

### Kept as they are
`AM_template` (all 113 templates), `AM_roles` rows, `Games.automod_id`, `automod_phase_change`, `automod_nextdeadline` (the game page's deadline reads these two), `automod_weekend`, `automod_timestamp` (last dawn), `Seats.automod_role_id`, `automod_promoted_id`, `tough_lives`, `need_to_confirm`, `need_replace`, `modchat_id`. Their foreign keys stay.

### Changed (one migration, with a rollback)
- **`AM_roles` lists become rows.** Four text columns hold role ids as text, some zero-padded (`'02','03'`, `none,03,08`, `02 or 21 as 02`), compared as text by the Perl. New table `AM_role_lists (am_role_id, list, role_id)`, `list` one of `n0_knows`, `n0_view_exclude`, `view_hits`, `promotion`, with foreign keys to `AM_roles` and `Roles`. Rows today: 239 N0-knows lists, 208 N0-view lists, 333 view lists, 12 promotion lists.
- **`AM_roles` options become typed columns:** `n0_view` → enum (none, user_choice, random); `view_result` → `view_hits_all`, `view_show` (role, side, named role, text), `view_show_role_id` (FK `Roles`), `view_show_text`; `reveal_as` → `reveal_kind` (none, role, side, both, text) and `reveal_text` (219 roles use their own words); `action_desc` → enum (Kill, View, Guard, Protect, Block; 95 empty strings become NULL). Then the old text columns go. The rollback rebuilds them from the new ones.
- Seven view settings with no hit list or nothing to show (roles 204, 365, 830, 768, 1107, 2042, 2043; Edit templates, no game used them) become "no view". 130 empty-string view settings mean "no view", as today.
- **`AM_template.ruleset`** (text, empty by default).
- **`AM_template.priest_type` 'lynch' → 'daykill'** (4 templates).
- **`Games.automod_state`** becomes an enum of the states in section 2. The 257 old games become `finished`.
- **`Games.automod_wait_action_id`** (FK `Bgg_actions`): the post a step waits for.
- **`Seats.am_attributes`** (a set: Brutal, Tough, Tinker, White Hat): the attributes the engine acts on. Today it searches the moderator comment for the word; the comment is still written for people.
- **`Seats.signup_checked_at`** (Decision D): when the player signed up or last confirmed.
- **`AM_game_log`** (game, time, step, text; FK `Games`): what automod did and why, for the admin page. Replaces the `zCassyDebug` chat room (Decision E).
- Every new table and column gets its description (`COMMENT`), as the phase 3 rule asks.

### Dropped (needs Todd's OK)
- **`Games.automod_running`.** Evidence: it only stopped two runs of the old script working on one game. The jobs service runs once and its rounds never overlap, and each step is one transaction. 2 old games have it set, both Finished. The old Reset button (already broken) goes with it; the admin page's "Resume" takes its place.
- **The four orphan rule set files** (section 4).

### Foreign keys
New: `AM_role_lists` → `AM_roles`, `Roles`; `AM_roles.view_show_role_id` → `Roles`; `Games.automod_wait_action_id` → `Bgg_actions`; `AM_game_log.game_id` → `Games`. Deleting a template deletes its list rows and roles first, children before parents; a template a game used is refused (`template_in_use`).

---

## 6. Old bugs, to record in the inventory

Each is fixed in the port (Decision C), since there are no parity tests.

1. **Tinker never reverses a view.** `get_view_result` compares text with `==`, which is always true, so every Tinker view comes out as a hit.
2. **Martyr: the wrong player dies.** The dawn post names the *protected* player in `[Killed …]`, so the scanner kills them. Meanwhile the reveal, promotion and Dead Chat go to the martyr.
3. **"No Night Death" is never posted:** the branch can't be reached.
4. **Parity only on exact equality.** If wolves overtake the rest in one go (a Brutal chain), the game never ends.
5. **Promotion matches role ids as text** (`LIKE '%3%'` also matches 13 and 23). 11 of the 12 promotion lists can promote on the wrong death.
6. **Promotion lookup's `OR` has no brackets,** so it can reach seats of other games.
7. **Promoted players are missed:** `get_role_list` compares the template role's id with a role type id. A promoted witch, bodyguard, martyr, priest or Random Role Seer never acts.
8. Promoting from a player who was themselves promoted hands on the wrong template role.
9. **Optional roles aren't random:** from a set with spare roles, the first ones in table order are always taken (only Edit templates have spare roles today).
10. **Random Tinker / White Hat never picks the last villager** (`rand($#villagers)`).
11. **Weekend:** a Sunday deadline moves 48 hours, to Tuesday.
12. At dawn, a witch whose block works gets "Your order ability has been locked", possibly several times. The dawn reset clears the lock at once.
    - **Note for Todd (2026-12-25), to watch in the first automod test game.**
    - *Old:* when a witch's block worked, her orders were locked at dawn and she got "Your order ability has been locked" in her chat. She could get it several times, because the check ran once for each view, guard, protect or Brutal Kill it touched. The dawn reset then cleared the lock straight away, so the lock did nothing. Only the message was left, and it hinted that her block had landed.
    - *Port:* no lock and no message at dawn. The other lock stays: at the day kill, a witch whose order that night aims at the victim is locked and told so, as before.
    - *For players:* a witch isn't told at dawn whether her block worked, and she can give orders the next night as usual. The blocked player still sees "A witch blocked your view." when a view is blocked.
13. **Early dusk counts nightfall votes that were taken back** (the leader's and runner-up's counts don't skip unvotes).
14. **Brutal "already killed" check** uses a regex on ids (5 matches 15).
15. Players with no action get **no moderator chat**, so their attribute and N0 messages are lost.
16. Blocks and kills compare order targets (people) with seat holders. After a replacement they no longer match.
17. Day kill skips hard-coded user ids 578 and 580 (the No Kill and nightfall pseudo-players).
18. The activity check flags a replacement who took the seat after the last dawn.
19. An empty sign-up game is deleted outright; its BGG thread is left open with no notice.
20. **Editor:** saves and deletes work in any mode, not only Edit; mode changes skip the page's own rules; starting a game takes any template id (section 3).
21. A Fast game's start time is ignored (only the date is kept).
22. **A late phase change adds a day.** The next deadline is timed from when the change is made, so a dusk posted two minutes after its deadline leaves the night two minutes under its minimum, and the night runs a day longer. Found in step 6; the port times a late change from its deadline (early changes and the start from now).

Already in the inventory: role ids as text after migration 03, the broken Reset button, and the editor's zero-padded catalog.

---

## 7. Tests

**Rule tests** (Vitest, no database, `server/test/unit/automod/`). Each rule function is called with a small game made in the test, a fixed time and a seeded random source:

| Area | Cases |
|---|---|
| Assignment | sets `7,1,1`; spare roles in a set chosen at random; every seat gets one role; actions, groups, attributes copied; Tinker/White Hat on any villager, including the last |
| N0 | random view excludes the listed roles and Tinkers; "N0 knows" lists every holder; Night 0 vs straight to Day 1 |
| Schedule | Standard minimum day and night; a day added when too short; Fast lengths; weekend push to Monday; daylight-saving days; start by date and by minute; early dawn (all locked); early dusk for LHV and LHLV (ties, taken-back nightfall votes, non-voters) |
| Sign-up | ask after 7 days, remove 24 hours later, confirm resets; empty game; start only when exactly full |
| Views | hits on a role list and on all; show role, side, named role, own words; Tinker reverses; blocked view |
| Witch | blocks view, guard, martyr, Brutal; not the wolves' kill; not the same player two nights; a blocked witch blocks nothing; locked after a day kill on her target |
| Night kill | newest Kill order per group; two groups; bodyguard saves; bodyguard same player twice fails; martyr dies instead and is the one named; Tough loses a life; Brutal chain; Brutal blocked; "No Night Death" |
| Day kill | tally leader by LHV and LHLV; No Kill and nightfall kill no one; Tough; Brutal; Random Role Seer picks a voter; priest views queued |
| Promotion | exact role match (3 vs 13 and 23); one player per death; parity kept or taken; promoted witch/bodyguard/priest act; joins the group room |
| Reveal | reveal on and off; White Hat attribute and role; passive priest alive and dead; own words |
| Win | all wolves dead; parity equal; wolves above parity; hunters equal to wolves |
| Texts | every post and chat line; no "Cassy", no "lynch" |
| Template checks | sets add up; enough roles; rule set present; a bodyguard needs Guard, a martyr Protect, a witch Block; a Kill role needs a group; no group called Dead Chat; JSON file round trip |

**Engine tests:** `step()` through a whole game: sign-up, start, Night 0, three days, a win. Each state change and each wait.

**Database tests** (`server/test/db/`, on the VM throwaway database). The fixtures go in their own section at the end of `fixtures.sql`: **users 3000-3099, games 3000-3099, rooms 3000-3499, templates 3000-3049, template roles 3000-3999, seats `game × 100 + n`**.
- `automod-engine.test.ts` (built in step 8, in place of `am-procedures.test.ts` and `automod-game.test.ts` below): the snapshot, the change kinds of `am_step_apply`, `step_conflict` and `bad_automod_change`, sign-up (removed, asked, canceled), and a whole game through the real procedures: each of Cassandra's posts is marked sent, added to `Posts` and read back by the real scanner. Deletes are in `game_delete.test.ts`.
- `api-automod.test.ts`: every endpoint, with the permission matrix (logged out, blocked, another player, the owner, staff, admin) and the mode rules.
- `automod-game.test.ts`: a whole game through the real procedures, with a fake BGG writer that "sends" outbox rows by adding them to `Posts`, and the real scanner reading them back.
- The generated access test covers each new procedure as soon as its file exists.

---

## 8. Decisions for Todd

**A. Who records phases and deaths?**
- Recommended: **the vote scanner, from Cassandra's posts, as today.** One source of truth (the thread), as for human-moderated games, and no change to the scanner. Cost: a step waits a round or two for the scanner.
- Other choice: the engine writes them itself. Faster, but the scanner would need to skip Cassandra's tags, and night posts read later could be counted as day votes.

**B. Who makes the BGG thread?**
- **Open (2026-12-25):** Cassandra's thread API is untested; starting without a thread number queues a held `thread_create` until the test (Todd's OK) shows whether it works. See "Starting a game from a template".
- Recommended: **Cassandra, through the outbox**, after a short test of BGG's thread API (step 1). The thread is hers, like today.
- Fallback if the API won't do it: the person starting the game makes the thread and gives its id.

**C. Fix the old bugs in section 6?**
- Recommended: **fix them all.** Nothing has run since 2022, and new games should play right. Some change how games play (1-5, 7, 11, 13), so you may want to strike any you'd keep as they were.

**D. Keep the weekly "confirm you're still coming"?**
- Recommended: **keep it**, timed from when the player signed up or last confirmed (a new seat column), not from "the seat row last changed". Starts-when-full automod games can wait months.
- Other choice: drop it.

**E. The `zCassyDebug` chat room?**
- Recommended: **replace it with a log table** shown on the admin automod page. Players never see it, and it doesn't clutter the game's rooms.

**F. Roles in the JSON file by name or number?**
- Recommended: **by name** (`"werewolf"`), so a person can read and edit the file.

**G. Drop `Games.automod_running` and the four orphan rule set files?**
- Recommended: **yes** (evidence in section 5).

**H. The notice under every new game's rules?**
- Recommended new words: "Cassandra is moderating this game by herself. Please limit posts after you have been killed. Questions go to the Cassandra thread on BGG." (It now names former contacts and says "Beta Testing".)

**I. Enforce the editor rules the old page only showed?**
- Recommended: **yes.** Changes and deletes only in Edit mode. Edit → Test only by a level 1 admin (the old "ask Melsana to look first"). Test → Active by the owner. Never Edit → Active directly. A role a past game used can't be deleted (409); copy the template instead.

**J. The admin's "post to every automod game".**
- Recommended: **posted by Cassandra through the outbox.** No BGG password is needed.
- Other choice: as the admin, with their BGG password (today's way).

**K. Role reveal on death.**
- You decided the game page never shows roles on death. Automod's reveal is different: it's the template's own rule, posted by Cassandra as a moderator would. Recommended: **keep it as the template says.**

**L. Who changes the jobs agent's files (section 10)?**
- Recommended: **the jobs agent**, in one small commit on `rebuild/jobs`, merged before the engine step. It owns those files, and its physics work needs the same hooks.

---

## 9. Size and steps

Roughly **9-11 working sessions**. About 30 procedures, 4-5k lines of TypeScript with tests, one migration. Each step is one commit, after its tests pass.

| Step | What | Size |
|---|---|---|
| 1 | Spike: create a thread through BGG's API, on a test forum (no commit if it fails; Decision B fallback) | 0.5 |
| 2 | Migration (lists to rows, typed options, rule set column, state enum, wait column, attributes, sign-up time, log table, drops if OK), rollback, schema file, inventory rows | 1 |
| 3 | Shared: role catalog, template checks, JSON file shape; unit tests | 0.5 |
| 4 | Editor: procedures, routes, import/export; API tests with the permission matrix | 1.5 |
| 5 | Rule set loader script, starter text, notice | 0.25 |
| 6 | Rules, part 1: assignment, N0, schedule, sign-up; unit tests | 1 |
| 7 | Rules, part 2: views, witch, night kill, day kill, promotion, reveal, win; unit tests | 1.5 |
| 8 | Engine and jobs task: snapshot, apply, texts, outbox kinds; DB tests and the whole-game test (needs section 10's commit) | 1.5 |
| 9 | Starting a game, admin endpoints | 0.75 |
| 10 | Web pages (template list, editor, new game, admin), after a mockup you approve, in the phase 7 look | 1.5-2 |
| 11 | VM trial: a whole game with test accounts, BGG writes limited to one test thread; a switch-on checklist | 0.5 |

Automod stays off in production until step 11 passes and you say so.

**Step 11 passed (2026-12-26)** on the VM's data: two games of "7 Up!" through the real outbox, rounds, post saving and vote scan, with a BGG stand-in and simulated time (a Good win; an Evil win with a stuck post resumed on `/admin/automod` and a replacement request). Fixes from it: the automod log names templates and people, not ids; a death ends the seat's replacement request. The switch-on checklist is `docs/rebuild/cutover.md` C8 (the rule sets load in B7 step 3).

---

## 10. What the jobs agent's code needs (so the branches merge cleanly)

Files the jobs agent owns, and what automod needs in them:

- **J1. `server/src/jobs/service.ts`:** a list of extra round tasks, run after the collector, each in its own try/catch and logged (`tasks?: { name: string; run: () => Promise<unknown> }[]`). Physics processing can use the same list.
- **J2. Outbox posts with stored text** (a migration in the jobs agent's number range):
  - table `Bgg_action_texts (action_id PK/FK Bgg_actions, subject, body)`;
  - new `Bgg_actions.kind` values, named generally so physics can use them: `thread_text` (a reply with stored text), `mail_players_text` (GeekMail to the game's current holders), `mail_user_text` (GeekMail to `user_id`), `thread_create` (a new thread with stored subject and body);
  - procedure `bgg_action_add_text(kind, game, seat, user, subject, body, requested_by, OUT id)` (helper, `Access: none`);
  - `bgg_action_claim` also returns `subject` and `body`;
  - `bggTexts.ts` `bggWriteFor` and `outbox.ts` `claimedAction`: the new kinds.
- **J3. `server/src/bgg/write.ts`:** `createThread(forumId, subject, body)` → thread id and post id (if step 1 works), behind its own switch (`CASSY_BGG_CREATE_THREADS`), since `CASSY_BGG_WRITE_THREADS` only lists existing threads. After it's sent, a procedure (`bgg_action_thread_made`) sets `Games.thread_id` and adds the `player_list` row.
- **J4. No change** to the scanner, the collector or the tally. Automod reads `Games.votes_scanned_to`, `Bgg_actions.result_post_id` and the tally functions as they are.

Shared files outside both agents' areas (the main session decides):
- `sql/procedures/chatsetup/chat_room_create.sql`: split its room insert into a helper `chat_room_insert`, so automod's step can make rooms inside its own transaction.
- `sql/procedures/game/game_delete_rows.sql`: also delete the game's `AM_game_log` rows.
- `sql/procedures/signups/signup_join.sql`, `signup_confirm.sql`: set `Seats.signup_checked_at` (Decision D).
- Migration numbers: two reserved through the main session (one for automod, one for J2).
- Fixtures: automod's section goes at the end of `fixtures.sql`, after the jobs section.
- The rebuild plan's phase 6 says "parity harness for … automod": it should now say rule tests only.
