-- game_set_winner: who won: Evil, Good, Other, or not set.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/winner (inventory: werewolf/edit_game.php s_winner)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_winner ('Evil',
--   'Good', 'Other', or NULL for not set)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_winner`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_winner varchar(5))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who won: Evil, Good, Other, or not set.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  UPDATE Games SET winner = COALESCE(p_winner, '') WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
