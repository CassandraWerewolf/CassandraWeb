-- Rebuild migration 53: the descriptions migration 43 left out.
--
-- Migration 43 described every table and column except those other branches
-- were still changing (AM_roles, AM_template, AM_game_log, Games, Seats, and the
-- jobs service's and Web Push's tables). This finishes them (Todd,
-- 2026-12-27): 98 column descriptions and the Games table's own. Also the
-- Game_orders table's, which sql/werewolf_schema.sql has always had but no
-- migration set. Comments that were already there are kept.
--
-- Only sets comments. Each MODIFY COLUMN repeats the column's definition
-- exactly as SHOW CREATE TABLE gives it after migrations 01 to 51 (taken from
-- the rehearsal copy of production), and ALGORITHM = INSTANT makes MariaDB
-- refuse a statement that would do more than change metadata (it never
-- copies a table).
--
-- Run as root, after rebuild migration 51. Running it again changes nothing.
-- No rollback: it changes descriptions only.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE `Games`
  COMMENT='Every game and sub-thread: its settings, phase and deadlines',
  MODIFY COLUMN `id` int(4) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `number` int(4) DEFAULT NULL COMMENT 'The game''s number on the site, given when it starts (trigger Games_bu); NULL until then',
  MODIFY COLUMN `start_date` datetime DEFAULT NULL COMMENT 'When the game starts (or started)',
  MODIFY COLUMN `end_date` datetime DEFAULT NULL COMMENT 'When the game finished; stamped by trigger Games_bu',
  MODIFY COLUMN `title` varchar(200) NOT NULL DEFAULT '' COMMENT 'The game''s name',
  MODIFY COLUMN `status` enum('Finished','In Progress','Sign-up','Sub-Thread','Unknown','Canceled') NOT NULL DEFAULT 'In Progress' COMMENT 'Sign-up, In Progress, Finished or Canceled; Sub-Thread for a game''s side threads; Unknown for some old games',
  MODIFY COLUMN `winner` enum('','Evil','Good','Other') NOT NULL DEFAULT '' COMMENT 'The side that won; empty until the game is Finished',
  MODIFY COLUMN `thread_id` int(7) DEFAULT NULL COMMENT 'The game''s BGG thread; NULL: none yet',
  MODIFY COLUMN `parent_game_id` int(10) unsigned DEFAULT NULL COMMENT 'A sub-thread''s main game; NULL for a main game',
  MODIFY COLUMN `description` mediumtext DEFAULT NULL COMMENT 'The moderator''s description (HTML, cleaned on the way in and out)',
  MODIFY COLUMN `aprox_length` int(11) DEFAULT NULL COMMENT 'The expected length in days (7, 14 or 21)',
  MODIFY COLUMN `max_players` int(11) DEFAULT NULL COMMENT 'How many seats sign-up fills; NULL: no limit',
  MODIFY COLUMN `player_list_id` int(11) DEFAULT NULL COMMENT 'The BGG post (article id) with the player list, which Cassandra edits during sign-up',
  MODIFY COLUMN `complex` enum('Newbie','Low','Medium','High','Extreme','Kima') NOT NULL DEFAULT 'Medium' COMMENT 'How complex the game is, for players choosing one (Newbie to Kima)',
  MODIFY COLUMN `phase` enum('day','night') NOT NULL DEFAULT 'night' COMMENT 'The phase now: day or night',
  MODIFY COLUMN `day` int(11) NOT NULL DEFAULT 0 COMMENT 'The day number now (0 before day 1)',
  MODIFY COLUMN `game_order` enum('off','on') NOT NULL DEFAULT 'off' COMMENT 'on: the moderator has set up game orders',
  MODIFY COLUMN `auto_vt` enum('No','lhv','lhlv') NOT NULL DEFAULT 'No' COMMENT 'The vote counter: No (off), or its tie-breaker: lhv (longest held vote) or lhlv (longest held last vote)',
  MODIFY COLUMN `allow_nightfall` enum('Yes','No') NOT NULL DEFAULT 'Yes' COMMENT 'Yes: players may vote for nightfall',
  MODIFY COLUMN `allow_nolynch` enum('Yes','No') NOT NULL DEFAULT 'Yes' COMMENT 'Yes: players may vote for no day kill',
  MODIFY COLUMN `vote_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: votes name aliases, not players',
  MODIFY COLUMN `phys_by_alias` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: physics names aliases, not players',
  MODIFY COLUMN `alias_display` enum('None','Private','Public') NOT NULL DEFAULT 'None' COMMENT 'Who sees the aliases: None (no aliases), Private (editors, the seat''s holders, everyone once Finished) or Public (everyone)',
  MODIFY COLUMN `updated_tally` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: a vote tally post is due (the collector posts it)',
  MODIFY COLUMN `dawn_chat_reset` enum('No','Yes') NOT NULL DEFAULT 'No' COMMENT 'Yes: each dawn lifts the On locks and resets the post limits in the game''s rooms',
  MODIFY COLUMN `lynch_time` time DEFAULT NULL COMMENT 'Standard games: the dusk deadline, a BGG clock time',
  MODIFY COLUMN `na_deadline` time DEFAULT NULL COMMENT 'Standard games: the dawn deadline (night actions due), a BGG clock time',
  MODIFY COLUMN `day_length` time DEFAULT NULL COMMENT 'Fast games: how long each day lasts',
  MODIFY COLUMN `night_length` time DEFAULT NULL COMMENT 'Fast games: how long each night lasts',
  MODIFY COLUMN `automod_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the template the game runs on; NULL: not an automod game',
  MODIFY COLUMN `phys_move_limit` tinyint(3) unsigned DEFAULT NULL COMMENT 'Physics: how many moves each seat may make (0-255); NULL: no limit. A seat''s own limit replaces it',
  MODIFY COLUMN `phys_item_limit` tinyint(3) unsigned DEFAULT NULL COMMENT 'Physics: how many items each seat may hold (0-255); NULL: no limit. A seat''s own limit replaces it',
  MODIFY COLUMN `phys_reset_moves` enum('none','dawn','dusk') NOT NULL DEFAULT 'none' COMMENT 'Physics: when each seat''s move count goes back to 0: none, dawn or dusk',
  MODIFY COLUMN `series_id` int(10) unsigned DEFAULT NULL COMMENT 'The game series it belongs to (kept for a future feature); NULL: none',
  MODIFY COLUMN `stale_notice_at` datetime DEFAULT NULL COMMENT 'When the stale-game job warned the moderators; a new start date clears it',
  MODIFY COLUMN `full_since` datetime DEFAULT NULL COMMENT 'When sign-up filled the game (the starts-when-full rules); NULL: not full',
  ALGORITHM = INSTANT;

