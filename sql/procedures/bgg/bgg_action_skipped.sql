-- bgg_action_skipped: an outbox row needs nothing sent after all (the game
-- left Sign-up, has no thread or player-list post, no moderator to write to,
-- the handover was undone, ...). It is marked done, with the reason.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row; p_reason (kept in last_error as
--   "skipped: <reason>")
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_skipped`(IN p_id int unsigned, IN p_reason text)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An outbox row needs nothing sent after all (the game left Sign-up, has no thread or player-list post, no moderator to write to, the handover was undone, ...). It is marked done, with the reason.'
BEGIN
  UPDATE Bgg_actions
     SET sending_at = COALESCE(sending_at, NOW(3)), sent_at = NOW(3), last_error = LEFT(CONCAT('skipped: ', p_reason), 500)
   WHERE id = p_id AND sent_at IS NULL;
END
