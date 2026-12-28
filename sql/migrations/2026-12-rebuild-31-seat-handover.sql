-- Rebuild migration 31: seat handovers (step 5.5b).
--
-- 1. Two more BGG outbox kinds. When a player steps into a seat that asked
--    for a replacement, the old site (werewolf/replace.php I_replace) posted
--    "X has replaced Y. If you have (un)voted Y since the last Cassandra vote
--    tally, please unvote all and revote ..." in the game thread and
--    GeekMailed the moderators "X has replaced Y in <game>":
--      thread_player_replaced  the thread reply
--      mail_player_replaced    the GeekMail to the game's moderators
--    For both, seat_id is the seat and user_id the new holder; the one
--    replaced is the seat's holder just before them (Players, the next lower
--    holder_number). A moderator putting someone in records neither, as the
--    old page didn't.
--
-- 2. Seat_vote_moves: which vote and tally rows a handover moved to the new
--    holder. Votes and the tally are kept by person; on a handover the seat's
--    rows move from the old holder to the new one (procedure seat_votes_move,
--    as the old Replacements_ai trigger). For someone with two seats in one
--    game (a dead player who came back into a second seat) the rows of the
--    two seats can't be told apart afterwards, so the handover records what
--    it moved, and undoing it (seat_handover_undo) moves exactly those back.
--    No key to Votes or Tally: a row deleted since (a game reset) simply
--    matches nothing.
--
-- Run as root on the werewolf database after migration 30.
-- Rollback: 2026-12-rebuild-31-seat-handover-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE `Bgg_actions`
  MODIFY `kind` enum('player_list','game_canceled','vote_counter_rules','thread_replacement_wanted','thread_replacement_withdrawn',
              'mail_player_joined','mail_player_left','mail_replacement_wanted','mail_replacement_withdrawn','password_geekmail',
              'thread_player_replaced','mail_player_replaced') NOT NULL
    COMMENT 'What to tell BGG; the jobs service writes the text when it sends';

CREATE TABLE `Seat_vote_moves` (
  `holder_id` int(10) unsigned NOT NULL COMMENT 'The Players row (the new holder) whose handover moved it',
  `table_name` enum('Votes','Tally') NOT NULL,
  `row_id` int(11) NOT NULL COMMENT 'Votes.id or Tally.id',
  `side` enum('voter','votee') NOT NULL COMMENT 'Which column moved',
  PRIMARY KEY (`holder_id`, `table_name`, `row_id`, `side`),
  CONSTRAINT `fk_Seat_vote_moves_holder_id` FOREIGN KEY (`holder_id`) REFERENCES `Players` (`id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='The vote and tally rows each seat handover moved, so undoing it moves exactly those back (rebuild migration 31)';
