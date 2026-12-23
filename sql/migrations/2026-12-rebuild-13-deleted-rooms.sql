-- Rebuild migration 13: what deleted chat rooms left behind.
--
-- Orphan batch 2 of the foreign-key work, approved by Todd 2026-12-23.
-- Deleting a room (configure chat page) runs Chat_rooms_bd, which removes
-- the room's members and messages but never cleared the two references to it:
-- a player's mod chat (Players.modchat_id) and a physics location's room
-- (Locations.room_id).
--
--   Players.modchat_id (982)  re-linked where the player's current mod chat
--       can be told for certain: exactly one room in the same game whose name
--       contains "mod chat" and the player's name (or alias), and whose other
--       members are all moderators of the game. That finds 277, one of them in
--       game 5046, In Progress. The other 705 are cleared: no such room exists.
--   Locations.room_id (358, 12 finished games)  re-linked where exactly one
--       room in the game has the location's name, as most location rooms are
--       named (3); the other 355 are cleared.
--   Chat_messages (177) and Chat_users (104) of 37 deleted rooms  deleted:
--       the rooms are gone and these rows don't record their game.
--
-- Rebuild_room_fixes keeps every re-linked or cleared reference, and
-- Rebuild_room_gone_messages / _members the deleted rows, for the rollback.
--
-- Rollback: 2026-12-rebuild-13-deleted-rooms-rollback.sql. Run as root, with
-- the site stopped, after migration 12.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. Every reference to a missing room, and its fix (NULL = cleared).
CREATE TABLE Rebuild_room_fixes (
  tbl      varchar(30) NOT NULL,
  k1       int unsigned NOT NULL COMMENT 'Players.user_id or Locations.id',
  k2       int unsigned NOT NULL DEFAULT 0 COMMENT 'Players.game_id',
  old_room int unsigned NOT NULL,
  new_room int unsigned DEFAULT NULL COMMENT 'NULL: cleared',
  PRIMARY KEY (tbl, k1, k2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 13: room references it re-linked or cleared, for the rollback';
INSERT INTO Rebuild_room_fixes (tbl, k1, k2, old_room)
  SELECT 'Players', user_id, game_id, modchat_id FROM Players p
   WHERE modchat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = p.modchat_id)
  UNION ALL
  SELECT 'Locations', id, 0, room_id FROM Locations l
   WHERE room_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = l.room_id);

-- Mod chats: the player's room in the game, named as their mod chat, with no
-- one else but the game's moderators.
CREATE TEMPORARY TABLE modchat_match
SELECT f.k1 AS user_id, f.k2 AS game_id, MIN(r.id) AS room_id
  FROM Rebuild_room_fixes f
  JOIN Players p    ON p.user_id = f.k1 AND p.game_id = f.k2
  JOIN Users u      ON u.id = f.k1
  JOIN Chat_rooms r ON r.game_id = f.k2 AND r.name LIKE '%mod chat%'
  JOIN Chat_users cu ON cu.room_id = r.id AND cu.user_id = f.k1
 WHERE f.tbl = 'Players'
   AND (LOCATE(u.name, r.name) > 0 OR (p.player_alias IS NOT NULL AND p.player_alias <> '' AND LOCATE(p.player_alias, r.name) > 0))
   AND NOT EXISTS (SELECT 1 FROM Chat_users o WHERE o.room_id = r.id AND o.user_id <> f.k1
                     AND NOT EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = f.k2 AND m.user_id = o.user_id))
 GROUP BY f.k1, f.k2
HAVING COUNT(*) = 1;
UPDATE Rebuild_room_fixes f JOIN modchat_match m ON m.user_id = f.k1 AND m.game_id = f.k2
   SET f.new_room = m.room_id WHERE f.tbl = 'Players';

-- Locations: the one room in the game with the location's name.
CREATE TEMPORARY TABLE location_match
SELECT f.k1 AS loc_id, MIN(r.id) AS room_id
  FROM Rebuild_room_fixes f JOIN Locations l ON l.id = f.k1 JOIN Chat_rooms r ON r.game_id = l.game_id AND r.name = l.name
 WHERE f.tbl = 'Locations'
 GROUP BY f.k1
HAVING COUNT(*) = 1;
UPDATE Rebuild_room_fixes f JOIN location_match m ON m.loc_id = f.k1
   SET f.new_room = m.room_id WHERE f.tbl = 'Locations';

-- 2. Members and messages of rooms that no longer exist.
CREATE TABLE Rebuild_room_gone_members  LIKE Chat_users;
CREATE TABLE Rebuild_room_gone_messages LIKE Chat_messages;
INSERT INTO Rebuild_room_gone_members  SELECT * FROM Chat_users x    WHERE NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id);
INSERT INTO Rebuild_room_gone_messages SELECT * FROM Chat_messages x WHERE NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id);

-- 3. Apply. Players.update_time changes on every update, so it keeps its
-- value explicitly.
UPDATE Players p JOIN Rebuild_room_fixes f ON f.tbl = 'Players' AND f.k1 = p.user_id AND f.k2 = p.game_id
   SET p.modchat_id = f.new_room, p.update_time = p.update_time;
UPDATE Locations l JOIN Rebuild_room_fixes f ON f.tbl = 'Locations' AND f.k1 = l.id
   SET l.room_id = f.new_room;
DELETE x FROM Chat_users x    JOIN Rebuild_room_gone_members  g ON g.room_id = x.room_id AND g.user_id = x.user_id;
DELETE x FROM Chat_messages x JOIN Rebuild_room_gone_messages g ON g.id = x.id;

-- 4. Check.
SELECT tbl, SUM(new_room IS NOT NULL) AS `re-linked`, SUM(new_room IS NULL) AS `cleared`
  FROM Rebuild_room_fixes GROUP BY tbl ORDER BY tbl;
SELECT (SELECT COUNT(*) FROM Rebuild_room_gone_members) AS `members deleted`,
       (SELECT COUNT(*) FROM Rebuild_room_gone_messages) AS `messages deleted`,
       (SELECT COUNT(*) FROM Players x WHERE x.modchat_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.modchat_id))
     + (SELECT COUNT(*) FROM Locations x WHERE x.room_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id))
     + (SELECT COUNT(*) FROM Chat_users x WHERE NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id))
     + (SELECT COUNT(*) FROM Chat_messages x WHERE NOT EXISTS (SELECT 1 FROM Chat_rooms r WHERE r.id = x.room_id))
       AS `references to missing rooms left (want 0)`,
       (SELECT COUNT(*) FROM Rebuild_room_fixes f JOIN Players p ON p.modchat_id = f.new_room
         WHERE f.tbl = 'Players' AND NOT (p.user_id = f.k1 AND p.game_id = f.k2)) AS `re-linked mod chats another player also has (want 0)`;
