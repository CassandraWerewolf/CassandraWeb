-- physics_orders_view: a game's physics orders for its moderators: the
-- active ones, and the last 200 processed or canceled of each kind, with
-- what came of them.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/physics/orders (inventory:
--   werewolf/configure_physics_functions.php, the orders lists)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: moves and items, JSON arrays, newest first, of {id,
--   seat, seatName, sentBy, status, outcome, time} and, for moves, exit,
--   exitName; for items, item, itemName, kind, target, targetName
-- Errors: game_not_found; not_editor
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_orders_view`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s physics orders for its moderators: the active ones, and the last 200 processed or canceled of each kind, with what came of them.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;
  SELECT
    (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
              'id', m.id, 'seat', m.seat_id, 'seatName', IF(m.seat_id IS NULL, NULL, physics_seat_name(m.seat_id)),
              'sentBy', u.name, 'exit', m.exit_id, 'exitName', e.name, 'status', m.status, 'outcome', m.outcome,
              'time', DATE_FORMAT(m.last_updated, '%Y-%m-%d %H:%i:%s')) ORDER BY m.status <> 'active', m.id DESC), '[]')
       FROM (SELECT * FROM Move_orders WHERE game_id = p_game_id AND status = 'active'
             UNION ALL
             (SELECT * FROM Move_orders WHERE game_id = p_game_id AND status <> 'active' ORDER BY id DESC LIMIT 200)) m
       LEFT JOIN Exits e ON e.id = m.exit_id
       LEFT JOIN Users u ON u.id = m.user_id) AS moves,
    (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT(
              'id', o.id, 'seat', o.seat_id, 'seatName', IF(o.seat_id IS NULL, NULL, physics_seat_name(o.seat_id)),
              'sentBy', u.name, 'item', o.item_id, 'itemName', i.name, 'kind', o.kind,
              'target', o.target_seat_id, 'targetName', IF(o.target_seat_id IS NULL, NULL, physics_seat_name(o.target_seat_id)),
              'status', o.status, 'outcome', o.outcome,
              'time', DATE_FORMAT(o.last_updated, '%Y-%m-%d %H:%i:%s')) ORDER BY o.status <> 'active', o.id DESC), '[]')
       FROM (SELECT * FROM Item_orders WHERE game_id = p_game_id AND status = 'active'
             UNION ALL
             (SELECT * FROM Item_orders WHERE game_id = p_game_id AND status <> 'active' ORDER BY id DESC LIMIT 200)) o
       LEFT JOIN Items i ON i.id = o.item_id
       LEFT JOIN Users u ON u.id = o.user_id) AS items;
END
