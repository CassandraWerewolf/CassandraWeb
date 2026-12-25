-- Rollback of rebuild migration 40.
--
-- Bgg_action_texts goes, and so do the four kinds that use it. Rows of
-- those kinds would no longer fit the column, and strict mode refuses the
-- change while any exist (the ALTER fails, after the table is dropped, so
-- run it again once they're gone). Look at them first (SELECT * FROM
-- Bgg_actions WHERE kind IN ('thread_text', 'mail_players_text',
-- 'mail_user_text', 'thread_create')) and delete them only once you know
-- they needn't be sent.
--
-- Run as root on the werewolf database, with the procedures that use them
-- (bgg_action_add_text, bgg_action_thread_made, bgg_action_claim) taken
-- back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE IF EXISTS `Bgg_action_texts`;

ALTER TABLE `Bgg_actions`
  MODIFY `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail',
              'thread_player_replaced','mail_player_replaced') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends';
