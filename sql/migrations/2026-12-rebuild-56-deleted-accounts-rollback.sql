-- Rollback of rebuild migration 56: drops Games.orphan_notice_at and puts
-- Job_runs.name's comment back. Deploy code from before the change first
-- (the deleted-accounts job and its routines read the column).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games DROP COLUMN IF EXISTS `orphan_notice_at`;

ALTER TABLE Job_runs
  MODIFY COLUMN `name` varchar(40) NOT NULL
    COMMENT 'The daily job: stale_games, avatars, live_events_trim, web_assets or stats';
