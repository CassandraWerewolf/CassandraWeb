-- game_subthread_add: give a game a sub-thread: another BGG thread that
-- belongs to it (a team's discussion thread, say), with its own page.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/subthreads (inventory: werewolf/edit_game.php
--   a_subthread)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_thread_id (Node
--   has found it on BGG)
-- Returns: one row: id (the sub-thread's game id)
-- Errors: game_not_found; game_canceled; not_editor; not_for_subthread (a
--   sub-thread can't have its own); thread_in_use
--
-- As the old page: titled "Sub-Thread", with the game's moderators (copied
-- now; later changes to either list are separate). New: it takes the game's
-- complexity, as every later complexity change carries down.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_subthread_add`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_thread_id int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Give a game a sub-thread: another BGG thread that belongs to it (a team''s discussion thread, say), with its own page.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF v_status = 'Sub-Thread' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_for_subthread';
  END IF;
  IF EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'thread_in_use';
  END IF;
  INSERT INTO Games (title, status, thread_id, parent_game_id, complex)
    SELECT 'Sub-Thread', 'Sub-Thread', p_thread_id, id, complex FROM Games WHERE id = p_game_id;
  SET v_id = LAST_INSERT_ID();
  INSERT INTO Moderators (user_id, game_id) SELECT user_id, v_id FROM Moderators WHERE game_id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_id AS id;
END
