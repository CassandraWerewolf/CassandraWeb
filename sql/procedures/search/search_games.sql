-- search_games: games whose title holds the text, or with that number, for
-- the menu's search box.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/search/games?q= (server/src/api/routes/games.ts)
--   (inventory: werewolf/autocomplete_functions.php getGame)
-- Parameters: p_text: 1 to 100 characters (% and _ are taken literally)
-- Returns: up to 20 rows, newest first (by id): id, number, title,
--   thread_id, status
-- Errors: bad_query
--
-- New in the rebuild (Todd, 2026-12-24): the old search never returned
-- anything (its SQL was an empty string). The title matches anywhere,
-- case- and accent-insensitive; a number matches the game's number.
-- Canceled games are left out.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `search_games`(IN p_text varchar(400))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Games whose title holds the text, or with that number, for the menu''s search box.'
BEGIN
  DECLARE v_text varchar(400) DEFAULT TRIM(COALESCE(p_text, ''));
  IF CHAR_LENGTH(v_text) < 1 OR CHAR_LENGTH(v_text) > 100 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_query';
  END IF;
  SELECT g.id, g.number, g.title, g.thread_id, g.status
    FROM Games g
   WHERE g.status <> 'Canceled'
     AND (g.title LIKE CONCAT('%', REPLACE(REPLACE(REPLACE(v_text, '\\', '\\\\'), '%', '\\%'), '_', '\\_'), '%')
          OR (v_text REGEXP '^[0-9]{1,9}$' AND g.number = CAST(v_text AS UNSIGNED)))
   ORDER BY g.id DESC
   LIMIT 20;
END
