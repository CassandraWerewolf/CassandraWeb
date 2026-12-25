-- search_players: player names that start with the text, for the menu's search box.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/search/players?q= (server/src/api/routes/games.ts)
--   (inventory: werewolf/autocomplete_functions.php getPlayer)
-- Parameters: p_text: the start of a name (1 to 100 characters, not only
--   spaces). Leading spaces are dropped (no name starts with one: rebuild
--   migration 25); others count, since names hold them ("Ab " finds only
--   two-word names). % and _ are taken literally.
-- Returns: up to 20 rows, by name: id, name
-- Errors: bad_query
--
-- As the old search: names starting with the text (case- and accent-
-- insensitive, the column's collation), never blocked users. New: at most
-- 20 names (the old one returned every match).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `search_players`(IN p_text varchar(200))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Player names that start with the text, for the menu''s search box.'
BEGIN
  DECLARE v_text varchar(200) DEFAULT REGEXP_REPLACE(COALESCE(p_text, ''), '^[[:space:]]+', '');
  IF CHAR_LENGTH(v_text) = 0 OR CHAR_LENGTH(v_text) > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_query';
  END IF;
  SELECT u.id, u.name
    FROM Users u
   WHERE u.name LIKE CONCAT(REPLACE(REPLACE(REPLACE(v_text, '\\', '\\\\'), '%', '\\%'), '_', '\\_'), '%')
     AND u.level <> 0
   ORDER BY u.name, u.id
   LIMIT 20;
END
