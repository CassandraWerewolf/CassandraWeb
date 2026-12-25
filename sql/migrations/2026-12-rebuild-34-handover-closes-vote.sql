-- Rebuild migration 34: a handover into a second seat closes the newcomer's
-- open vote (Todd, 2026-12-24).
--
-- A dead player may step into a second seat of the same game (step 5.5b).
-- Votes and the tally are kept by person, so if their dead seat still had an
-- open vote that day, they ended up with two open votes: the seat's (moved to
-- them) and their own. The Votes_bi trigger's lookup of "this voter's open
-- vote" then found two rows and the game's vote scan stopped for good (found
-- by the jobs agent's step 6e). seat_handover now closes the dead seat's open
-- vote of that day, as an unvote would (Tally.unvote = 1; no post closed it,
-- so unvote_article stays NULL), and records it here as side 'closed', so
-- undoing the handover (seat_handover_undo) opens exactly that vote again.
--
-- Run as root on the werewolf database after migration 31.
-- Rollback: 2026-12-rebuild-34-handover-closes-vote-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE `Seat_vote_moves`
  MODIFY `side` enum('voter','votee','closed') NOT NULL
    COMMENT 'Which column moved; closed: the new holder''s own open vote (their dead seat''s), which the handover closed';
