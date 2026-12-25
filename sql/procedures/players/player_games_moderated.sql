-- player_games_moderated: the numbered games a player moderated, with their
-- own comment on each.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/games-moderated (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_user_games_modded.php)
-- Parameters: p_player_id
-- Returns: one row per game, by number: id, number, title, thread_id,
--   status, comment (as stored: cleaned HTML), posts (theirs in the game)
-- Errors: none
--
-- As the old page: not sub-threads, not games in Sign-up, not unnumbered games.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_games_moderated`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The numbered games a player moderated, with their own comment on each.'
BEGIN
  SELECT g.id, g.number, g.title, g.thread_id, g.status, m.comment,
         (SELECT COUNT(*) FROM Posts po WHERE po.game_id = g.id AND po.user_id = p_player_id) AS posts
    FROM Moderators m
    JOIN Games g ON g.id = m.game_id
   WHERE m.user_id = p_player_id
     AND g.status NOT IN ('Sub-Thread', 'Sign-up')
     AND g.number IS NOT NULL AND g.number <> 0
   ORDER BY g.number, g.id;
END
