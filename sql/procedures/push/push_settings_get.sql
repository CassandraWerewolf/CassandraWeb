-- push_settings_get: your notification choices for new devices, and the
-- games you muted on every device.
--
-- Access: player, staff, admin
-- Called by: GET /api/me/push/settings (server/src/api/routes/push.ts);
--   push_settings_set, push_mute_set
--   (inventory: new in the rebuild; plan "Web Push notifications", part A)
-- Parameters: p_user_id (the logged-in player)
-- Returns: one row: messages, mentions_threads, dusk, dawn (1 or 0; all 1
--   until you choose), updated_at (database time, text; NULL until you
--   choose), mutes (a JSON array of {id, title, thread_id}, newest first)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_settings_get`(IN p_user_id int unsigned)
  COMMENT 'Your notification choices for new devices, and the games you muted on every device.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT COALESCE(ps.messages, 1) AS messages, COALESCE(ps.mentions_threads, 1) AS mentions_threads,
         COALESCE(ps.dusk, 1) AS dusk, COALESCE(ps.dawn, 1) AS dawn,
         DATE_FORMAT(ps.updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at,
         (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('id', g.id, 'title', g.title, 'thread_id', g.thread_id)
                                        ORDER BY m.created_at DESC, g.id DESC), '[]')
            FROM Push_game_mutes m JOIN Games g ON g.id = m.game_id
           WHERE m.user_id = p_user_id) AS mutes
    FROM (SELECT 1 AS one) x LEFT JOIN Push_settings ps ON ps.user_id = p_user_id;
END
