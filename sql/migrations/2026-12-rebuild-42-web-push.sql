-- Rebuild migration 42: Web Push notifications, parts A and B (phase 6;
-- plan "Web Push notifications", Todd approved 2026-12-25).
--
--   Push_subscriptions  each device's subscription (its push service address
--                       and keys) and its own kind switches
--   Push_settings       the switches a new device starts with (your last choices)
--   Push_game_mutes     games muted on every device
--   Push_room_state     one new-messages notification per room until it is read
--   Push_reminders      the dusk and dawn reminders sent (once per player,
--                       game, day and phase)
--   Job_cursors         the jobs service's place in Live_events (the push
--                       sender's, so a restart neither repeats nor skips)
--
-- Run as root on the werewolf database after migration 41.
-- Rollback: 2026-12-rebuild-42-web-push-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `Push_subscriptions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(3) unsigned NOT NULL,
  `endpoint` varchar(1000) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s address at its push service: works like a password, never logged or sent to a browser',
  `p256dh` varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s public key (base64url, 65 bytes)',
  `auth` varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'The browser''s auth secret (base64url, 16 bytes)',
  `app` enum('desktop','mobile') NOT NULL COMMENT 'The site or the mobile app: where a click opens',
  `label` varchar(100) DEFAULT NULL COMMENT 'The browser''s own name for the device list ("Chrome on Mac")',
  `messages` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: new messages in your rooms',
  `mentions_threads` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: mentions and replies in your threads',
  `dusk` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: dusk in an hour',
  `dawn` tinyint(1) NOT NULL DEFAULT 1 COMMENT 'Kind switch: dawn in an hour',
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  `last_ok_at` datetime DEFAULT NULL COMMENT 'The last notification the push service took',
  `failures` tinyint(3) unsigned NOT NULL DEFAULT 0 COMMENT 'Failed sends in a row; deleted at 5',
  `test_wanted` tinyint(1) NOT NULL DEFAULT 0 COMMENT '1: the jobs service sends a test notification next',
  `test_asked_at` datetime DEFAULT NULL COMMENT 'The last test asked for (one a minute)',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Push_subscriptions_endpoint` (`endpoint`),
  KEY `fk_Push_subscriptions_user_id` (`user_id`),
  CONSTRAINT `fk_Push_subscriptions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: each device''s subscription and its kind switches (rebuild migration 42)';

CREATE TABLE `Push_settings` (
  `user_id` int(3) unsigned NOT NULL,
  `messages` tinyint(1) NOT NULL DEFAULT 1,
  `mentions_threads` tinyint(1) NOT NULL DEFAULT 1,
  `dusk` tinyint(1) NOT NULL DEFAULT 1,
  `dawn` tinyint(1) NOT NULL DEFAULT 1,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_Push_settings_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: the kind switches a new device starts with (your last choices; rebuild migration 42)';

CREATE TABLE `Push_game_mutes` (
  `user_id` int(3) unsigned NOT NULL,
  `game_id` int(4) unsigned NOT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`user_id`,`game_id`),
  KEY `fk_Push_game_mutes_game_id` (`game_id`),
  CONSTRAINT `fk_Push_game_mutes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_game_mutes_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: games muted on every device (rebuild migration 42)';

CREATE TABLE `Push_room_state` (
  `user_id` int(3) unsigned NOT NULL,
  `room_id` int(5) unsigned NOT NULL,
  `notified_up_to` int(11) unsigned NOT NULL COMMENT 'The newest main-flow message we told them about; nothing more until they have read past it',
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`,`room_id`),
  KEY `fk_Push_room_state_message` (`notified_up_to`,`room_id`),
  CONSTRAINT `fk_Push_room_state_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_room_state_message` FOREIGN KEY (`notified_up_to`, `room_id`) REFERENCES `Chat_messages` (`id`, `room_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: one new-messages notification per room until it is read (rebuild migration 42)';

CREATE TABLE `Push_reminders` (
  `user_id` int(3) unsigned NOT NULL,
  `game_id` int(4) unsigned NOT NULL,
  `day` int(11) NOT NULL,
  `phase` enum('day','night') NOT NULL COMMENT 'day: the dusk reminder; night: the dawn reminder',
  `sent_at` datetime NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`user_id`,`game_id`,`day`,`phase`),
  KEY `fk_Push_reminders_game_id` (`game_id`),
  CONSTRAINT `fk_Push_reminders_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Push_reminders_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Web Push: the deadline reminders sent, one per player, game, day and phase (rebuild migration 42)';

CREATE TABLE `Job_cursors` (
  `name` varchar(40) NOT NULL,
  `position` bigint(20) unsigned NOT NULL COMMENT 'The last Live_events id handled',
  `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`name`)
) COMMENT='The jobs service''s place in the live-event outbox, per reader (rebuild migration 42)';
