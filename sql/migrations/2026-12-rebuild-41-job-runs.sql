-- Rebuild migration 41: when each daily job last ran (phase 6, the daily
-- jobs; Todd, 2026-12-25).
--
-- The jobs service runs its daily jobs (the stale-game job, the avatar
-- refresh, the live-event trim) once a day at a fixed UTC time. Job_runs
-- keeps the day each one last ran, so a restart, a second copy or a slow
-- round never runs one twice in a day, and a day missed while the service
-- was down is caught up once when it starts (job_daily_claim). It replaces
-- the old scripts' stamp files (/var/lib/cassy-scripts/*.last).
--
-- Run as root on the werewolf database after migration 40.
-- Rollback: 2026-12-rebuild-41-job-runs-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `Job_runs` (
  `name` varchar(40) NOT NULL,
  `last_day` date DEFAULT NULL COMMENT 'The (UTC) day of the last run claimed',
  `started_at` datetime(3) DEFAULT NULL,
  `finished_at` datetime(3) DEFAULT NULL COMMENT 'NULL while running, or when the last run broke off',
  `result` varchar(500) DEFAULT NULL COMMENT 'Counts, or the error, of the last run',
  PRIMARY KEY (`name`)
) COMMENT='The jobs service''s daily jobs: the day each last ran (rebuild migration 41)';
