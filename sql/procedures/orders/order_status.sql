-- order_status: your game order state in each running game where you hold a
-- seat, for the game cards.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/mine (step 5.2; inventory: werewolf/php/game_orders.php,
--   game_order_status; werewolf/api/games.php action_status)
-- Parameters: p_user_id
-- Returns: one row per game In Progress where you hold a seat now, by game:
--   game_id, action_count (your actions; case and trailing spaces ignored),
--   order_count (how many of them have an order that counts today, yours or
--   your group's), locked, alive
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_status`(IN p_user_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Your game order state in each running game where you hold a seat, for the game cards.'
BEGIN
  DECLARE v_done boolean DEFAULT FALSE;
  DECLARE v_game int unsigned;
  DECLARE v_seat int unsigned;
  DECLARE v_day int;
  DECLARE v_phase varchar(5);
  DECLARE v_alive, v_locked, v_note boolean;
  DECLARE v_group varchar(50);
  DECLARE v_type varchar(5);
  DECLARE v_actions longtext;
  DECLARE c_games CURSOR FOR
    SELECT DISTINCT p.game_id FROM Players p JOIN Games g ON g.id = p.game_id
     WHERE p.user_id = p_user_id AND g.status = 'In Progress'
       AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number);
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = TRUE;

  DROP TEMPORARY TABLE IF EXISTS order_status_list;
  CREATE TEMPORARY TABLE order_status_list (
    game_id int unsigned NOT NULL PRIMARY KEY,
    action_count int unsigned NOT NULL,
    order_count int unsigned NOT NULL,
    locked boolean NOT NULL,
    alive boolean NOT NULL
  ) ENGINE=MEMORY;
  IF perm_active_level(p_user_id) IS NOT NULL THEN
    OPEN c_games;
    games: LOOP
      FETCH c_games INTO v_game;
      IF v_done THEN
        LEAVE games;
      END IF;
      CALL order_seat(p_user_id, v_game, v_seat, v_day, v_phase, v_alive, v_locked, v_group, v_type, v_note, v_actions);
      CALL order_current_fill(v_game, v_seat, v_group, v_day);
      INSERT INTO order_status_list
      SELECT v_game,
             (SELECT COUNT(DISTINCT j.a COLLATE utf8mb4_uca1400_ai_ci)
                FROM JSON_TABLE(v_actions, '$[*]' COLUMNS (a varchar(1000) PATH '$')) j),
             (SELECT COUNT(DISTINCT j.a COLLATE utf8mb4_uca1400_ai_ci)
                FROM JSON_TABLE(v_actions, '$[*]' COLUMNS (a varchar(1000) PATH '$')) j
               WHERE EXISTS (SELECT 1 FROM order_current_list c WHERE c.`desc` = j.a COLLATE utf8mb4_uca1400_ai_ci)),
             v_locked, v_alive;
      DROP TEMPORARY TABLE order_current_list;
      SET v_done = FALSE;
    END LOOP;
    CLOSE c_games;
  END IF;
  SELECT game_id, action_count, order_count, locked, alive FROM order_status_list ORDER BY game_id;
  DROP TEMPORARY TABLE order_status_list;
END
