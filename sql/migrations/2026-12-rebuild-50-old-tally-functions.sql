-- Rebuild migration 50: drops the old site's four tally functions (Todd,
-- 2026-12-25). Run at cutover with the other migrations (docs/rebuild/cutover.md,
-- step B5), after the old stack has stopped: until then production's
-- bin/get_tally.pl uses Get_tally for the tally posts on BGG.
--
-- What goes, and what replaced each:
--   Get_name              -> procedure game_vote_name
--   get_non_voters        -> procedure game_non_voters
--   get_non_voters_count  -> procedure game_non_voters (its row count)
--   Get_tally             -> procedure tally_rows and server/src/votes/tally.ts
--                            (parity on 3,903 stored game-days)
-- No procedure, view, trigger or server, shared, web or mobile code calls them;
-- only the old PHP pages and Perl scripts did. Migration 45 had recreated them
-- as cassy_owner. No rollback file: there is no rollback to the old site (Todd,
-- 2026-12-25); the pre-cutover snapshot (step B4) and git history keep them.
DROP FUNCTION IF EXISTS `Get_tally`;
DROP FUNCTION IF EXISTS `get_non_voters_count`;
DROP FUNCTION IF EXISTS `get_non_voters`;
DROP FUNCTION IF EXISTS `Get_name`;