ALTER TABLE `Seats`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL DEFAULT 0 COMMENT 'The game',
  MODIFY COLUMN `role_name` varchar(100) DEFAULT NULL COMMENT 'The role''s name, as the moderator wrote it',
  MODIFY COLUMN `role_id` int(2) unsigned NOT NULL DEFAULT 1 COMMENT 'The role type (Roles)',
  MODIFY COLUMN `side` enum('Good','Evil','Other') DEFAULT NULL COMMENT 'The seat''s team: Good, Evil or Other; NULL: not set',
  MODIFY COLUMN `result_override` enum('Won','Lost') DEFAULT NULL COMMENT 'Won or Lost for this seat, whatever its team''s result; NULL: the team''s result',
  MODIFY COLUMN `game_action` enum('none','alive','dead','all') NOT NULL DEFAULT 'none' COMMENT 'Who the seat''s game orders may target: none (no orders), alive, dead or all',
  MODIFY COLUMN `ga_desc` mediumtext DEFAULT NULL COMMENT 'The seat''s order actions, comma-separated',
  MODIFY COLUMN `ga_text` enum('','on') NOT NULL DEFAULT '' COMMENT 'on: an order may carry a note',
  MODIFY COLUMN `ga_group` varchar(50) DEFAULT NULL COMMENT 'The order group: the group''s latest order counts for all its seats; NULL: none',
  MODIFY COLUMN `ga_lock` smallint(1) DEFAULT NULL COMMENT '1: the seat''s orders are locked for the day; NULL: open',
  MODIFY COLUMN `mod_comment` mediumtext DEFAULT NULL COMMENT 'The moderator''s note on the seat (editors only until the game is Finished)',
  MODIFY COLUMN `update_time` timestamp NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When the row last changed',
  MODIFY COLUMN `death_phase` enum('','Alive','Day','Night') DEFAULT NULL COMMENT 'When the seat died: Day or Night; Alive, empty or NULL: alive',
  MODIFY COLUMN `death_day` smallint(2) DEFAULT NULL COMMENT 'The day number the seat died on; NULL: alive',
  MODIFY COLUMN `need_replace` tinyint(1) DEFAULT NULL COMMENT '1: the seat asks for a replacement',
  MODIFY COLUMN `automod_role_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the template role the seat holds',
  MODIFY COLUMN `automod_promoted_id` int(10) unsigned DEFAULT NULL COMMENT 'Automod: the role the seat was promoted to; NULL: not promoted',
  MODIFY COLUMN `need_to_confirm` tinyint(4) DEFAULT NULL COMMENT '1: the player must confirm they''re still coming (sign-up)',
  MODIFY COLUMN `tough_lives` tinyint(1) NOT NULL DEFAULT 0 COMMENT 'How many more kills the seat survives (Tough)',
  MODIFY COLUMN `player_alias` varchar(50) DEFAULT NULL COMMENT 'The seat''s alias; NULL: none',
  MODIFY COLUMN `alias_color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The alias''s chat color, #rrggbb',
  MODIFY COLUMN `loc_id` int(5) unsigned DEFAULT NULL COMMENT 'Physics: the location the seat stands in; NULL: none',
  MODIFY COLUMN `modchat_id` int(5) unsigned DEFAULT NULL COMMENT 'The seat''s mod chat room; NULL: none',
  MODIFY COLUMN `phys_move_limit` smallint(4) unsigned DEFAULT NULL COMMENT 'Physics: the seat''s own move limit, replacing the game''s; NULL: the game''s',
  MODIFY COLUMN `phys_item_limit` int(4) unsigned DEFAULT NULL COMMENT 'Physics: the seat''s own item limit, replacing the game''s; NULL: the game''s',
  MODIFY COLUMN `phys_moves` smallint(5) unsigned NOT NULL DEFAULT 0 COMMENT 'Physics: moves made since the last reset',
  ALGORITHM = INSTANT;

