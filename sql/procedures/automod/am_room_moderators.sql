-- am_room_moderators: every moderator of the game gets a place in a room
-- (their profile colors), as chat_room_create gives them.
--
-- Access: none
-- Called by: am_step_apply, inside its transaction
-- Parameters: p_game_id (Games.id), p_room_id (Chat_rooms.id)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_room_moderators`(IN p_game_id int unsigned, IN p_room_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every moderator of the game gets a place in a room (their profile colors), as chat_room_create gives them.'
BEGIN
  DECLARE v_moderator, v_place int unsigned;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_moderators CURSOR FOR
    SELECT m.user_id FROM Moderators m
     WHERE m.game_id = p_game_id
       AND NOT EXISTS (SELECT 1 FROM Chat_users cu WHERE cu.room_id = p_room_id AND cu.user_id = m.user_id)
     ORDER BY m.user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  OPEN c_moderators;
  each_moderator: LOOP
    FETCH c_moderators INTO v_moderator;
    IF v_done THEN LEAVE each_moderator; END IF;
    CALL chat_setup_place_insert(p_game_id, p_room_id, NULL, v_moderator, NULL, 1, NULL, 0, NULL, v_place);
  END LOOP;
  CLOSE c_moderators;
END
