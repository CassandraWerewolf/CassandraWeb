-- Undo 2026-12-rebuild-10-reference-types.sql: the 27 reference columns get
-- their old types back. No value changes either way.
--
-- Run as root, with the site stopped.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games
  MODIFY parent_game_id int(4)  DEFAULT NULL,
  MODIFY series_id      int(5)  DEFAULT NULL,
  MODIFY automod_id     int(11) DEFAULT NULL;
ALTER TABLE AM_roles       MODIFY template_id int(2) NOT NULL;
ALTER TABLE AM_template    MODIFY owner_id    smallint(4) unsigned NOT NULL;
ALTER TABLE Auto_dusk      MODIFY game_id     smallint(4) unsigned NOT NULL;
ALTER TABLE CC_info
  MODIFY game_id       smallint(4) unsigned NOT NULL,
  MODIFY user_id       smallint(3) unsigned NOT NULL,
  MODIFY challenger_id smallint(4) DEFAULT NULL;
ALTER TABLE CC_players     MODIFY user_id     smallint(4) unsigned NOT NULL;
ALTER TABLE Chat_messages
  MODIFY room_id int(5) NOT NULL,
  MODIFY user_id int(3) NOT NULL;
ALTER TABLE Game_day_log   MODIFY game_id     int(11) NOT NULL;
ALTER TABLE Game_orders
  MODIFY user_id   int(3) NOT NULL,
  MODIFY game_id   int(4) NOT NULL,
  MODIFY target_id int(3) DEFAULT NULL;
ALTER TABLE Items          MODIFY room_id     int(6) DEFAULT NULL;
ALTER TABLE Item_templates MODIFY room_id     int(6) DEFAULT NULL;
ALTER TABLE Players
  MODIFY automod_role_id     smallint(4) DEFAULT NULL,
  MODIFY automod_promoted_id smallint(4) DEFAULT NULL;
ALTER TABLE Social_users   MODIFY user_id     smallint(4) unsigned NOT NULL;
ALTER TABLE Tally
  MODIFY game_id int(11) NOT NULL,
  MODIFY voter   int(11) NOT NULL,
  MODIFY votee   int(11) DEFAULT NULL;
ALTER TABLE Votes
  MODIFY game_id int(11) NOT NULL,
  MODIFY voter   int(11) NOT NULL,
  MODIFY votee   int(11) DEFAULT NULL;
