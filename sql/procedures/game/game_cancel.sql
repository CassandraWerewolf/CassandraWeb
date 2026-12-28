-- game_cancel: a moderator (or an admin) cancels a game in Sign-up, for good.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/cancel (inventory: werewolf/cancel_game.php,
--   werewolf/php/game_cancel.php)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row:
--   canceled        1 when this call canceled it; 0 when it was canceled
--                   already (a double submit, or two racing requests)
--   player_list_id  Cassandra's sign-up post in the BGG thread; NULL for old
--                   games. The edit saying the game is canceled is recorded
--                   in Bgg_actions (game_canceled) and sent by the jobs service
-- Errors: game_not_found; not_allowed (not a moderator of the game, and not
--   an Admin; blocked users neither); not_in_signup (it started, or never
--   opened sign-ups)
--
-- Who may cancel: the game's moderators and level 1 admins, as cancel_game.php.
-- A Canceled game drops off every sign-up list, can't be joined and can't be
-- edited (perm_can_edit_game), so there's no way back. The checks run on the
-- locked game row, so of two racing requests one cancels and the other gets 0.
-- The old page's messages: "There is no such game.", "You must be a moderator
-- of this game to cancel it.", "Only a game in Sign-up can be canceled."

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_cancel`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator (or an admin) cancels a game in Sign-up, for good.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_player_list_id int DEFAULT NULL;
  DECLARE v_level tinyint DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_level = perm_active_level(p_user_id);
  START TRANSACTION;

  SELECT status, player_list_id INTO v_status, v_player_list_id FROM Games WHERE id = p_game_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_level IS NULL OR (v_level <> 1 AND NOT perm_is_moderator(p_user_id, p_game_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;

  IF v_status = 'Canceled' THEN
    COMMIT;
    SELECT 0 AS canceled, v_player_list_id AS player_list_id;
  ELSEIF v_status <> 'Sign-up' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_signup';
  ELSE
    UPDATE Games SET status = 'Canceled' WHERE id = p_game_id;
    CALL bgg_action_add('game_canceled', p_game_id, NULL, NULL, p_user_id);
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
    COMMIT;
    SELECT 1 AS canceled, v_player_list_id AS player_list_id;
  END IF;
END
