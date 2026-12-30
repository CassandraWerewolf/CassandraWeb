-- Chat_former_places: the alias and color a removed chat place had, so its
-- old messages keep showing them.
--
-- A moderator's "Remove" on the chat setup page (chat_place_remove), and
-- taking a guest off the game's guest list (game_set_guests), delete the
-- member's place in Chat_users while their messages stay. The messages read
-- their author's alias from that place, so without it they fell back to the
-- real user name and BGG avatar, which told the room who had been behind the
-- alias (and named a hidden member). Now the place's alias and color are kept
-- here first (chat_place_delete), and the procedures that name a message's
-- author use them when the room has no live place for that seat or person.
--
-- Past removals weren't recorded, so their messages stay as they are.
--
-- Run once, after a backup, as root, before the code that uses it is
-- deployed. Safe for the code from before this change: nothing reads the new
-- table yet.
-- To undo: 2026-12-chat-former-places-rollback.sql

CREATE TABLE `Chat_former_places` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT COMMENT 'Row id',
  `room_id` int(5) unsigned NOT NULL COMMENT 'The room',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat whose place was removed; NULL for a person''s own place',
  `user_id` int(3) unsigned DEFAULT NULL COMMENT 'The person whose own place was removed; NULL for a seat''s place',
  `alias` varchar(50) DEFAULT NULL COMMENT 'The name the place posted under; NULL: the user name',
  `color` varchar(7) NOT NULL DEFAULT '#000000' COMMENT 'The color of the place''s name in the room (#rrggbb)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_former_places_room_seat` (`room_id`,`seat_id`),
  UNIQUE KEY `Chat_former_places_room_user` (`room_id`,`user_id`),
  KEY `fk_Chat_former_places_seat_id` (`seat_id`),
  KEY `fk_Chat_former_places_user_id` (`user_id`),
  CONSTRAINT `fk_Chat_former_places_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_former_places_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_former_places_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Chat_former_places_place` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  CONSTRAINT `chk_Chat_former_places_color` CHECK (CAST(`color` AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')
) ENGINE=InnoDB COMMENT='The alias and color of removed chat places, so their old messages keep them';
