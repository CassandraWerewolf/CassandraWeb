-- Rollback of rebuild migration 24: drops the outbox and cassy_live.
-- Put the procedures back as they were before step 4.7 first (git checkout
-- of sql/procedures, then npm run db:procedures): the new ones write to
-- Live_events and would fail without it.
SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
DROP USER IF EXISTS `cassy_live`@`%`;
DROP TABLE IF EXISTS `Live_events`;
