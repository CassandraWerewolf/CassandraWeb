-- Rollback of rebuild migration 46: Users.password_breached_at is dropped (a
-- development tool: there is no rollback after go-live). The procedures that
-- read it must be deployed from before step 7.3 first.
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE Users DROP COLUMN IF EXISTS `password_breached_at`;
