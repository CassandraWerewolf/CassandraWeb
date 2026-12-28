-- stale_games_list: what the stale-game job would do now, game by game, for
-- its run and for a dry run.
--
-- Access: jobs
-- Called by: the daily stale-game job (server/src/jobs/staleGames.ts)
-- Parameters: none
-- Returns: one row per game, newest start date first: id, title, thread_id,
--   start_date, full_since, stale_notice_at, reason (game_stale_reason:
--   'date', 'full', 'open'; NULL when not stale), step, and moderators (a
--   JSON array of {id, name}: the game's moderators but Cassandra, blank
--   names and accounts deleted on BGG (Users.bgg_deleted_at: a GeekMail can't
--   reach them; their games are still handled), by name). step:
--     fill    full, starts when full, no full_since (stale_games_tidy)
--     forget  its warning would be cleared (stale_games_tidy)
--     cancel  stale 14 days after its warning (game_cancel_stale)
--     warn    stale with no warning yet (stale_games_warn)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stale_games_list`()
  COMMENT 'What the stale-game job would do now, game by game, for its run and for a dry run.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT x.id, x.title, x.thread_id,
         DATE_FORMAT(x.start_date, '%Y-%m-%d %H:%i:%s') AS start_date,
         DATE_FORMAT(x.full_since, '%Y-%m-%d %H:%i:%s') AS full_since,
         DATE_FORMAT(x.stale_notice_at, '%Y-%m-%d %H:%i:%s') AS stale_notice_at,
         x.reason, x.step,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name), '[]')
            FROM Moderators m JOIN Users u ON u.id = m.user_id
           WHERE m.game_id = x.id AND u.id <> 306 AND TRIM(u.name) <> ''
             AND u.bgg_deleted_at IS NULL) AS moderators
    FROM (SELECT y.*,
                 CASE
                   WHEN y.status = 'Sign-up' AND y.swf = 'Yes' AND y.automod_id IS NULL AND y.full_since IS NULL
                        AND game_is_full(y.id) THEN 'fill'
                   WHEN y.stale_notice_at IS NOT NULL
                        AND (y.status <> 'Sign-up' OR (y.stale_notice_at <= NOW() - INTERVAL 14 DAY AND y.reason IS NULL)) THEN 'forget'
                   WHEN y.reason IS NOT NULL AND y.stale_notice_at <= NOW() - INTERVAL 14 DAY THEN 'cancel'
                   WHEN y.reason IS NOT NULL AND y.stale_notice_at IS NULL THEN 'warn'
                 END AS step
            FROM (SELECT g.id, g.title, g.thread_id, g.status, g.swf, g.automod_id, g.start_date, g.full_since,
                         g.stale_notice_at, game_stale_reason(g.id) AS reason
                    FROM Games g
                   WHERE g.status = 'Sign-up' OR g.stale_notice_at IS NOT NULL) y) x
   WHERE x.step IS NOT NULL
   ORDER BY x.start_date DESC, x.id;
END
