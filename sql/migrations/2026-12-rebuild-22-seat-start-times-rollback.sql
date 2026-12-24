-- Rollback of rebuild migration 22: started_at back to no default, and empty
-- (as migration 21 left it). This also clears times stamped since migration 22.
ALTER TABLE Players
  MODIFY `started_at` datetime(6) DEFAULT NULL COMMENT 'For a replacement: when they took the seat (not recorded for old ones)';
UPDATE Players SET started_at = NULL;
SELECT COUNT(*) AS players, SUM(started_at IS NOT NULL) AS `with a time (want 0)` FROM Players;
