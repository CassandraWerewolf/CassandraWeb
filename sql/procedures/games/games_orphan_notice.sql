-- games_orphan_notice: the deleted-accounts job records that Admin and Staff
-- were told about games in progress whose moderators' BGG accounts are all
-- deleted (Games.orphan_notice_at, rebuild migration 56), so each is told once.
--
-- Access: jobs
-- Called by: the daily deleted-accounts job (server/src/jobs/deletedAccounts.ts)
-- Parameters: p_ids: a JSON array of game ids (from deleted_accounts_list)
-- Returns: one row per game recorded now: id. A game no longer in progress,
--   with a moderator whose account isn't deleted, or recorded meanwhile, is
--   left alone (and not mailed).
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `games_orphan_notice`(IN p_ids longtext)
  COMMENT 'The deleted-accounts job records that Admin and Staff were told about games in progress whose moderators'' BGG accounts are all deleted (Games.orphan_notice_at, rebuild migration 56), so each is told once.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_ids longtext DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT JSON_ARRAYAGG(g.id) INTO v_ids
    FROM Games g
    JOIN JSON_TABLE(IF(JSON_VALID(p_ids), p_ids, '[]'), '$[*]' COLUMNS (id int unsigned PATH '$')) j ON j.id = g.id
   WHERE g.status = 'In Progress' AND g.parent_game_id IS NULL AND g.orphan_notice_at IS NULL AND game_mods_all_deleted(g.id)
     FOR UPDATE;
  UPDATE Games SET orphan_notice_at = NOW() WHERE JSON_CONTAINS(COALESCE(v_ids, '[]'), CAST(id AS CHAR));
  COMMIT;
  SELECT j.id FROM JSON_TABLE(COALESCE(v_ids, '[]'), '$[*]' COLUMNS (id int unsigned PATH '$')) j ORDER BY j.id;
END
