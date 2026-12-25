-- game_close: a level 1 admin closes a game its moderators abandoned: set to
-- Finished, with nothing else changed (winner, roles, phase and day stay).
--
-- Access: admin
-- Called by: POST /api/games/:id/close (inventory: werewolf/edit_game.php
--   s_status in close-only mode, edit_game_functions.php close_game_form)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: game_not_found; not_allowed (not level 1); not_in_progress
--
-- perm_can_close_game's rule, checked on the locked row. As finishing through
-- the status form, the game's queued physics are deleted.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_close`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A level 1 admin closes a game its moderators abandoned: set to Finished, with nothing else changed (winner, roles, phase and day stay).'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT status INTO v_status FROM Games WHERE id = p_game_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT (perm_active_level(p_user_id) <=> 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF v_status <> 'In Progress' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
  END IF;
  UPDATE Games SET status = 'Finished' WHERE id = p_game_id;
  DELETE FROM Physics_processing WHERE game_id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
