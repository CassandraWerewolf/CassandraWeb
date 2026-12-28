-- player_game_lists: the six short lists on a player's stats page.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_player_stats.php)
-- Parameters: p_player_id
-- Returns: one row per game per list, by list in this order, then the list's
--   own order (the old page's):
--   signed_up       games in Sign-up they hold a seat in: newer ones first
--                   (started at most 3 days ago, or automod), then Starts
--                   When Full last, then by start date
--   playing         games In Progress where they hold a seat now, by number
--   last_played     their last 5 games where they hold a seat now that are
--                   Finished or where they died, by end date then number,
--                   newest first (numbered games only)
--   moderating      games In Progress they moderate, by number
--   will_moderate   games in Sign-up they moderate: Starts When Full last,
--                   then by start date
--   last_moderated  their last 5 Finished games moderated, by number, newest first
--   Columns: list, id, number, thread_id, title, complex, swf, start_date,
--   moderators JSON [{id, name}] by name, posts (the player's posts in it)
-- Errors: none
--
-- "Died" is death_phase Day or Night (the old page also counted 'Alive'
-- and missed a death on day 0).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `player_game_lists`(IN p_player_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The six short lists on a player''s stats page.'
BEGIN
  SELECT x.list, g.id, g.number, g.thread_id, g.title, g.complex, g.swf, g.start_date,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name, u.id)
            FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = g.id) AS moderators,
         (SELECT COUNT(*) FROM Posts po WHERE po.game_id = g.id AND po.user_id = p_player_id) AS posts
    FROM (
      SELECT 1 AS list_order, 'signed_up' AS list, g.id AS game_id,
             ROW_NUMBER() OVER (ORDER BY IF(DATEDIFF(NOW(), g.start_date) <= 3 OR g.automod_id IS NOT NULL, 0, 1),
                                         g.swf, g.start_date, g.id) AS pos
        FROM Games g
       WHERE g.status = 'Sign-up'
         AND EXISTS (SELECT 1 FROM Players_all pa WHERE pa.game_id = g.id AND pa.user_id = p_player_id)
      UNION ALL
      SELECT 2, 'playing', g.id, ROW_NUMBER() OVER (ORDER BY g.number, g.id)
        FROM Games g
       WHERE g.status = 'In Progress'
         AND EXISTS (SELECT 1 FROM Players_r pr WHERE pr.game_id = g.id AND pr.user_id = p_player_id)
      UNION ALL
      SELECT 3, 'last_played', y.id, y.pos FROM (
        SELECT g.id, ROW_NUMBER() OVER (ORDER BY g.end_date DESC, g.number DESC, g.id DESC) AS pos
          FROM Games g
         WHERE g.number IS NOT NULL
           AND EXISTS (SELECT 1 FROM Players_r pr WHERE pr.game_id = g.id AND pr.user_id = p_player_id
                          AND (g.status = 'Finished' OR pr.death_phase IN ('Day', 'Night')))) y
       WHERE y.pos <= 5
      UNION ALL
      SELECT 4, 'moderating', g.id, ROW_NUMBER() OVER (ORDER BY g.number, g.id)
        FROM Games g JOIN Moderators m ON m.game_id = g.id AND m.user_id = p_player_id
       WHERE g.status = 'In Progress'
      UNION ALL
      SELECT 5, 'will_moderate', g.id, ROW_NUMBER() OVER (ORDER BY g.swf, g.start_date, g.id)
        FROM Games g JOIN Moderators m ON m.game_id = g.id AND m.user_id = p_player_id
       WHERE g.status = 'Sign-up'
      UNION ALL
      SELECT 6, 'last_moderated', y.id, y.pos FROM (
        SELECT g.id, ROW_NUMBER() OVER (ORDER BY g.number DESC, g.id DESC) AS pos
          FROM Games g JOIN Moderators m ON m.game_id = g.id AND m.user_id = p_player_id
         WHERE g.status = 'Finished') y
       WHERE y.pos <= 5
    ) x
    JOIN Games g ON g.id = x.game_id
   ORDER BY x.list_order, x.pos;
END
