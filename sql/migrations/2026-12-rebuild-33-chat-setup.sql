-- Rebuild migration 33: chat room setup (step 5.5c).
--
-- 1. A new live outbox kind, `room`: a room's setup changed (created,
--    renamed, members, locks, windows, limits, deleted). One row per person
--    whose view changed (user_id); the stream passes it to that person's own
--    tabs only, never to everyone, so nobody learns that a moderator is
--    rearranging a game's secret rooms. A deleted room's rows carry no
--    room_id (the key to Chat_rooms deletes with the room).
--
-- 2. Chat_rooms.monitor is dropped (Todd, 2026-12-24): nothing reads or
--    writes it; 49 rooms, all created 2010-01-08, hold 7 or 9. The values go
--    to Rebuild33_room_monitor for the rollback (drop it at cutover).
--
-- 3. Colours are #rrggbb only (Todd, 2026-12-24: fix the old values, most of
--    them hex digits without the "#"; new ones come from a colour picker, so
--    colour names aren't accepted). Chat places (2,677 on the
--    VM), profile chat colours (4) and seat alias colours (18) that aren't
--    #rrggbb are fixed, in this order:
--      by hand, the short ones: #63399 -> #663399 (CSS rebeccapurple),
--        3366 -> #003366, 6600 -> #006600, 6633 -> #006633, 9999 -> #999999;
--        0, empty, #0000, #00000 -> #000000 (an empty profile colour -> NULL);
--      trimmed, a stray "£" dropped, the "#" added; the letter G (not a hex
--        digit) read as F, the nearest one (#GG0000 -> #FF0000);
--      #rgb -> #rrggbb;
--      anything still not a colour: black (a profile colour: NULL).
--    The originals go to Rebuild33_colors for the rollback (drop it at
--    cutover). Then a check on each column refuses anything but #rrggbb
--    (NULL allowed for a profile colour), so a bad value can never reach a
--    page's style again.
--
-- Run as root on the werewolf database after migration 32, with the mariadb
-- client (it needs the DELIMITER lines).
-- Rollback: 2026-12-rebuild-33-chat-setup-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

-- 1. The live outbox kind.
ALTER TABLE `Live_events`
  MODIFY `kind` enum('message','edit','reaction','hide','read','thread_read','order','order_lock','game','room') NOT NULL
    COMMENT 'message: a new chat line (orders'' lines too); edit, reaction, hide: a line changed; read, thread_read: user_id''s read pointer; order, order_lock: a seat''s orders; game: a public game page changed; room: a room''s setup changed, for user_id only';

-- 2. Chat_rooms.monitor.
CREATE TABLE `Rebuild33_room_monitor` (
  `room_id` int unsigned NOT NULL,
  `monitor` int NOT NULL,
  PRIMARY KEY (`room_id`)
) COMMENT='Rebuild migration 33: Chat_rooms.monitor before it was dropped, for the rollback; drop at cutover';
INSERT INTO `Rebuild33_room_monitor` (room_id, monitor) SELECT id, monitor FROM Chat_rooms WHERE monitor <> 0;
ALTER TABLE `Chat_rooms` DROP COLUMN `monitor`;

-- 3. Colours.
CREATE TABLE `Rebuild33_colors` (
  `table_name` enum('Chat_users','Bio','Seats') NOT NULL,
  `row_id` int unsigned NOT NULL COMMENT 'Chat_users.id, Bio.user_id or Seats.id',
  `old_value` varchar(20) DEFAULT NULL,
  `new_value` varchar(7) DEFAULT NULL,
  PRIMARY KEY (`table_name`, `row_id`)
) COMMENT='Rebuild migration 33: colours that were not #rrggbb, before and after, for the rollback; drop at cutover';

CREATE TEMPORARY TABLE rebuild33_by_hand (typed varchar(20) NOT NULL PRIMARY KEY, hex char(7) DEFAULT NULL);
INSERT INTO rebuild33_by_hand (typed, hex) VALUES
  ('#63399', '#663399'), ('3366', '#003366'), ('6600', '#006600'), ('6633', '#006633'), ('9999', '#999999'),
  ('0', '#000000'), ('', '#000000'), ('#0000', '#000000'), ('#00000', '#000000');

DELIMITER ;;
-- The general rule, after the by-hand list; NULL when nothing fits. Dropped
-- at the end of this migration.
CREATE FUNCTION `rebuild33_color`(p_typed varchar(20)) RETURNS varchar(7) CHARSET utf8mb4
  DETERMINISTIC
BEGIN
  DECLARE t varchar(20) DEFAULT LOWER(TRIM(REPLACE(COALESCE(p_typed, ''), '£', '')));
  DECLARE v varchar(7) DEFAULT NULL;
  SELECT hex INTO v FROM rebuild33_by_hand WHERE typed = t;
  IF v IS NOT NULL THEN RETURN v; END IF;
  IF LEFT(t, 1) = '#' THEN SET t = SUBSTRING(t, 2); END IF;
  SET t = REPLACE(t, 'g', 'f');
  IF t REGEXP '^[0-9a-f]{6}$' THEN RETURN CONCAT('#', t); END IF;
  IF t REGEXP '^[0-9a-f]{3}$' THEN
    RETURN CONCAT('#', REPEAT(SUBSTRING(t, 1, 1), 2), REPEAT(SUBSTRING(t, 2, 1), 2), REPEAT(SUBSTRING(t, 3, 1), 2));
  END IF;
  RETURN NULL;
END;;
DELIMITER ;

INSERT INTO Rebuild33_colors (table_name, row_id, old_value, new_value)
  SELECT 'Chat_users', id, color, COALESCE(rebuild33_color(color), '#000000')
    FROM Chat_users WHERE NOT (CAST(color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');
INSERT INTO Rebuild33_colors (table_name, row_id, old_value, new_value)
  SELECT 'Bio', user_id, chat_color, IF(TRIM(chat_color) = '', NULL, rebuild33_color(chat_color))
    FROM Bio WHERE chat_color IS NOT NULL AND NOT (CAST(chat_color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');
INSERT INTO Rebuild33_colors (table_name, row_id, old_value, new_value)
  SELECT 'Seats', id, alias_color, COALESCE(rebuild33_color(alias_color), '#000000')
    FROM Seats WHERE NOT (CAST(alias_color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');

UPDATE Chat_users cu JOIN Rebuild33_colors c ON c.table_name = 'Chat_users' AND c.row_id = cu.id SET cu.color = c.new_value;
UPDATE Bio b JOIN Rebuild33_colors c ON c.table_name = 'Bio' AND c.row_id = b.user_id SET b.chat_color = c.new_value;
UPDATE Seats s JOIN Rebuild33_colors c ON c.table_name = 'Seats' AND c.row_id = s.id SET s.alias_color = c.new_value;

DROP FUNCTION `rebuild33_color`;
DROP TEMPORARY TABLE rebuild33_by_hand;

ALTER TABLE `Chat_users` ADD CONSTRAINT `chk_Chat_users_color` CHECK (CAST(`color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');
ALTER TABLE `Bio` ADD CONSTRAINT `chk_Bio_chat_color` CHECK (`chat_color` IS NULL OR CAST(`chat_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');
ALTER TABLE `Seats` ADD CONSTRAINT `chk_Seats_alias_color` CHECK (CAST(`alias_color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$');

SET @skip_triggers = NULL;
