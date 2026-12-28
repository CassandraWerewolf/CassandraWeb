-- games_list: one of the game lists the front page's counts link to.
--
-- Access: player, staff, admin
-- Called by: GET /api/games?type= (server/src/api/routes/games.ts)
--   (inventory: werewolf/show_games.php, werewolf/src/Games/Games.php
--   filter_games_by_type and filter_games_by_missing_info)
-- Parameters: p_type: 'all' (Finished and In Progress), 'evil', 'good',
--   'other' (Finished, won by that side), 'in_progress', or 'missing_info'
--   (Finished games, not won by Other, with a seat whose role or side was
--   never filled in)
-- Returns: one row per game, by number then id:
--   id, number, thread_id, title, complex, status, phase, day, winner
--   moderators   JSON array of {id, name}, by name; NULL when none
-- Errors: bad_type
--
-- As the old lists. Changed on purpose: "missing role info" lists each game
-- once with all its moderators (the old one grouped by number, so games
-- sharing a number showed once, under one moderator), and counts a blank
-- side as missing too (it looked only for NULL; rebuild migration 06 made
-- the blanks NULL).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_list`(IN p_type varchar(20))
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'One of the game lists the front page''s counts link to.'
BEGIN
  IF p_type IS NULL OR p_type NOT IN ('all', 'evil', 'good', 'other', 'in_progress', 'missing_info') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_type';
  END IF;

  SELECT g.id, g.number, g.thread_id, g.title, g.complex, g.status, g.phase, g.`day`, g.winner,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
            FROM Moderators m JOIN Users u ON u.id = m.user_id
           WHERE m.game_id = g.id) AS moderators
    FROM Games g
   WHERE CASE p_type
           WHEN 'all' THEN g.status IN ('Finished', 'In Progress')
           WHEN 'evil' THEN g.status = 'Finished' AND g.winner = 'Evil'
           WHEN 'good' THEN g.status = 'Finished' AND g.winner = 'Good'
           WHEN 'other' THEN g.status = 'Finished' AND g.winner = 'Other'
           WHEN 'in_progress' THEN g.status = 'In Progress'
           ELSE g.status = 'Finished' AND g.winner <> 'Other'
                AND EXISTS (SELECT 1 FROM Moderators m WHERE m.game_id = g.id)
                AND EXISTS (SELECT 1 FROM Seats s WHERE s.game_id = g.id AND (s.role_id = 1 OR s.side IS NULL))
         END
   ORDER BY g.number, g.id;
END
