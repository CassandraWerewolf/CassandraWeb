-- Rebuild migration 52: Users.bgg_deleted_at in the rebuild (main's PR #188,
-- merged into the rebuild 2026-12-27).
--
-- main added the column with 2026-12-users-bgg-deleted.sql, already run on
-- production (2026-12-26): BGG's XML API answers 404 for a name with no
-- account, so the first such answer sets the column and the daily avatar job
-- skips the player from then on; their last avatar is kept. A lookup that
-- finds the name again clears it.
--
-- This migration adds the column where it's missing (the VM's working copy,
-- which never ran main's file) and gives it its comment everywhere (migration
-- 43 commented every column before this one existed). On production it only
-- sets the comment: no data changes.
--
-- Run as root, after rebuild migration 43. Running it again changes nothing.
-- No rollback: the column is main's (its own rollback file drops it).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Users
  ADD COLUMN IF NOT EXISTS `bgg_deleted_at` datetime DEFAULT NULL AFTER `level`;

ALTER TABLE Users
  MODIFY COLUMN `bgg_deleted_at` datetime DEFAULT NULL
    COMMENT 'When BGG first answered that this name has no account (deleted); the daily avatar job skips them. NULL: the account exists, as far as we know. A lookup that finds the name clears it';
