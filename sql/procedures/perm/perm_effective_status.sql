-- perm_effective_status: a game's status for the permission rules. A
-- sub-thread takes its parent's, since the parent decides whether the game
-- is over.
--
-- Access: none
-- Called by: the perm_* rules (inventory: werewolf/php/permissions.php,
--   perm_game and game_effective_status)
-- Parameters: p_game_id
-- Returns: the status, or NULL for an unknown game
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_effective_status`(p_game_id int unsigned)
  RETURNS varchar(20)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s status for the permission rules. A sub-thread takes its parent''s, since the parent decides whether the game is over.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_parent_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  SELECT g.status, p.status
    INTO v_status, v_parent_status
    FROM Games g
    LEFT JOIN Games p ON p.id = g.parent_game_id
   WHERE g.id = p_game_id;
  IF v_status = 'Sub-Thread' AND v_parent_status IS NOT NULL THEN
    RETURN v_parent_status;
  END IF;
  RETURN v_status;
END
