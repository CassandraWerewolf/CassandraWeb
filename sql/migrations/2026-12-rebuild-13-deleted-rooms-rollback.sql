-- Undo 2026-12-rebuild-13-deleted-rooms.sql: the old (missing) room ids go
-- back into Players.modchat_id and Locations.room_id, and the deleted members
-- and messages are restored.
--
-- Run as root, with the site stopped, while the Rebuild_room_* tables exist.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

UPDATE Players p JOIN Rebuild_room_fixes f ON f.tbl = 'Players' AND f.k1 = p.user_id AND f.k2 = p.game_id
   SET p.modchat_id = f.old_room, p.update_time = p.update_time;
UPDATE Locations l JOIN Rebuild_room_fixes f ON f.tbl = 'Locations' AND f.k1 = l.id
   SET l.room_id = f.old_room;
INSERT INTO Chat_users    SELECT * FROM Rebuild_room_gone_members;
INSERT INTO Chat_messages SELECT * FROM Rebuild_room_gone_messages;

DROP TABLE Rebuild_room_fixes, Rebuild_room_gone_members, Rebuild_room_gone_messages;
