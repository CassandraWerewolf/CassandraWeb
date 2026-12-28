-- physics_room_close: a seat loses a physics room (it left the location, or
-- gave up the item): its place is closed from now and locked On, with
-- Cassandra's notice. Nothing happens when the seat still has a way in (its
-- location's room, or another item's), or its place is closed already.
--
-- Access: none
-- Called by: physics_item_give, physics_item_resync, physics_location_sync and
--   physics_seat_place (inventory: werewolf/configure_physics_functions.php
--   remove_player_from_loc and on_item_change_owner, their chat part)
-- Parameters: p_game_id, p_seat_id, p_room_id; p_html: the notice ("X has
--   left <place>"), already safe HTML
-- Returns: nothing
-- Errors: none
--
-- Call it after the change that took the way in away (the seat moved, the
-- item changed hands), so the check sees the world as it now is. A Secure
-- lock stays Secure.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_room_close`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_room_id int unsigned, IN p_html mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A seat loses a physics room (it left the location, or gave up the item): its place is closed from now and locked On, with Cassandra''s notice. Nothing happens when the seat still has a way in (its location''s room, or another item''s), or its place is closed already.'
BEGIN
  DECLARE v_place int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_place = NULL;

  IF p_room_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM Seats s JOIN Locations l ON l.id = s.loc_id WHERE s.id = p_seat_id AND l.room_id = p_room_id)
     AND NOT EXISTS (SELECT 1 FROM Items i WHERE i.seat_id = p_seat_id AND i.room_id = p_room_id) THEN
    SELECT cu.id INTO v_place FROM Chat_users cu
     WHERE cu.room_id = p_room_id AND cu.seat_id = p_seat_id AND cu.`close` IS NULL FOR UPDATE;
    IF v_place IS NOT NULL THEN
      UPDATE Chat_users SET `close` = NOW(), `lock` = IF(`lock` = 'Secure', 'Secure', 'On') WHERE id = v_place;
      CALL physics_notice(p_game_id, p_room_id, p_html);
      CALL chat_setup_notify(p_game_id, p_room_id, v_place, 1);
    END IF;
  END IF;
END
