-- order_current_fill: the orders that count today for a seat, into the
-- temporary table order_current_list (replaced on each call).
--
-- Access: none
-- Called by: order_current, order_status, order_submit (inventory:
--   werewolf/php/game_orders.php, game_order_current)
-- Parameters: p_game_id, p_seat_id; p_group: the seat's order group, or NULL;
--   p_day: the game's day
-- Returns: nothing; order_current_list holds one row per action: the
--   Game_orders row (id, user_id, seat_id, desc, target_id, target_daykill,
--   user_text, last_updated) of its latest order today
-- Errors: none
--
-- For each action, the latest order today from the seat (in a group, from
-- any seat in the group); a cancel as the latest order means none. Actions
-- compare as the old code did: case and trailing spaces ignored (the
-- column's collation). New (Todd, 2026-12-24): orders belong to the seat, so
-- a replacement's list includes what the seat ordered before they took it.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_current_fill`(
    IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_group varchar(50), IN p_day int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The orders that count today for a seat, into the temporary table order_current_list (replaced on each call).'
BEGIN
  DROP TEMPORARY TABLE IF EXISTS order_current_list;
  CREATE TEMPORARY TABLE order_current_list ENGINE=MEMORY
  SELECT x.id, x.user_id, x.seat_id, x.`desc`, x.target_id, x.target_daykill, x.user_text, x.last_updated
    FROM (SELECT o.id, o.user_id, o.seat_id, o.`desc`, o.target_id, o.target_daykill, o.user_text, o.cancel, o.last_updated,
                 ROW_NUMBER() OVER (PARTITION BY o.`desc` ORDER BY o.last_updated DESC, o.id DESC) AS rn
            FROM Game_orders o
           WHERE o.game_id = p_game_id AND o.day = p_day
             AND (o.seat_id = p_seat_id
                  OR (p_group IS NOT NULL
                      AND o.seat_id IN (SELECT s.id FROM Seats s WHERE s.game_id = p_game_id AND s.ga_group = p_group)))) x
   WHERE x.rn = 1 AND x.cancel IS NULL;
END
