-- Rollback of rebuild migration 31.
--
-- Seat_vote_moves goes (undoing a handover made before then is no longer
-- exact for a two-seat player), and so do the two "replaced" outbox kinds.
-- Rows of those kinds would no longer fit the column, and strict mode refuses
-- the change while any exist (the ALTER fails and nothing changes). Look at
-- them first (SELECT * FROM Bgg_actions WHERE kind IN
-- ('thread_player_replaced', 'mail_player_replaced')) and delete them only
-- once you know they needn't be sent.
--
-- Run as root on the werewolf database, before rolling back migration 30,
-- with the procedures that use them (seat_votes_move, seat_handover,
-- seat_handover_undo, game_delete_rows, seat_delete_rows) taken back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE `Bgg_actions`
  MODIFY `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends';

DROP TABLE `Seat_vote_moves`;
