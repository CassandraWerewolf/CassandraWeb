-- chat_place_set: a moderator changes one place: color, alias, hidden, post
-- limit.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/chat/setup/rooms/:room/places/:place
--   (inventory: werewolf/configure_chat_functions.php submit_edit_chat, a
--   changed row; rpc:display_edit_dialog)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id,
--   p_place_id; p_changes: a JSON object with any of color (#rrggbb),
--   profileColor (true: the profile color of the person, the seat's holder
--   now for a seat), alias (null or empty: none), hidden (true or false), maxPosts (null: no
--   limit)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; place_not_found; moderator_place (hidden or a limit on a
--   moderator's place); bad_chat_value
--
-- Hidden members carry the old marker as their alias ("<!-- invis -->"), so
-- the 4.5c rules apply unchanged: hidden true sets it; an alias given while
-- hidden replaces it (the member shows again under that alias); hidden false
-- clears it. A new limit keeps what has been used (the Chat_users_bu
-- trigger), as before.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_place_id int unsigned,
    IN p_changes longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator changes one place: color, alias, hidden, post limit.'
BEGIN
  DECLARE v_moderator tinyint;
  DECLARE v_has_color, v_has_profile, v_has_alias, v_has_hidden, v_has_max tinyint;
  DECLARE v_color, v_alias longtext;
  DECLARE v_profile, v_hidden tinyint;
  DECLARE v_max bigint;
  DECLARE v_person int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_changes IS NULL OR JSON_VALID(p_changes) = 0 OR JSON_TYPE(p_changes) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  SET v_has_color = JSON_EXISTS(p_changes, '$.color'),
      v_has_profile = JSON_EXISTS(p_changes, '$.profileColor'),
      v_has_alias = JSON_EXISTS(p_changes, '$.alias'),
      v_has_hidden = JSON_EXISTS(p_changes, '$.hidden'),
      v_has_max = JSON_EXISTS(p_changes, '$.maxPosts'),
      v_color = JSON_VALUE(p_changes, '$.color'),
      v_profile = COALESCE(JSON_EXTRACT(p_changes, '$.profileColor') = 'true', 0),
      v_alias = NULLIF(JSON_VALUE(p_changes, '$.alias'), ''),
      v_hidden = COALESCE(JSON_EXTRACT(p_changes, '$.hidden') = 'true', 0),
      v_max = JSON_VALUE(p_changes, '$.maxPosts');
  IF (v_has_color AND (v_color IS NULL OR NOT (CAST(v_color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$')))
     OR (v_has_alias AND (CHAR_LENGTH(v_alias) > 50 OR CAST(v_alias AS BINARY) = '<!-- invis -->'))
     OR (v_has_max AND (v_max < 0 OR v_max > 9999)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;

  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  CALL chat_setup_place(p_game_id, p_room_id, p_place_id, 'any', v_moderator);
  IF v_moderator AND ((v_has_hidden AND v_hidden) OR (v_has_max AND v_max IS NOT NULL)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'moderator_place';
  END IF;

  IF v_has_profile AND v_profile THEN
    SELECT COALESCE(cu.user_id, (SELECT p.user_id FROM Players p WHERE p.seat_id = cu.seat_id ORDER BY p.holder_number DESC LIMIT 1))
      INTO v_person FROM Chat_users cu WHERE cu.id = p_place_id;
    SET v_color = COALESCE((SELECT b.chat_color FROM Bio b WHERE b.user_id = v_person), '#000000'),
        v_has_color = 1;
  END IF;

  UPDATE Chat_users
     SET color = IF(v_has_color, v_color, color),
         alias = CASE
                   WHEN v_has_hidden AND v_hidden THEN '<!-- invis -->'
                   WHEN v_has_alias THEN v_alias
                   WHEN v_has_hidden AND CAST(alias AS BINARY) <=> '<!-- invis -->' THEN NULL
                   ELSE alias
                 END,
         max_post = IF(v_has_max, v_max, max_post)
   WHERE id = p_place_id;
  CALL chat_setup_notify(p_game_id, p_room_id, p_place_id, 1);
  COMMIT;
END
