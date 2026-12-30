-- Rebuild migration 56: Games.orphan_notice_at, and Job_runs.name's comment
-- lists the daily deleted_accounts job.
--
-- The daily deleted-accounts job (server/src/jobs/deletedAccounts.ts) tells
-- the Admin and Staff users by GeekMail about a game in progress whose
-- moderators' BGG accounts are all deleted (Users.bgg_deleted_at). This
-- column records that they were told, so each game is reported once.
-- NULL (every existing row): not reported.
--
-- Run as root, after a backup, BEFORE the code that uses it is deployed.
-- Running it again changes nothing.
-- To undo: 2026-12-rebuild-56-deleted-accounts-rollback.sql

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Games
  ADD COLUMN IF NOT EXISTS `orphan_notice_at` datetime DEFAULT NULL
    COMMENT 'When Admin and Staff were told by GeekMail that every moderator''s BGG account is deleted (game in progress); NULL: not told'
    AFTER `full_since`;

ALTER TABLE Job_runs
  MODIFY COLUMN `name` varchar(40) NOT NULL
    COMMENT 'The daily job: stale_games, avatars, deleted_accounts, live_events_trim, web_assets or stats';
