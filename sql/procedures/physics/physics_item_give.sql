-- physics_item_give: an item changes hands (a seat, a person with no seat,
-- a location, or nobody), with what follows for seats: the item's chat
-- room (lost with "X no longer has <item>" when the seat has no other way
-- in; gained with "X has acquired <item>", under the item's room alias when
-- it has one), and the item's description sent to the new holder's mod chat.
--
-- Access: none
-- Called by: physics_item_add, physics_item_set, physics_item_delete,
--   physics_template_delete (and phase 6's item processing)
--   (inventory: werewolf/configure_physics_functions.php on_item_change_owner,
--   give_item_to_player, give_item_to_loc)
-- Parameters: p_game_id; p_item_id (an item of the game); the new owner:
--   at most one of p_seat_id, p_user_id, p_loc_id (all NULL: nobody). The
--   caller has checked them.
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_give`(
    IN p_game_id int unsigned, IN p_item_id int unsigned,
    IN p_seat_id int unsigned, IN p_user_id int unsigned, IN p_loc_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An item changes hands (a seat, a person with no seat, a location, or nobody), with what follows for seats: the item''s chat room (lost with "X no longer has <item>" when the seat has no other way in; gained with "X has acquired <item>", under the item''s room alias when it has one), and the item''s description sent to the new holder''s mod chat.'
BEGIN
  DECLARE v_seat, v_user, v_loc, v_room, v_modchat int unsigned DEFAULT NULL;
  DECLARE v_alias varchar(50);
  DECLARE v_color varchar(7);
  DECLARE v_name varchar(100);
  DECLARE v_desc mediumtext;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT i.seat_id, i.user_id, i.loc_id, i.room_id, NULLIF(i.room_alias, ''), NULLIF(i.room_color, ''), i.name, i.description
    INTO v_seat, v_user, v_loc, v_room, v_alias, v_color, v_name, v_desc
    FROM Items i WHERE i.id = p_item_id FOR UPDATE;
  IF NOT (v_seat <=> p_seat_id AND v_user <=> p_user_id AND v_loc <=> p_loc_id) THEN
    UPDATE Items SET seat_id = p_seat_id, user_id = p_user_id, loc_id = p_loc_id WHERE id = p_item_id;

    IF v_seat IS NOT NULL AND NOT (v_seat <=> p_seat_id) THEN
      CALL physics_room_close(p_game_id, v_seat, v_room,
        CONCAT(physics_html(COALESCE(v_alias, physics_seat_name(v_seat))), ' no longer has ', physics_html(v_name)));
    END IF;
    IF p_seat_id IS NOT NULL AND NOT (v_seat <=> p_seat_id) THEN
      CALL physics_room_open(p_game_id, p_seat_id, v_room, v_alias, v_color,
        CONCAT(physics_html(COALESCE(v_alias, physics_seat_name(p_seat_id))), ' has acquired ', physics_html(v_name)));
      IF COALESCE(v_desc, '') <> '' THEN
        SELECT s.modchat_id INTO v_modchat FROM Seats s WHERE s.id = p_seat_id;
        CALL physics_notice(p_game_id, v_modchat, CONCAT('<b>', physics_html(v_name), '</b>: ', v_desc));
      END IF;
    END IF;
  END IF;
END
