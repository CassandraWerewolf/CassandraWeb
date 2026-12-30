-- game_cancel_deleted_mods: the deleted-accounts job cancels a game in
-- Sign-up whose moderators' BGG accounts are all deleted.
--
-- Access: jobs
-- Called by: the daily deleted-accounts job (server/src/jobs/deletedAccounts.ts)
-- Parameters: p_game_id
-- Returns: one row: canceled (1 when this call canceled it; 0 when it isn't in
--   Sign-up, has a moderator whose account isn't deleted, or doesn't exist)
-- Errors: none
--
-- As game_cancel_stale: Cassandra's sign-up post is edited to say the game is
-- canceled (Bgg_actions game_canceled), and nobody can join. The job picks
-- the games; this re-checks them on the locked row (Todd, 2026-12-30).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_cancel_deleted_mods`(IN p_game_id int unsigned)
  COMMENT 'The deleted-accounts job cancels a game in Sign-up whose moderators'' BGG accounts are all deleted.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT status INTO v_status FROM Games WHERE id = p_game_id AND parent_game_id IS NULL FOR UPDATE;
  IF v_status <=> 'Sign-up' AND game_mods_all_deleted(p_game_id) THEN
    UPDATE Games SET status = 'Canceled' WHERE id = p_game_id;
    CALL bgg_action_add('game_canceled', p_game_id, NULL, NULL, NULL);
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
    COMMIT;
    SELECT 1 AS canceled;
  ELSE
    COMMIT;
    SELECT 0 AS canceled;
  END IF;
END
