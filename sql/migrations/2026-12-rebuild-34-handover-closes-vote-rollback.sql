-- Rollback of rebuild migration 34.
--
-- The 'closed' records go: undoing a handover made before then no longer
-- opens the vote it closed (the vote stays closed). Run as root on the
-- werewolf database, with the procedures that use them (seat_votes_move,
-- seat_handover, seat_handover_undo) taken back first.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DELETE FROM `Seat_vote_moves` WHERE `side` = 'closed';
ALTER TABLE `Seat_vote_moves`
  MODIFY `side` enum('voter','votee') NOT NULL COMMENT 'Which column moved';
