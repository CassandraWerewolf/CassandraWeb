-- signup_confirm: confirm you're still coming, when the game asks (automod
-- marks sign-ups that haven't confirmed: Seats.need_to_confirm).
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/signup/confirm (inventory:
--   werewolf/sign_me_up.php action=confirm)
-- Parameters: p_user_id (the logged-in user), p_game_id (Games.id)
-- Returns: nothing
-- Errors: not_allowed; game_not_found; not_in_signup; not_signed_up
--
-- Confirming when nothing was asked changes nothing. A confirmation restarts
-- automod's week before it asks again (Seats.signup_checked_at, rebuild
-- migration 39).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signup_confirm`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Confirm you''re still coming, when the game asks (automod marks sign-ups that haven''t confirmed: Seats.need_to_confirm).'
BEGIN
  DECLARE v_seat int unsigned DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL signup_lock_game(p_user_id, p_game_id);
  SET v_seat = (SELECT p.seat_id FROM Players p
                 WHERE p.game_id = p_game_id AND p.user_id = p_user_id
                   AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                 ORDER BY p.seat_id LIMIT 1);
  IF v_seat IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_signed_up';
  END IF;
  IF (SELECT need_to_confirm FROM Seats WHERE id = v_seat) IS NOT NULL THEN
    UPDATE Seats SET need_to_confirm = NULL, signup_checked_at = NOW() WHERE id = v_seat;
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  END IF;
  COMMIT;
END
