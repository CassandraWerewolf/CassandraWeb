-- chat_setup_place_insert: put a seat, a moderator or a guest in a room,
-- after every check a new place needs.
--
-- Access: none
-- Called by: am_room_moderators, am_step_apply, chat_mod_chats,
--   chat_pair_chats, chat_place_add, chat_room_create, physics_import and
--   physics_room_check, inside their transactions (inventory:
--   werewolf/configure_chat_functions.php insert_chat_user, get_profile_color)
-- Parameters: p_game_id, p_room_id; p_seat_id or p_member_user_id (exactly
--   one: a seat of this game, or one of its moderators or guests); p_color (#rrggbb,
--   NULL: black) or p_profile_color (1: the person's profile color, the
--   seat's holder now for a seat, else black); p_alias (NULL: none);
--   p_hidden (1: a hidden member); p_max_post (NULL: no limit)
-- Returns: OUT p_place_id: the new place
-- Errors: bad_member (neither or both given, a seat of another game, or a
--   person who is neither a moderator nor a guest of this game);
--   already_member; moderator_place
--   (a moderator can't be hidden or limited); bad_chat_value (a color that
--   isn't #rrggbb, an alias over 50 characters or the hidden marker typed as
--   one, a limit outside 0-9999)
--
-- The window opens now, as the old form did. The old form could add only the
-- game's moderators and players (Todd, 2026-12-24); since issue #68 its guests
-- too. A guest's place is like a seat's: it may be hidden, limited, locked or
-- given a window.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_setup_place_insert`(
    IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_seat_id int unsigned, IN p_member_user_id int unsigned,
    IN p_color varchar(20), IN p_profile_color tinyint, IN p_alias varchar(255), IN p_hidden tinyint, IN p_max_post int,
    OUT p_place_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Put a seat, a moderator or a guest in a room, after every check a new place needs.'
BEGIN
  DECLARE v_person int unsigned;
  DECLARE v_moderator tinyint DEFAULT 0;
  DECLARE v_color varchar(7);

  IF (p_seat_id IS NULL) = (p_member_user_id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_member';
  END IF;
  IF p_seat_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_member';
    END IF;
    IF EXISTS (SELECT 1 FROM Chat_users WHERE room_id = p_room_id AND seat_id = p_seat_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_member';
    END IF;
    SELECT p.user_id INTO v_person FROM Players p
     WHERE p.seat_id = p_seat_id ORDER BY p.holder_number DESC LIMIT 1;
  ELSE
    SET v_moderator = perm_is_moderator(p_member_user_id, p_game_id);
    IF NOT v_moderator AND NOT perm_is_guest(p_member_user_id, p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_member';
    END IF;
    IF EXISTS (SELECT 1 FROM Chat_users WHERE room_id = p_room_id AND user_id = p_member_user_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'already_member';
    END IF;
    SET v_person = p_member_user_id;
  END IF;
  IF v_moderator AND (COALESCE(p_hidden, 0) OR p_max_post IS NOT NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_place';
  END IF;
  IF (p_color IS NOT NULL AND NOT (CAST(p_color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$'))
     OR CHAR_LENGTH(p_alias) > 50 OR CAST(p_alias AS BINARY) = '<!-- invis -->'
     OR p_max_post < 0 OR p_max_post > 9999 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  IF COALESCE(p_profile_color, 0) THEN
    SET v_color = (SELECT b.chat_color FROM Bio b WHERE b.user_id = v_person);
  ELSE
    SET v_color = p_color;
  END IF;

  INSERT INTO Chat_users (room_id, seat_id, user_id, color, alias, max_post, remaining_post, `open`)
  VALUES (p_room_id, p_seat_id, p_member_user_id, COALESCE(v_color, '#000000'),
          IF(COALESCE(p_hidden, 0), '<!-- invis -->', NULLIF(p_alias, '')),
          p_max_post, p_max_post, NOW());
  SET p_place_id = LAST_INSERT_ID();
END
