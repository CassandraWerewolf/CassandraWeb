-- bgg_action_thread_made: a thread_create outbox row made the game's thread
-- (rebuild migration 40; automod plan J3). The row is sent; the game gets
-- the thread's id, so the collector reads it and replies go there; a game
-- in Sign-up gets its player-list post queued (bgg_action_add).
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row (kind thread_create, taken);
--   p_thread_id: the new thread; p_post_id: its first post (NULL when BGG's
--   answer didn't say)
-- Returns: one row: game_id, thread_set (1: the game took the thread id; 0:
--   it had one already, or another game has that id, so an admin must look)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_thread_made`(
    IN p_id int unsigned, IN p_thread_id int, IN p_post_id int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A thread_create outbox row made the game''s thread (rebuild migration 40; automod plan J3). The row is sent; the game gets the thread''s id, so the collector reads it and replies go there; a game in Sign-up gets its player-list post queued (bgg_action_add).'
BEGIN
  DECLARE v_game int unsigned DEFAULT NULL;
  DECLARE v_set tinyint DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  UPDATE Bgg_actions
     SET sent_at = NOW(3), result_post_id = p_post_id, last_error = NULL
   WHERE id = p_id AND kind = 'thread_create' AND sending_at IS NOT NULL AND sent_at IS NULL;
  IF ROW_COUNT() = 1 THEN
    SELECT game_id INTO v_game FROM Bgg_actions WHERE id = p_id;
    IF v_game IS NOT NULL AND p_thread_id > 0
       AND NOT EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id) THEN
      UPDATE Games SET thread_id = p_thread_id WHERE id = v_game AND COALESCE(thread_id, 0) <= 0;
      SET v_set = ROW_COUNT() = 1;
    END IF;
    IF v_set THEN
      IF EXISTS (SELECT 1 FROM Games WHERE id = v_game AND status = 'Sign-up') THEN
        CALL bgg_action_add('player_list', v_game, NULL, NULL, NULL);
      END IF;
      CALL live_event_add('game', v_game, NULL, NULL, NULL, NULL, NULL, NULL);
    END IF;
  END IF;
  COMMIT;
  SELECT v_game AS game_id, v_set AS thread_set;
END
