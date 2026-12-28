-- Rollback of rebuild migration 33.
--
-- The colours go back to what they were (Rebuild33_colors), the checks go
-- first; Chat_rooms.monitor comes back with its 49 values; the `room` outbox
-- kind goes. Rows of that kind would no longer fit the column, so they are
-- deleted first (they only told open pages to reload; nothing is lost).
--
-- Run as root on the werewolf database, with the 5.5c procedures taken back
-- first (they write `room` events and no monitor column).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

ALTER TABLE `Chat_users` DROP CONSTRAINT `chk_Chat_users_color`;
ALTER TABLE `Bio` DROP CONSTRAINT `chk_Bio_chat_color`;
ALTER TABLE `Seats` DROP CONSTRAINT `chk_Seats_alias_color`;
UPDATE Chat_users cu JOIN Rebuild33_colors c ON c.table_name = 'Chat_users' AND c.row_id = cu.id SET cu.color = c.old_value;
UPDATE Bio b JOIN Rebuild33_colors c ON c.table_name = 'Bio' AND c.row_id = b.user_id SET b.chat_color = c.old_value;
UPDATE Seats s JOIN Rebuild33_colors c ON c.table_name = 'Seats' AND c.row_id = s.id SET s.alias_color = c.old_value;
DROP TABLE `Rebuild33_colors`;

ALTER TABLE `Chat_rooms` ADD COLUMN `monitor` int(1) NOT NULL DEFAULT '0' AFTER `created`;
UPDATE Chat_rooms r JOIN Rebuild33_room_monitor m ON m.room_id = r.id SET r.monitor = m.monitor;
DROP TABLE `Rebuild33_room_monitor`;

DELETE FROM Live_events WHERE kind = 'room';
ALTER TABLE `Live_events`
  MODIFY `kind` enum('message','edit','reaction','hide','read','thread_read','order','order_lock','game') NOT NULL
    COMMENT 'message: a new chat line (orders'' lines too); edit, reaction, hide: a line changed; read, thread_read: user_id''s read pointer; order, order_lock: a seat''s orders; game: a public game page changed';

SET @skip_triggers = NULL;
