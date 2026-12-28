-- Rebuild migration 24: the live layer's outbox and its account (step 4.7;
-- plan "Live chat and live updates").
--
-- Live_events: every change a live page shows (a chat message, an edit, a
-- reaction, hiding, your read pointers, a game order, a game note) writes one
-- row here in the same transaction as the change, so an event can't be lost
-- between "saved" and "announced". The API reads the rows after the last id
-- it has seen (procedure live_events_after) and fetches what each viewer may
-- see as that viewer. Rows hold only ids, never text, names or secrets. They
-- are kept a day (live_events_trim) for streams that reconnect.
--
-- The foreign keys cascade: an event is never a reason to refuse deleting a
-- game, a room or a message (game_delete); the event just goes with it.
--
-- cassy_live: the account of the API's live loop. It may run only
-- live_events_after, which lists every room's activity unfiltered, so no
-- request's account can (Todd, 2026-12-23). Created locked with no password,
-- like the others (migration 19): set one with
--   ALTER USER cassy_live@'%' IDENTIFIED BY '…' ACCOUNT UNLOCK;
-- and the procedure deploy (npm run db:procedures) grants it EXECUTE.
--
-- Run as root on the werewolf database after migration 23. Rollback:
-- 2026-12-rebuild-24-live-events-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- 1. Before: neither may exist yet (a second run stops here).
DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Live_events')
     OR EXISTS (SELECT 1 FROM mysql.user WHERE User = 'cassy_live') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Live_events or cassy_live already exists: migration 24 has run already.';
  END IF;
END //
DELIMITER ;

-- 2. The outbox.
CREATE TABLE `Live_events` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `kind` enum('message','edit','reaction','hide','read','thread_read','order','order_lock','game') NOT NULL
    COMMENT 'message: a new chat line (orders'' lines too); edit, reaction, hide: a line changed; read, thread_read: user_id''s read pointer; order, order_lock: a seat''s orders; game: a public game page changed',
  `game_id` int unsigned DEFAULT NULL,
  `room_id` int unsigned DEFAULT NULL,
  `root_id` int unsigned DEFAULT NULL COMMENT 'The thread''s first message, for a line in a thread',
  `message_id` int unsigned DEFAULT NULL,
  `order_id` int unsigned DEFAULT NULL,
  `seat_id` int unsigned DEFAULT NULL,
  `user_id` int unsigned DEFAULT NULL COMMENT 'Whose read pointer (read, thread_read); NULL otherwise',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3),
  PRIMARY KEY (`id`),
  KEY `created_at` (`created_at`),
  KEY `fk_Live_events_game_id` (`game_id`),
  KEY `fk_Live_events_room_id` (`room_id`),
  KEY `fk_Live_events_root_id` (`root_id`),
  KEY `fk_Live_events_message_id` (`message_id`),
  KEY `fk_Live_events_order_id` (`order_id`),
  KEY `fk_Live_events_seat_id` (`seat_id`),
  KEY `fk_Live_events_user_id` (`user_id`),
  CONSTRAINT `fk_Live_events_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_room_id` FOREIGN KEY (`room_id`) REFERENCES `Chat_rooms` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_root_id` FOREIGN KEY (`root_id`) REFERENCES `Chat_messages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_order_id` FOREIGN KEY (`order_id`) REFERENCES `Game_orders` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_Live_events_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='The live layer''s outbox: ids only, kept a day; rebuild migration 24';

-- 3. The live loop's account: no rights of its own, locked until Todd sets a password.
CREATE USER `cassy_live`@`%` IDENTIFIED VIA mysql_native_password USING 'invalid'
  WITH MAX_USER_CONNECTIONS 40 MAX_STATEMENT_TIME 10 ACCOUNT LOCK;

-- 4. After.
SHOW CREATE TABLE `Live_events`;
-- Its limits and lock (from mysql.global_priv: mysql.user has no lock column; no hashes shown).
SELECT User, Host, JSON_VALUE(Priv, '$.max_user_connections') AS max_user_connections,
       JSON_VALUE(Priv, '$.max_statement_time') AS max_statement_time,
       JSON_VALUE(Priv, '$.account_locked') AS account_locked
  FROM mysql.global_priv WHERE User = 'cassy_live';
