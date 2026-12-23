-- perm_is_player_of: whether a user holds a seat of the given kinds in a
-- game or its parent (Players_all types: player, replacement, replaced).
--
-- Access: none
-- Called by: perm_is_participant, perm_is_current_player
--   (inventory: werewolf/php/permissions.php, perm_is_player_of)
-- Parameters: p_user_id; p_game_id; p_with_parent: also the game's parent
--   (a sub-thread's players are those of the main game); p_with_replaced:
--   count players who were replaced
-- Returns: 1 or 0
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_is_player_of`(
  p_user_id int unsigned,
  p_game_id int unsigned,
  p_with_parent boolean,
  p_with_replaced boolean
)
  RETURNS boolean
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM Players_all pa
     WHERE pa.user_id = p_user_id
       AND (pa.type IN ('player', 'replacement') OR (p_with_replaced AND pa.type = 'replaced'))
       AND (pa.game_id = p_game_id
            OR (p_with_parent AND pa.game_id = (SELECT g.parent_game_id FROM Games g WHERE g.id = p_game_id)))
  );
END
