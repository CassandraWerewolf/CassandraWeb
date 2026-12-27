-- Rebuild migration 51: who started each automod game, and when (automod
-- step 10; Todd's start limits, 2026-12-26).
--
-- Cassandra moderates every automod game, so the Moderators table can't say
-- who started one. am_game_create fills these two columns and checks the
-- limits with them: at most two automod games in Sign-up per player, 5
-- started per player in any 30 days (canceled ones too), at most 20 in
-- Sign-up across the site; admins (level 1) are exempt.
--
-- New columns only, NULL for every existing game (the 257 old automod games,
-- the last from 2022, have no starter on record). Run as root, after rebuild
-- migration 39. Running it again changes nothing.
-- Rollback: 2026-12-rebuild-51-automod-starter-rollback.sql (a development
-- tool: there is no rollback after go-live).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games
  ADD COLUMN IF NOT EXISTS `automod_started_by` int(3) unsigned DEFAULT NULL
    COMMENT 'Automod: the player who started the game (the start limits); NULL: not an automod game, or started before rebuild migration 51'
    AFTER `automod_timestamp`,
  ADD COLUMN IF NOT EXISTS `automod_started_at` datetime DEFAULT NULL
    COMMENT 'Automod: when the game was started (the 30-day start limit); NULL as automod_started_by'
    AFTER `automod_started_by`,
  ADD KEY IF NOT EXISTS `fk_Games_automod_started_by` (`automod_started_by`, `automod_started_at`),
  ADD CONSTRAINT `fk_Games_automod_started_by` FOREIGN KEY IF NOT EXISTS (`automod_started_by`)
    REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;
