-- game_seat_add: a moderator adds a player to the game: a new seat with them
-- as its first holder.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/seats (inventory: werewolf/edit_game.php
--   a_player, an_player)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_player_id (an
--   existing user) or p_new_name (a name that has no account yet; Node trims
--   it and has checked that BGG knows it)
-- Returns: one row: id (the new seat), user_id (the player)
-- Errors: game_not_found; game_canceled; not_editor; bad_user (no such user,
--   or neither id nor name); bad_name (empty or over 50 characters);
--   player_blocked; already_in_game (holds a seat in the game now);
--   guest_cant_join (one of the game's guests: take them off that list first);
--   moderator_cant_join (a former moderator of the game: perm_was_moderator;
--   a current moderator may still be added, as the old page allowed)
--
-- As the old page: any status but Canceled, sub-threads too (they have seats
-- of their own), the player limit doesn't apply, and a moderator may also be
-- a player. A new name makes a Users row; a name that already has one (case
-- and accents aside, as everywhere) uses it. In Sign-up the player-list post
-- is edited (BGG outbox) and full_since kept.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_seat_add`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_player_id int unsigned, IN p_new_name varchar(200))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator adds a player to the game: a new seat with them as its first holder.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_player int unsigned DEFAULT NULL;
  DECLARE v_seat int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF p_new_name IS NOT NULL THEN
    IF CHAR_LENGTH(p_new_name) = 0 OR CHAR_LENGTH(p_new_name) > 50 OR p_new_name REGEXP '^[[:space:]]|[[:space:]]$' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_name';
    END IF;
    SET v_player = (SELECT id FROM Users WHERE name = p_new_name ORDER BY id LIMIT 1);
    IF v_player IS NULL THEN
      INSERT INTO Users (name) VALUES (p_new_name);
      SET v_player = LAST_INSERT_ID();
    END IF;
  ELSE
    SET v_player = (SELECT id FROM Users WHERE id = p_player_id);
  END IF;
  IF v_player IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_user';
  END IF;
  IF perm_active_level(v_player) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'player_blocked';
  END IF;
  IF perm_is_player_of(v_player, p_game_id, 0, 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_in_game';
  END IF;
  IF perm_is_guest(v_player, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'guest_cant_join';
  END IF;
  IF perm_was_moderator(v_player, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_cant_join';
  END IF;
  INSERT INTO Seats (game_id) VALUES (p_game_id);
  SET v_seat = LAST_INSERT_ID();
  INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (v_seat, p_game_id, v_player, 1);
  IF v_status = 'Sign-up' THEN
    CALL game_full_since_update(p_game_id);
    CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_seat AS id, v_player AS user_id;
END
