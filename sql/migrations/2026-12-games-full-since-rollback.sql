-- Undo 2026-12-games-full-since.sql. Roll back the code first: the stale-game
-- job, the front page, the sign-ups API and edit_playerlist_post() name this
-- column.

ALTER TABLE Games DROP COLUMN full_since;
