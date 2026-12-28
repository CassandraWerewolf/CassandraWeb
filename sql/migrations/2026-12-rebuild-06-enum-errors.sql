-- Rebuild migration 06: replace the ENUM error value '' (a value the column's
-- list doesn't allow, which non-strict MySQL stored for anything it couldn't
-- match).
--
--   Players.side      the game edit form's blank choice ("no side"): NULL,
--                     like the 3,371 rows that already say so. The "Finished
--                     Games With Missing Role Info" list (show_games.php)
--                     looks for NULL, so it now also shows the 68 games whose
--                     blank sides it missed (421 -> 489 games).
--   Bio.gender        not given: NULL.
--   AM_roles          3 orphan rows of template 0, which doesn't exist, with
--                     '' in side and game_action and no player using them:
--                     deleted.
--   Items.mobility, Item_templates.mobility
--                     one item and its template in a finished game; the
--                     physics code treated '' like 'mobile': 'mobile'.
--
-- No column definition changes. Each changed row's key and old value go into
-- Rebuild_enum_fixes, and the deleted AM_roles rows into
-- Rebuild_enum_am_roles, so the rollback
-- (2026-12-rebuild-06-enum-errors-rollback.sql) puts everything back.
--
-- Run as root, with the site stopped, after migration 05 (the trigger switch).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';
SET @skip_triggers = 1;  -- no trigger fires (migration 05)

CREATE TABLE Rebuild_enum_fixes (
  id        int unsigned NOT NULL AUTO_INCREMENT,
  tbl       varchar(64) NOT NULL,
  col       varchar(64) NOT NULL,
  k1        int unsigned NOT NULL COMMENT 'first primary-key column',
  k2        int unsigned DEFAULT NULL COMMENT 'second primary-key column, if any',
  old_value varchar(20) NOT NULL COMMENT 'the value before',
  PRIMARY KEY (id),
  KEY tbl_col (tbl, col, k1, k2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 06: rows whose ENUM error value was replaced, for the rollback';

CREATE TABLE Rebuild_enum_am_roles LIKE AM_roles;
ALTER TABLE Rebuild_enum_am_roles
  COMMENT='Rebuild migration 06: the orphan AM_roles rows it deleted, for the rollback';

-- 1. Note every row that changes, before anything changes.
INSERT INTO Rebuild_enum_fixes (tbl, col, k1, k2, old_value)
  SELECT 'Players', 'side', user_id, game_id, side FROM Players WHERE side = ''
  UNION ALL SELECT 'Bio', 'gender', user_id, NULL, gender FROM Bio WHERE gender = ''
  UNION ALL SELECT 'Items', 'mobility', id, NULL, mobility FROM Items WHERE mobility = ''
  UNION ALL SELECT 'Item_templates', 'mobility', id, NULL, mobility FROM Item_templates WHERE mobility = '';
INSERT INTO Rebuild_enum_am_roles
  SELECT * FROM AM_roles
   WHERE template_id = 0 AND (side = '' OR game_action = '')
     AND NOT EXISTS (SELECT 1 FROM AM_template t WHERE t.id = 0);

-- 2. The replacements.
UPDATE Players SET side = NULL, update_time = update_time WHERE side = '';  -- keep its ON UPDATE time
UPDATE Bio SET gender = NULL WHERE gender = '';
UPDATE Items SET mobility = 'mobile' WHERE mobility = '';
UPDATE Item_templates SET mobility = 'mobile' WHERE mobility = '';
DELETE a FROM AM_roles a JOIN Rebuild_enum_am_roles r ON r.id = a.id;

-- 3. Summary, and a check that no ENUM error value is left in these columns.
SELECT tbl, col, COUNT(*) AS `rows changed` FROM Rebuild_enum_fixes GROUP BY tbl, col
UNION ALL SELECT 'AM_roles', '(rows deleted)', COUNT(*) FROM Rebuild_enum_am_roles;
SELECT
  (SELECT COUNT(*) FROM Players WHERE side = '')
  + (SELECT COUNT(*) FROM Bio WHERE gender = '')
  + (SELECT COUNT(*) FROM AM_roles WHERE side = '' OR game_action = '')
  + (SELECT COUNT(*) FROM Items WHERE mobility = '')
  + (SELECT COUNT(*) FROM Item_templates WHERE mobility = '') AS `error values left (want 0)`;
