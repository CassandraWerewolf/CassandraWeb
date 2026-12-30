-- deleted_accounts_list: what the daily deleted-accounts job would do now
-- about players whose BGG accounts are deleted (Users.bgg_deleted_at).
--
-- Access: jobs
-- Called by: the daily deleted-accounts job (server/src/jobs/deletedAccounts.ts),
--   for its run and for a dry run
-- Parameters: none
-- Returns: one row per thing to do, by step, then game:
--   step      cancel  a game in Sign-up whose moderators are all deleted
--                     accounts (game_cancel_deleted_mods)
--             unseat  a deleted account holding a seat in someone else's game
--                     in Sign-up (seat_remove_deleted)
--             notify  a game in progress whose moderators are all deleted
--                     accounts, not reported yet (games_orphan_notice)
--   id, title, thread_id  the game
--   seat_id   the seat to remove (unseat); NULL otherwise
--   accounts  JSON array of {id, name}: the deleted accounts it is about (the
--             moderators, or the seat's player)
-- Errors: none
--
-- Main games only (a sub-thread follows its main game). Automod games are
-- moderated by Cassandra, whose account is never marked.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `deleted_accounts_list`()
  COMMENT 'What the daily deleted-accounts job would do now about players whose BGG accounts are deleted (Users.bgg_deleted_at).'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT x.step, x.id, x.title, x.thread_id, x.seat_id, x.accounts
    FROM (
      SELECT IF(g.status = 'Sign-up', 'cancel', 'notify') AS step, g.id, g.title, g.thread_id, NULL AS seat_id,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
                FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = g.id) AS accounts
        FROM Games g
       WHERE g.parent_game_id IS NULL
         AND (g.status = 'Sign-up' OR (g.status = 'In Progress' AND g.orphan_notice_at IS NULL))
         AND game_mods_all_deleted(g.id)
      UNION ALL
      SELECT 'unseat', g.id, g.title, g.thread_id, p.seat_id, JSON_ARRAY(JSON_OBJECT('id', u.id, 'name', u.name))
        FROM Players p
        JOIN Games g ON g.id = p.game_id
        JOIN Users u ON u.id = p.user_id
       WHERE g.status = 'Sign-up' AND g.parent_game_id IS NULL AND u.bgg_deleted_at IS NOT NULL
         AND NOT game_mods_all_deleted(g.id)
         AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
    ) x
   ORDER BY FIELD(x.step, 'cancel', 'unseat', 'notify'), x.id, x.seat_id;
END
