-- job_daily_claim: claim a daily job's run for a day, so it runs at most
-- once that day, whatever restarts or second copies there are (rebuild
-- migration 41).
--
-- Access: jobs
-- Called by: the jobs service's daily loop (server/src/jobs/daily.ts)
-- Parameters: p_name (the job: 'stale_games', 'avatars',
--   'live_events_trim', 'web_assets'); p_day: the day of the run due (UTC)
-- Returns: one row: claimed (1: run it now; 0: it already ran that day, or
--   a later one)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `job_daily_claim`(IN p_name varchar(40), IN p_day date)
  COMMENT 'Claim a daily job''s run for a day, so it runs at most once that day, whatever restarts or second copies there are (rebuild migration 41).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  INSERT IGNORE INTO Job_runs (name) VALUES (p_name);
  UPDATE Job_runs
     SET last_day = p_day, started_at = NOW(3), finished_at = NULL, result = NULL
   WHERE name = p_name AND (last_day IS NULL OR last_day < p_day);
  SELECT ROW_COUNT() = 1 AS claimed;
END
