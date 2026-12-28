-- game_set_deadlines: change a game's speed and its deadlines.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/deadlines (inventory: werewolf/edit_game.php
--   s_speed, s_deadline)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_speed ('Standard'
--   or 'Fast'); p_dusk, p_dawn (BGG clock times, or NULL); p_day_length,
--   p_night_length (how long a Fast game's day and night last, or NULL)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor
--
-- The old page saved the speed and the times on two forms; one call here, so
-- a game never has one speed with the other speed's times.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_deadlines`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_speed varchar(10), IN p_dusk time, IN p_dawn time,
    IN p_day_length time, IN p_night_length time)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change a game''s speed and its deadlines.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  UPDATE Games SET deadline_speed = p_speed, lynch_time = p_dusk, na_deadline = p_dawn,
                   day_length = p_day_length, night_length = p_night_length
   WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
