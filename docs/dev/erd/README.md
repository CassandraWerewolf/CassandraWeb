# The data model diagrams

Made from `sql/werewolf_schema.sql` by `npm run erd` (`server/src/erd/`); do not edit them by hand.
A unit test fails when the schema file changes and these files are not made again.

The lines in every diagram are straight with right-angle turns. Lines that point at the same place merge into
one line before they reach it, and a dot marks where one joins. Two lines never run on top of each other; where
two different lines cross, the line going across hops over the other with a small half circle.

- [overview.svg](overview.svg): every table by name, in a box per area. Inside an area, an arrow means a foreign
  key from one table to the other. Links between areas are not drawn (nearly every area points at Games and
  Users, which made a tangle): the line under each area names the areas it points at, and the area diagrams
  draw those links. Click an area or a table to open its area.
- One diagram per area (below), with each table's columns:
  - **PK** marks the primary key's columns (names in bold), **FK** a foreign key's;
  - **!** after a type: NOT NULL;
  - a line goes from a foreign key's first column (right side) to the column it points at (left side, arrowhead);
  - gray boxes are other areas' tables that this area points at;
  - hover over a table or a column for its COMMENT (and an enum's values), or over a line for its foreign keys.
  Arrows from other areas into this one are drawn in those areas' diagrams.

Every table must be in exactly one area (`server/src/erd/areas.ts`): `npm run erd` fails
and names the table when one is new.

Tooling: [ELK](https://eclipse.dev/elk/) (the elkjs package) lays the diagrams out and our own code draws the SVG,
all in Node. elkjs is a dev-only package (license EPL-2.0 OR GPL-3.0-or-later); it is never shipped with the site.

## Areas

### [Games and seats](games.svg)

Games, their seats and who holds them, moderators (and former ones), guests, roles, phases and game orders.

`Former_moderators`, `Games`, `Seats`, `Moderators`, `Guests`, `Roles`, `Game_series`, `Game_day_log`, `Game_orders`, `Players`, `Auto_dusk`, `Player_notes`

### [Posts and votes](votes.svg)

A game thread's BGG posts, the votes found in them, the tally and the vote scanner's nicknames.

`Posts`, `Votes`, `Tally`, `Seat_vote_moves`, `Vote_nicknames`

### [Chat and live updates](chat.svg)

Chat rooms, their members and messages, edits, mentions, reactions, read marks, and the live-event outbox.

`Chat_rooms`, `Chat_users`, `Chat_former_places`, `Chat_messages`, `Chat_message_edits`, `Chat_mentions`, `Chat_reactions`, `Chat_reads`, `Chat_thread_reads`, `Live_events`

### [Physics](physics.svg)

Locations, exits, item templates and items, players' move and item orders, and the processing schedule.

`Locations`, `Exits`, `Loc_exits`, `Item_templates`, `Items`, `Item_orders`, `Move_orders`, `Physics_processing`

### [Automod](automod.svg)

Automod rule set templates, their roles and role lists, and each game's log.

`AM_template`, `AM_roles`, `AM_role_lists`, `AM_game_log`

### [Players and accounts](players.svg)

Accounts and levels, logins, profiles, saved choices, time zones and social sites.

`Users`, `User_levels`, `User_level_changes`, `Auth_attempts`, `Remember_tokens`, `Bio`, `Misc_users`, `User_prefs`, `Timezones`, `Social_sites`, `Social_users`

### [Stats and awards](stats.svg)

Fun Statistics, the Wolfy Awards, Wolf of the Week and the 2007 Cassandra Competition records.

`Stat_rows`, `Stat_results`, `Wolfy_awards`, `Wolfy_games`, `Wolfy_players`, `Wotw`, `CC_info`, `CC_players`

### [Jobs, push and BGG](jobs.svg)

The jobs service's records, the BGG outbox, Web Push, and the installed-routines list.

`Job_runs`, `Job_cursors`, `Bgg_actions`, `Bgg_action_texts`, `Push_subscriptions`, `Push_settings`, `Push_game_mutes`, `Push_room_state`, `Push_reminders`, `Schema_procedures`
