-- order_view: your game order form for a game: your actions and settings.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/orders (server/src/api/routes/orders.ts; inventory:
--   werewolf/api/game_actions.php, werewolf/game_chat_functions.php
--   game_order_input)
-- Parameters: p_user_id, p_game_id
-- Returns: one row: day, phase ('day' or 'night'), actions (a JSON array of
--   your actions), target_type (none, alive, dead or all), note_allowed,
--   group_name (NULL: none), locked, alive
-- Errors: no_seat (you hold no seat in this game now, or it isn't In Progress)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_view`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your game order form for a game: your actions and settings.'
BEGIN
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  CALL order_seat(p_user_id, p_game_id, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
  SELECT v_day AS day, v_phase AS phase, v_actions AS actions, v_type AS target_type, v_note AS note_allowed,
         v_group AS group_name, v_locked AS locked, v_alive AS alive;
END
