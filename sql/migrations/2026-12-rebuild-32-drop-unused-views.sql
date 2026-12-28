-- Rebuild migration 32: drop the views nothing reads any more (Todd,
-- 2026-12-24: "Trim any view no longer being used").
--
-- Checked on rebuild/classic after the jobs branch was merged (d0953af): no
-- procedure, no other view, no routine, no server, shared or web code and no
-- test reads any of these (their names appear only in comments that say what
-- replaced them). Only the old PHP pages and Perl scripts read them, and those
-- don't run on the rebuild database (the old site runs on ~/cassy-old, which
-- keeps its own copies).
--   Moderators_active, Players_active   replaced by procedure active_people (5.2)
--   Votes_log                           replaced by game_votes (5.3)
--   Users_game_all                      replaced by direct reads in chat_post and
--                                       timezone_people
--   Users_result_count,                 replaced by player_result_counts (5.4a) and
--   Users_result_side_count             stats_refresh (5.4b), with the Finished-only
--                                       rule these views lacked
--   Players_result                      read only by the two views above;
--                                       player_games_played has its own copy of the rule
--   Tally_votes, Tally_display_lhlv,    replaced by tally_rows and server/src/votes/
--   Tally_display_lhv,                  tally.ts (phase 6 step 3; parity on all 3,903
--   Tally_display_inverted              stored game-days)
--
-- KEPT: Players_all, Players_r, Users_game_ranks, Users_game_totals,
-- Users_modded_ranks, Users_modded_totals (read by procedures or by those
-- views), and Users_series_result (kept on purpose in December for a future
-- game-series feature).
--
-- Dependents first. Safe to run twice (IF EXISTS).
-- Run as root on the werewolf database after migration 31.
-- Rollback: 2026-12-rebuild-32-drop-unused-views-rollback.sql.

DROP VIEW IF EXISTS `Users_result_count`, `Users_result_side_count`;
DROP VIEW IF EXISTS `Players_result`;
DROP VIEW IF EXISTS `Tally_display_inverted`, `Tally_display_lhlv`, `Tally_display_lhv`;
DROP VIEW IF EXISTS `Tally_votes`;
DROP VIEW IF EXISTS `Moderators_active`, `Players_active`, `Users_game_all`, `Votes_log`;
