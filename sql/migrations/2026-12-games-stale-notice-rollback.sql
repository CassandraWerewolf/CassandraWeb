-- Undo 2026-12-games-stale-notice.sql. Stop the stale-game job first (take
-- its line out of the scripts loop): it needs this column.

ALTER TABLE Games DROP COLUMN stale_notice_at;
