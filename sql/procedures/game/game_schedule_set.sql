-- game_schedule_set: change a Scheduled game's title, start, description and
-- expected length.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/schedule (inventory: werewolf/schedule_a_game.php)
-- Parameters: p_user_id (the logged-in user), p_game_id; then as
--   game_schedule: p_title (1-200); p_start (BGG time); p_description
--   (cleaned HTML, or NULL); p_approx_length (days, or NULL)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; not_scheduled; bad_title
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_schedule_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_title varchar(200), IN p_start datetime,
    IN p_description mediumtext, IN p_approx_length int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change a Scheduled game''s title, start, description and expected length.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_title IS NULL OR TRIM(p_title) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;
  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF v_status <> 'Scheduled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_scheduled';
  END IF;
  UPDATE Games SET title = TRIM(p_title), start_date = p_start, description = p_description, aprox_length = p_approx_length
   WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
