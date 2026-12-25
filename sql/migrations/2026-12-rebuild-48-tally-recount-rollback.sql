-- Rollback of rebuild migration 48: Games.tally_recount_at is dropped (a
-- development tool: there is no rollback after go-live). Deploy the
-- procedures from before step 7.4's recount first (game_vote_tally_recount
-- reads the column).
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE Games DROP COLUMN IF EXISTS `tally_recount_at`;
