-- seat_remove_deleted: the deleted-accounts job takes a player whose BGG
-- account is deleted off a game in Sign-up.
--
-- Access: jobs
-- Called by: the daily deleted-accounts job (server/src/jobs/deletedAccounts.ts)
-- Parameters: p_game_id, p_seat_id
-- Returns: one row: removed (1 when this call removed the seat; 0 when the
--   game isn't in Sign-up, or the seat's player isn't a deleted account)
-- Errors: seat_has_history (seat_delete_rows: the seat already has chat lines
--   or orders; the job logs it and leaves the seat)
--
-- As a player leaving (signup_leave): the seat goes, Cassandra's sign-up post
-- is edited and the moderators get the usual GeekMail (mail_player_left)
-- (Todd, 2026-12-30). The job picks the seats; this re-checks them.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `seat_remove_deleted`(IN p_game_id int unsigned, IN p_seat_id int unsigned)
  COMMENT 'The deleted-accounts job takes a player whose BGG account is deleted off a game in Sign-up.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_user int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT status INTO v_status FROM Games WHERE id = p_game_id AND parent_game_id IS NULL FOR UPDATE;
  SET v_user = (SELECT p.user_id FROM Players p JOIN Users u ON u.id = p.user_id
                 WHERE p.seat_id = p_seat_id AND p.game_id = p_game_id AND u.bgg_deleted_at IS NOT NULL
                   AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
                 LIMIT 1);
  IF v_status <=> 'Sign-up' AND v_user IS NOT NULL THEN
    CALL seat_delete_rows(p_seat_id);
    CALL game_full_since_update(p_game_id);
    CALL bgg_action_add('player_list', p_game_id, NULL, NULL, NULL);
    CALL bgg_action_add('mail_player_left', p_game_id, NULL, v_user, NULL);
    CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
    COMMIT;
    SELECT 1 AS removed;
  ELSE
    COMMIT;
    SELECT 0 AS removed;
  END IF;
END
