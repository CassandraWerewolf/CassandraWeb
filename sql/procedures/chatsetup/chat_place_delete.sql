-- chat_place_delete: removes one chat place and keeps its alias and color for
-- its old messages.
--
-- Access: none
-- Called by: chat_place_remove and game_set_guests, inside their
--   transactions, after telling the live outbox (chat_setup_notify)
-- Parameters: p_place_id (a Chat_users row)
-- Returns: nothing
-- Errors: none
--
-- The member's messages, reactions and mentions stay. They name their author
-- through the place, so its alias and color are kept in Chat_former_places
-- first (replacing any kept from an earlier removal from the same room).
-- Without them the messages would show the member's user name and avatar
-- and tell the room who had been behind the alias. The procedures that name
-- a message's author use the kept alias only while the room has no live
-- place for that seat or person: someone added back posts under their new
-- place.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `chat_place_delete`(IN p_place_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Removes one chat place and keeps its alias and color for its old messages.'
BEGIN
  INSERT INTO Chat_former_places (room_id, seat_id, user_id, alias, color)
    SELECT cu.room_id, cu.seat_id, cu.user_id, cu.alias, cu.color
      FROM Chat_users cu
     WHERE cu.id = p_place_id
  ON DUPLICATE KEY UPDATE alias = VALUE(alias), color = VALUE(color);
  DELETE FROM Chat_users WHERE id = p_place_id;
END
