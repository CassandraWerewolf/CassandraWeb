-- games_for_player: the running games where you hold a living seat, for the
-- apps' game cards.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/mine (server/src/api/routes/games.ts)
--   (inventory: werewolf/api/games.php)
-- Parameters: p_user_id
-- Returns: one row per game, by the (main) game's start date, then id:
--   id, number (a sub-thread's: its main game's), title, thread_id, status,
--   phase, day, auto_vt
--   parent_id, parent_title       a sub-thread's main game; NULL otherwise
--   deadline_speed, lynch_time, na_deadline, day_length, night_length,
--   automod_nextdeadline, automod_phase_change      the game's times
--   dusk_days         the game's Auto_dusk row as JSON {mon..sun}, or NULL
--   parent_times      a sub-thread's main game's times and Auto_dusk row as
--                     JSON (the same names; days under dusk_days), or NULL
--   moderators        JSON array of {id, name}, by name; NULL when none
-- Errors: none
--
-- As the old endpoint: a seat you hold now (a player who was replaced out no
-- longer sees the game) that isn't dead; a sub-thread counts while its main
-- game is In Progress and you hold a living seat in the sub-thread itself.
-- The next deadline is worked out in Node (server/src/games/deadlines.ts):
-- a sub-thread with no times of its own uses its main game's.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_for_player`(IN p_user_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The running games where you hold a living seat, for the apps'' game cards.'
BEGIN
  SELECT g.id, COALESCE(g.number, IF(g.status = 'Sub-Thread', parent.number, NULL)) AS number,
         g.title, g.thread_id, g.status, g.phase, g.`day`, g.auto_vt,
         IF(g.status = 'Sub-Thread', parent.id, NULL) AS parent_id,
         IF(g.status = 'Sub-Thread', parent.title, NULL) AS parent_title,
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
            NULL) AS parent_times,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
            FROM Moderators m JOIN Users u ON u.id = m.user_id
           WHERE m.game_id = g.id) AS moderators
    FROM Games g
    LEFT JOIN Games parent ON parent.id = g.parent_game_id
   WHERE (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status = 'In Progress'))
     AND EXISTS (SELECT 1 FROM Players p
                   JOIN Seats s ON s.id = p.seat_id
                  WHERE p.game_id = g.id AND p.user_id = p_user_id
                    AND COALESCE(s.death_phase, '') IN ('', 'Alive')
                    AND NOT EXISTS (SELECT 1 FROM Players later
                                     WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number))
   ORDER BY COALESCE(parent.start_date, g.start_date), g.id;
END
