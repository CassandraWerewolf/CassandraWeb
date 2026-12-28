-- Rollback of rebuild migration 35.
--
-- The record of level changes goes (the levels themselves stay as they are).
-- Run as root on the werewolf database, with the procedures that use it
-- (admin_user_level_set, admin_level_changes) taken back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE `User_level_changes`;
