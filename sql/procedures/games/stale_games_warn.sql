-- stale_games_warn: the stale-game job warns the moderators of newly stale
-- games: each gets stale_notice_at now (bin/stale_games.php step 3), and is
-- canceled if it is still stale 14 days later (game_cancel_stale).
--
-- Access: jobs
-- Called by: the daily stale-game job (server/src/jobs/staleGames.ts)
-- Parameters: p_ids: a JSON array of game ids (from stale_games_list)
-- Returns: one row per game warned now: id. A game that isn't stale any
--   more, or was warned meanwhile, is left alone.
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stale_games_warn`(IN p_ids longtext)
  COMMENT 'The stale-game job warns the moderators of newly stale games: each gets stale_notice_at now (bin/stale_games.php step 3), and is canceled if it is still stale 14 days later (game_cancel_stale).'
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
   WHERE g.stale_notice_at IS NULL AND game_stale_reason(g.id) IS NOT NULL
     FOR UPDATE;
  UPDATE Games SET stale_notice_at = NOW() WHERE JSON_CONTAINS(COALESCE(v_ids, '[]'), CAST(id AS CHAR));
  COMMIT;
  SELECT j.id FROM JSON_TABLE(COALESCE(v_ids, '[]'), '$[*]' COLUMNS (id int unsigned PATH '$')) j ORDER BY j.id;
END
