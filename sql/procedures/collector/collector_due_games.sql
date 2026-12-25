-- collector_due_games: the games whose threads the collector fetches in this
-- round.
--
-- Access: jobs
-- Called by: the jobs service's collector round (server/src/jobs/collector.ts)
--   and its CLI, `collect <game>` (server/src/jobs/cli.ts)
--   (inventory: bin/collect_posts_fast.sh, its game query)
-- Parameters: p_game_id: NULL for the games due now; a game id for that game
--   alone, due or not (no row when it has no thread id)
-- Returns: one row per game, by id: game_id, thread_id, last_article (the
--   newest stored post's article id, or NULL), auto_vt, final (1: the game
--   has stopped running and this is its last collection)
-- Errors: none
--
-- A running game is In Progress, or a sub-thread of an In Progress game. It
-- is due, as in the old collector (Todd, 2026-12-24: keep today's timing),
-- when it was never collected (posts_collected_at NULL), is a Fast game,
-- was last collected 5 or more minutes ago, or the time of day is from 30
-- minutes before to 5 minutes after its day-kill time (lynch_time). The old
-- query missed that window when it crossed midnight; here it wraps.
-- A game that has stopped running with a collection time is due once more
-- (rebuild migration 29). A game without a thread id is never due.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `collector_due_games`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The games whose threads the collector fetches in this round.'
BEGIN
  SELECT d.id AS game_id, d.thread_id,
         (SELECT MAX(po.article_id) FROM Posts po WHERE po.game_id = d.id) AS last_article,
         d.auto_vt, CAST(NOT d.running AS UNSIGNED) AS final
    FROM (SELECT g.id, g.thread_id, g.auto_vt, g.posts_collected_at, g.deadline_speed, g.lynch_time,
                 (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND p.status <=> 'In Progress')) AS running
            FROM Games g
            LEFT JOIN Games p ON p.id = g.parent_game_id
           WHERE g.thread_id IS NOT NULL AND g.thread_id <> 0
             AND (g.id = p_game_id
                  OR (p_game_id IS NULL AND (g.posts_collected_at IS NOT NULL OR g.status IN ('In Progress', 'Sub-Thread'))))) d
   WHERE p_game_id IS NOT NULL
      OR (d.running AND (d.posts_collected_at IS NULL
                         OR d.deadline_speed = 'Fast'
                         OR TIMESTAMPDIFF(MINUTE, d.posts_collected_at, NOW()) > 4
                         OR MOD(TIME_TO_SEC(d.lynch_time) - TIME_TO_SEC(CURTIME()) + 86400 + 300, 86400) - 300 <= 1800))
      OR (NOT d.running AND d.posts_collected_at IS NOT NULL)
   ORDER BY d.id;
END
