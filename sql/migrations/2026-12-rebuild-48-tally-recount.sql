-- Rebuild migration 48: Games.tally_recount_at, for the moderators' "Force
-- vote tally post" (step 7.4; inventory: werewolf/vote_tally.php
-- action=retrieve).
--
-- A moderator's recount asks the collector to fetch the game's thread in its
-- next round and post the vote tally there (procedure
-- game_vote_tally_recount). This column holds when the last one was asked,
-- so a game gets at most one a minute. The old page had no limit.
--
-- New column only, NULL for every game. Run as root, after rebuild migration
-- 46; it doesn't need 47 (on the dev VM, 47 waits for the rehearsal). Running
-- it again changes nothing.
-- Rollback: 2026-12-rebuild-48-tally-recount-rollback.sql (a development
-- tool: there is no rollback after go-live).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games
  ADD COLUMN IF NOT EXISTS `tally_recount_at` datetime DEFAULT NULL
    COMMENT 'When a moderator last asked for a recount and tally post (at most one a minute); NULL: never'
    AFTER `posts_collected_at`;
