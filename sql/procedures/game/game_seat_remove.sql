-- game_seat_remove: a moderator removes a seat (and its player) before the
-- game starts.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/seats/:seat (inventory:
--   werewolf/edit_game.php d_player)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_seat_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; seat_not_found;
--   seat_game_started (once the game has started a player is replaced, not
--   removed; a sub-thread follows its main game); seat_has_history
--
-- New rule (step 5.5, decision e): the old page removed players at any time,
-- leaving their votes and chat behind. In Sign-up the player-list post is
-- edited (BGG outbox) and full_since kept.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_seat_remove`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seat_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator removes a seat (and its player) before the game starts.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF NOT EXISTS (SELECT 1 FROM Seats WHERE id = p_seat_id AND game_id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;
  IF perm_effective_status(p_game_id) NOT IN ('Sign-up', 'Scheduled') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_game_started';
  END IF;
  CALL seat_delete_rows(p_seat_id);
  IF v_status = 'Sign-up' THEN
    CALL game_full_since_update(p_game_id);
    CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
