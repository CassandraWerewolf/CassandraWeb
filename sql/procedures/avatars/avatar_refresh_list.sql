-- avatar_refresh_list: the players whose BGG avatars the daily job checks.
--
-- Access: jobs
-- Called by: the daily avatar job (phase 6; inventory: bin/avatars.php)
-- Parameters: none
-- Returns: one row per player, by name: id, name (their BGG name), avatar
--   (their Bio.avatar now, or NULL)
-- Errors: none
--
-- Active players, as the old job: logged in within 90 days (a login cookie
-- made since), or in a game in Sign-up or In Progress, or moderating one (so
-- the deleted-accounts job learns of a moderator's deleted account: Todd,
-- 2026-12-30); not blocked, not
-- Cassandra, not a blank name, and not a player whose BGG account was found
-- deleted (Users.bgg_deleted_at; BGG has nothing for them any more). A few
-- dozen: no need to visit the other 3,000+.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `avatar_refresh_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The players whose BGG avatars the daily job checks.'
BEGIN
  SELECT u.id, u.name, b.avatar
    FROM Users u
    LEFT JOIN Bio b ON b.user_id = u.id
   WHERE u.level <> 0 AND TRIM(u.name) <> '' AND u.id <> 306 AND u.bgg_deleted_at IS NULL
     AND (u.id IN (SELECT t.user_id FROM Remember_tokens t WHERE t.created > NOW() - INTERVAL 90 DAY)
          OR u.id IN (SELECT p.user_id FROM Players p JOIN Games g ON g.id = p.game_id
                       WHERE g.status IN ('Sign-up', 'In Progress'))
          OR u.id IN (SELECT m.user_id FROM Moderators m JOIN Games g ON g.id = m.game_id
                       WHERE g.status IN ('Sign-up', 'In Progress')))
   ORDER BY u.name;
END
