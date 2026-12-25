-- player_result_counts: a player's wins and losses, overall and by team,
-- over the games whose results everyone may see.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/games-played (server/src/api/routes/players.ts)
--   (inventory: view:Users_result_count, view:Users_result_side_count)
-- Parameters: p_player_id
-- Returns: one row per (side, result) with at least one game: side (the
--   seat's team; NULL when it has none), result ('Won', 'Lost', 'Other' or
--   'Unknown'), games. Node adds the totals.
-- Errors: none
--
-- Only numbered games that are Finished (a sub-thread: once its main game
-- is). The old views also counted a game with a winner before it was
-- Finished, so a team could be worked out from a player's totals.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_result_counts`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player''s wins and losses, overall and by team, over the games whose results everyone may see.'
BEGIN
  SELECT x.side, x.result, COUNT(*) AS games
    FROM (
      SELECT NULLIF(s.side, '') AS side,
             CASE WHEN s.result_override IS NOT NULL THEN s.result_override
                  WHEN COALESCE(g.winner, '') = '' OR COALESCE(s.side, '') = '' THEN 'Unknown'
                  WHEN g.winner = 'Other' THEN 'Other'
                  WHEN g.winner = s.side THEN 'Won'
                  ELSE 'Lost' END AS result
        FROM Players p
        JOIN Seats s ON s.id = p.seat_id
        JOIN Games g ON g.id = p.game_id
       WHERE p.user_id = p_player_id
         AND g.number IS NOT NULL AND g.number <> 0
         AND perm_effective_status(g.id) <=> 'Finished'
    ) x
   GROUP BY x.side, x.result
   ORDER BY x.side, FIELD(x.result, 'Won', 'Lost', 'Other', 'Unknown');
END
