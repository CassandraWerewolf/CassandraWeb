-- physics_room_check: the chat room a physics record names, made or checked.
--
-- Access: none
-- Called by: physics_item_fields, physics_location_save and physics_seat_set,
--   inside their transactions
-- Parameters: p_game_id; p_json, p_path: the field ('$.room'): a room id,
--   null (no room) or, when p_allow_new, "new" (a room named p_name with
--   every moderator of the game in it, as chat_room_create; inventory:
--   werewolf/configure_physics_functions.php create_room_for_loc)
-- Returns: OUT p_room_id
-- Errors: room_not_found (not a room of this game); bad_physics_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_room_check`(
    IN p_game_id int unsigned, IN p_json longtext, IN p_path varchar(40), IN p_allow_new tinyint,
    IN p_name varchar(100), OUT p_room_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The chat room a physics record names, made or checked.'
BEGIN
  DECLARE v_value longtext DEFAULT JSON_EXTRACT(p_json, p_path);
  DECLARE v_member int unsigned;
  DECLARE v_place int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_moderators CURSOR FOR SELECT m.user_id FROM Moderators m WHERE m.game_id = p_game_id ORDER BY m.user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  SET p_room_id = NULL;
  IF v_value IS NOT NULL AND JSON_TYPE(v_value) = 'STRING' AND JSON_UNQUOTE(v_value) = 'new' AND p_allow_new THEN
    INSERT INTO Chat_rooms (game_id, name, created) VALUES (p_game_id, p_name, NOW());
    SET p_room_id = LAST_INSERT_ID();
    OPEN c_moderators;
    each_moderator: LOOP
      SET v_done = 0;
      FETCH c_moderators INTO v_member;
      IF v_done THEN LEAVE each_moderator; END IF;
      CALL chat_setup_place_insert(p_game_id, p_room_id, NULL, v_member, NULL, 1, NULL, 0, NULL, v_place);
    END LOOP;
    CLOSE c_moderators;
    CALL chat_setup_notify(p_game_id, p_room_id, NULL, 1);
  ELSE
    SET p_room_id = physics_json_id(p_json, p_path);
    IF p_room_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Chat_rooms WHERE id = p_room_id AND game_id = p_game_id) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'room_not_found';
    END IF;
  END IF;
END
