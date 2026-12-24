-- Rebuild migration 21: the database side of the new chat (Todd, 2026-12-23;
-- plan section "Live chat and live updates", step 4.5c-2).
--
--   Chat_messages gains:
--     client_id       a client-made id (unique per poster, compared byte for
--                     byte), so a resent
--                     message returns the first copy instead of posting twice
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
--
--   Chat_users.last_read_id  a read pointer (the newest main-flow message
--     you've read in the room) instead of a time; filled once from last_view
--     (the newest message posted at or before it). last_view stays until
--     cutover: the old site still uses it.
--
--   New tables, each with foreign keys:
--     Chat_thread_reads   the threads you're in, and how far you've read each
--     Chat_message_edits  earlier versions of edited messages
--     Chat_reactions      one row per person, message and emoji
--     Chat_mentions       who a message mentions
--
-- The old site keeps working: it names its columns on every insert, and the
-- new columns have defaults.
--
-- Rollback: 2026-12-rebuild-21-chat-features-rollback.sql. Run as root, with
-- the site stopped, after migration 20.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';
SET SESSION foreign_key_checks = 1;

-- 1. Note what's there, to check afterwards.
CREATE TEMPORARY TABLE chat_counts_before AS
  SELECT (SELECT COUNT(*) FROM Chat_messages) AS messages,
         (SELECT COUNT(*) FROM Chat_messages WHERE user_id = 306) AS notices,
         (SELECT COUNT(*) FROM Chat_users) AS members;

-- 2. Chat_messages: the new columns and keys.
ALTER TABLE Chat_messages
  ADD COLUMN `client_id` varchar(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT NULL COMMENT 'Made by the app; a resend with the same id returns the first copy' AFTER `user_id`,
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
  ADD KEY `fk_Chat_messages_thread` (`thread_root_id`,`room_id`,`is_reply`),
  ADD KEY `fk_Chat_messages_reply_to` (`reply_to_id`,`room_id`),
  ADD KEY `fk_Chat_messages_hidden_by` (`hidden_by`),
  ADD CONSTRAINT `chk_Chat_messages_hidden` CHECK ((`hidden_by` is null) = (`hidden_at` is null));

ALTER TABLE Chat_messages
  ADD CONSTRAINT `fk_Chat_messages_thread` FOREIGN KEY (`thread_root_id`, `room_id`, `is_reply`) REFERENCES `Chat_messages` (`id`, `room_id`, `is_root`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_reply_to` FOREIGN KEY (`reply_to_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT `fk_Chat_messages_hidden_by` FOREIGN KEY (`hidden_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

UPDATE Chat_messages SET kind = 'notice' WHERE user_id = 306;

-- 3. Chat_users: the read pointer, filled from last_view.
ALTER TABLE Chat_users
  ADD COLUMN `last_read_id` int(10) unsigned DEFAULT NULL COMMENT 'The newest main-flow message read; NULL: none' AFTER `last_view`,
  ADD KEY `fk_Chat_users_last_read_id` (`last_read_id`,`room_id`),
  ADD CONSTRAINT `fk_Chat_users_last_read_id` FOREIGN KEY (`last_read_id`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT;

UPDATE Chat_users cu
   SET cu.last_read_id = (SELECT MAX(m.id) FROM Chat_messages m
                           WHERE m.room_id = cu.room_id AND m.post_time <= cu.last_view);

-- 4. The new tables.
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
  `user_id` int(10) unsigned NOT NULL,
  `emoji` varchar(32) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL COMMENT 'Compared byte for byte: emoji that a collation would call equal stay apart',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`message_id`,`user_id`,`emoji`),
  KEY `fk_Chat_reactions_user_id` (`user_id`),
  CONSTRAINT `fk_Chat_reactions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_reactions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Emoji reactions to chat messages; rebuild migration 21';

CREATE TABLE `Chat_mentions` (
  `message_id` int(10) unsigned NOT NULL,
  `user_id` int(10) unsigned NOT NULL,
  PRIMARY KEY (`message_id`,`user_id`),
  KEY `fk_Chat_mentions_user_id` (`user_id`),
  CONSTRAINT `fk_Chat_mentions_message_id` FOREIGN KEY (`message_id`) REFERENCES `Chat_messages` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Chat_mentions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Who each chat message mentions; rebuild migration 21';

-- 5. Check.
SELECT b.messages AS `messages before`, (SELECT COUNT(*) FROM Chat_messages) AS `after (want the same)`,
       b.notices AS `Cassandra's messages`, (SELECT COUNT(*) FROM Chat_messages WHERE kind = 'notice') AS `notices (want the same)`,
       b.members AS `members before`, (SELECT COUNT(*) FROM Chat_users) AS `after (want the same)`,
       (SELECT COUNT(*) FROM Chat_users WHERE last_read_id IS NOT NULL) AS `members with a read pointer`
  FROM chat_counts_before b;
DROP TEMPORARY TABLE chat_counts_before;
