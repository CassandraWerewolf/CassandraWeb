-- Rollback of rebuild migration 28: drop the Fun Statistics results. They are
-- worked out again by stats_refresh, so nothing is lost. Drop the procedures
-- in sql/procedures/stats/ first (npm run db:procedures with those files
-- removed), or they fail on their next call.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE IF EXISTS `Stat_rows`;
DROP TABLE IF EXISTS `Stat_results`;
