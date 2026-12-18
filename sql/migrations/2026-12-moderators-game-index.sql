-- Performance audit 2026-12, item 1: an index on Moderators.game_id.
--
-- Moderators' only key is (user_id, game_id), so "who moderates game X"
-- (asked by the front page, /api/signups.php, get_game() and many other pages)
-- can't use it: MariaDB reads every user and checks Moderators for each one.
-- With this index it reads just that game's moderators. Measured on a copy of
-- the production data: the signups query went from 75 ms to 1-4 ms.
--
-- Only adds an index: no data or code changes, so it is safe to run before
-- or after any deploy. The table is small (about 5,300 rows): it takes well
-- under a second, and the site keeps reading and writing meanwhile.
-- Safe to run twice (IF NOT EXISTS).
-- To undo: 2026-12-moderators-game-index-rollback.sql

ALTER TABLE Moderators ADD INDEX IF NOT EXISTS game_id_idx (game_id), ALGORITHM=INPLACE, LOCK=NONE;
