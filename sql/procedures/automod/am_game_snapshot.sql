-- am_game_snapshot: an automod game as the engine reads it, in one row
-- (docs/rebuild/automod-plan.md, section 2).
--
-- Access: jobs
-- Called by: the jobs service's automod task (server/src/jobs/automod.ts)
-- Parameters: p_game_id (Games.id)
-- Returns: one row (none for a game that isn't automod's): id, title,
--   thread_id, status, phase, day, state (automod_state), max_players,
--   deadline_speed, lynch_time, na_deadline, day_length, night_length,
--   weekends (1: runs over weekends), made_at (automod_timestamp),
--   phase_at (automod_phase_change), deadline (automod_nextdeadline),
--   start_date, auto_vt, votes_scanned_to, collected_at
--   (posts_collected_at); the post it waits for: wait_id, wait_sent_at,
--   wait_post_id (the BGG post it made), wait_failed (1: BGG refused it for
--   good, or the result is unknown); the template: template_id,
--   player_sets, players, role_reveal, random_n0, priest, random_tinker,
--   random_whitehat (1 or 0 for the flags), roles (am_roles_json);
--   seats (a JSON array, by id: id, userId and name (the holder now),
--   heldSince (when they took it), alive, roleId (automod_role_id),
--   promotedId, attributes (comma-separated), toughLives, locked,
--   needToConfirm, checkedAt (signup_checked_at), needReplace, modchat,
--   lastPost (the holder's latest post in the game)); orders (a JSON array:
--   this day's and the day before's Game_orders, oldest first: seatId,
--   action, targetSeat (the seat the target held in this game; NULL for a
--   cancel), day, at); rooms (a JSON array: id, name)
-- Errors: none
--
-- Times are US Central, as stored ('2027-01-05 17:01:00'). A target is a
-- person in Game_orders; the engine works by seat (old bug 16), so it
-- becomes the seat of this game they held last; "today's day kill victim"
-- (target_daykill) becomes the seat killed by day on that day.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_game_snapshot`(IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An automod game as the engine reads it, in one row (docs/rebuild/automod-plan.md, section 2).'
BEGIN
  SELECT g.id, g.title, g.thread_id, g.status, g.phase, g.day, g.automod_state AS state, g.max_players,
         g.deadline_speed, g.lynch_time, g.na_deadline, g.day_length, g.night_length,
         g.automod_weekend IS NOT NULL AS weekends, g.automod_timestamp AS made_at, g.automod_phase_change AS phase_at,
         g.automod_nextdeadline AS deadline, g.start_date, g.auto_vt, g.votes_scanned_to, g.posts_collected_at AS collected_at,
         g.automod_wait_action_id AS wait_id, b.sent_at AS wait_sent_at, b.result_post_id AS wait_post_id,
         (b.gave_up_at IS NOT NULL OR (b.sending_at IS NOT NULL AND b.sent_at IS NULL)) AS wait_failed,
         t.id AS template_id, t.num_player_sets AS player_sets, t.num_players AS players,
         t.role_reveal = 'yes' AS role_reveal, t.random_n0 = 'yes' AS random_n0, t.priest_type AS priest,
         t.random_tinker <> 0 AS random_tinker, t.random_whitehat <> 0 AS random_whitehat,
         am_roles_json(t.id) AS roles,
         JSON_EXTRACT(COALESCE((
           SELECT JSON_ARRAYAGG(JSON_OBJECT(
                    'id', s.id, 'userId', h.user_id, 'name', u.name, 'heldSince', DATE_FORMAT(h.started_at, '%Y-%m-%d %H:%i:%s'),
                    'alive', COALESCE(s.death_phase, '') IN ('', 'Alive'),
                    'roleId', s.automod_role_id, 'promotedId', s.automod_promoted_id,
                    'attributes', COALESCE(s.automod_attributes, ''), 'toughLives', s.tough_lives,
                    'locked', s.ga_lock IS NOT NULL, 'needToConfirm', s.need_to_confirm IS NOT NULL,
                    'checkedAt', DATE_FORMAT(s.signup_checked_at, '%Y-%m-%d %H:%i:%s'), 'needReplace', s.need_replace IS NOT NULL,
                    'modchat', s.modchat_id,
                    'lastPost', (SELECT DATE_FORMAT(MAX(po.time_stamp), '%Y-%m-%d %H:%i:%s') FROM Posts po
                                  WHERE po.game_id = g.id AND po.user_id = h.user_id)) ORDER BY s.id)
             FROM Seats s
             JOIN Players h ON h.seat_id = s.id
                  AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = s.id AND later.holder_number > h.holder_number)
             JOIN Users u ON u.id = h.user_id
            WHERE s.game_id = g.id), '[]'), '$') AS seats,
         JSON_EXTRACT(COALESCE((
           SELECT JSON_ARRAYAGG(JSON_OBJECT(
                    'seatId', o.seat_id, 'action', o.`desc`,
                    'targetSeat', IF(o.cancel IS NOT NULL, NULL,
                                     IF(o.target_daykill,
                                        (SELECT k.id FROM Seats k WHERE k.game_id = g.id AND k.death_phase = 'Day' AND k.death_day = o.day
                                          ORDER BY k.id LIMIT 1),
                                        (SELECT p.seat_id FROM Players p WHERE p.game_id = g.id AND p.user_id = o.target_id
                                          ORDER BY p.holder_number DESC, p.seat_id LIMIT 1))),
                    'day', o.day, 'at', DATE_FORMAT(o.last_updated, '%Y-%m-%d %H:%i:%s'), 'id', o.id) ORDER BY o.last_updated, o.id)
             FROM Game_orders o
            WHERE o.game_id = g.id AND o.seat_id IS NOT NULL AND o.day BETWEEN g.day - 1 AND g.day), '[]'), '$') AS orders,
         JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', r.id, 'name', r.name) ORDER BY r.id)
                                  FROM Chat_rooms r WHERE r.game_id = g.id), '[]'), '$') AS rooms
    FROM Games g
    JOIN AM_template t ON t.id = g.automod_id
    LEFT JOIN Bgg_actions b ON b.id = g.automod_wait_action_id
   WHERE g.id = p_game_id AND g.automod_state IS NOT NULL;
END
