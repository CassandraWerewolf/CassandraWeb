-- perm_is_participant: a participant in the game: one of its moderators, or
-- a player, a replacement, or a player who was replaced (they keep reading
-- the rooms they were in). A sub-thread counts its parent's moderators and
-- players. Posting in the game's thread doesn't make someone a participant,
-- and admins get no exception.
--
-- Access: none
-- Called by: game_summary, perm_can_use_game_chat and perm_game (inventory:
--   werewolf/php/permissions.php, is_game_participant)
-- Parameters: p_user_id (NULL: logged out), p_game_id
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_is_participant`(p_user_id int unsigned, p_game_id int unsigned)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A participant in the game: one of its moderators, or a player, a replacement, or a player who was replaced (they keep reading the rooms they were in). A sub-thread counts its parent''s moderators and players. Posting in the game''s thread doesn''t make someone a participant, and admins get no exception.'
BEGIN
  DECLARE v_parent_id int unsigned DEFAULT NULL;
  DECLARE v_found boolean DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_found = 0;
  IF perm_active_level(p_user_id) IS NULL OR p_game_id IS NULL THEN
    RETURN 0;
  END IF;
  SELECT 1, g.parent_game_id INTO v_found, v_parent_id FROM Games g WHERE g.id = p_game_id;
  IF NOT v_found THEN
    RETURN 0;
  END IF;
  IF perm_is_moderator(p_user_id, p_game_id) OR (v_parent_id > 0 AND perm_is_moderator(p_user_id, v_parent_id)) THEN
    RETURN 1;
  END IF;
  RETURN perm_is_player_of(p_user_id, p_game_id, 1, 1);
END
