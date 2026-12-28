-- Rebuild migration 10: reference columns get the type of the column they
-- point at, so foreign keys can link them.
--
-- MariaDB links two columns only when their types match exactly, apart from
-- the display width: int and smallint differ, and so do signed and unsigned.
-- Every id the database points at is an unsigned int (Social_sites.id, a
-- smallint, already matches its one reference), so the 27 reference columns
-- below that are signed or smallint become `int unsigned`. Each keeps its
-- NULL / NOT NULL and its default, and no value changes: none is negative
-- (checked 2026-12-23), and a smallint always fits in an int.
--
--   Games            parent_game_id, series_id, automod_id
--   AM_roles         template_id
--   AM_template      owner_id
--   Auto_dusk        game_id
--   CC_info          game_id, user_id, challenger_id
--   CC_players       user_id
--   Chat_messages    room_id, user_id
--   Game_day_log     game_id
--   Game_orders      user_id, game_id, target_id
--   Items            room_id
--   Item_templates   room_id
--   Players          automod_role_id, automod_promoted_id
--   Social_users     user_id
--   Tally            game_id, voter, votee
--   Votes            game_id, voter, votee
--
-- Posts.article_id stays a signed int: Votes.article_id and
-- Game_day_log.article_id already match it.
--
-- Each table is copied once (Chat_messages, 2.6 million rows, takes the
-- longest). Rollback: 2026-12-rebuild-10-reference-types-rollback.sql. Run as
-- root, with the site stopped, after migration 09.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';  -- a value that doesn't fit fails loudly

ALTER TABLE Games
  MODIFY parent_game_id int unsigned DEFAULT NULL,
  MODIFY series_id      int unsigned DEFAULT NULL,
  MODIFY automod_id     int unsigned DEFAULT NULL;
ALTER TABLE AM_roles       MODIFY template_id int unsigned NOT NULL;
ALTER TABLE AM_template    MODIFY owner_id    int unsigned NOT NULL;
ALTER TABLE Auto_dusk      MODIFY game_id     int unsigned NOT NULL;
ALTER TABLE CC_info
  MODIFY game_id       int unsigned NOT NULL,
  MODIFY user_id       int unsigned NOT NULL,
  MODIFY challenger_id int unsigned DEFAULT NULL;
ALTER TABLE CC_players     MODIFY user_id     int unsigned NOT NULL;
ALTER TABLE Chat_messages
  MODIFY room_id int unsigned NOT NULL,
  MODIFY user_id int unsigned NOT NULL;
ALTER TABLE Game_day_log   MODIFY game_id     int unsigned NOT NULL;
ALTER TABLE Game_orders
  MODIFY user_id   int unsigned NOT NULL,
  MODIFY game_id   int unsigned NOT NULL,
  MODIFY target_id int unsigned DEFAULT NULL;
ALTER TABLE Items          MODIFY room_id     int unsigned DEFAULT NULL;
ALTER TABLE Item_templates MODIFY room_id     int unsigned DEFAULT NULL;
ALTER TABLE Players
  MODIFY automod_role_id     int unsigned DEFAULT NULL,
  MODIFY automod_promoted_id int unsigned DEFAULT NULL;
ALTER TABLE Social_users   MODIFY user_id     int unsigned NOT NULL;
ALTER TABLE Tally
  MODIFY game_id int unsigned NOT NULL,
  MODIFY voter   int unsigned NOT NULL,
  MODIFY votee   int unsigned DEFAULT NULL;
ALTER TABLE Votes
  MODIFY game_id int unsigned NOT NULL,
  MODIFY voter   int unsigned NOT NULL,
  MODIFY votee   int unsigned DEFAULT NULL;

-- Check: reference columns whose type still differs from their target's.
SELECT COUNT(*) AS `mismatched references left (want 0)`
  FROM information_schema.columns c
 WHERE c.table_schema = DATABASE()
   AND CONCAT(c.table_name, '.', c.column_name) IN (
     'Games.parent_game_id','Games.series_id','Games.automod_id','AM_roles.template_id','AM_template.owner_id',
     'Auto_dusk.game_id','CC_info.game_id','CC_info.user_id','CC_info.challenger_id','CC_players.user_id',
     'Chat_messages.room_id','Chat_messages.user_id','Game_day_log.game_id','Game_orders.user_id',
     'Game_orders.game_id','Game_orders.target_id','Items.room_id','Item_templates.room_id',
     'Players.automod_role_id','Players.automod_promoted_id','Social_users.user_id','Tally.game_id',
     'Tally.voter','Tally.votee','Votes.game_id','Votes.voter','Votes.votee')
   AND NOT (c.data_type = 'int' AND c.column_type LIKE '%unsigned');
