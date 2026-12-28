-- physics_me: what a player sees on their physics order form: where their
-- seat stands, the exits they may take, the items lying there that they may
-- pick up, what they hold, the living seats they may pass to, their active
-- orders and when orders are processed.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/physics/me (inventory:
--   werewolf/game_chat_functions.php phys_order_input)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: seat_id, location (JSON {id, name, description} or
--   null), moves_used, move_limit (the seat's own, else the game's; null:
--   none), item_limit (the same), and JSON arrays: exits [{id, name}],
--   items_here [{id, name, mobility}], my_items [{id, name, mobility,
--   description}], seats [{id, name, here}], item_orders [{id, item,
--   itemName, kind, target, targetName}], schedule [{type, frequency,
--   minute, hour, lastRun}]; move_order (JSON {id, exit, exitName} or null)
-- Errors: game_not_found; no_seat; dead
--
-- An exit is offered when it leads from the seat's location and needs no
-- key, or the seat holds an item of the key's template. Items here: lying
-- in that location, obvious or concealed, and not fixed (Todd, 2026-12-25:
-- hidden and invisible items can't be picked up). Lock and None/Search
-- visibility of locations are kept with no effect (Todd, 2026-12-25).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_me`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'What a player sees on their physics order form: where their seat stands, the exits they may take, the items lying there that they may pick up, what they hold, the living seats they may pass to, their active orders and when orders are processed.'
BEGIN
  DECLARE v_seat, v_loc int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  CALL physics_player_seat(p_user_id, p_game_id, v_seat);
  SELECT loc_id INTO v_loc FROM Seats WHERE id = v_seat;

  SELECT s.id AS seat_id,
         (SELECT JSON_OBJECT('id', l.id, 'name', l.name, 'description', l.description)
            FROM Locations l WHERE l.id = s.loc_id) AS location,
         s.phys_moves AS moves_used,
         COALESCE(s.phys_move_limit, g.phys_move_limit) AS move_limit,
         COALESCE(s.phys_item_limit, g.phys_item_limit) AS item_limit,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', e.id, 'name', e.name) ORDER BY e.name, e.id), '[]')
            FROM Loc_exits le JOIN Exits e ON e.id = le.exit_id
           WHERE le.loc_from_id = v_loc AND e.game_id = p_game_id
             AND (e.template_id IS NULL
                  OR EXISTS (SELECT 1 FROM Items k WHERE k.seat_id = v_seat AND k.template_id = e.template_id))) AS exits,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', i.id, 'name', i.name, 'mobility', i.mobility) ORDER BY i.name, i.id), '[]')
            FROM Items i
           WHERE i.loc_id = v_loc AND i.game_id = p_game_id
             AND i.visibility IN ('obvious', 'conceal') AND i.mobility <> 'fixed') AS items_here,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', i.id, 'name', i.name, 'mobility', i.mobility,
                                                    'description', i.description) ORDER BY i.name, i.id), '[]')
            FROM Items i WHERE i.seat_id = v_seat) AS my_items,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', o.id, 'name', physics_seat_name(o.id),
                                                    'here', v_loc IS NOT NULL AND o.loc_id <=> v_loc) ORDER BY o.id), '[]')
            FROM Seats o
           WHERE o.game_id = p_game_id AND o.id <> v_seat
             AND NOT COALESCE(o.death_phase IN ('Day', 'Night'), 0)
             AND EXISTS (SELECT 1 FROM Players p WHERE p.seat_id = o.id)) AS seats,
         (SELECT JSON_OBJECT('id', m.id, 'exit', m.exit_id, 'exitName', e.name)
            FROM Move_orders m JOIN Exits e ON e.id = m.exit_id
           WHERE m.seat_id = v_seat AND m.status = 'active' ORDER BY m.id DESC LIMIT 1) AS move_order,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', io.id, 'item', io.item_id, 'itemName', i.name, 'kind', io.kind,
                                                    'target', io.target_seat_id,
                                                    'targetName', IF(io.target_seat_id IS NULL, NULL, physics_seat_name(io.target_seat_id)))
                                        ORDER BY io.id), '[]')
            FROM Item_orders io JOIN Items i ON i.id = io.item_id
           WHERE io.seat_id = v_seat AND io.status = 'active') AS item_orders,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('type', pp.type, 'frequency', pp.frequency, 'minute', pp.minute,
                                                    'hour', pp.hour, 'lastRun', DATE_FORMAT(pp.last_run, '%Y-%m-%d %H:%i:%s'))
                                        ORDER BY pp.type), '[]')
            FROM Physics_processing pp WHERE pp.game_id = p_game_id) AS schedule
    FROM Seats s JOIN Games g ON g.id = s.game_id
   WHERE s.id = v_seat;
END
