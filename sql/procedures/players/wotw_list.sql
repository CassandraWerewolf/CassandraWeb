-- wotw_list: Wolf of the Week, newest week first.
--
-- Access: player, staff, admin
-- Called by: GET /api/wotw (server/src/api/routes/players.ts)
--   (inventory: werewolf/wotw.php)
-- Parameters: none
-- Returns: one row per week: id, num, start_date, thread_id, user_id, name;
--   by week number, newest first
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `wotw_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Wolf of the Week, newest week first.'
BEGIN
  SELECT w.id, w.num, w.start_date, w.thread_id, u.id AS user_id, u.name
    FROM Wotw w JOIN Users u ON u.id = w.user_id
   ORDER BY w.num DESC, w.id DESC;
END
