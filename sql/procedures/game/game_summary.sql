-- game_summary: the top of the game page, as the logged-in user may see it.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id (server/src/api/routes/game.ts)
--   (inventory: werewolf/show_game_stats.php, edit_game_functions.php
--   show_moderator, show_dates, show_subt; google_calendar_functions.php)
-- Parameters: p_user_id: the logged-in user; p_game_id
-- Returns: one row, or none for an unknown game:
--   id, number, title, status, effective_status (a sub-thread's is its main
--   game's), parent_id, parent_title, parent_thread_id, thread_id, phase, day,
--   start_date, end_date, aprox_length, swf, deadline_speed, lynch_time,
--   na_deadline, day_length, night_length,
--   dusk_days         the Auto_dusk row as JSON {mon..sun}, or NULL
--   max_players, complex, description (as stored: Node cleans it),
--   winner            only once the game is Finished or for its editors; else NULL
--   auto_vt, vote_by_alias, alias_display, automod_id,
--   seats_total, seats_alive, posts_total
--   next_collect      about when the collector next fetches the thread (a
--                     running game: In Progress, or a sub-thread of one), by
--                     collector_due_games' rule, or NULL; its rounds are 60 s
--                     apart, so it may come up to a minute later
--   last_collected    when posts were last collected, or NULL (a game that
--                     has stopped running, after its last collection)
--   last_article      the newest collected post's article id, or NULL
--   chat_rooms        how many chat rooms the game has
--   moderators        JSON [{id, name, posts}] by name
--   subthreads        JSON [{id, thread_id, title}] by id, or NULL
--   wolfys            JSON [{award, year, post}] by award id then year, or NULL
--   can_edit, can_close, is_participant, is_current_player, can_use_chat:
--                     the perm_game answers for this user
--   my_seat           1 when you hold a seat now; need_to_confirm: that seat
--                     must still confirm (Sign-up)
--   can_note          1 when you may keep private notes on its seats: a seat
--                     holder now, a moderator or a guest (perm_can_note)
-- Errors: none
--
-- Alive, as the old page counted: death_phase NULL, '' or 'Alive'.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_summary`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The top of the game page, as the logged-in user may see it.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT perm_effective_status(p_game_id);
  DECLARE v_edit boolean DEFAULT perm_can_edit_game(p_user_id, p_game_id);
  SELECT g.id, g.number, g.title, g.status, v_status AS effective_status,
         parent.id AS parent_id, parent.title AS parent_title, parent.thread_id AS parent_thread_id,
         g.thread_id, g.phase, g.day, g.start_date, g.end_date, g.aprox_length, g.swf, g.deadline_speed,
         g.lynch_time, g.na_deadline, g.day_length, g.night_length,
         (SELECT JSON_OBJECT('mon', d.mon, 'tue', d.tue, 'wed', d.wed, 'thu', d.thu, 'fri', d.fri, 'sat', d.sat, 'sun', d.sun)
            FROM Auto_dusk d WHERE d.game_id = g.id) AS dusk_days,
         g.max_players, g.complex, g.description,
         IF(v_status = 'Finished' OR v_edit, NULLIF(g.winner, ''), NULL) AS winner,
         g.auto_vt, g.vote_by_alias, g.alias_display, g.automod_id,
         (SELECT COUNT(*) FROM Seats s WHERE s.game_id = g.id) AS seats_total,
         (SELECT COUNT(*) FROM Seats s WHERE s.game_id = g.id AND COALESCE(s.death_phase, '') IN ('', 'Alive')) AS seats_alive,
         (SELECT COUNT(*) FROM Posts po WHERE po.game_id = g.id) AS posts_total,
         CASE WHEN NOT (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND parent.status <=> 'In Progress'))
                   OR COALESCE(g.thread_id, 0) = 0 THEN NULL
              WHEN g.posts_collected_at IS NULL THEN NOW()
              WHEN g.deadline_speed = 'Fast'
                   OR MOD(TIME_TO_SEC(g.lynch_time) - TIME_TO_SEC(CURTIME()) + 86400 + 300, 86400) - 300 <= 1800
                THEN GREATEST(g.posts_collected_at + INTERVAL 1 MINUTE, NOW())
              ELSE GREATEST(g.posts_collected_at + INTERVAL 5 MINUTE, NOW())
         END AS next_collect,
         g.posts_collected_at AS last_collected,
         (SELECT MAX(po.article_id) FROM Posts po WHERE po.game_id = g.id) AS last_article,
         (SELECT COUNT(*) FROM Chat_rooms r WHERE r.game_id = g.id) AS chat_rooms,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name,
                   'posts', (SELECT COUNT(*) FROM Posts po WHERE po.game_id = g.id AND po.user_id = u.id))
                   ORDER BY u.name, u.id)
            FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = g.id) AS moderators,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', sub.id, 'thread_id', sub.thread_id, 'title', sub.title) ORDER BY sub.id)
            FROM Games sub WHERE sub.parent_game_id = g.id) AS subthreads,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('award', a.award, 'year', w.year, 'post', w.award_post) ORDER BY a.id, w.year)
            FROM Wolfy_games w JOIN Wolfy_awards a ON a.id = w.award_id WHERE w.game_id = g.id) AS wolfys,
         v_edit AS can_edit,
         perm_can_close_game(p_user_id, g.id) AS can_close,
         perm_is_participant(p_user_id, g.id) AS is_participant,
         perm_is_current_player(p_user_id, g.id) AS is_current_player,
         perm_can_use_game_chat(p_user_id, g.id) AS can_use_chat,
         EXISTS (SELECT 1 FROM Players p WHERE p.game_id = g.id AND p.user_id = p_user_id
                    AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) AS my_seat,
         EXISTS (SELECT 1 FROM Players p JOIN Seats s ON s.id = p.seat_id
                  WHERE p.game_id = g.id AND p.user_id = p_user_id AND s.need_to_confirm = 1
                    AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) AS need_to_confirm,
         perm_can_note(p_user_id, g.id) AS can_note
    FROM Games g
    LEFT JOIN Games parent ON parent.id = g.parent_game_id
   WHERE g.id = p_game_id;
END
