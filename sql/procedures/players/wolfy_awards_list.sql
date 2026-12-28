-- wolfy_awards_list: the Wolfy Awards page: every award by year, players'
-- awards then games'.
--
-- Access: player, staff, admin
-- Called by: GET /api/wolfys (server/src/api/routes/players.ts)
--   (inventory: werewolf/wolfy_awards.php)
-- Parameters: none
-- Returns: one row per award given, by year, then players' awards (kind
--   'player') before games' ('game'), each in the old page's award order
--   (award 33 last among players', award 18 last among games'), then by
--   name or game (the old page left games sharing one award in no set order):
--   year, kind, award, post (the BGG article announcing it),
--   user_id, name (a player's award), game_id, number, title, thread_id,
--   moderators JSON [{id, name}] by name (a game's award)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `wolfy_awards_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The Wolfy Awards page: every award by year, players'' awards then games''.'
BEGIN
  SELECT x.year, x.kind, x.award, x.post, x.user_id, x.name, x.game_id, x.number, x.title, x.thread_id,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name, u.id)
            FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = x.game_id) AS moderators
    FROM (
      SELECT wp.year, 'player' AS kind, a.award, wp.award_post AS post, IF(a.id = 33, 100, a.id) AS award_order,
             u.id AS user_id, u.name, NULL AS game_id, NULL AS number, NULL AS title, NULL AS thread_id,
             u.name AS sort_name, 0 AS sort_id
        FROM Wolfy_players wp
        JOIN Wolfy_awards a ON a.id = wp.award_id
        JOIN Users u ON u.id = wp.user_id
      UNION ALL
      SELECT wg.year, 'game', a.award, wg.award_post, IF(a.id = 18, 100, a.id),
             NULL, NULL, g.id, g.number, g.title, g.thread_id, '', g.id
        FROM Wolfy_games wg
        JOIN Wolfy_awards a ON a.id = wg.award_id
        JOIN Games g ON g.id = wg.game_id
    ) x
   ORDER BY x.year, x.kind = 'game', x.award_order, x.sort_name, x.sort_id;
END
