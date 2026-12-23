-- Undo 2026-12-rebuild-15-automod-roles.sql: the deleted automod roles come
-- back, and the 3 players point at their old (missing) roles again.
--
-- Run as root, with the site stopped, while Rebuild_am_gone_roles and
-- Rebuild_am_role_fixes exist.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

INSERT INTO AM_roles SELECT * FROM Rebuild_am_gone_roles;
UPDATE Players p JOIN Rebuild_am_role_fixes f ON f.user_id = p.user_id AND f.game_id = p.game_id
   SET p.automod_role_id = f.automod_role_id, p.update_time = p.update_time;

DROP TABLE Rebuild_am_gone_roles, Rebuild_am_role_fixes;
