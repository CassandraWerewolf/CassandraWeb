-- game_schedule: a player puts a game on the calendar before it has a sign-up
-- thread (status Scheduled), with themselves as its moderator.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/scheduled (inventory: werewolf/schedule_a_game.php)
-- Parameters: p_user_id (the logged-in user); p_title (1-200); p_start (BGG
--   time); p_description (cleaned HTML, or NULL); p_approx_length (days, or
--   NULL)
-- Returns: one row: id
-- Errors: not_allowed (blocked); bad_title
--
-- The old page saved the title and description as typed and sent '' for a
-- blank length (refused in strict mode); Node cleans the text and sends NULL.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_schedule`(
    IN p_user_id int unsigned, IN p_title varchar(200), IN p_start datetime, IN p_description mediumtext,
    IN p_approx_length int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player puts a game on the calendar before it has a sign-up thread (status Scheduled), with themselves as its moderator.'
BEGIN
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_title IS NULL OR TRIM(p_title) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;

  START TRANSACTION;
  INSERT INTO Games (start_date, title, status, description, aprox_length)
  VALUES (p_start, TRIM(p_title), 'Scheduled', p_description, p_approx_length);
  SET v_id = LAST_INSERT_ID();
  INSERT INTO Moderators (user_id, game_id) VALUES (p_user_id, v_id);
  CALL live_event_add('game', v_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_id AS id;
END
