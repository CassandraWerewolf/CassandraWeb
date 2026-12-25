-- signup_leave: take yourself off a game in Sign-up.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/signup (inventory: werewolf/sign_me_up.php
--   action=remove)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: not_allowed; game_not_found; not_in_signup; not_signed_up;
--   seat_has_history (your seat already has chat lines or orders)
--
-- Your seat goes (seat_delete_rows, with any chat places set up for it). As
-- the old page: the player-list post is edited and the moderators get a
-- GeekMail (through the BGG outbox), and full_since is kept.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signup_leave`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Take yourself off a game in Sign-up.'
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
  CALL seat_delete_rows(v_seat);
  CALL game_full_since_update(p_game_id);
  CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
  CALL bgg_action_add('mail_player_left', p_game_id, NULL, p_user_id, p_user_id);
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
