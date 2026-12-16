-- Stale "starts when full" games: when the game last filled up. Set by
-- edit_playerlist_post() (werewolf/php/bgg.php) each time Cassandra edits her
-- sign-up post: now() while the game is full, NULL when it isn't. For games
-- already full before this column, bin/stale_games.php fills it in from the
-- BGG edit date of that post.
--
-- Safe to run before the deploy: the old code never names this column.
-- To undo: 2026-12-games-full-since-rollback.sql

ALTER TABLE Games ADD COLUMN full_since DATETIME NULL DEFAULT NULL;
