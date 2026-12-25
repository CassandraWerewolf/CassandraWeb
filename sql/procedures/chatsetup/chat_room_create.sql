-- chat_room_create: a moderator makes a chat room for the game, with its
-- members; every moderator of the game is in it.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/rooms (inventory:
--   werewolf/configure_chat_functions.php submit_new_chat; rpc:display_add_dialog)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_name (trimmed;
--   NULL or empty: "Unnamed Chat Room", as before); p_max_post (the room's
--   post limit, NULL: none); p_members: a JSON array of {seat | user, color,
--   profileColor, alias, hidden, maxPosts} (chat_setup_place_insert's rules)
-- Returns: one row: id (the new room)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   bad_chat_value (a name over 100 characters, a limit outside 0-9999, or a
--   member's value); bad_member; already_member (a seat or person twice);
--   moderator_place
--
-- New (plan 2026-12-23): every moderator of the game is added, with their
-- profile colour unless the list gives one (the old form added only the
-- ticked names, and moderators by a hidden field). A moderator who joins
-- later is added by the Moderators_ai trigger, as before.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_room_create`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_name varchar(255), IN p_max_post int,
    IN p_members longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator makes a chat room for the game, with its members and moderators'
BEGIN
  DECLARE v_room int unsigned;
  DECLARE v_place int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE v_seat, v_member bigint;
  DECLARE v_color, v_alias longtext;
  DECLARE v_profile, v_hidden tinyint;
  DECLARE v_max bigint;
  DECLARE c_members CURSOR FOR
    SELECT j.seat, j.member, j.color, j.profile = 'true', j.alias, j.hidden = 'true', j.max_posts
      FROM JSON_TABLE(COALESCE(p_members, '[]'), '$[*]' COLUMNS (
             n FOR ORDINALITY,
             seat bigint PATH '$.seat', member bigint PATH '$.user',
             color longtext PATH '$.color', profile longtext PATH '$.profileColor',
             alias longtext PATH '$.alias', hidden longtext PATH '$.hidden',
             max_posts bigint PATH '$.maxPosts')) j
     ORDER BY j.n;
  DECLARE c_moderators CURSOR FOR
    SELECT m.user_id FROM Moderators m
     WHERE m.game_id = p_game_id
       AND NOT EXISTS (SELECT 1 FROM Chat_users cu WHERE cu.room_id = v_room AND cu.user_id = m.user_id)
     ORDER BY m.user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_members IS NOT NULL AND (JSON_VALID(p_members) = 0 OR JSON_TYPE(p_members) <> 'ARRAY') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  IF CHAR_LENGTH(p_name) > 100 OR p_max_post < 0 OR p_max_post > 9999 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  INSERT INTO Chat_rooms (game_id, name, max_post, remaining_post, created)
  VALUES (p_game_id, COALESCE(NULLIF(TRIM(p_name), ''), 'Unnamed Chat Room'), p_max_post, p_max_post, NOW());
  SET v_room = LAST_INSERT_ID();

  OPEN c_members;
  each_member: LOOP
    SET v_done = 0;
    FETCH c_members INTO v_seat, v_member, v_color, v_profile, v_alias, v_hidden, v_max;
    IF v_done THEN LEAVE each_member; END IF;
    CALL chat_setup_place_insert(p_game_id, v_room, v_seat, v_member, v_color, v_profile, v_alias, v_hidden, v_max, v_place);
  END LOOP;
  CLOSE c_members;

  OPEN c_moderators;
  each_moderator: LOOP
    SET v_done = 0;
    FETCH c_moderators INTO v_member;
    IF v_done THEN LEAVE each_moderator; END IF;
    CALL chat_setup_place_insert(p_game_id, v_room, NULL, v_member, NULL, 1, NULL, 0, NULL, v_place);
  END LOOP;
  CLOSE c_moderators;

  CALL chat_setup_notify(p_game_id, v_room, NULL, 1);
  COMMIT;
  SELECT v_room AS id;
END
