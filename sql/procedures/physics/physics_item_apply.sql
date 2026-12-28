-- physics_item_apply: carry out one active item order (pick up, pass or
-- drop), and record what came of it (Item_orders.outcome; rebuild
-- migration 37).
--
-- Access: none
-- Called by: physics_process (scheduled runs, "run now") and
--   physics_item_orders (games that process items at once), inside their
--   transactions with the game's row locked (inventory:
--   werewolf/configure_physics_functions.php process_item_order,
--   give_item_to_player, give_item_to_loc)
-- Parameters: p_game_id, p_order_id (an active item order of the game)
-- Returns: OUT p_outcome
-- Errors: none
--
-- The seat must be alive; a fixed item never moves. Then:
--   pickup  the item lies where the seat stands, is obvious or concealed
--           (Todd, 2026-12-25), and the seat has room (its own item limit,
--           else the game's);
--   pass    the seat still holds it; the target seat is alive; a physical
--           item (not nonphys) needs both seats in the same location; the
--           target has room;
--   drop    the seat still holds it and stands somewhere: it lies there.
-- The change goes through physics_item_give (rooms, notices, description).
-- A refusal is told in the seat's mod chat, with the old wording where the
-- old code had one ("You cannot hold any more items.", "You were unable to
-- pass an item.").
-- Old bugs fixed: hidden and invisible items could be picked up with a
-- hand-made form; dead seats' orders ran; seats marked 'Alive' counted as
-- dead targets; a drop by a seat standing nowhere left the item with no
-- owner; a physical item could pass between two seats that stood nowhere.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_apply`(
    IN p_game_id int unsigned, IN p_order_id int unsigned, OUT p_outcome varchar(12))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Carry out one active item order (pick up, pass or drop), and record what came of it (Item_orders.outcome; rebuild migration 37).'
BEGIN
  DECLARE v_seat, v_item, v_target, v_holder, v_item_loc, v_loc, v_modchat, v_target_loc int unsigned DEFAULT NULL;
  DECLARE v_kind varchar(6) DEFAULT NULL;
  DECLARE v_vis, v_mob varchar(10) DEFAULT NULL;
  DECLARE v_dead tinyint DEFAULT 0;
  DECLARE v_target_ok tinyint DEFAULT 0;
  DECLARE v_msg varchar(200) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  SELECT o.seat_id, o.item_id, o.kind, o.target_seat_id INTO v_seat, v_item, v_kind, v_target
    FROM Item_orders o WHERE o.id = p_order_id AND o.game_id = p_game_id FOR UPDATE;
  SELECT i.seat_id, i.loc_id, i.visibility, i.mobility INTO v_holder, v_item_loc, v_vis, v_mob
    FROM Items i WHERE i.id = v_item FOR UPDATE;
  SET p_outcome = 'done';
  IF v_seat IS NULL THEN
    SET p_outcome = 'no_seat';
  ELSE
    SELECT s.loc_id, s.modchat_id, COALESCE(s.death_phase IN ('Day', 'Night'), 0) INTO v_loc, v_modchat, v_dead
      FROM Seats s WHERE s.id = v_seat;
    IF v_dead THEN
      SET p_outcome = 'dead';
    ELSEIF v_mob = 'fixed' THEN
      SET p_outcome = 'fixed', v_msg = 'That item can''t be moved.';
    ELSEIF v_kind = 'pickup' THEN
      IF v_loc IS NULL OR NOT (v_item_loc <=> v_loc) THEN
        SET p_outcome = 'not_here', v_msg = 'That item is no longer here.';
      ELSEIF v_vis NOT IN ('obvious', 'conceal') THEN
        SET p_outcome = 'hidden', v_msg = 'That item is no longer here.';
      ELSEIF NOT physics_seat_has_room(v_seat) THEN
        SET p_outcome = 'too_many', v_msg = 'You cannot hold any more items.';
      END IF;
    ELSEIF v_kind = 'pass' THEN
      SELECT 1, s.loc_id INTO v_target_ok, v_target_loc
        FROM Seats s
       WHERE s.id = v_target AND s.game_id = p_game_id AND s.id <> v_seat AND NOT COALESCE(s.death_phase IN ('Day', 'Night'), 0);
      IF NOT (v_holder <=> v_seat) THEN
        SET p_outcome = 'not_held', v_msg = 'You no longer have that item.';
      ELSEIF NOT v_target_ok THEN
        SET p_outcome = 'target_gone', v_msg = 'You were unable to pass an item.';
      ELSEIF v_mob <> 'nonphys' AND (v_loc IS NULL OR NOT (v_loc <=> v_target_loc)) THEN
        SET p_outcome = 'apart', v_msg = 'You were unable to pass an item.';
      ELSEIF NOT physics_seat_has_room(v_target) THEN
        SET p_outcome = 'too_many', v_msg = 'You were unable to pass an item.';
      END IF;
    ELSE
      IF NOT (v_holder <=> v_seat) THEN
        SET p_outcome = 'not_held', v_msg = 'You no longer have that item.';
      ELSEIF v_loc IS NULL THEN
        SET p_outcome = 'nowhere', v_msg = 'You have nowhere to drop that.';
      END IF;
    END IF;
  END IF;

  UPDATE Item_orders SET status = 'processed', outcome = p_outcome WHERE id = p_order_id;
  IF p_outcome = 'done' THEN
    IF v_kind = 'pickup' THEN
      CALL physics_item_give(p_game_id, v_item, v_seat, NULL, NULL);
    ELSEIF v_kind = 'pass' THEN
      CALL physics_item_give(p_game_id, v_item, v_target, NULL, NULL);
    ELSE
      CALL physics_item_give(p_game_id, v_item, NULL, NULL, v_loc);
    END IF;
  ELSEIF v_msg IS NOT NULL THEN
    CALL physics_notice(p_game_id, v_modchat, v_msg);
  END IF;
END
