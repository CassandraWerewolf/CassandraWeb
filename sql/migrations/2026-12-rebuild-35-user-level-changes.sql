-- Rebuild migration 35: a record of every change to a player's level
-- (step 5.6; Todd, 2026-12-25).
--
-- Levels (1 Admin, 2 Staff, 3 Player, 0 Blocked) were changed by hand in SQL;
-- no page could do it. The admin page (PUT /api/admin/users/:id/level,
-- procedure admin_user_level_set) writes one row here per change, in the same
-- transaction: who changed whose level, from what, to what, when. Rows are
-- kept for good, and an account with any can't be deleted (RESTRICT).
--
-- Run as root on the werewolf database after migration 34.
-- Rollback: 2026-12-rebuild-35-user-level-changes-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `User_level_changes` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(10) unsigned NOT NULL COMMENT 'Whose level changed',
  `changed_by` int(10) unsigned NOT NULL COMMENT 'The admin who changed it',
  `from_level` tinyint(3) unsigned NOT NULL,
  `to_level` tinyint(3) unsigned NOT NULL,
  `changed_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_User_level_changes_user_id` (`user_id`),
  KEY `fk_User_level_changes_changed_by` (`changed_by`),
  KEY `fk_User_level_changes_from_level` (`from_level`),
  KEY `fk_User_level_changes_to_level` (`to_level`),
  CONSTRAINT `fk_User_level_changes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_changed_by` FOREIGN KEY (`changed_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_from_level` FOREIGN KEY (`from_level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_User_level_changes_to_level` FOREIGN KEY (`to_level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_User_level_changes_changed` CHECK (`from_level` <> `to_level`),
  CONSTRAINT `chk_User_level_changes_not_self` CHECK (`user_id` <> `changed_by`)
) ENGINE=InnoDB COMMENT='Every change to a player''s level, by an admin; rebuild migration 35';
