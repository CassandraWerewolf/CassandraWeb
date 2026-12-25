-- perm_can_edit_game: may this user edit the game? A moderator of the game,
-- or a level 1-2 admin once the game is Finished. Nobody edits a Canceled
-- game: canceling is final.
--
-- Access: none
-- Called by: perm_game, perm_record, perm_can_read_chat_room; procedures that
--   change a game, and read procedures that show its secrets
--   (inventory: werewolf/php/permissions.php, can_edit_game)
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none
--
-- Only a moderator of this very game: a sub-thread's moderators are its own,
-- and its status is its parent's.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_can_edit_game`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'May this user edit the game? A moderator of the game, or a level 1-2 admin once the game is Finished. Nobody edits a Canceled game: canceling is final.'
BEGIN
  DECLARE v_level tinyint unsigned DEFAULT perm_active_level(p_user_id);
  DECLARE v_status varchar(20);
  IF v_level IS NULL OR p_game_id IS NULL THEN
    RETURN 0;
  END IF;
  SET v_status = perm_effective_status(p_game_id);
  IF v_status <=> 'Canceled' THEN
    RETURN 0;
  END IF;
  IF perm_is_moderator(p_user_id, p_game_id) THEN
    RETURN 1;
  END IF;
  RETURN v_level <= 2 AND v_status <=> 'Finished';
END
