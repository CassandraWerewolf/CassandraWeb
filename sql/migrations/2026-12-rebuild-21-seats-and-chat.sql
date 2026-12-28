-- Rebuild migration 21: seats, and the database side of the new chat
-- (Todd, 2026-12-23; plan sections "Chat built on seats" and "Live chat and
-- live updates", step 4.5c-2).
--
-- SEATS. Users are the people, Seats are the places in a game, Players are
-- who holds each seat.
--   Players -> Seats   the old Players table, renamed: one row per seat, with
--                      its role, side, alias, death and the rest. It gains its
--                      own id and loses user_id (who holds it is in Players).
--   Players (new)      one row per person per stretch in a seat: the first
--                      player (holder_number 1), then each replacement in
--                      order, with the replacement's day or night, number,
--                      time and the moderator's comment. A key keeps each
--                      row's game equal to its seat's game.
--   Replacements       retired: every replacement is now a Players row. Old
--                      replacements whose seat no longer exists (7 on the VM's
--                      data: 2006 games, no chat, no votes, invisible in every
--                      view) get no row; Todd decides about them.
--   Views              Players_all, Players_r, Players_result, Users_game_all,
--                      Users_result_side_count and Users_series_result are
--                      rewritten on the new tables with the same columns and
--                      rows, so the old functions and stats views built on
--                      them (Get_name, get_non_voters, ...) don't change.
--   Triggers           Players_ad (deleted a player's replacements) is dropped;
--                      Replacements_ai (handed a seat's votes and chat places
--                      to the replacement) stays on the retired table and never
--                      fires. The vote handover becomes procedure
--                      seat_handover (phase 5); chat needs none (places belong
--                      to seats).
--                      Games_bu and Games_bd use the new tables. Chat_rooms_bd
--                      deletes what hangs off messages first, then messages
--                      newest first.
--
-- CHAT ON SEATS.
--   Chat_users         a room place belongs to a seat or to a person (a
--                      moderator, or someone else the moderators added), never
--                      both. A seat's place goes with the seat: a replacement
--                      takes it over (alias, colour, limits, lock, read window)
--                      and the replaced player stops reading. Old places: a
--                      seat holder's becomes the seat's; when both the old and
--                      the new holder had one (the old copy mode), the newest
--                      holder's is kept. Chat_users.secret is no longer used
--                      (dropped at cutover).
--   Chat_messages      gain seat_id: the seat a line was posted from (NULL
--                      for moderators, others and Cassandra). user_id stays the
--                      person who typed it, never rewritten. Old lines: the
--                      seat their author held in the room's game (or its parent
--                      game, for a sub-thread); NULL when the author held two
--                      seats there.
--   Chat_reads         read pointers, per person and room: the newest
--                      main-flow message read; filled once from Chat_users'
--                      last_view (the newest message at or before it).
--
-- THE NEW CHAT.
--   Chat_messages gains:
--     client_id       a client-made id (unique per poster, compared byte for
--                     byte), so a resent message returns the first copy
--                     instead of posting twice
--     kind            message, order (a game order), notice (Cassandra) or
--                     broadcast (a moderator's post to every room). Cassandra's
--                     old posts (user 306) become notices; old game orders were
--                     stored as the player's own bold message and stay
--                     'message' (forward correctness: new orders get 'order').
--     reply_to_id     a quoted message, in the same room
--     thread_root_id  the message a thread reply belongs to; NULL in the
--                     room's main flow
--     edited_at, hidden_by, hidden_at
--     is_root, is_reply  stored flags (1 or NULL) that let the foreign keys
--                     refuse a thread inside a thread
--   The database itself refuses: a thread reply in another room or under a
--   reply (fk_Chat_messages_thread), a quote of a message in another room
--   (fk_Chat_messages_reply_to), half a hide (chk_Chat_messages_hidden).
--   Tested on MariaDB 12.3.4 (2026-12-23). Deleting a room's messages must go
--   newest first, since a later message may point at an earlier one.
--   New tables, each with foreign keys:
--     Chat_thread_reads   the threads you're in, and how far you've read each
--     Chat_message_edits  earlier versions of edited messages
--     Chat_reactions      one row per person, message and emoji (and the seat
--                         it was given from)
--     Chat_mentions       the seat or person a message mentions
--
-- The old PHP site can't run on this database any more (it names Players and
-- Replacements throughout): it lives on in ~/cassy-old on the dev VM, with a
-- copy of the data from just before this migration.
--
-- Kept for the rollback, dropped at cutover: Rebuild21_replacements (the old
-- Replacements table, renamed, with its trigger) and Rebuild21_chat_users (an
-- exact copy of Chat_users before this migration).
--
-- Rollback: 2026-12-rebuild-21-seats-and-chat-rollback.sql. Run as root, with
-- the site stopped, after migration 20.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;

-- 1. Note what's there, to check afterwards; keep an exact copy of
--    Chat_users, reshaped below, for the rollback.
CREATE TEMPORARY TABLE counts_before AS
  SELECT (SELECT COUNT(*) FROM Players) AS seats,
         (SELECT COUNT(*) FROM Replacements) AS replacements,
         (SELECT COUNT(*) FROM Replacements r
           WHERE NOT EXISTS (SELECT 1 FROM Players p WHERE p.game_id = r.game_id AND p.user_id = r.user_id)) AS replacements_without_seat,
         (SELECT COUNT(*) FROM Chat_messages) AS messages,
         (SELECT COUNT(*) FROM Chat_messages WHERE user_id = 306) AS notices,
         (SELECT COUNT(*) FROM Chat_users) AS places;

CREATE TABLE `Rebuild21_chat_users` LIKE `Chat_users`;
INSERT INTO `Rebuild21_chat_users` SELECT * FROM `Chat_users`;
ALTER TABLE `Rebuild21_chat_users` COMMENT = 'Copy of Chat_users before rebuild migration 21, for its rollback; drop at cutover';

-- 2. Seats: the old Players table, renamed, with its own id. Its keys and
--    foreign keys take the new name (constraint names are per database, and
--    the new Players table needs its own).
DROP TRIGGER IF EXISTS `Players_ad`;
RENAME TABLE `Players` TO `Seats`;
ALTER TABLE `Seats`
  DROP FOREIGN KEY `fk_Players_automod_promoted_id`,
  DROP FOREIGN KEY `fk_Players_automod_role_id`,
  DROP FOREIGN KEY `fk_Players_game_id`,
  DROP FOREIGN KEY `fk_Players_loc_id`,
  DROP FOREIGN KEY `fk_Players_modchat_id`,
  DROP FOREIGN KEY `fk_Players_role_id`,
  DROP FOREIGN KEY `fk_Players_user_id`,
  ADD COLUMN `id` int(10) unsigned NOT NULL DEFAULT 0 FIRST;
-- Seat ids in game order; update_time keeps its value (it updates itself).
UPDATE `Seats` s
  JOIN (SELECT game_id, user_id, ROW_NUMBER() OVER (ORDER BY game_id, user_id) AS n FROM `Seats`) x
    ON x.game_id = s.game_id AND x.user_id = s.user_id
   SET s.id = x.n, s.update_time = s.update_time;
ALTER TABLE `Seats`
  DROP PRIMARY KEY,
  ADD PRIMARY KEY (`id`),
  MODIFY `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  ADD UNIQUE KEY `Seats_id_game` (`id`, `game_id`),
  RENAME INDEX `fk_Players_automod_promoted_id` TO `fk_Seats_automod_promoted_id`,
  RENAME INDEX `fk_Players_automod_role_id` TO `fk_Seats_automod_role_id`,
  RENAME INDEX `fk_Players_modchat_id` TO `fk_Seats_modchat_id`,
  RENAME INDEX `fk_Players_role_id` TO `fk_Seats_role_id`,
  ADD CONSTRAINT `fk_Seats_automod_promoted_id` FOREIGN KEY (`automod_promoted_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Seats_automod_role_id` FOREIGN KEY (`automod_role_id`) REFERENCES `AM_roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Seats_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Seats_loc_id` FOREIGN KEY (`loc_id`) REFERENCES `Locations` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Seats_modchat_id` FOREIGN KEY (`modchat_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Seats_role_id` FOREIGN KEY (`role_id`) REFERENCES `Roles` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  COMMENT = 'The places in a game (rebuild migration 21; was Players). Who holds each: Players';

-- 3. Players: who holds each seat, in order. The original player is holder 1;
--    replacements follow in the order they were made (Replacements.id).
CREATE TABLE `Players` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `seat_id` int(10) unsigned NOT NULL,
  `game_id` int(10) unsigned NOT NULL COMMENT 'The seat''s game (fk_Players_seat keeps them equal)',
  `user_id` int(10) unsigned NOT NULL,
  `holder_number` tinyint(3) unsigned NOT NULL COMMENT '1: who signed up for the seat; 2 and on: the replacements, in order',
  `period` enum('Day','Night') DEFAULT NULL COMMENT 'For a replacement: the day or night they took the seat',
  `number` int(11) DEFAULT NULL COMMENT 'For a replacement: the number of that day or night',
  `started_at` datetime(6) DEFAULT NULL COMMENT 'For a replacement: when they took the seat (not recorded for old ones)',
  `comment` mediumtext DEFAULT NULL COMMENT 'For a replacement: the moderator''s note',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Players_seat_holder` (`seat_id`,`holder_number`),
  KEY `Players_game_user` (`game_id`,`user_id`),
  KEY `fk_Players_seat` (`seat_id`,`game_id`),
  KEY `fk_Players_user_id` (`user_id`),
  CONSTRAINT `fk_Players_seat` FOREIGN KEY (`seat_id`, `game_id`) REFERENCES `Seats` (`id`, `game_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Players_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Who holds each seat (rebuild migration 21): the first player, then each replacement in order';

INSERT INTO `Players` (seat_id, game_id, user_id, holder_number, period, number, started_at, comment)
SELECT x.seat_id, x.game_id, x.user_id, x.holder_number, x.period, x.number, x.started_at, x.comment
  FROM (SELECT s.id AS seat_id, s.game_id, s.user_id, 1 AS holder_number,
               NULL AS period, NULL AS number, NULL AS started_at, NULL AS comment
          FROM `Seats` s
        UNION ALL
        SELECT s.id, s.game_id, r.replace_id,
               1 + ROW_NUMBER() OVER (PARTITION BY r.game_id, r.user_id ORDER BY r.id),
               r.period, r.number, r.replaced_at, r.rep_comment
          FROM `Replacements` r
          JOIN `Seats` s ON s.game_id = r.game_id AND s.user_id = r.user_id) x
 ORDER BY x.seat_id, x.holder_number;

ALTER TABLE `Seats` DROP COLUMN `user_id`;
-- Replacements is kept as it is, under another name, for the rollback; its
-- trigger goes with it and never fires (nothing writes to the kept copy).
RENAME TABLE `Replacements` TO `Rebuild21_replacements`;
ALTER TABLE `Rebuild21_replacements` COMMENT = 'Replacements before rebuild migration 21, kept for its rollback; drop at cutover';

-- 4. The views on seats, rewritten on the new tables: same columns, same rows.
CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_all` AS
SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id,
       CASE WHEN EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number) THEN 'replaced'
            WHEN p.holder_number = 1 THEN 'player'
            ELSE 'replacement' END AS type,
       f.user_id AS original_id, s.player_alias AS player_alias, s.alias_color AS alias_color
  FROM Players p
  JOIN Seats s ON s.id = p.seat_id
  JOIN Players f ON f.seat_id = p.seat_id AND f.holder_number = 1
 ORDER BY game_id, user_id;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_r` AS
SELECT DISTINCT p.game_id AS game_id, p.user_id AS user_id, s.death_phase AS death_phase,
       s.death_day AS death_day, s.player_alias AS player_alias
  FROM Players p
  JOIN Seats s ON s.id = p.seat_id
 WHERE NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
 ORDER BY game_id, user_id;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Players_result` AS
SELECT g.id AS game_id, pa.user_id AS user_id, pa.original_id AS original_id,
       CASE WHEN s.result_override IS NOT NULL THEN s.result_override
            WHEN g.winner = '' OR s.side = '' OR s.side IS NULL THEN 'Unknown'
            WHEN g.winner = 'Other' THEN 'Other'
            WHEN g.winner = s.side THEN 'Won'
            ELSE 'Lost' END AS result
  FROM Games g
  JOIN Players_all pa ON pa.game_id = g.id
  JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1
  JOIN Seats s ON s.id = f.seat_id
  JOIN Users u ON u.id = pa.user_id
 WHERE g.number IS NOT NULL AND g.number <> 0
 ORDER BY g.id, pa.user_id;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_game_all` AS
SELECT p.game_id AS game_id, p.user_id AS user_id, IF(p.holder_number = 1, 'player', 'replacement') AS type
  FROM Players p
UNION
SELECT m.game_id, m.user_id, 'moderator' FROM Moderators m
ORDER BY game_id, user_id;

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_result_side_count` AS
(SELECT pr.user_id AS user_id, pr.result AS result, s.side AS side, COUNT(0) AS count
   FROM Players_result pr
   JOIN Players f ON f.game_id = pr.game_id AND f.user_id = pr.original_id AND f.holder_number = 1
   JOIN Seats s ON s.id = f.seat_id
  WHERE pr.result <> 'Unknown'
  GROUP BY pr.result, s.side, pr.user_id)
UNION
(SELECT pr.user_id, 'Total', s.side, COUNT(0)
   FROM Players_result pr
   JOIN Players f ON f.game_id = pr.game_id AND f.user_id = pr.original_id AND f.holder_number = 1
   JOIN Seats s ON s.id = f.seat_id
  WHERE pr.result <> 'Unknown' AND (pr.result = 'Won' OR pr.result = 'Lost')
  GROUP BY s.side, pr.user_id)
ORDER BY user_id, side, result = 'Unknown', result = 'Other', result = 'Lost', result = 'Won';

CREATE OR REPLACE ALGORITHM=UNDEFINED DEFINER=`dbuser`@`%` SQL SECURITY DEFINER VIEW `Users_series_result` AS
SELECT g.series_id AS series_id, pa.user_id AS user_id, s.side AS side, g.winner AS winner
  FROM Players_all pa
  JOIN Games g ON g.id = pa.game_id
  JOIN Players f ON f.game_id = pa.game_id AND f.user_id = pa.original_id AND f.holder_number = 1
  JOIN Seats s ON s.id = f.seat_id
 WHERE g.series_id IS NOT NULL AND g.status = 'Finished';

-- 5. The game triggers, on the new tables. Games_bd clears the seats' mod
--    chat links, deletes the chat rooms (whose places and lines point at
--    seats), then the players and the seats.
DELIMITER //
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bu` BEFORE UPDATE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
declare done bool default false;
declare room int(4);
declare cur cursor for select id from Chat_rooms where game_id = new.id;
declare continue handler for sqlstate '02000' set done = true;
if(new.status = 'In Progress' and old.status = 'Sign-up') then
    if(old.number is null) then
        set new.number = (select max(number)+1 from Games);
	end if;
    set new.start_date = (select CURRENT_TIMESTAMP);
elseif(new.status = 'Finished' and old.status = 'In Progress') then
    set new.end_date = (select CURRENT_TIMESTAMP);
end if;

if(new.phase = 'day' and old.phase = 'night' and new.dawn_chat_reset = 'Yes') then
    open cur;
    room_loop: loop
        fetch cur into room;
        if done then leave room_loop; end if;
        Update Chat_rooms set remaining_post = max_post, `lock`='Off' WHERE id = room and `lock` <> 'Secure';
		Update Chat_users set remaining_post = max_post, `lock`='Off' WHERE room_id = room and `lock` <> 'Secure';
	end loop room_loop;
	close cur;
end if;
if(new.phase = 'day' and old.phase = 'night') then
        Update Seats set ga_lock = NULL WHERE game_id = new.id;
end if;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Games_bd` BEFORE DELETE ON `Games` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Moderators where game_id = old.id;
       update Post_collect_slots set game_id = NULL, last_dumped = NULL where game_id = old.id;
       delete from Votes where game_id = old.id;
       delete from Tally where game_id = old.id;
       delete from Posts where game_id = old.id;
       update Seats set modchat_id = NULL where game_id = old.id;
       delete from Chat_rooms where game_id = old.id;
       delete from Players where game_id = old.id;
       delete from Seats where game_id = old.id;
end;
  END IF;
END
//
CREATE OR REPLACE DEFINER=`dbuser`@`%` TRIGGER `Chat_rooms_bd` BEFORE DELETE ON `Chat_rooms` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
begin
       delete from Chat_thread_reads where room_id = old.id;
       delete x from Chat_message_edits x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete x from Chat_reactions x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete x from Chat_mentions x join Chat_messages m on m.id = x.message_id where m.room_id = old.id;
       delete from Chat_reads where room_id = old.id;
       delete from Chat_users where room_id = old.id;
       delete from Chat_messages where room_id = old.id order by id desc;
end;
  END IF;
END
//
DELIMITER ;

-- 6. Which seat a person sat in, per room: a seat of the room's game, else of
--    its parent game (a sub-thread's rooms hold the main game's players).
--    NULL when that's two seats. Cassandra holds no seat.
CREATE TABLE `mig21_seat_candidates` (KEY (`room_id`, `user_id`)) ENGINE=InnoDB AS
SELECT r.id AS room_id, p.user_id, p.seat_id, 1 AS own_game
  FROM Chat_rooms r
  JOIN Players p ON p.game_id = r.game_id
UNION ALL
SELECT r.id, p.user_id, p.seat_id, 0
  FROM Chat_rooms r
  JOIN Games g ON g.id = r.game_id
  JOIN Players p ON p.game_id = g.parent_game_id;

CREATE TABLE `mig21_room_seat` (PRIMARY KEY (`room_id`, `user_id`)) ENGINE=InnoDB AS
SELECT c.room_id, c.user_id, IF(COUNT(DISTINCT c.seat_id) = 1, MIN(c.seat_id), NULL) AS seat_id
  FROM mig21_seat_candidates c
  JOIN (SELECT room_id, user_id, MAX(own_game) AS best FROM mig21_seat_candidates GROUP BY room_id, user_id) b
    ON b.room_id = c.room_id AND b.user_id = c.user_id
 WHERE c.own_game = b.best AND c.user_id <> 306
 GROUP BY c.room_id, c.user_id;

-- 7. Chat_messages: the new columns and keys, the seat of old lines, then the
--    foreign keys (each checks every row).
ALTER TABLE Chat_messages
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat it was posted from; NULL from a moderator, someone else or Cassandra' AFTER `user_id`,
  ADD COLUMN `client_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'Made by the app; a resend with the same id returns the first copy' AFTER `seat_id`,
  ADD COLUMN `kind` enum('message','order','notice','broadcast') NOT NULL DEFAULT 'message' AFTER `client_id`,
  ADD COLUMN `reply_to_id` int(10) unsigned DEFAULT NULL COMMENT 'A quoted message in the same room' AFTER `post_time`,
  ADD COLUMN `thread_root_id` int(10) unsigned DEFAULT NULL COMMENT 'The thread this reply belongs to; NULL in the main flow' AFTER `reply_to_id`,
  ADD COLUMN `edited_at` datetime DEFAULT NULL AFTER `thread_root_id`,
  ADD COLUMN `hidden_by` int(10) unsigned DEFAULT NULL COMMENT 'The moderator who hid it' AFTER `edited_at`,
  ADD COLUMN `hidden_at` datetime DEFAULT NULL AFTER `hidden_by`,
  ADD COLUMN `is_root` tinyint(3) unsigned GENERATED ALWAYS AS (if(`thread_root_id` is null,1,NULL)) STORED COMMENT '1 in the main flow (for fk_Chat_messages_thread)',
  ADD COLUMN `is_reply` tinyint(3) unsigned GENERATED ALWAYS AS (if(`thread_root_id` is null,NULL,1)) STORED COMMENT '1 for a thread reply (for fk_Chat_messages_thread)',
  ADD UNIQUE KEY `Chat_messages_client_id` (`user_id`,`client_id`),
  ADD UNIQUE KEY `Chat_messages_id_room_root` (`id`,`room_id`,`is_root`),
  ADD KEY `Chat_messages_flow` (`room_id`,`thread_root_id`,`id`),
  ADD KEY `fk_Chat_messages_seat_id` (`seat_id`),
  ADD KEY `fk_Chat_messages_thread` (`thread_root_id`,`room_id`,`is_reply`),
  ADD KEY `fk_Chat_messages_reply_to` (`reply_to_id`,`room_id`),
  ADD KEY `fk_Chat_messages_hidden_by` (`hidden_by`),
  ADD CONSTRAINT `chk_Chat_messages_hidden` CHECK ((`hidden_by` is null) = (`hidden_at` is null));

UPDATE Chat_messages SET kind = 'notice' WHERE user_id = 306;
UPDATE Chat_messages m
  JOIN mig21_room_seat rs ON rs.room_id = m.room_id AND rs.user_id = m.user_id
   SET m.seat_id = rs.seat_id
 WHERE rs.seat_id IS NOT NULL;

ALTER TABLE Chat_messages
  ADD CONSTRAINT `fk_Chat_messages_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_thread` FOREIGN KEY (`thread_root_id`, `room_id`, `is_reply`) REFERENCES `Chat_messages` (`id`, `room_id`, `is_root`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_reply_to` FOREIGN KEY (`reply_to_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_hidden_by` FOREIGN KEY (`hidden_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

-- 8. Chat_users: a place belongs to a seat or to a person. Holders' places
--    become their seat's; of several places of one seat in a room, the newest
--    holder's is kept.
ALTER TABLE Chat_users
  DROP PRIMARY KEY,
  ADD COLUMN `id` int(10) unsigned NOT NULL AUTO_INCREMENT FIRST,
  ADD PRIMARY KEY (`id`),
  ADD COLUMN `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat this place belongs to (whoever holds it); NULL for a person''s own place' AFTER `room_id`,
  MODIFY `user_id` int(3) unsigned DEFAULT NULL COMMENT 'The person this place belongs to; NULL for a seat''s place',
  ADD KEY `fk_Chat_users_user_id` (`user_id`);

UPDATE Chat_users cu
  JOIN mig21_room_seat rs ON rs.room_id = cu.room_id AND rs.user_id = cu.user_id
   SET cu.seat_id = rs.seat_id
 WHERE rs.seat_id IS NOT NULL;

CREATE TABLE `mig21_place_rank` (PRIMARY KEY (`id`)) ENGINE=InnoDB AS
SELECT cu.id, ROW_NUMBER() OVER (PARTITION BY cu.room_id, cu.seat_id ORDER BY h.holder_number DESC, cu.id DESC) AS rn
  FROM Chat_users cu
  JOIN (SELECT seat_id, user_id, MAX(holder_number) AS holder_number FROM Players GROUP BY seat_id, user_id) h
    ON h.seat_id = cu.seat_id AND h.user_id = cu.user_id
 WHERE cu.seat_id IS NOT NULL;
DELETE cu FROM Chat_users cu JOIN mig21_place_rank k ON k.id = cu.id WHERE k.rn > 1;
UPDATE Chat_users SET user_id = NULL WHERE seat_id IS NOT NULL;

ALTER TABLE Chat_users
  ADD UNIQUE KEY `Chat_users_room_seat` (`room_id`,`seat_id`),
  ADD UNIQUE KEY `Chat_users_room_user` (`room_id`,`user_id`),
  ADD KEY `fk_Chat_users_seat_id` (`seat_id`),
  ADD CONSTRAINT `chk_Chat_users_place` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  ADD CONSTRAINT `fk_Chat_users_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  COMMENT = 'Chat room places: a seat''s (whoever holds it) or a person''s; rebuild migration 21';

-- 9. Read pointers, per person: from each old place's last_view.
CREATE TABLE `Chat_reads` (
  `user_id` int(10) unsigned NOT NULL,
  `room_id` int(10) unsigned NOT NULL,
  `last_read_id` int(10) unsigned NOT NULL COMMENT 'The newest main-flow message read',
  PRIMARY KEY (`user_id`,`room_id`),
  KEY `fk_Chat_reads_last_read_id` (`last_read_id`,`room_id`),
  CONSTRAINT `fk_Chat_reads_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reads_last_read_id` FOREIGN KEY (`last_read_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='How far each person has read each chat room (rebuild migration 21); no row: nothing yet';

INSERT INTO Chat_reads (user_id, room_id, last_read_id)
SELECT x.user_id, x.room_id, x.last_read_id
  FROM (SELECT o.user_id, o.room_id,
               (SELECT MAX(m.id) FROM Chat_messages m WHERE m.room_id = o.room_id AND m.post_time <= o.last_view) AS last_read_id
          FROM Rebuild21_chat_users o) x
 WHERE x.last_read_id IS NOT NULL;

-- 10. The new chat tables.
CREATE TABLE `Chat_thread_reads` (
  `user_id` int(10) unsigned NOT NULL,
  `root_id` int(10) unsigned NOT NULL COMMENT 'The message that starts the thread',
  `room_id` int(10) unsigned NOT NULL,
  `is_root` tinyint(3) unsigned GENERATED ALWAYS AS (1) STORED COMMENT 'For the key to the root (it must be in the main flow)',
  `last_read_id` int(10) unsigned DEFAULT NULL COMMENT 'The newest reply read; NULL: none',
  `joined_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`user_id`,`root_id`),
  KEY `fk_Chat_thread_reads_root` (`root_id`,`room_id`,`is_root`),
  KEY `fk_Chat_thread_reads_last_read_id` (`last_read_id`,`room_id`),
  CONSTRAINT `fk_Chat_thread_reads_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_thread_reads_root` FOREIGN KEY (`root_id`, `room_id`, `is_root`) REFERENCES `Chat_messages` (`id`, `room_id`, `is_root`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_thread_reads_last_read_id` FOREIGN KEY (`last_read_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='The chat threads each user is in, and how far they have read; rebuild migration 21';

CREATE TABLE `Chat_message_edits` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `message_id` int(10) unsigned NOT NULL,
  `message` mediumtext NOT NULL COMMENT 'The text before this edit',
  `replaced_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `fk_Chat_message_edits_message_id` (`message_id`,`id`),
  CONSTRAINT `fk_Chat_message_edits_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Earlier versions of edited chat messages; rebuild migration 21';

CREATE TABLE `Chat_reactions` (
  `message_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL COMMENT 'Who reacted',
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'The seat they reacted from (shown under the room''s name for it); NULL from a moderator or someone else',
  `emoji` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'Compared byte for byte: emoji that a collation would call equal stay apart',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`message_id`,`user_id`,`emoji`),
  KEY `fk_Chat_reactions_user_id` (`user_id`),
  KEY `fk_Chat_reactions_seat_id` (`seat_id`),
  CONSTRAINT `fk_Chat_reactions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reactions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reactions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Emoji reactions to chat messages; rebuild migration 21';

CREATE TABLE `Chat_mentions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `message_id` int(10) unsigned NOT NULL,
  `seat_id` int(10) unsigned DEFAULT NULL COMMENT 'A mentioned seat: whoever holds it is told',
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'A mentioned person (a moderator or someone else in the room)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Chat_mentions_seat` (`message_id`,`seat_id`),
  UNIQUE KEY `Chat_mentions_user` (`message_id`,`user_id`),
  KEY `fk_Chat_mentions_seat_id` (`seat_id`),
  KEY `fk_Chat_mentions_user_id` (`user_id`),
  CONSTRAINT `chk_Chat_mentions_one` CHECK ((`seat_id` is null) <> (`user_id` is null)),
  CONSTRAINT `fk_Chat_mentions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_mentions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_mentions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='The seat or person each chat message mentions; rebuild migration 21';

-- 11. Check, and tidy up.
SELECT b.seats AS `seats before`, (SELECT COUNT(*) FROM Seats) AS `after (want the same)`,
       b.seats + b.replacements - b.replacements_without_seat AS `players wanted`, (SELECT COUNT(*) FROM Players) AS `players`,
       b.replacements_without_seat AS `replacements without a seat (left out)`,
       b.messages AS `messages before`, (SELECT COUNT(*) FROM Chat_messages) AS `after (want the same)`,
       b.notices AS `Cassandra's messages`, (SELECT COUNT(*) FROM Chat_messages WHERE kind = 'notice') AS `notices (want the same)`,
       (SELECT COUNT(*) FROM Chat_messages WHERE seat_id IS NOT NULL) AS `messages from a seat`,
       b.places AS `places before`,
       (SELECT COUNT(*) FROM Chat_users WHERE seat_id IS NOT NULL) AS `seat places`,
       (SELECT COUNT(*) FROM Chat_users WHERE user_id IS NOT NULL) AS `person places`,
       b.places - (SELECT COUNT(*) FROM Chat_users) AS `places merged into their seat's`,
       (SELECT COUNT(*) FROM Chat_reads) AS `read pointers`
  FROM counts_before b;
DROP TABLE `mig21_place_rank`, `mig21_room_seat`, `mig21_seat_candidates`;
DROP TEMPORARY TABLE counts_before;
-- Fresh statistics for the reshaped tables: until the next automatic update the
-- optimizer would plan with the guesses it made while they were being filled.
ANALYZE TABLE `Seats`, `Players`, `Chat_users`, `Chat_messages`, `Chat_reads`;
