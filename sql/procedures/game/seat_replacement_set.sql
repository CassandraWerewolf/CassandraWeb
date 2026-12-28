-- seat_replacement_set: ask for a replacement for a seat, or withdraw the
-- request.
--
-- Access: player, staff, admin
-- Called by: POST and DELETE /api/games/:id/seats/:seat/replacement
--   (inventory: werewolf/replace.php replace_me, and I_replace by the seat's
--   holder or a moderator, which withdrew the request)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_seat_id; p_on: 1
--   to ask, 0 to withdraw
-- Returns: one row: changed (1, or 0 when it was already so)
-- Errors: not_allowed (only the seat's holder now, or one of the game's
--   moderators; blocked users neither); game_not_found; game_canceled;
--   not_in_progress (a sub-thread follows its main game); seat_not_found
--
-- As the old page, through the BGG outbox: a reply in the game thread ("We
-- are looking for a player to replace X" / "X no longer needs to be
-- replaced"), and a GeekMail to the moderators when the holder did it
-- (not when a moderator did). A request that is already so changes nothing
-- and sends nothing (the old page posted again).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_replacement_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_on tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Ask for a replacement for a seat, or withdraw the request.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_holder int unsigned;
  DECLARE v_is_mod tinyint;
  DECLARE v_now tinyint;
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
  IF v_status = 'Canceled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_canceled';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;
  SET v_holder = (SELECT user_id FROM Players WHERE seat_id = p_seat_id ORDER BY holder_number DESC LIMIT 1);
  SET v_is_mod = perm_active_level(p_user_id) IS NOT NULL AND perm_is_moderator(p_user_id, p_game_id);
  IF perm_active_level(p_user_id) IS NULL OR NOT (v_is_mod OR p_user_id = v_holder) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF perm_effective_status(p_game_id) <> 'In Progress' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
  END IF;

  SET v_now = (SELECT need_replace IS NOT NULL FROM Seats WHERE id = p_seat_id);
  IF v_now = (p_on <> 0) THEN
    COMMIT;
    SELECT 0 AS changed;
  ELSE
    UPDATE Seats SET need_replace = IF(p_on, 1, NULL) WHERE id = p_seat_id;
    IF p_on THEN
      CALL bgg_action_add('thread_replacement_wanted', p_game_id, p_seat_id, v_holder, p_user_id);
      IF NOT v_is_mod THEN
        CALL bgg_action_add('mail_replacement_wanted', p_game_id, p_seat_id, v_holder, p_user_id);
      END IF;
    ELSE
      CALL bgg_action_add('thread_replacement_withdrawn', p_game_id, p_seat_id, v_holder, p_user_id);
      IF NOT v_is_mod THEN
        CALL bgg_action_add('mail_replacement_withdrawn', p_game_id, p_seat_id, v_holder, p_user_id);
      END IF;
    END IF;
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
    COMMIT;
    SELECT 1 AS changed;
  END IF;
END
