-- game_cancel_stale: the stale-game job cancels a game that is still stale
-- 14 days after its moderators were warned.
--
-- Access: jobs
-- Called by: the daily stale-game job, server/src/jobs/staleGames.ts (inventory: bin/stale_games.php step 2,
--   werewolf/php/game_cancel.php)
-- Parameters: p_game_id
-- Returns: one row:
--   canceled        1 when this call canceled it; 0 when it isn't stale now,
--                   wasn't warned 14 days ago, isn't in Sign-up any more,
--                   or doesn't exist
--   reason          game_stale_reason when canceled ('date', 'full', 'open'),
--                   else NULL
--   player_list_id  Cassandra's sign-up post; the edit saying the game is
--                   canceled is recorded in Bgg_actions (game_canceled) and
--                   sent by the jobs service
-- Errors: none
--
-- The job picks the games; this re-checks them on the locked row, so a bug in
-- the job can't cancel a healthy game, or one whose moderators weren't warned
-- (Games.stale_notice_at) at least 14 days ago.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_cancel_stale`(IN p_game_id int unsigned)
  COMMENT 'The stale-game job cancels a game that is still stale 14 days after its moderators were warned.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_notice datetime DEFAULT NULL;
  DECLARE v_player_list_id int DEFAULT NULL;
  DECLARE v_reason varchar(4) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_notice = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT stale_notice_at, player_list_id INTO v_notice, v_player_list_id FROM Games WHERE id = p_game_id FOR UPDATE;
  SET v_reason = game_stale_reason(p_game_id);

  IF v_reason IS NULL OR v_notice IS NULL OR v_notice > NOW() - INTERVAL 14 DAY THEN
    COMMIT;
    SELECT 0 AS canceled, NULL AS reason, v_player_list_id AS player_list_id;
  ELSE
    UPDATE Games SET status = 'Canceled' WHERE id = p_game_id;
    CALL bgg_action_add('game_canceled', p_game_id, NULL, NULL, NULL);
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
    COMMIT;
    SELECT 1 AS canceled, v_reason AS reason, v_player_list_id AS player_list_id;
  END IF;
END
