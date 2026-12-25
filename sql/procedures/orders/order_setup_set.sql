-- order_setup_set: an editor saves the game order setup of a game's seats.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/orders/setup (server/src/api/routes/orders.ts; inventory:
--   werewolf/game_order_assistant.php)
-- Parameters: p_user_id, p_game_id; p_seats: a JSON array of
--   {seat_id, actions (comma-separated text), target_type (none, alive, dead
--   or all), note (true/false), group (text; '' or null: none)}
-- Returns: one row: seats (how many were saved)
-- Errors: not_allowed (you aren't an editor of the game); bad_seat (a seat
--   that isn't this game's, or one listed twice); bad_setup (an unknown
--   target type, an action over 100 characters, a group over 50)
--
-- As the old assistant, it saves every listed seat at once and switches the
-- game's order assistant on (Games.game_order). Seats not listed keep their
-- setup. Text is stored as typed; the new form shows it as text (the old one
-- printed it unescaped into the form).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_setup_set`(IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seats longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An editor saves the game order setup of a game''s seats.'
BEGIN
  DECLARE v_count int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS order_setup_rows;
  CREATE TEMPORARY TABLE order_setup_rows ENGINE=InnoDB
  SELECT j.seat_id, COALESCE(j.actions, '') AS actions, j.target_type, COALESCE(j.note, 0) AS note,
         NULLIF(TRIM(COALESCE(j.group_name, '')), '') AS group_name
    FROM JSON_TABLE(COALESCE(p_seats, '[]'), '$[*]' COLUMNS (
           seat_id int unsigned PATH '$.seat_id',
           actions mediumtext PATH '$.actions',
           target_type varchar(20) PATH '$.target_type',
           note int PATH '$.note',
           group_name varchar(1000) PATH '$.group')) j;
  SELECT COUNT(*) INTO v_count FROM order_setup_rows;
  IF v_count <> (SELECT COUNT(DISTINCT seat_id) FROM order_setup_rows)
     OR EXISTS (SELECT 1 FROM order_setup_rows x
                 WHERE x.seat_id IS NULL OR NOT EXISTS (SELECT 1 FROM Seats s WHERE s.id = x.seat_id AND s.game_id = p_game_id)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_seat';
  END IF;
  IF EXISTS (SELECT 1 FROM order_setup_rows x
              WHERE NOT (x.target_type <=> 'none' OR x.target_type <=> 'alive' OR x.target_type <=> 'dead' OR x.target_type <=> 'all')
                 OR CHAR_LENGTH(COALESCE(x.group_name, '')) > 50)
     OR EXISTS (SELECT 1 FROM order_setup_rows x,
                       JSON_TABLE(order_actions(x.actions), '$[*]' COLUMNS (a varchar(4000) PATH '$')) j
                 WHERE CHAR_LENGTH(j.a) > 100) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_setup';
  END IF;

  START TRANSACTION;
  UPDATE Seats s JOIN order_setup_rows x ON x.seat_id = s.id
     SET s.game_action = x.target_type, s.ga_desc = NULLIF(x.actions, ''),
         s.ga_text = IF(x.note, 'on', ''), s.ga_group = x.group_name;
  UPDATE Games SET game_order = 'on' WHERE id = p_game_id;
  -- Every seat's order form may have changed (no seat: it concerns them all).
  CALL live_event_add('order', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  DROP TEMPORARY TABLE order_setup_rows;
  SELECT v_count AS seats;
END
