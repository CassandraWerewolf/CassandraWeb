-- push_deadline_games: the running games whose deadline the push sender
-- watches: those with a living player who has a device with that phase's
-- reminder on.
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), every 15 seconds
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: none
-- Returns: one row per game: id, title, phase ('day' or 'night'), day, and
--   the times server/src/games/deadlines.ts reads (deadline_speed,
--   lynch_time, na_deadline, day_length, night_length, automod_nextdeadline,
--   automod_phase_change), dusk_days (its Auto_dusk row as JSON, or NULL)
--   and parent_times (a sub-thread's parent's times as JSON, or NULL), as
--   games_for_player gives them
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_deadline_games`()
  COMMENT 'The running games whose deadline the push sender watches: those with a living player who has a device with that phase''s reminder on.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT g.id, g.title, g.phase, g.`day`,
         g.deadline_speed, g.lynch_time, g.na_deadline, g.day_length, g.night_length,
         g.automod_nextdeadline, g.automod_phase_change,
         (SELECT JSON_OBJECT('mon', d.mon, 'tue', d.tue, 'wed', d.wed, 'thu', d.thu, 'fri', d.fri, 'sat', d.sat, 'sun', d.sun)
            FROM Auto_dusk d WHERE d.game_id = g.id) AS dusk_days,
         IF(g.status = 'Sub-Thread' AND parent.id IS NOT NULL,
            JSON_OBJECT('deadline_speed', parent.deadline_speed,
                        'lynch_time', CAST(parent.lynch_time AS char), 'na_deadline', CAST(parent.na_deadline AS char),
                        'day_length', CAST(parent.day_length AS char), 'night_length', CAST(parent.night_length AS char),
                        'automod_nextdeadline', DATE_FORMAT(parent.automod_nextdeadline, '%Y-%m-%d %H:%i:%s'),
                        'automod_phase_change', DATE_FORMAT(parent.automod_phase_change, '%Y-%m-%d %H:%i:%s'),
                        'dusk_days', (SELECT JSON_OBJECT('mon', d.mon, 'tue', d.tue, 'wed', d.wed, 'thu', d.thu,
                                                         'fri', d.fri, 'sat', d.sat, 'sun', d.sun)
                                        FROM Auto_dusk d WHERE d.game_id = parent.id)),
            NULL) AS parent_times
    FROM Games g
    LEFT JOIN Games parent ON parent.id = g.parent_game_id
   WHERE (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'))
     AND EXISTS (SELECT 1 FROM Players p
                   JOIN Seats s ON s.id = p.seat_id
                   JOIN Push_subscriptions ps ON ps.user_id = p.user_id
                  WHERE p.game_id = g.id
                    AND COALESCE(s.death_phase, '') IN ('', 'Alive')
                    AND NOT EXISTS (SELECT 1 FROM Players later
                                     WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                    AND IF(g.phase = 'day', ps.dusk, ps.dawn) = 1)
   ORDER BY g.id;
END
