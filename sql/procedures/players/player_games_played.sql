-- player_games_played: every seat a player held in a numbered game (as the
-- one who signed up or as a replacement), with what the viewer may see.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/games-played (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_user_games_played.php)
-- Parameters: p_viewer_id: the logged-in user; p_player_id
-- Returns: one row per seat held, by game number, then seat (the old page
--   left a player's two seats in one game in no set order):
--   game_id, number, title, thread_id, status, seat_id
--   holder_number, period, number_taken: their place in the seat's chain
--   holders JSON [{id, name, holder_number, period, number}] by holder_number
--   posts: the player's posts in the game
--   visible: 1 when the viewer may see the columns below; otherwise they are NULL
--   result ('Won', 'Lost', 'Other' or 'Unknown'), role_name, role_type,
--   side, death_phase, death_day, comment (the player's own, as stored:
--   cleaned HTML)
-- Errors: none
--
-- Who may see the role, result, death and comment (Todd, 2026-12-24, as the
-- game page): everyone once the game is Finished (a sub-thread: once its
-- main game is; the old page showed a sub-thread's while the main game ran,
-- and Canceled games'); the game's editors; and whoever holds or held the
-- seat. The result is Players_result's rule (the Won/Lost override first,
-- then the winner against the seat's team; no winner or team: Unknown).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_games_played`(
  IN p_viewer_id int unsigned,
  IN p_player_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every seat a player held in a numbered game (as the one who signed up or as a replacement), with what the viewer may see.'
BEGIN
  SELECT x.game_id, x.number, x.title, x.thread_id, x.status, x.seat_id,
         x.holder_number, x.period, x.number_taken, x.holders, x.posts,
         x.visible,
         IF(x.visible, x.result, NULL) AS result,
         IF(x.visible, x.role_name, NULL) AS role_name,
         IF(x.visible, x.role_type, NULL) AS role_type,
         IF(x.visible, x.side, NULL) AS side,
         IF(x.visible, x.death_phase, NULL) AS death_phase,
         IF(x.visible, x.death_day, NULL) AS death_day,
         IF(x.visible, x.comment, NULL) AS comment
    FROM (
      SELECT g.id AS game_id, g.number, g.title, g.thread_id, g.status, s.id AS seat_id,
             p.holder_number, p.period, p.number AS number_taken, p.comment,
             s.role_name, r.type AS role_type, s.side, s.death_phase, s.death_day,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', hu.id, 'name', hu.name, 'holder_number', h.holder_number,
                                               'period', h.period, 'number', h.number)
                                   ORDER BY h.holder_number)
                FROM Players h JOIN Users hu ON hu.id = h.user_id WHERE h.seat_id = s.id) AS holders,
             (SELECT COUNT(*) FROM Posts po WHERE po.game_id = g.id AND po.user_id = p_player_id) AS posts,
             (perm_effective_status(g.id) <=> 'Finished'
              OR EXISTS (SELECT 1 FROM Players v WHERE v.seat_id = s.id AND v.user_id = p_viewer_id)
              OR perm_can_edit_game(p_viewer_id, g.id)) AS visible,
             CASE WHEN s.result_override IS NOT NULL THEN s.result_override
                  WHEN COALESCE(g.winner, '') = '' OR COALESCE(s.side, '') = '' THEN 'Unknown'
                  WHEN g.winner = 'Other' THEN 'Other'
                  WHEN g.winner = s.side THEN 'Won'
                  ELSE 'Lost' END AS result
        FROM Players p
        JOIN Seats s ON s.id = p.seat_id
        JOIN Games g ON g.id = p.game_id
        LEFT JOIN Roles r ON r.id = s.role_id
       WHERE p.user_id = p_player_id
         AND g.number IS NOT NULL AND g.number <> 0
    ) x
   ORDER BY x.number, x.seat_id;
END
