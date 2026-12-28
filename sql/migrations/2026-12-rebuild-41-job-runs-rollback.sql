-- Rollback of rebuild migration 41: Job_runs goes. Take back the procedures
-- that use it first (job_daily_claim, job_daily_done).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE IF EXISTS `Job_runs`;
