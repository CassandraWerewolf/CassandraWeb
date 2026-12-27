-- job_daily_done: a daily job's run ended; what came of it, for an admin to
-- see (rebuild migration 41).
--
-- Access: jobs
-- Called by: the jobs service's daily loop (server/src/jobs/daily.ts)
-- Parameters: p_name; p_result: counts, or the error (cut to 500
--   characters; ids and counts only, never names or text)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `job_daily_done`(IN p_name varchar(40), IN p_result varchar(2000))
  COMMENT 'A daily job''s run ended; what came of it, for an admin to see (rebuild migration 41).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  UPDATE Job_runs SET finished_at = NOW(3), result = LEFT(p_result, 500) WHERE name = p_name;
END
