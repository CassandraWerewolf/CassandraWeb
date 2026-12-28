-- player_summary: the top of a player's stats page: games played and
-- moderated with their ranks, how many other players they played with,
-- their Wolfy awards and Wolf of the Week wins.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_player_stats.php)
-- Parameters: p_player_id
-- Returns: one row, or none for an unknown player:
--   id, name
--   games_played, played_rank: numbered games In Progress or Finished,
--     each game once (Users_game_ranks); 0 and NULL with none
--   games_moderated, moderated_rank: the same for moderating
--     (Users_modded_ranks; Cassandra's automod account isn't ranked)
--   played_with: how many other players shared a Finished game with them
--     (the old page counted the player too: one too many); read from
--     Players, not the slower Players_all view: only who was in which game
--     matters here
--   wolfys JSON [{award, year, post, game_id, thread_id, title}]: their own
--     awards (game_id NULL) by award and year, then awards to games they
--     moderated by award, year and game
--   wotw JSON [{num, start_date, thread_id}] by week number, or NULL
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_summary`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The top of a player''s stats page: games played and moderated with their ranks, how many other players they played with, their Wolfy awards and Wolf of the Week wins.'
BEGIN
  SELECT u.id, u.name,
         COALESCE(gr.games_played, 0) AS games_played, gr.`rank` AS played_rank,
         COALESCE(mr.games_moderated, 0) AS games_moderated, mr.`rank` AS moderated_rank,
         (SELECT COUNT(DISTINCT q.user_id)
            FROM Players q
           WHERE q.user_id <> u.id
             AND q.game_id IN (SELECT p.game_id FROM Players p JOIN Games g ON g.id = p.game_id
                                 WHERE p.user_id = u.id AND g.status = 'Finished')) AS played_with,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('award', x.award, 'year', x.year, 'post', x.award_post,
                                           'game_id', x.game_id, 'thread_id', x.thread_id, 'title', x.title)
                               ORDER BY x.kind, x.award_id, x.year, x.game_id)
            FROM (SELECT 0 AS kind, a.id AS award_id, a.award, wp.year, wp.award_post,
                         NULL AS game_id, NULL AS thread_id, NULL AS title
                    FROM Wolfy_players wp JOIN Wolfy_awards a ON a.id = wp.award_id
                   WHERE wp.user_id = p_player_id
                  UNION ALL
                  SELECT 1, a.id, a.award, wg.year, wg.award_post, g.id, g.thread_id, g.title
                    FROM Wolfy_games wg JOIN Wolfy_awards a ON a.id = wg.award_id
                    JOIN Games g ON g.id = wg.game_id
                    JOIN Moderators m ON m.game_id = g.id AND m.user_id = p_player_id) x) AS wolfys,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('num', w.num, 'start_date', w.start_date, 'thread_id', w.thread_id)
                               ORDER BY w.num, w.id)
            FROM Wotw w WHERE w.user_id = u.id) AS wotw
    FROM Users u
    LEFT JOIN Users_game_ranks gr ON gr.user_id = u.id
    LEFT JOIN Users_modded_ranks mr ON mr.user_id = u.id
   WHERE u.id = p_player_id;
END
