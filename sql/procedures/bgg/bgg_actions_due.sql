-- bgg_actions_due: the BGG outbox rows ready to send now, oldest first.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: p_limit: the most rows to return
-- Returns: one row per action, by created_at and id: id, kind, user_name
--   (the player it is about, if any: a password GeekMail's recipient)
-- Errors: none
--
-- Ready: not sent, not given up, not being sent (sending_at NULL; a row with
-- sending_at set and no sent_at has an unknown result and is never sent again
-- by itself), and its retry time (next_try_at) has come.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_actions_due`(IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The BGG outbox rows ready to send now, oldest first.'
BEGIN
  SELECT a.id, a.kind, u.name AS user_name
    FROM Bgg_actions a
    LEFT JOIN Users u ON u.id = a.user_id
   WHERE a.sent_at IS NULL AND a.gave_up_at IS NULL AND a.sending_at IS NULL
     AND (a.next_try_at IS NULL OR a.next_try_at <= NOW(3))
   ORDER BY a.created_at, a.id
   LIMIT p_limit;
END
