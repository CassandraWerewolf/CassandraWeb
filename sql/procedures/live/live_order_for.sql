-- live_order_for: whether a change to a seat's game orders concerns a viewer,
-- for the live stream.
--
-- Access: player, staff, admin
-- Called by: server/src/live/hub.ts (order and order_lock events)
-- Parameters: p_user_id (the viewer), p_game_id; p_seat_id: the seat whose
--   orders changed (NULL: the game's order setup changed, which concerns
--   every seat)
-- Returns: one row: concerns (1 or 0)
-- Errors: none
--
-- As the order pages (order_history, order_log): the game's editors
-- (perm_can_edit_game) see every order; a player sees their own seat's and
-- their group's (the seat they give orders from now, order_seat_id). Nobody
-- else hears of it, not even that a seat gave an order.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_order_for`(IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Whether a change to a seat''s game orders concerns a viewer, for the live stream.'
BEGIN
  DECLARE v_mine int unsigned;
  SET v_mine = order_seat_id(p_user_id, p_game_id);
  SELECT (perm_can_edit_game(p_user_id, p_game_id)
          OR (v_mine IS NOT NULL
              AND (p_seat_id IS NULL OR v_mine = p_seat_id
                   OR EXISTS (SELECT 1 FROM Seats a JOIN Seats b ON b.game_id = a.game_id
                               WHERE a.id = v_mine AND b.id = p_seat_id AND a.game_id = p_game_id
                                 AND NULLIF(a.ga_group, '') = NULLIF(b.ga_group, ''))))) IS TRUE AS concerns;
END
