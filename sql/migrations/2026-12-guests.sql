-- Guests: people a game's moderators let into its chat rooms without a seat
-- (issue #68).
--
-- A mentor in a newbie game is the common case: the moderator adds the
-- mentor as a guest, then puts them in a player's mod chat, often under an
-- alias such as "Beowulf (Mentor)". The old site did this by adding the
-- mentor as a player and deleting the seat again; the rebuild deletes a
-- seat's chat places with the seat, and lets only moderators and players use
-- a running game's chat, so guests need their own list.
--
-- A guest is never a seat: they don't vote, aren't voted for and never show
-- in a tally. While the game runs they read only the rooms the moderators put
-- them in (their own place in Chat_users).
--
-- Run once, after a backup, as root, before the code that uses it is
-- deployed. Safe for the code from before this change: nothing reads the new
-- table yet.
-- To undo: 2026-12-guests-rollback.sql

CREATE TABLE `Guests` (
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The guest',
  PRIMARY KEY (`game_id`,`user_id`),
  KEY `Guests_user_id_idx` (`user_id`),
  CONSTRAINT `fk_Guests_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Guests_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB COMMENT='People a game''s moderators let into its chat rooms without a seat (mentors and others); issue #68';
