-- game_set_status: start or finish a game, or set its phase and day.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/status (inventory: werewolf/edit_game.php s_status)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_status, p_phase
--   ('day' or 'night'), p_day
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; not_for_subthread (a
--   sub-thread's status is its parent's); bad_status_move
--
-- The moves allowed (the old form offered all seven statuses, so a game could
-- be set to Sub-Thread or Unknown by mistake): Sign-up to In Progress, In
-- Progress to Finished, Finished back to In Progress (to correct a mistake;
-- the game keeps its number and loses its end date until it finishes again),
-- or the same status with a new phase and day. Scheduled games open through
-- game_open_signup, Sign-up games are canceled through game_cancel.
--
-- As the old page: a new phase or day is logged in Game_day_log as starting
-- now (game_day_log_manual); finishing deletes the game's queued physics
-- (Physics_processing). A new phase or day also resets every seat's physics
-- moves when the game resets them at that change (Games.phys_reset_moves:
-- 'dawn' for a new day phase, 'dusk' for a new night phase), as the vote
-- scanner does for Cassandra's [Dawn] and [Dusk] (Todd, 2026-12-25; the old
-- page didn't). The Games_bu trigger numbers a game when it starts,
-- stamps its start and end, and does the dawn chat reset.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_status`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_status varchar(20), IN p_phase varchar(5), IN p_day int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Start or finish a game, or set its phase and day.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_phase varchar(5);
  DECLARE v_day int;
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
  IF NOT ((v_status = p_status AND p_status IN ('Sign-up', 'In Progress', 'Finished'))
          OR (v_status = 'Sign-up' AND p_status = 'In Progress')
          OR (v_status = 'In Progress' AND p_status = 'Finished')
          OR (v_status = 'Finished' AND p_status = 'In Progress')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_status_move';
  END IF;

  SELECT phase, day INTO v_phase, v_day FROM Games WHERE id = p_game_id;
  IF NOT (v_phase <=> p_phase AND v_day <=> p_day) THEN
    INSERT INTO Game_day_log (game_id, phase, day, change_time) VALUES (p_game_id, p_phase, p_day, NOW())
      ON DUPLICATE KEY UPDATE id = id;
    IF p_status = 'In Progress' AND EXISTS (
         SELECT 1 FROM Games
          WHERE id = p_game_id
            AND ((p_phase = 'day' AND phys_reset_moves = 'dawn') OR (p_phase = 'night' AND phys_reset_moves = 'dusk'))) THEN
      UPDATE Seats SET phys_moves = 0 WHERE game_id = p_game_id;
    END IF;
  END IF;
  UPDATE Games
     SET status = p_status, phase = p_phase, day = p_day,
         end_date = IF(v_status = 'Finished' AND p_status = 'In Progress', NULL, end_date)
   WHERE id = p_game_id;
  IF p_status = 'Finished' THEN
    DELETE FROM Physics_processing WHERE game_id = p_game_id;
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
