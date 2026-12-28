-- bgg_action_unknown: an outbox row went out, but BGG's answer was lost (a
-- time-out after sending, a 5xx, a redirect). It may or may not have
-- happened, so it stays taken (sending_at set, sent_at NULL) and is never
-- sent again by itself: no double post or double GeekMail. An admin decides.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row; p_error: what happened (kept in
--   last_error as "unknown: <error>")
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_unknown`(IN p_id int unsigned, IN p_error text)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An outbox row went out, but BGG''s answer was lost (a time-out after sending, a 5xx, a redirect). It may or may not have happened, so it stays taken (sending_at set, sent_at NULL) and is never sent again by itself: no double post or double GeekMail. An admin decides.'
BEGIN
  UPDATE Bgg_actions SET last_error = LEFT(CONCAT('unknown: ', p_error), 500)
   WHERE id = p_id AND sending_at IS NOT NULL AND sent_at IS NULL;
END
