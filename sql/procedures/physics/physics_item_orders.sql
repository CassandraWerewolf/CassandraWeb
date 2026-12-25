-- physics_item_orders: a player's item orders, sent together from the order
-- form: pick up an item lying where the seat stands, pass an item it holds
-- to another living seat, drop an item it holds, or keep it (cancel its
-- order). Each order replaces the seat's active order for that item, and
-- goes to the seat's mod chat as a line from the player. When the game
-- processes items at once (schedule 'immediate'), they are carried out now,
-- in the order given.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/orders/items, DELETE
--   /api/games/:id/physics/orders/items/:item (inventory:
--   werewolf/game_action.php, the item part)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_orders: a JSON
--   array (1-50) of {item, kind: 'pickup'|'pass'|'drop'|'keep', target (pass
--   only: a seat id)}, each item once
-- Returns: one row: results, a JSON array of {item, kind, order (the new
--   order's id; null for keep), canceled (an active order was replaced or
--   canceled), outcome (when carried out now; else null)}
-- Errors: game_not_found; no_seat; dead; bad_item_order (not a list, a
--   kind unknown, an item twice, a target where none belongs);
--   bad_physics_value (an id that isn't a whole number); item_not_found (not
--   an item the seat may order: see physics_me; keep: an item it holds or
--   has an active order for); bad_target (pass: not another living seat with
--   a holder, or a physical item to a seat in another place, or while
--   standing nowhere); nothing_to_cancel (keep with no active order)
--
-- Orders belong to the seat (Todd, 2026-12-25), so a replacement takes them
-- over; user_id keeps who gave it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_item_orders`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_orders longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player''s item orders, sent together from the order form: pick up an item lying where the seat stands, pass an item it holds to another living seat, drop an item it holds, or keep it (cancel its order). Each order replaces the seat''s active order for that item, and goes to the seat''s mod chat as a line from the player. When the game processes items at once (schedule ''immediate''), they are carried out now, in the order given.'
BEGIN
  DECLARE v_seat, v_loc, v_found, v_item, v_target, v_target_loc, v_order int unsigned DEFAULT NULL;
  DECLARE v_n, v_i, v_j int DEFAULT 0;
  DECLARE v_kind varchar(10);
  DECLARE v_name, v_target_name varchar(100);
  DECLARE v_mob varchar(10);
  DECLARE v_canceled tinyint DEFAULT 0;
  DECLARE v_outcome varchar(12) DEFAULT NULL;
  DECLARE v_results longtext DEFAULT '[]';
  DECLARE v_immediate tinyint DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_orders IS NULL OR JSON_VALID(p_orders) = 0 OR JSON_TYPE(p_orders) <> 'ARRAY'
     OR JSON_LENGTH(p_orders) NOT BETWEEN 1 AND 50 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_item_order';
  END IF;
  SET v_n = JSON_LENGTH(p_orders);

  START TRANSACTION;
  SELECT id INTO v_found FROM Games WHERE id = p_game_id FOR UPDATE;
  CALL physics_player_seat(p_user_id, p_game_id, v_seat);
  SELECT loc_id INTO v_loc FROM Seats WHERE id = v_seat FOR UPDATE;
  SET v_immediate = EXISTS (SELECT 1 FROM Physics_processing WHERE game_id = p_game_id AND type = 'item' AND frequency = 'immediate');

  -- Check every order first, so nothing is saved when one is wrong.
  WHILE v_i < v_n DO
    IF JSON_TYPE(JSON_EXTRACT(p_orders, CONCAT('$[', v_i, ']'))) <> 'OBJECT' THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_item_order';
    END IF;
    SET v_item = physics_json_id(p_orders, CONCAT('$[', v_i, '].item'));
    SET v_kind = JSON_UNQUOTE(JSON_EXTRACT(p_orders, CONCAT('$[', v_i, '].kind')));
    SET v_target = physics_json_id(p_orders, CONCAT('$[', v_i, '].target'));
    IF v_item IS NULL OR v_kind IS NULL OR v_kind NOT IN ('pickup', 'pass', 'drop', 'keep')
       OR (v_kind = 'pass') <> (v_target IS NOT NULL) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_item_order';
    END IF;
    SET v_j = 0;
    WHILE v_j < v_i DO
      IF physics_json_id(p_orders, CONCAT('$[', v_j, '].item')) = v_item THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_item_order';
      END IF;
      SET v_j = v_j + 1;
    END WHILE;
    SET v_mob = NULL;
    IF v_kind = 'pickup' THEN
      SELECT i.mobility INTO v_mob FROM Items i
       WHERE i.id = v_item AND i.game_id = p_game_id AND v_loc IS NOT NULL AND i.loc_id = v_loc
         AND i.visibility IN ('obvious', 'conceal') AND i.mobility <> 'fixed';
    ELSEIF v_kind = 'keep' THEN
      SELECT i.mobility INTO v_mob FROM Items i
       WHERE i.id = v_item AND i.game_id = p_game_id
         AND (i.seat_id = v_seat
              OR EXISTS (SELECT 1 FROM Item_orders o WHERE o.seat_id = v_seat AND o.item_id = i.id AND o.status = 'active'));
    ELSE
      SELECT i.mobility INTO v_mob FROM Items i WHERE i.id = v_item AND i.seat_id = v_seat;
    END IF;
    IF v_mob IS NULL THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'item_not_found';
    END IF;
    IF v_kind = 'keep' AND NOT EXISTS (SELECT 1 FROM Item_orders o WHERE o.seat_id = v_seat AND o.item_id = v_item AND o.status = 'active') THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nothing_to_cancel';
    END IF;
    IF v_kind = 'pass' THEN
      SET v_found = NULL, v_target_loc = NULL;
      SELECT s.id, s.loc_id INTO v_found, v_target_loc FROM Seats s
       WHERE s.id = v_target AND s.game_id = p_game_id AND s.id <> v_seat
         AND NOT COALESCE(s.death_phase IN ('Day', 'Night'), 0)
         AND EXISTS (SELECT 1 FROM Players p WHERE p.seat_id = s.id);
      IF v_found IS NULL OR (v_mob <> 'nonphys' AND (v_loc IS NULL OR NOT (v_loc <=> v_target_loc))) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_target';
      END IF;
    END IF;
    SET v_i = v_i + 1;
  END WHILE;

  -- Save them, in the order given.
  SET v_i = 0;
  WHILE v_i < v_n DO
    SET v_item = physics_json_id(p_orders, CONCAT('$[', v_i, '].item'));
    SET v_kind = JSON_UNQUOTE(JSON_EXTRACT(p_orders, CONCAT('$[', v_i, '].kind')));
    SET v_target = physics_json_id(p_orders, CONCAT('$[', v_i, '].target'));
    SELECT name INTO v_name FROM Items WHERE id = v_item;
    UPDATE Item_orders SET status = 'canceled' WHERE seat_id = v_seat AND item_id = v_item AND status = 'active';
    SET v_canceled = ROW_COUNT() > 0, v_order = NULL;
    IF v_kind = 'keep' THEN
      CALL physics_order_line(p_game_id, v_seat, p_user_id, CONCAT('<b>Keep ', physics_html(v_name), '</b>'));
    ELSE
      INSERT INTO Item_orders (user_id, seat_id, game_id, item_id, kind, target_seat_id)
      VALUES (p_user_id, v_seat, p_game_id, v_item, v_kind, v_target);
      SET v_order = LAST_INSERT_ID();
      IF v_kind = 'pickup' THEN
        CALL physics_order_line(p_game_id, v_seat, p_user_id, CONCAT('<b>Pickup ', physics_html(v_name), '</b>'));
      ELSEIF v_kind = 'drop' THEN
        CALL physics_order_line(p_game_id, v_seat, p_user_id, CONCAT('<b>Drop ', physics_html(v_name), '</b>'));
      ELSE
        SET v_target_name = physics_seat_name(v_target);
        CALL physics_order_line(p_game_id, v_seat, p_user_id,
          CONCAT('<b>Pass ', physics_html(v_name), ' to ', physics_html(v_target_name), '</b>'));
      END IF;
    END IF;
    SET v_results = JSON_ARRAY_APPEND(v_results, '$',
      -- (CAST: MariaDB writes a variable's number into JSON as text.)
      JSON_OBJECT('item', CAST(v_item AS SIGNED), 'kind', v_kind, 'order', CAST(v_order AS SIGNED),
                  'canceled', v_canceled = 1, 'outcome', NULL));
    SET v_i = v_i + 1;
  END WHILE;

  -- At once: carry them out in the order given.
  IF v_immediate THEN
    SET v_i = 0;
    WHILE v_i < v_n DO
      IF JSON_TYPE(JSON_EXTRACT(v_results, CONCAT('$[', v_i, '].order'))) <> 'NULL' THEN
        SET v_order = JSON_EXTRACT(v_results, CONCAT('$[', v_i, '].order'));
        CALL physics_item_apply(p_game_id, v_order, v_outcome);
        SET v_results = JSON_SET(v_results, CONCAT('$[', v_i, '].outcome'), v_outcome);
      END IF;
      SET v_i = v_i + 1;
    END WHILE;
  END IF;
  COMMIT;
  SELECT v_results AS results;
END
