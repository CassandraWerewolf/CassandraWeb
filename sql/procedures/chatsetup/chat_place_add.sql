-- chat_place_add: a moderator puts a seat, another moderator or a guest in a
-- room.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/chat/setup/rooms/:room/places (inventory:
--   werewolf/configure_chat_functions.php submit_edit_chat, a newly ticked
--   name; rpc:display_edit_dialog)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_room_id;
--   p_member: a JSON object {seat | user, color, profileColor, alias, hidden,
--   maxPosts} (chat_setup_place_insert's rules)
-- Returns: one row: id (the new place)
-- Errors: game_not_found; game_canceled; not_editor; chat_setup_closed;
--   room_not_found; bad_member; already_member; moderator_place;
--   bad_chat_value
--
-- Changed on purpose (Todd, 2026-12-24): places change one at a time, not by
-- saving the whole list, so two moderators editing one room can't overwrite
-- each other.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_add`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_room_id int unsigned, IN p_member longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator puts a seat, another moderator or a guest in a room.'
BEGIN
  DECLARE v_place int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF p_member IS NULL OR JSON_VALID(p_member) = 0 OR JSON_TYPE(p_member) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_chat_value';
  END IF;
  START TRANSACTION;
  CALL chat_setup_lock(p_user_id, p_game_id);
  CALL chat_setup_room(p_game_id, p_room_id);
  CALL chat_setup_place_insert(p_game_id, p_room_id,
    JSON_VALUE(p_member, '$.seat'), JSON_VALUE(p_member, '$.user'),
    JSON_VALUE(p_member, '$.color'), COALESCE(JSON_EXTRACT(p_member, '$.profileColor') = 'true', 0),
    JSON_VALUE(p_member, '$.alias'), COALESCE(JSON_EXTRACT(p_member, '$.hidden') = 'true', 0),
    JSON_VALUE(p_member, '$.maxPosts'), v_place);
  CALL chat_setup_notify(p_game_id, p_room_id, v_place, 1);
  COMMIT;
  SELECT v_place AS id;
END
