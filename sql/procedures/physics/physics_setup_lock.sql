-- physics_setup_lock: the checks every physics setup change starts with,
-- with the game's row locked: the game's moderators (admins only once a game
-- is Finished, when setup is closed anyway), while the game (a sub-thread:
-- its main game) is in Sign-up or In Progress, as chat setup (5.5c).
--
-- Access: none
-- Called by: the physics_* setup procedures, inside their transactions
--   (inventory: werewolf/configure_physics.php require_game_editor)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_setup_lock`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The checks every physics setup change starts with, with the game''s row locked: the game''s moderators (admins only once a game is Finished, when setup is closed anyway), while the game (a sub-thread: its main game) is in Sign-up or In Progress, as chat setup (5.5c).'
BEGIN
  DECLARE v_status varchar(20);
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF perm_effective_status(p_game_id) NOT IN ('Sign-up', 'In Progress') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'physics_setup_closed';
  END IF;
END
