-- am_admin_games: the automod games still going (Sign-up or In Progress),
-- for the admin automod page: where each is, the post it waits for and its
-- recent log.
--
-- Access: admin
-- Called by: GET /api/admin/automod-games (server/src/automod/games.ts; new:
--   the old site had only the hidden zCassyDebug chat rooms, Decision E)
-- Parameters: p_user_id (the logged-in user, a level 1 admin)
-- Returns: one row per game, newest first: id, title, thread_id, status,
--   phase, day, state (Games.automod_state), deadline
--   (automod_nextdeadline, BGG time), template_id, template_name; the post
--   it waits for: wait_id, wait_kind, wait_created_at, wait_sent_at,
--   wait_gave_up_at, wait_unknown (1: sent to BGG, result unknown, not given up),
--   wait_error (the last error); stuck (1: the post failed for good or its
--   result is unknown, so the game is stopped until an admin resumes it);
--   log: a JSON array of its 20 latest AM_game_log rows, newest first
--   ({at: BGG time "YYYY-MM-DD HH:MM:SS", step, message})
-- Errors: not_allowed (not a level 1 admin)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_admin_games`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The automod games still going (Sign-up or In Progress), for the admin automod page: where each is, the post it waits for and its recent log.'
BEGIN
  IF perm_active_level(p_user_id) IS NULL OR perm_active_level(p_user_id) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT g.id, g.title, g.thread_id, g.status, g.phase, g.day, g.automod_state AS state,
         g.automod_nextdeadline AS deadline, t.id AS template_id, t.name AS template_name,
         b.id AS wait_id, b.kind AS wait_kind, b.created_at AS wait_created_at, b.sent_at AS wait_sent_at,
         b.gave_up_at AS wait_gave_up_at,
         (b.id IS NOT NULL AND b.sending_at IS NOT NULL AND b.sent_at IS NULL AND b.gave_up_at IS NULL) AS wait_unknown,
         b.last_error AS wait_error,
         (b.id IS NOT NULL AND b.sent_at IS NULL AND (b.gave_up_at IS NOT NULL OR b.sending_at IS NOT NULL)) AS stuck,
         JSON_EXTRACT(COALESCE((
           SELECT JSON_ARRAYAGG(JSON_OBJECT('at', DATE_FORMAT(l.logged_at, '%Y-%m-%d %H:%i:%s'), 'step', l.step,
                                            'message', l.message) ORDER BY l.id DESC)
             FROM AM_game_log l
            WHERE l.game_id = g.id
              AND (SELECT COUNT(*) FROM AM_game_log l2 WHERE l2.game_id = g.id AND l2.id > l.id) < 20), '[]'), '$') AS log
    FROM Games g
    JOIN AM_template t ON t.id = g.automod_id
    LEFT JOIN Bgg_actions b ON b.id = g.automod_wait_action_id
   WHERE g.automod_state IS NOT NULL AND g.status IN ('Sign-up', 'In Progress')
   ORDER BY g.id DESC;
END
