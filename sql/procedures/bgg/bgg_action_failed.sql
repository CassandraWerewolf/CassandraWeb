-- bgg_action_failed: an outbox row wasn't sent (BGG refused it, couldn't be
-- reached, or it isn't allowed here); try again later, or give up.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row; p_error: why (kept in last_error,
--   cut to 500 characters); p_retry_minutes: when to try again, or NULL to
--   give up (gave_up_at; kept for an admin to see)
-- Returns: nothing
-- Errors: none
--
-- A player-list edit whose game has a newer edit waiting is marked done
-- instead (with the reason): the waiting one will show the list as it is
-- then, and only one may wait per game (the pending_player_list key).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_failed`(
    IN p_id int unsigned, IN p_error text, IN p_retry_minutes int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An outbox row wasn''t sent (BGG refused it, couldn''t be reached, or it isn''t allowed here); try again later, or give up.'
BEGIN
  DECLARE v_kind varchar(30);
  DECLARE v_game int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT kind, game_id INTO v_kind, v_game FROM Bgg_actions WHERE id = p_id AND sent_at IS NULL FOR UPDATE;
  IF v_kind IS NULL THEN
    DO 0;
  ELSEIF p_retry_minutes IS NULL THEN
    UPDATE Bgg_actions SET gave_up_at = NOW(3), sending_at = NULL, last_error = LEFT(p_error, 500) WHERE id = p_id;
  ELSEIF v_kind = 'player_list' AND EXISTS (SELECT 1 FROM Bgg_actions WHERE pending_player_list = v_game) THEN
    UPDATE Bgg_actions
       SET sending_at = COALESCE(sending_at, NOW(3)), sent_at = NOW(3),
           last_error = LEFT(CONCAT('superseded by a newer edit, after: ', p_error), 500)
     WHERE id = p_id;
  ELSE
    BEGIN
      -- A join between the check above and here queues a newer edit: then
      -- this one can't wait too (duplicate key) and is superseded after all.
      DECLARE v_superseded tinyint DEFAULT 0;
      DECLARE CONTINUE HANDLER FOR 1062 SET v_superseded = 1;
      UPDATE Bgg_actions
         SET sending_at = NULL, next_try_at = NOW(3) + INTERVAL p_retry_minutes MINUTE, last_error = LEFT(p_error, 500)
       WHERE id = p_id;
      IF v_superseded THEN
        UPDATE Bgg_actions
           SET sending_at = COALESCE(sending_at, NOW(3)), sent_at = NOW(3),
               last_error = LEFT(CONCAT('superseded by a newer edit, after: ', p_error), 500)
         WHERE id = p_id;
      END IF;
    END;
  END IF;
  COMMIT;
END
