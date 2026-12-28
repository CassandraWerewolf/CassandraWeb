-- perm_is_player_of: whether a user holds (or held) a seat in a game or its
-- parent. Holding means being the seat's current player: its first player
-- with no replacement yet, or its latest replacement (Players, rebuild
-- migration 21; the same answer as Players_all's player, replacement and
-- replaced kinds before).
--
-- Access: none
-- Called by: game_seat_add, perm_is_current_player and perm_is_participant
--   (inventory: werewolf/php/permissions.php, perm_is_player_of)
-- Parameters: p_user_id; p_game_id; p_with_parent: also the game's parent
--   (a sub-thread's players are those of the main game); p_with_replaced:
--   also count players who were replaced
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
  COMMENT 'Whether a user holds (or held) a seat in a game or its parent. Holding means being the seat''s current player: its first player with no replacement yet, or its latest replacement (Players, rebuild migration 21; the same answer as Players_all''s player, replacement and replaced kinds before).'
BEGIN
  RETURN EXISTS (
    SELECT 1
      FROM Players p
     WHERE p.user_id = p_user_id
       AND (p.game_id = p_game_id
            OR (p_with_parent AND p.game_id = (SELECT g.parent_game_id FROM Games g WHERE g.id = p_game_id)))
       AND (p_with_replaced
            OR NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number))
  );
END
