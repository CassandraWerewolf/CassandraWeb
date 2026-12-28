-- Rebuild migration 54: Job_runs.name's comment lists the daily Fun Statistics
-- job ('stats').
--
-- The Fun Statistics (procedure stats_refresh) moved from hourly in the jobs
-- service's round to once a day with the other daily jobs (src/jobs/daily.ts),
-- so Job_runs keeps the day they last ran and a restart doesn't run them again.
-- The job adds its own row the first time it runs (job_daily_claim); this only
-- updates the column's comment. No data changes.
--
-- Run as root, any time (before or after the code that uses it). Running it
-- again changes nothing. No rollback: a comment.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Job_runs
  MODIFY COLUMN `name` varchar(40) NOT NULL
    COMMENT 'The daily job: stale_games, avatars, live_events_trim, web_assets or stats';
