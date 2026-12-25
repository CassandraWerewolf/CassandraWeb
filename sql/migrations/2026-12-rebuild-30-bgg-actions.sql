-- Rebuild migration 30: the BGG outbox (step 5.5).
--
-- Many moderator and sign-up actions talk to BGG on the old site, as
-- Cassandra: the player-list post in the sign-up thread (made when a game
-- opens for sign-up, edited on every join and leave), "This game has been
-- canceled", the vote counter's rules post, "We are looking for a player to
-- replace X", and GeekMail to the moderators. The rebuild's API doesn't call
-- BGG for these: the change records what BGG should be told here, in its own
-- transaction, and the jobs service (rebuild phase 6, the jobs agent's step 6)
-- sends it.
--
-- Rows hold ids only, never text: the jobs service writes each post or
-- GeekMail when it sends it, from the data as it is then (so a player-list
-- edit always shows the current list). The columns for sending were shaped
-- with the jobs agent (2026-12-24):
--   created_at   send in order
--   next_try_at  after a failure, not before this (NULL: now)
--   sending_at   set just before the BGG call; with sent_at still NULL the
--                result is unknown (a crash mid-call), so the row is never
--                resent by itself: no double post or double GeekMail
--   sent_at, result_post_id (a new post's id; a player-list post's also goes
--                into Games.player_list_id), attempts, last_error, gave_up_at
--
-- At most one player-list row per game is waiting (not yet being sent): the
-- unique key on pending_player_list, so ten joins in a minute make one edit,
-- and a join during a send queues one more.
--
-- Run as root on the werewolf database after migration 28 (29 is the jobs
-- branch's). Rollback: 2026-12-rebuild-30-bgg-actions-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `Bgg_actions` (
  `id` int(10) unsigned NOT NULL AUTO_INCREMENT,
  `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends',
  `game_id` int(10) unsigned DEFAULT NULL,
  `seat_id` int(10) unsigned DEFAULT NULL,
  `user_id` int(10) unsigned DEFAULT NULL COMMENT 'The player it is about (who joined, left or asks to be replaced; whose password)',
  `requested_by` int(10) unsigned DEFAULT NULL COMMENT 'Who did what caused it; NULL for the jobs service',
  `created_at` datetime(3) NOT NULL DEFAULT current_timestamp(3),
  `next_try_at` datetime(3) DEFAULT NULL COMMENT 'After a failure: not before this; NULL: now',
  `sending_at` datetime(3) DEFAULT NULL COMMENT 'Set just before the BGG call; with sent_at NULL the result is unknown and it is never resent by itself',
  `sent_at` datetime(3) DEFAULT NULL,
  `gave_up_at` datetime(3) DEFAULT NULL COMMENT 'Stopped after too many failures; kept for an admin to see',
  `attempts` smallint(5) unsigned NOT NULL DEFAULT 0,
  `last_error` varchar(500) DEFAULT NULL,
  `result_post_id` int(11) DEFAULT NULL COMMENT 'The BGG post a reply made',
  `pending_player_list` int(10) unsigned GENERATED ALWAYS AS (IF(`kind` = 'player_list' AND `sending_at` IS NULL AND `gave_up_at` IS NULL, `game_id`, NULL)) STORED
    COMMENT 'The game, while its player-list edit waits; unique, so one waits per game',
  PRIMARY KEY (`id`),
  UNIQUE KEY `Bgg_actions_pending_player_list` (`pending_player_list`),
  KEY `Bgg_actions_to_send` (`sent_at`, `gave_up_at`, `created_at`),
  KEY `fk_Bgg_actions_game_id` (`game_id`),
  KEY `fk_Bgg_actions_seat_id` (`seat_id`),
  KEY `fk_Bgg_actions_user_id` (`user_id`),
  KEY `fk_Bgg_actions_requested_by` (`requested_by`),
  CONSTRAINT `fk_Bgg_actions_game_id` FOREIGN KEY (`game_id`) REFERENCES `Games` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_seat_id` FOREIGN KEY (`seat_id`) REFERENCES `Seats` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `fk_Bgg_actions_requested_by` FOREIGN KEY (`requested_by`) REFERENCES `Users` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT `chk_Bgg_actions_sent` CHECK (`sent_at` IS NULL OR `sending_at` IS NOT NULL)
) COMMENT='What to tell BGG (posts, GeekMail), ids only; sent by the jobs service; rebuild migration 30';

-- After: the table exists and is empty.
SELECT COUNT(*) AS `bgg_actions` FROM Bgg_actions;
