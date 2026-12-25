-- order_history: every game order of your seat in a game (and in a group,
-- your group's), newest first.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders/history (server/src/api/routes/orders.ts; inventory:
--   werewolf/php/game_orders.php, game_order_history;
--   werewolf/game_chat_functions.php, game_order_logx as a player sees it)
-- Parameters: p_user_id, p_game_id
-- Returns: one row per order, newest first: id, day, player (who typed it),
--   mine (from your seat), action, target (a name, "Day kill victim", or
--   NULL), daykill, note, cancelled, at. An old-style cancel (cancel = 1)
--   carries only what its form had selected, so its target and note are
--   left out (NULL, '').
-- Errors: no_seat (as order_view)
--
-- New (Todd, 2026-12-24): by seat, so a replacement sees the orders the seat
-- gave before they took it, each with who typed it. The group is the seats'
-- groups now, as the old code read them.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_history`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every game order of your seat in a game (and in a group, your group''s), newest first.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  SELECT o.id, o.day, u.name AS player, o.seat_id = v_seat AS mine, o.`desc` AS action,
         IF(o.cancel <=> 1, NULL, IF(o.target_daykill, 'Day kill victim', t.name)) AS target,
         o.target_daykill AND NOT (o.cancel <=> 1) AS daykill,
         IF(o.cancel <=> 1, '', o.user_text) AS note,
         o.cancel IS NOT NULL AS cancelled, o.last_updated AS at
    FROM Game_orders o
    JOIN Users u ON u.id = o.user_id
    LEFT JOIN Users t ON t.id = o.target_id
   WHERE o.game_id = p_game_id
     AND (o.seat_id = v_seat
          OR (v_group IS NOT NULL
              AND o.seat_id IN (SELECT s.id FROM Seats s WHERE s.game_id = p_game_id AND s.ga_group = v_group)))
   ORDER BY o.last_updated DESC, o.id DESC;
END
