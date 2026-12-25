# The data model diagrams

Made from `sql/werewolf_schema.sql` by `npm run erd` (`server/src/erd/`); do not edit them by hand.
A unit test fails when the schema file changes and these files are not made again.

- [overview.svg](overview.svg): every table by name, grouped by area. An arrow means a foreign key
  from one table to the other. The arrows to Users and Games are left out: nearly every table has them.
  Click an area or a table to open its area.
- One diagram per area (below), with each table's columns:
  - **PK** marks the primary key's columns (names in bold), **FK** a foreign key's;
  - **!** after a type: NOT NULL;
  - an arrow goes from a foreign key's first column to the column it points at; dashed: it may be NULL;
  - gray boxes are other areas' tables that this area points at;
  - hover over a table or a column for its COMMENT (and an enum's values).
  Arrows from other areas into this one are drawn in those areas' diagrams.

Every table must be in exactly one area (`server/src/erd/areas.ts`): `npm run erd` fails
and names the table when one is new.

## Areas

### [Games and seats](games.svg)

Games, their seats and who holds them, moderators, roles, phases and game orders.

`Games`, `Seats`, `Players`, `Moderators`, `Roles`, `Game_series`, `Game_day_log`, `Game_orders`, `Auto_dusk`, `Player_notes`

### [Posts and votes](votes.svg)

A game thread's BGG posts, the votes found in them, the tally and the vote scanner's nicknames.

`Posts`, `Votes`, `Tally`, `Seat_vote_moves`, `Vote_nicknames`

### [Chat and live updates](chat.svg)

Chat rooms, their members and messages, edits, mentions, reactions, read marks, and the live-event outbox.

`Chat_rooms`, `Chat_users`, `Chat_messages`, `Chat_message_edits`, `Chat_mentions`, `Chat_reactions`, `Chat_reads`, `Chat_thread_reads`, `Live_events`

### [Physics](physics.svg)

Locations, exits, item templates and items, players' move and item orders, and the processing schedule.

`Locations`, `Exits`, `Loc_exits`, `Item_templates`, `Items`, `Item_orders`, `Move_orders`, `Physics_processing`

### [Automod](automod.svg)

Automod rule set templates and their roles.

`AM_template`, `AM_roles`

### [Players and accounts](players.svg)

Accounts and levels, logins, profiles, saved choices, time zones and social sites.

`Users`, `User_levels`, `User_level_changes`, `Auth_attempts`, `Remember_tokens`, `Bio`, `Misc_users`, `User_prefs`, `Timezones`, `Social_sites`, `Social_users`

### [Stats and awards](stats.svg)

Fun Statistics, the Wolfy Awards, Wolf of the Week and the 2007 Cassandra Competition records.

`Stats`, `Stat_rows`, `Stat_results`, `Wolfy_awards`, `Wolfy_games`, `Wolfy_players`, `Wotw`, `CC_info`, `CC_players`

### [Jobs, push and BGG](jobs.svg)

The jobs service's records, the BGG outbox, Web Push, and the installed-routines list.

`Job_runs`, `Job_cursors`, `Bgg_actions`, `Bgg_action_texts`, `Push_subscriptions`, `Push_settings`, `Push_game_mutes`, `Push_room_state`, `Push_reminders`, `Schema_procedures`
