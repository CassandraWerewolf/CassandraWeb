-- wotw_add: add a Wolf of the Week.
--
-- Access: staff, admin
-- Called by: POST /api/wotw (server/src/api/routes/players.ts; levels 1-2)
--   (inventory: werewolf/wotw.php)
-- Parameters: p_player_id: the week's wolf; p_num: the week's number;
--   p_start_date; p_thread_id: its BGG thread
-- Returns: one row: id
-- Errors: player_not_found; bad_week (a number or thread below 1)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `wotw_add`(
  IN p_player_id int unsigned,
  IN p_num int,
  IN p_start_date date,
  IN p_thread_id int
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a Wolf of the Week.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = p_player_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'player_not_found';
  END IF;
  IF p_num IS NULL OR p_num < 1 OR p_thread_id IS NULL OR p_thread_id < 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_week';
  END IF;
  INSERT INTO Wotw (user_id, num, start_date, thread_id) VALUES (p_player_id, p_num, p_start_date, p_thread_id);
  SELECT LAST_INSERT_ID() AS id;
END
