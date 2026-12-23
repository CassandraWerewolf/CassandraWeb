-- Undo 2026-12-rebuild-06-enum-errors.sql: put back the ENUM error values
-- it replaced and the AM_roles rows it deleted.
--
-- Run as root, with the site stopped, and only while Rebuild_enum_fixes and
-- Rebuild_enum_am_roles still exist. Non-strict mode lets '' be written back.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';
SET @skip_triggers = 1;  -- no trigger fires (migration 05)

UPDATE Players t JOIN Rebuild_enum_fixes z
    ON z.tbl = 'Players' AND z.col = 'side' AND z.k1 = t.user_id AND z.k2 = t.game_id
   SET t.side = z.old_value, t.update_time = t.update_time;  -- keep its ON UPDATE time
UPDATE Bio t JOIN Rebuild_enum_fixes z
    ON z.tbl = 'Bio' AND z.col = 'gender' AND z.k1 = t.user_id
   SET t.gender = z.old_value;
UPDATE Items t JOIN Rebuild_enum_fixes z
    ON z.tbl = 'Items' AND z.col = 'mobility' AND z.k1 = t.id
   SET t.mobility = z.old_value;
UPDATE Item_templates t JOIN Rebuild_enum_fixes z
    ON z.tbl = 'Item_templates' AND z.col = 'mobility' AND z.k1 = t.id
   SET t.mobility = z.old_value;
INSERT INTO AM_roles SELECT * FROM Rebuild_enum_am_roles;

DROP TABLE Rebuild_enum_fixes;
DROP TABLE Rebuild_enum_am_roles;
