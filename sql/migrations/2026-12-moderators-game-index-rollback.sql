-- Undoes 2026-12-moderators-game-index.sql: removes the index on Moderators.game_id.
-- Nothing depends on it, so the site keeps working, just slower again.

ALTER TABLE Moderators DROP INDEX IF EXISTS game_id_idx;
