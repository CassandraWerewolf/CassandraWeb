-- physics_order_line: a player's physics order as a line in their seat's mod
-- chat ("<b>Move: North door</b>"), from the player (kind 'order'), with its
-- live event, as the old order page wrote it. No mod chat: nothing.
--
-- Access: none
-- Called by: physics_move_order, physics_item_orders (inventory:
--   werewolf/game_action.php, the Chat_messages inserts)
-- Parameters: p_game_id, p_seat_id, p_user_id (who sent it), p_html (the
--   line, already safe HTML)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_order_line`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_user_id int unsigned, IN p_html mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player''s physics order as a line in their seat''s mod chat ("<b>Move: North door</b>"), from the player (kind ''order''), with its live event, as the old order page wrote it. No mod chat: nothing.'
BEGIN
  DECLARE v_room int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  SELECT modchat_id INTO v_room FROM Seats WHERE id = p_seat_id;
  IF v_room IS NOT NULL THEN
    INSERT INTO Chat_messages (room_id, user_id, seat_id, message, post_time, kind)
    VALUES (v_room, p_user_id, p_seat_id, p_html, NOW(), 'order');
    CALL live_event_add('message', p_game_id, v_room, NULL, LAST_INSERT_ID(), NULL, p_seat_id, NULL);
  END IF;
END