ALTER TABLE `AM_roles`
  MODIFY COLUMN `id` int(3) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `template_id` int(10) unsigned NOT NULL COMMENT 'The template',
  MODIFY COLUMN `role_id` int(2) unsigned NOT NULL COMMENT 'The role type (Roles)',
  MODIFY COLUMN `side` enum('Good','Evil','Other') NOT NULL COMMENT 'The role''s team',
  ALGORITHM = INSTANT;

ALTER TABLE `AM_template`
  MODIFY COLUMN `id` int(2) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `owner_id` int(10) unsigned NOT NULL COMMENT 'The player who made it (only they and admins change it)',
  MODIFY COLUMN `name` varchar(80) NOT NULL COMMENT 'The template''s name',
  MODIFY COLUMN `description` mediumtext NOT NULL COMMENT 'What the template is about, shown in the list',
  MODIFY COLUMN `num_players` int(2) NOT NULL COMMENT 'How many players a game needs',
  MODIFY COLUMN `random_n0` enum('yes','no') NOT NULL DEFAULT 'yes' COMMENT 'yes: night 0 views are random (roles whose n0_view_kind is random)',
  ALGORITHM = INSTANT;

ALTER TABLE `AM_game_log`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `game_id` int(10) unsigned NOT NULL COMMENT 'The game',
  ALGORITHM = INSTANT;

ALTER TABLE `Job_runs`
  MODIFY COLUMN `name` varchar(40) NOT NULL COMMENT 'The daily job: stale_games, avatars, live_events_trim or web_assets',
  MODIFY COLUMN `started_at` datetime(3) DEFAULT NULL COMMENT 'When the last run started',
  ALGORITHM = INSTANT;

ALTER TABLE `Job_cursors`
  MODIFY COLUMN `name` varchar(40) NOT NULL COMMENT 'The reader (''push'': the Web Push sender)',
  MODIFY COLUMN `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3) COMMENT 'When the position last moved',
  ALGORITHM = INSTANT;

ALTER TABLE `Push_subscriptions`
  MODIFY COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When the device subscribed',
  ALGORITHM = INSTANT;

ALTER TABLE `Push_settings`
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `messages` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: new messages in your rooms',
  MODIFY COLUMN `mentions_threads` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: mentions and replies in your threads',
  MODIFY COLUMN `dusk` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: dusk in an hour',
  MODIFY COLUMN `dawn` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'A new device''s switch: dawn in an hour',
  MODIFY COLUMN `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When the choices last changed',
  ALGORITHM = INSTANT;

ALTER TABLE `Push_game_mutes`
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The muted game',
  MODIFY COLUMN `created_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was muted',
  ALGORITHM = INSTANT;

ALTER TABLE `Push_room_state`
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `room_id` int(5) unsigned NOT NULL COMMENT 'The chat room',
  MODIFY COLUMN `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp() COMMENT 'When it last changed',
  ALGORITHM = INSTANT;

ALTER TABLE `Push_reminders`
  MODIFY COLUMN `user_id` int(3) unsigned NOT NULL COMMENT 'The player',
  MODIFY COLUMN `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  MODIFY COLUMN `day` int(11) NOT NULL COMMENT 'The game day',
  MODIFY COLUMN `sent_at` datetime NOT NULL DEFAULT current_timestamp() COMMENT 'When it was sent',
  ALGORITHM = INSTANT;

ALTER TABLE `Game_orders`
  COMMENT='Game orders; seat_id and target_daykill: rebuild migration 23',
  ALGORITHM = INSTANT;
