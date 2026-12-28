-- Undo 2026-12-rebuild-14-deleted-users.sql: the replacements and order
-- targets point at their old (missing) users again, the placeholders are
-- removed, "Deleted Player" gets its old level, and the profiles come back.
--
-- Run as root, with the site stopped, while Rebuild_user_fixes and
-- Rebuild_user_gone_bio exist.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

UPDATE Replacements r JOIN Rebuild_user_fixes f ON f.tbl = 'Replacements' AND f.k1 = r.id
   SET r.replace_id = f.old_value;
UPDATE Game_orders o JOIN Rebuild_user_fixes f ON f.tbl = 'Game_orders' AND f.k1 = o.id
   SET o.target_id = f.old_value, o.last_updated = o.last_updated;
UPDATE Users u JOIN Rebuild_user_fixes f ON f.tbl = 'Users' AND f.col = 'level' AND f.k1 = u.id
   SET u.level = f.old_value;
DELETE u FROM Users u JOIN Rebuild_user_fixes f ON f.tbl = 'Users' AND f.col = 'id' AND f.k1 = u.id;
INSERT INTO Bio SELECT * FROM Rebuild_user_gone_bio;

DROP TABLE Rebuild_user_fixes, Rebuild_user_gone_bio;
