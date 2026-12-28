-- bgg_action_claim: take one outbox row to send it now, with everything its
-- post or GeekMail says, as the game is at this moment.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_id: the Bgg_actions row
-- Returns: no row when it can't be taken (already taken, sent or given up;
--   a password GeekMail, which bgg_password_claim takes). Else one row: id,
--   kind, game_id, seat_id, user_id, attempts (counting this one); the game's
--   title, status, thread_id, player_list_id, auto_vt, allow_nightfall,
--   allow_nolynch; user_name (user_id's name); replaced_name (for a handover:
--   the seat's holder just before user_id; NULL when that handover was
--   undone); seat_alias (the seat's alias when the game shows aliases:
--   alias_display not None and the alias not blank; else NULL, so the
--   replacement texts never tie an alias to an account); moderators and
--   players (JSON arrays of names, by name: the
--   game's moderators but "Cassandra Project", and the seats' current
--   holders); first_article (the game's first stored post, the post a reply
--   answers); list_post_unknown (1: an earlier player-list row of this game
--   was sent with an unknown result); subject and body (the stored text of
--   the *_text kinds and thread_create, rebuild migration 40; else NULL)
-- Errors: none
--
-- Taking it sets sending_at and counts the attempt, in one statement: from
-- here until bgg_action_sent, _failed, _skipped or _unknown, the row is never
-- taken again.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_claim`(IN p_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Take one outbox row to send it now, with everything its post or GeekMail says, as the game is at this moment.'
BEGIN
  UPDATE Bgg_actions
     SET sending_at = NOW(3), attempts = attempts + 1
   WHERE id = p_id AND sending_at IS NULL AND sent_at IS NULL AND gave_up_at IS NULL AND kind <> 'password_geekmail';
  IF ROW_COUNT() = 1 THEN
    SELECT a.id, a.kind, a.game_id, a.seat_id, a.user_id, a.attempts,
           g.title, g.status, g.thread_id, g.player_list_id, g.auto_vt, g.allow_nightfall, g.allow_nolynch,
           u.name AS user_name,
           (SELECT ru.name
              FROM Players np
              JOIN Players rp ON rp.seat_id = np.seat_id AND rp.holder_number < np.holder_number
              JOIN Users ru ON ru.id = rp.user_id
             WHERE np.seat_id = a.seat_id AND np.user_id = a.user_id
             ORDER BY np.holder_number DESC, rp.holder_number DESC
             LIMIT 1) AS replaced_name,
           (SELECT NULLIF(TRIM(s.player_alias), '')
              FROM Seats s
             WHERE s.id = a.seat_id AND g.alias_display <> 'None') AS seat_alias,
           (SELECT JSON_ARRAYAGG(mu.name ORDER BY mu.name)
              FROM Moderators m JOIN Users mu ON mu.id = m.user_id
             WHERE m.game_id = a.game_id AND mu.name <> 'Cassandra Project') AS moderators,
           (SELECT JSON_ARRAYAGG(pu.name ORDER BY pu.name)
              FROM Players p JOIN Users pu ON pu.id = p.user_id
             WHERE p.game_id = a.game_id
               AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) AS players,
           (SELECT MIN(po.article_id) FROM Posts po WHERE po.game_id = a.game_id) AS first_article,
           EXISTS (SELECT 1 FROM Bgg_actions e
                    WHERE e.game_id = a.game_id AND e.kind = 'player_list' AND e.id <> a.id
                      AND e.sending_at IS NOT NULL AND e.sent_at IS NULL AND e.gave_up_at IS NULL) AS list_post_unknown,
           t.subject, t.body
      FROM Bgg_actions a
      LEFT JOIN Bgg_action_texts t ON t.action_id = a.id
      LEFT JOIN Games g ON g.id = a.game_id
      LEFT JOIN Users u ON u.id = a.user_id
     WHERE a.id = p_id;
  END IF;
END
