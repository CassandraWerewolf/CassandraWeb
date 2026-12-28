-- bgg_action_sent: an outbox row went to BGG.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row; p_post_id: the new post's id, for a
--   reply (NULL otherwise, or when BGG's answer didn't say)
-- Returns: nothing
-- Errors: none
--
-- A player-list row that made a new post (the game had none) keeps its id as
-- the game's player_list_id, so the next ones edit it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_sent`(IN p_id int unsigned, IN p_post_id int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An outbox row went to BGG.'
BEGIN
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  UPDATE Bgg_actions
     SET sent_at = NOW(3), result_post_id = p_post_id, last_error = NULL
   WHERE id = p_id AND sending_at IS NOT NULL AND sent_at IS NULL;
  IF ROW_COUNT() = 1 AND p_post_id IS NOT NULL THEN
    UPDATE Games g JOIN Bgg_actions a ON a.game_id = g.id
       SET g.player_list_id = p_post_id
     WHERE a.id = p_id AND a.kind = 'player_list';
  END IF;
  COMMIT;
END
