-- Rebuild migration 17: user levels are numbers, with a table that names them.
--
-- Users.level was ENUM('0','1','2','3'): numbers stored as text. Comparing it
-- with a number compares the ENUM's position instead (level = 1 matched '0'),
-- a trap the old test library already warned about. Todd, 2026-12-23: fix it
-- now rather than work around it.
--
--   User_levels  new: 0 Blocked, 1 Admin, 2 Staff, 3 Player. The rebuilt site's
--       database accounts follow these levels (cassy_guest for Blocked and
--       logged-out visitors, cassy_admin, cassy_staff, cassy_player).
--   Users.level  becomes tinyint unsigned NOT NULL DEFAULT 3, with a foreign
--       key to User_levels, so the database refuses a level that doesn't exist.
--       It converts through text first, so each user keeps the level the text
--       said (not the ENUM's position).
--
-- The old site keeps working: PHP reads the level as a number ((int) $level,
-- $level == 1), and its SQL compares with text ('3', in ('1','2')), which
-- MariaDB reads as numbers against a number column.
--
-- Rollback: 2026-12-rebuild-17-user-levels-rollback.sql. Run as root, with the
-- site stopped, after migration 16.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;

-- 1. Note the users per level, to check afterwards.
CREATE TEMPORARY TABLE level_counts_before AS
  SELECT CAST(level AS CHAR) AS level, COUNT(*) AS users FROM Users GROUP BY 1;

-- 2. The level names.
CREATE TABLE `User_levels` (
  `id` tinyint(3) unsigned NOT NULL,
  `name` varchar(20) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='User levels (Users.level); rebuild migration 17';
INSERT INTO User_levels (id, name) VALUES (0, 'Blocked'), (1, 'Admin'), (2, 'Staff'), (3, 'Player');

-- 3. Users.level: ENUM -> text -> number, then the key.
ALTER TABLE Users MODIFY `level` varchar(1) NOT NULL DEFAULT '3';
ALTER TABLE Users MODIFY `level` tinyint(3) unsigned NOT NULL DEFAULT 3,
  ADD INDEX `fk_Users_level` (`level`),
  ADD CONSTRAINT `fk_Users_level` FOREIGN KEY (`level`) REFERENCES `User_levels` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 4. Check.
SELECT b.level, b.users AS `users before`,
       (SELECT COUNT(*) FROM Users u WHERE u.level = CAST(b.level AS UNSIGNED)) AS `users after (want the same)`
  FROM level_counts_before b ORDER BY b.level;
SELECT (SELECT data_type FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'Users' AND column_name = 'level') AS `Users.level type (want tinyint)`,
       (SELECT COUNT(*) FROM Users WHERE level = 1) AS `admins (level = 1)`;
DROP TEMPORARY TABLE level_counts_before;
