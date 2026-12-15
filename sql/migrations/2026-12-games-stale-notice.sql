-- Issue #91: when Cassandra warned a stale game's moderators that the game
-- will be canceled (bin/stale_games.php). NULL means no warning is pending.
--
-- Safe to run before the deploy: the old code never names this column.
-- To undo: 2026-12-games-stale-notice-rollback.sql

ALTER TABLE Games ADD COLUMN stale_notice_at DATETIME NULL DEFAULT NULL;
