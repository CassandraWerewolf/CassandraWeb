-- Rollback of rebuild migration 49: 'Scheduled' is a Games.status value again
-- (a development tool: there is no rollback after go-live). The procedures
-- game_schedule, game_schedule_set and game_open_signup come back only with
-- the procedure files from before step 7.4 (`npm run db:procedures`).
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games
  MODIFY COLUMN `status` enum('Finished','In Progress','Sign-up','Scheduled','Sub-Thread','Unknown','Canceled') NOT NULL DEFAULT 'In Progress';
