-- Rollback of rebuild migration 17: Users.level back to ENUM('0','1','2','3')
-- and User_levels dropped. Run as root, with the site stopped.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

CREATE TEMPORARY TABLE level_counts_before AS SELECT level, COUNT(*) AS users FROM Users GROUP BY level;

ALTER TABLE Users DROP FOREIGN KEY `fk_Users_level`, DROP INDEX `fk_Users_level`;
ALTER TABLE Users MODIFY `level` varchar(1) NOT NULL DEFAULT '3';
ALTER TABLE Users MODIFY `level` enum('0','1','2','3') NOT NULL DEFAULT '3';
DROP TABLE User_levels;

SELECT b.level, b.users AS `users before`,
       (SELECT COUNT(*) FROM Users u WHERE u.level = CAST(b.level AS CHAR)) AS `users after (want the same)`
  FROM level_counts_before b ORDER BY b.level;
DROP TEMPORARY TABLE level_counts_before;
