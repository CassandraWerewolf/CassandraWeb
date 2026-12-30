-- signup_join: sign yourself up for a game in Sign-up.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/signup (inventory: werewolf/sign_me_up.php
--   action=add)
-- Parameters: p_user_id (the logged-in user), p_game_id (Games.id)
-- Returns: one row: id (the new seat)
-- Errors: not_allowed; game_not_found; not_in_signup; moderator_cant_join (a
--   moderator of the game, or a former one: perm_was_moderator);
--   guest_cant_join (one of the game's guests);
--   already_signed_up; game_full
--
-- A new seat with you as its first holder. As the old page: the player-list
-- post is edited and the moderators get a GeekMail (both through the BGG
-- outbox), and the game's full_since is kept. A game with no player limit is
-- never full. The seat's sign-up time starts automod's week before it asks
-- the player to confirm (Seats.signup_checked_at, rebuild migration 39).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signup_join`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Sign yourself up for a game in Sign-up.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL signup_lock_game(p_user_id, p_game_id);
  IF perm_is_moderator(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_cant_join';
  END IF;
  IF perm_is_guest(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'guest_cant_join';
  END IF;
  IF perm_was_moderator(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_cant_join';
  END IF;
  IF EXISTS (SELECT 1 FROM Players WHERE game_id = p_game_id AND user_id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_signed_up';
  END IF;
  IF game_is_full(p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_full';
  END IF;
  INSERT INTO Seats (game_id, signup_checked_at) VALUES (p_game_id, NOW());
  SET v_seat = LAST_INSERT_ID();
  INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (v_seat, p_game_id, p_user_id, 1);
  CALL game_full_since_update(p_game_id);
  CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
  CALL bgg_action_add('mail_player_joined', p_game_id, v_seat, p_user_id, p_user_id);
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_seat AS id;
END
