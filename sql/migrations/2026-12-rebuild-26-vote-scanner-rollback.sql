-- Rollback of rebuild migration 26: drops Vote_nicknames and
-- Games.votes_scanned_to. Put the procedures back as they were before phase
-- 6 step 2 first (git checkout of sql/procedures, then npm run
-- db:procedures): the votes_* procedures use both and would fail without
-- them. The nicknames are still in bin/short.txt until the Perl goes.
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;
ALTER TABLE Games DROP COLUMN IF EXISTS `votes_scanned_to`;
DROP TABLE IF EXISTS `Vote_nicknames`;
SET @skip_triggers = NULL;
