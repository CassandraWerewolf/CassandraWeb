-- order_log: every game order in a game, for its editors.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders/log (server/src/api/routes/orders.ts; inventory:
--   werewolf/game_chat_functions.php, game_order_logx and game_order_log as
--   a moderator sees them)
-- Parameters: p_user_id, p_game_id; p_day: one day only (NULL: every day)
-- Returns: one row per order, newest first: id, day, seat_id (NULL for some
--   old orders), player (who typed it), role_type (the seat's role type),
--   group_name, action, target (a name, "Day kill victim", or NULL),
--   daykill, note, cancelled, at. An old-style cancel's target and note are
--   left out (as order_history).
-- Errors: not_allowed (you aren't an editor of the game: perm_can_edit_game)
--
-- Changed on purpose: the game's editors (its moderators, and admins once it
-- is Finished), as every moderator tool in the rebuild; the old page asked
-- is_moderator only.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_log`(IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_day int)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every game order in a game, for its editors.'
BEGIN
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT o.id, o.day, o.seat_id, u.name AS player, r.`type` AS role_type, NULLIF(s.ga_group, '') AS group_name,
         o.`desc` AS action,
         IF(o.cancel <=> 1, NULL, IF(o.target_daykill, 'Day kill victim', t.name)) AS target,
         o.target_daykill AND NOT (o.cancel <=> 1) AS daykill,
         IF(o.cancel <=> 1, '', o.user_text) AS note,
         o.cancel IS NOT NULL AS cancelled, o.last_updated AS at
    FROM Game_orders o
    JOIN Users u ON u.id = o.user_id
    LEFT JOIN Seats s ON s.id = o.seat_id
    LEFT JOIN Roles r ON r.id = s.role_id
    LEFT JOIN Users t ON t.id = o.target_id
   WHERE o.game_id = p_game_id AND (p_day IS NULL OR o.day = p_day)
   ORDER BY o.last_updated DESC, o.id DESC;
END
