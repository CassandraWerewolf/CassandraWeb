-- Rollback of rebuild migration 51: Games.automod_started_by and
-- automod_started_at are dropped (a development tool: there is no rollback
-- after go-live). Deploy am_game_create from before migration 51 first (it
-- writes the columns).
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE Games DROP FOREIGN KEY IF EXISTS `fk_Games_automod_started_by`;
ALTER TABLE Games DROP KEY IF EXISTS `fk_Games_automod_started_by`;
ALTER TABLE Games DROP COLUMN IF EXISTS `automod_started_at`, DROP COLUMN IF EXISTS `automod_started_by`;
