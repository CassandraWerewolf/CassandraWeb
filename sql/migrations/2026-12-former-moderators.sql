-- Former_moderators: who used to moderate a game and was taken off its
-- moderator list.
--
-- A removed moderator keeps the chat places they had (as the old page did),
-- so letting them back in as a guest or a player would reopen every room from
-- the start, and they know the roles. Todd, 2026-12-30: a former moderator
-- can't be a guest or a player in a game they used to moderate (in practice
-- moderators don't leave a game before it is finished). game_set_moderators
-- records each removal here; making them a moderator again clears it.
--
-- Only removals from now on are recorded; earlier ones weren't kept.
--
-- Run once, after a backup, as root, before the code that uses it is
-- deployed. Safe for the code from before this change: nothing reads the new
-- table yet.
-- To undo: 2026-12-former-moderators-rollback.sql

CREATE TABLE `Former_moderators` (
  `game_id` int(4) unsigned NOT NULL COMMENT 'The game',
  `user_id` int(3) unsigned NOT NULL COMMENT 'The former moderator',
  PRIMARY KEY (`game_id`,`user_id`),
  KEY `Former_moderators_user_id_idx` (`user_id`),
  CONSTRAINT `fk_Former_moderators_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Former_moderators_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) ENGINE=InnoDB COMMENT='Who was taken off a game''s moderator list: they can''t become its guests or players';
