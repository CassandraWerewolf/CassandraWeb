-- Rebuild migration 38: your saved choices and your player notes, kept on the
-- server (step 7.0; Todd, 2026-12-25).
--
-- User_prefs: one JSON document per player with the choices that follow you
-- between browsers (columns shown, sort, a game's own layout, saved filters,
-- front-page panels, the player page layout, footer sections). Column widths
-- stay in each browser. At most 64 KB; Node checks its shape
-- (cassy-shared/api prefs.ts) before prefs_set stores it.
--
-- Player_notes: your private note on a seat of a game, at most 1,000
-- characters of plain text. Only its writer ever reads it (notes_for_game),
-- not moderators or admins. A note sits on the seat, so it stays when someone
-- replaces in; game_delete_rows and seat_delete_rows delete a seat's notes.
--
-- Run as root on the werewolf database after migration 36 (37 is the jobs
-- branch's physics orders; the two don't touch the same tables).
-- Rollback: 2026-12-rebuild-38-prefs-notes-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `User_prefs` (
  `user_id` int(10) unsigned NOT NULL,
  `prefs` longtext NOT NULL,
  `updated_at` datetime(3) NOT NULL DEFAULT current_timestamp(3) ON UPDATE current_timestamp(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_User_prefs_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_User_prefs_json` CHECK (JSON_VALID(`prefs`) AND JSON_TYPE(`prefs`) = 'OBJECT'),
  CONSTRAINT `chk_User_prefs_size` CHECK (OCTET_LENGTH(`prefs`) <= 65536)
) ENGINE=InnoDB COMMENT='Each player''s saved choices (layouts, filters, panels); rebuild migration 38';

CREATE TABLE `Player_notes` (
  `user_id` int(10) unsigned NOT NULL COMMENT 'The writer, the only one who reads it',
  `seat_id` int(10) unsigned NOT NULL,
  `note` varchar(1000) NOT NULL,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`, `seat_id`),
  KEY `fk_Player_notes_seat_id` (`seat_id`),
  CONSTRAINT `fk_Player_notes_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Player_notes_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Player_notes_not_blank` CHECK (CHAR_LENGTH(TRIM(`note`)) > 0)
) ENGINE=InnoDB COMMENT='Private notes on a game''s seats, read only by their writer; rebuild migration 38';
