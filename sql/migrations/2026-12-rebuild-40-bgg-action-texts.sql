-- Rebuild migration 40: BGG outbox rows with stored text (phase 6, for
-- automod; Todd, 2026-12-25, decision L, item J2 of the automod plan).
--
-- The outbox (Bgg_actions, migration 30) stores ids only and writes each
-- post's text when it sends, from the game as it is then. Some posts must
-- say what was true when they were asked for (who was killed at dawn), so
-- four new kinds carry their text, stored in Bgg_action_texts:
--   thread_text        a reply in the game's thread
--   mail_players_text  a GeekMail to the game's current seat holders
--   mail_user_text     a GeekMail to Bgg_actions.user_id
--   thread_create      a new thread (subject and body) for the game; the
--                      forum is the jobs service's setting
--                      (CASSY_BGG_FORUM_ID), and sending it is off unless
--                      CASSY_BGG_CREATE_THREADS=on
-- A text row goes with its outbox row (ON DELETE CASCADE: game_delete_rows
-- deletes a deleted game's outbox rows).
--
-- Run as root on the werewolf database after migration 39 (or 37 if 38 and
-- 39 aren't there yet: this one touches neither).
-- Rollback: 2026-12-rebuild-40-bgg-action-texts-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE `Bgg_actions`
  MODIFY `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail',
              'thread_player_replaced','mail_player_replaced',
              'thread_text','mail_players_text','mail_user_text','thread_create') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends (the *_text kinds and thread_create: Bgg_action_texts)';

CREATE TABLE `Bgg_action_texts` (
  `action_id` int(10) unsigned NOT NULL,
  `subject` varchar(250) DEFAULT NULL COMMENT 'A GeekMail''s or a new thread''s subject; NULL for a reply',
  `body` mediumtext NOT NULL COMMENT 'BGG markup, as it will be sent',
  PRIMARY KEY (`action_id`),
  CONSTRAINT `fk_Bgg_action_texts_action_id` FOREIGN KEY (`action_id`) REFERENCES `Bgg_actions` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) COMMENT='The stored text of an outbox row (rebuild migration 40)';
