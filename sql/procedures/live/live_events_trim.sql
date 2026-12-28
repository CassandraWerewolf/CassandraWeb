-- live_events_trim: delete live events older than a day.
--
-- Access: jobs
-- Called by: the jobs service's daily jobs (server/src/jobs/daily.ts), and
--   `npm run jobs -- trim-live`
-- Parameters: none
-- Returns: one row: deleted
-- Errors: none
--
-- A stream away longer than a day gets "reset" and reloads its page
-- (live_events_after). The newest row always stays, so a quiet day still
-- tells live_events_after where the events stand.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_events_trim`()
  COMMENT 'Delete live events older than a day.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_newest bigint unsigned;
  SET v_newest = (SELECT MAX(id) FROM Live_events);
  DELETE FROM Live_events WHERE created_at < NOW(3) - INTERVAL 1 DAY AND id < COALESCE(v_newest, 0);
  SELECT ROW_COUNT() AS deleted;
END
